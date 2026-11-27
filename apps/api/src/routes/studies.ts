import {
  completeDayResponseSchema,
  meResponseSchema,
  myStudiesResponseSchema,
  saveAnswerInputSchema,
  seriesDetailResponseSchema,
  seriesListResponseSchema,
  seriesProgressSchema,
  topicsResponseSchema,
  trackSchema,
  updateMeInputSchema,
} from '@bibleapp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { toPublicUser } from '../auth/service';
import type { Db } from '../db';
import { AppError } from '../errors';
import { requireAuthUser } from '../plugins/auth';
import { isValidTimeZone } from '../studies/calendar';
import type { StudyService } from '../studies/service';

export interface StudyRoutesOptions {
  db: Db;
  studies: StudyService;
}

const trackQuery = z.object({ track: trackSchema.optional() });
const seriesParams = z.object({ id: z.uuid() });

export const studyRoutes: FastifyPluginAsyncZod<StudyRoutesOptions> = (app, { db, studies }) => {
  const auth = { preHandler: app.authenticate };
  const viewerFor = (request: Parameters<typeof requireAuthUser>[0]) =>
    studies.viewer(requireAuthUser(request).id);

  app.get(
    '/studies/topics',
    { ...auth, schema: { querystring: trackQuery, response: { 200: topicsResponseSchema } } },
    async (request) => {
      const viewer = await viewerFor(request);
      const track = request.query.track ?? viewer.track ?? 'exploring';
      return { topics: await studies.topics(viewer, track) };
    },
  );

  app.get(
    '/studies/topics/:slug/series',
    {
      ...auth,
      schema: {
        params: z.object({ slug: z.string().max(60) }),
        querystring: trackQuery,
        response: { 200: seriesListResponseSchema },
      },
    },
    async (request) => {
      const viewer = await viewerFor(request);
      const track = request.query.track ?? viewer.track ?? 'exploring';
      return { series: await studies.seriesForTopic(viewer, request.params.slug, track) };
    },
  );

  app.get(
    '/studies/series/:id',
    { ...auth, schema: { params: seriesParams, response: { 200: seriesDetailResponseSchema } } },
    async (request) => ({
      series: await studies.detail(await viewerFor(request), request.params.id),
    }),
  );

  app.post(
    '/studies/series/:id/start',
    {
      ...auth,
      schema: {
        params: seriesParams,
        response: { 200: z.object({ progress: seriesProgressSchema }) },
      },
    },
    async (request) => ({
      progress: await studies.start(await viewerFor(request), request.params.id),
    }),
  );

  app.post(
    '/studies/series/:id/days/:dayNumber/complete',
    {
      ...auth,
      schema: {
        params: seriesParams.extend({ dayNumber: z.coerce.number().int().min(1).max(7) }),
        response: { 200: completeDayResponseSchema },
      },
    },
    async (request) =>
      studies.completeDay(await viewerFor(request), request.params.id, request.params.dayNumber),
  );

  app.put(
    '/studies/blocks/:blockId/answer',
    {
      ...auth,
      schema: {
        params: z.object({ blockId: z.uuid() }),
        body: saveAnswerInputSchema,
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      await studies.saveAnswer(
        await viewerFor(request),
        request.params.blockId,
        request.body.answer,
      );
      return reply.status(204).send(null);
    },
  );

  app.get(
    '/me/studies',
    { ...auth, schema: { response: { 200: myStudiesResponseSchema } } },
    async (request) => studies.myStudies(await viewerFor(request)),
  );

  app.patch(
    '/me',
    { ...auth, schema: { body: updateMeInputSchema, response: { 200: meResponseSchema } } },
    async (request) => {
      const { id } = requireAuthUser(request);
      const { timeZone, ...rest } = request.body;
      if (timeZone !== undefined && !isValidTimeZone(timeZone)) {
        throw new AppError(400, 'errors.validation');
      }
      const user = await db.user.update({
        where: { id },
        data: { ...rest, ...(timeZone !== undefined ? { timeZone } : {}) },
      });
      return { user: toPublicUser(user) };
    },
  );

  return Promise.resolve();
};
