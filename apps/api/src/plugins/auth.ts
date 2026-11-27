import type { Role } from '@bibleapp/shared';
import type { FastifyInstance, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import fp from 'fastify-plugin';
import type { TokenService } from '../auth/tokens';
import type { Db } from '../db';
import { forbidden, unauthorized } from '../errors';

/** The authenticated user, reloaded from the database on every request. */
export interface AuthUser {
  id: string;
  role: Role;
  churchId: string | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser: AuthUser | null;
  }
  interface FastifyInstance {
    /** Requires a valid access token; any role. */
    authenticate: preHandlerAsyncHookHandler;
    /** Requires a valid access token and one of the given roles. */
    authorize: (...roles: Role[]) => preHandlerAsyncHookHandler;
  }
}

export interface AuthPluginOptions {
  db: Db;
  tokens: TokenService;
}

/** Returns the authenticated user. Only call from routes guarded by authenticate/authorize. */
export function requireAuthUser(request: FastifyRequest): AuthUser {
  if (!request.authUser) throw unauthorized();
  return request.authUser;
}

function bearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  return header.slice('Bearer '.length).trim() || null;
}

export const authPlugin = fp<AuthPluginOptions>(
  (app: FastifyInstance, { db, tokens }: AuthPluginOptions) => {
    app.decorateRequest('authUser', null);

    async function loadAuthUser(request: FastifyRequest): Promise<AuthUser> {
      const token = bearerToken(request);
      if (!token) throw unauthorized();
      const userId = await tokens.verifyAccessToken(token);
      if (!userId) throw unauthorized();
      const user = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, churchId: true },
      });
      if (!user) throw unauthorized();
      return user;
    }

    app.decorate('authenticate', async function authenticate(request: FastifyRequest) {
      request.authUser = await loadAuthUser(request);
    });

    app.decorate('authorize', (...roles: Role[]): preHandlerAsyncHookHandler => {
      const allowed = new Set<Role>(roles);
      return async function authorize(request: FastifyRequest) {
        const user = await loadAuthUser(request);
        request.authUser = user;
        if (!allowed.has(user.role)) throw forbidden();
      };
    });

    return Promise.resolve();
  },
  { name: 'auth' },
);
