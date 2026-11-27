import {
  createSeriesInputSchema,
  editorSaveDocumentSchema,
  editorSeriesListResponseSchema,
  editorSeriesResponseSchema,
  editorTopicSchema,
  editorTopicsResponseSchema,
  topicInputSchema,
} from '@bibleapp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../db';
import { AppError } from '../errors';
import { Prisma } from '../generated/prisma/client';
import { requireAuthUser } from '../plugins/auth';
import type { EditorService } from '../studies/editor';

export interface EditorRoutesOptions {
  db: Db;
  editor: EditorService;
}

const seriesParams = z.object({ id: z.uuid() });

export const editorRoutes: FastifyPluginAsyncZod<EditorRoutesOptions> = (app, { db, editor }) => {
  const editors = { preHandler: app.authorize('pastor', 'super_admin') };
  const superAdmin = { preHandler: app.authorize('super_admin') };
  const accessFor = (request: Parameters<typeof requireAuthUser>[0]) =>
    editor.access(requireAuthUser(request));

  app.get(
    '/editor/topics',
    { ...editors, schema: { response: { 200: editorTopicsResponseSchema } } },
    async () => ({
      topics: await db.topic.findMany({
        orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }],
        select: {
          id: true,
          slug: true,
          nameEs: true,
          nameEn: true,
          icon: true,
          sortOrder: true,
          isSensitive: true,
        },
      }),
    }),
  );

  const saveTopic = async (run: () => Promise<z.infer<typeof editorTopicSchema>>) => {
    try {
      return await run();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(409, 'errors.conflict');
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new AppError(404, 'errors.notFound');
      }
      throw error;
    }
  };

  app.post(
    '/admin/topics',
    { ...superAdmin, schema: { body: topicInputSchema, response: { 201: editorTopicSchema } } },
    async (request, reply) =>
      reply.status(201).send(await saveTopic(() => db.topic.create({ data: request.body }))),
  );

  app.put(
    '/admin/topics/:id',
    {
      ...superAdmin,
      schema: {
        params: seriesParams,
        body: topicInputSchema,
        response: { 200: editorTopicSchema },
      },
    },
    async (request) =>
      saveTopic(() => db.topic.update({ where: { id: request.params.id }, data: request.body })),
  );

  app.get(
    '/editor/series',
    { ...editors, schema: { response: { 200: editorSeriesListResponseSchema } } },
    async (request) => ({ series: await editor.list(accessFor(request)) }),
  );

  app.post(
    '/editor/series',
    {
      ...editors,
      schema: { body: createSeriesInputSchema, response: { 201: editorSeriesResponseSchema } },
    },
    async (request, reply) => {
      const access = accessFor(request);
      const id = await editor.create(access, requireAuthUser(request).id, request.body);
      return reply.status(201).send(await editor.get(access, id));
    },
  );

  app.get(
    '/editor/series/:id',
    { ...editors, schema: { params: seriesParams, response: { 200: editorSeriesResponseSchema } } },
    async (request) => editor.get(accessFor(request), request.params.id),
  );

  app.put(
    '/editor/series/:id',
    {
      ...editors,
      bodyLimit: 1024 * 1024,
      schema: {
        params: seriesParams,
        body: editorSaveDocumentSchema,
        response: { 200: editorSeriesResponseSchema },
      },
    },
    async (request) => {
      const access = accessFor(request);
      await editor.save(access, request.params.id, request.body);
      return editor.get(access, request.params.id);
    },
  );

  app.post(
    '/editor/series/:id/publish',
    { ...editors, schema: { params: seriesParams, response: { 200: editorSeriesResponseSchema } } },
    async (request) => editor.publish(accessFor(request), request.params.id),
  );

  app.post(
    '/editor/series/:id/unpublish',
    { ...editors, schema: { params: seriesParams, response: { 200: editorSeriesResponseSchema } } },
    async (request) => {
      const access = accessFor(request);
      await editor.unpublish(access, request.params.id);
      return editor.get(access, request.params.id);
    },
  );

  app.delete(
    '/editor/series/:id',
    { ...editors, schema: { params: seriesParams, response: { 204: z.null() } } },
    async (request, reply) => {
      await editor.remove(accessFor(request), request.params.id);
      return reply.status(204).send(null);
    },
  );

  return Promise.resolve();
};
