import type { Role } from '@bibleapp/shared';
import type { FastifyInstance, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import fp from 'fastify-plugin';
import type { Db } from '../db';
import { AppError, forbidden } from '../errors';
import type { Church } from '../generated/prisma/client';
import { requireAuthUser } from '../plugins/auth';
import { type ChurchDb, churchScoped } from './scope';

/** Roles that act inside a church. */
export type ChurchRole = Extract<Role, 'pastor' | 'leader' | 'member'>;

export interface ChurchContext {
  church: Church;
  userId: string;
  role: ChurchRole;
  /** Church-scoped client: the only way routes touch community tables. */
  db: ChurchDb;
}

declare module 'fastify' {
  interface FastifyRequest {
    churchContext: ChurchContext | null;
  }
  interface FastifyInstance {
    /**
     * Requires a signed-in user whose church is approved and whose role is one
     * of `roles`; exposes the church-scoped client on request.churchContext.
     */
    requireChurch: (...roles: ChurchRole[]) => preHandlerAsyncHookHandler;
  }
}

export function requireChurchContext(request: FastifyRequest): ChurchContext {
  if (!request.churchContext) throw forbidden();
  return request.churchContext;
}

const isChurchRole = (role: Role): role is ChurchRole =>
  role === 'pastor' || role === 'leader' || role === 'member';

export const churchPlugin = fp<{ db: Db }>(
  (app: FastifyInstance, { db }: { db: Db }) => {
    app.decorateRequest('churchContext', null);

    app.decorate('requireChurch', (...roles: ChurchRole[]): preHandlerAsyncHookHandler => {
      const allowed = new Set<ChurchRole>(roles);
      return async function requireChurch(request, reply) {
        await app.authenticate.call(app, request, reply);
        const user = requireAuthUser(request);
        if (!user.churchId || !isChurchRole(user.role) || !allowed.has(user.role)) {
          throw forbidden();
        }
        const church = await db.church.findUnique({ where: { id: user.churchId } });
        if (!church) throw forbidden();
        if (church.status !== 'approved') throw new AppError(403, 'errors.churchNotApproved');
        request.churchContext = {
          church,
          userId: user.id,
          role: user.role,
          db: churchScoped(db, church.id),
        };
      };
    });

    return Promise.resolve();
  },
  { name: 'church', dependencies: ['auth'] },
);
