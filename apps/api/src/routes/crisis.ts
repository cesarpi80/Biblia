import {
  adminCrisisResponseSchema,
  crisisQuerySchema,
  crisisResourceInputSchema,
  crisisResourceSchema,
  crisisResponseSchema,
} from '@bibleapp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../db';
import { notFound } from '../errors';
import type { CrisisResource } from '../generated/prisma/client';
import { requireAuthUser } from '../plugins/auth';

export interface CrisisRoutesOptions {
  db: Db;
}

function toResource(row: CrisisResource) {
  return { id: row.id, country: row.country, name: row.name, phone: row.phone, url: row.url };
}

/** Crisis topics show human help, never a study first (CLAUDE.md section 7). */
export const crisisRoutes: FastifyPluginAsyncZod<CrisisRoutesOptions> = (app, { db }) => {
  const idParams = z.object({ id: z.uuid() });

  app.get(
    '/crisis',
    {
      preHandler: app.authenticate,
      schema: { querystring: crisisQuerySchema, response: { 200: crisisResponseSchema } },
    },
    async (request) => {
      const { id } = requireAuthUser(request);
      const user = await db.user.findUnique({ where: { id }, include: { church: true } });
      const church = user?.church?.status === 'approved' ? user.church : null;
      // The church's country wins: it is where the person can be reached in person.
      const country = church?.country ?? request.query.country ?? null;
      const resources = country
        ? await db.crisisResource.findMany({ where: { country }, orderBy: { name: 'asc' } })
        : [];
      return {
        country,
        resources: resources.map(toResource),
        church: church ? { name: church.name, contactEmail: church.contactEmail } : null,
      };
    },
  );

  app.get(
    '/admin/crisis-resources',
    {
      preHandler: app.authorize('super_admin'),
      schema: { response: { 200: adminCrisisResponseSchema } },
    },
    async () => {
      const rows = await db.crisisResource.findMany({
        orderBy: [{ country: 'asc' }, { name: 'asc' }],
      });
      return { items: rows.map(toResource) };
    },
  );

  app.post(
    '/admin/crisis-resources',
    {
      preHandler: app.authorize('super_admin'),
      schema: { body: crisisResourceInputSchema, response: { 201: crisisResourceSchema } },
    },
    async (request, reply) => {
      const row = await db.crisisResource.create({ data: request.body });
      return reply.status(201).send(toResource(row));
    },
  );

  app.put(
    '/admin/crisis-resources/:id',
    {
      preHandler: app.authorize('super_admin'),
      schema: {
        params: idParams,
        body: crisisResourceInputSchema,
        response: { 200: crisisResourceSchema },
      },
    },
    async (request) => {
      const { count } = await db.crisisResource.updateMany({
        where: { id: request.params.id },
        data: request.body,
      });
      if (count === 0) throw notFound();
      const row = await db.crisisResource.findUniqueOrThrow({ where: { id: request.params.id } });
      return toResource(row);
    },
  );

  app.delete(
    '/admin/crisis-resources/:id',
    {
      preHandler: app.authorize('super_admin'),
      schema: { params: idParams, response: { 204: z.null() } },
    },
    async (request, reply) => {
      const { count } = await db.crisisResource.deleteMany({ where: { id: request.params.id } });
      if (count === 0) throw notFound();
      return reply.status(204).send(null);
    },
  );

  return Promise.resolve();
};
