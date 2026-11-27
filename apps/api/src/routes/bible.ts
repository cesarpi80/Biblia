import {
  bibleUsageResponseSchema,
  passageReadQuerySchema,
  passageReadResponseSchema,
  passageViewsInputSchema,
  passageViewsResponseSchema,
} from '@bibleapp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { enqueueViews } from '../bible-sync/fums';
import { readPassages } from '../bible-sync/reader';
import { bibleUsage, type UsageDeps } from '../bible-sync/usage';
import { requireAuthUser } from '../plugins/auth';

export type BibleRoutesOptions = UsageDeps;

/** Scripture is served only from our cache; these routes never call API.Bible. */
export const bibleRoutes: FastifyPluginAsyncZod<BibleRoutesOptions> = (app, deps) => {
  app.get(
    '/bible/passages',
    {
      preHandler: app.authenticate,
      schema: { querystring: passageReadQuerySchema, response: { 200: passageReadResponseSchema } },
    },
    async (request) => ({
      items: await readPassages(deps.db, request.query.refs, request.query.version),
    }),
  );

  app.post(
    '/bible/views',
    {
      preHandler: app.authenticate,
      schema: { body: passageViewsInputSchema, response: { 202: passageViewsResponseSchema } },
    },
    async (request, reply) => {
      const { id } = requireAuthUser(request);
      const queued = await enqueueViews(deps.db, id, request.body);
      return reply.status(202).send({ queued });
    },
  );

  app.get(
    '/admin/bible/usage',
    {
      preHandler: app.authorize('super_admin'),
      schema: { response: { 200: bibleUsageResponseSchema } },
    },
    () => bibleUsage(deps),
  );

  return Promise.resolve();
};
