import {
  adminChurchesQuerySchema,
  adminChurchesResponseSchema,
  authResponseSchema,
  churchDashboardSchema,
  churchMembersResponseSchema,
  churchRegistrationInputSchema,
  churchSearchQuerySchema,
  churchSearchResponseSchema,
  churchSettingsSchema,
  contactRequestInputSchema,
  deviceTokenInputSchema,
  joinChurchInputSchema,
  myChurchResponseSchema,
  setChurchStatusInputSchema,
  updateChurchSettingsInputSchema,
  updateMemberRoleInputSchema,
  uploadInputSchema,
  uploadResponseSchema,
} from '@bibleapp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AuthService } from '../auth/service';
import type { JobQueue } from '../bible-sync/jobs';
import type { ChurchService } from '../community/churches';
import { requireChurchContext } from '../community/plugin';
import { type FileStorage, uploadKey } from '../community/services';
import type { Db } from '../db';
import { AppError } from '../errors';
import { requireAuthUser } from '../plugins/auth';

export interface ChurchRoutesOptions {
  db: Db;
  authService: AuthService;
  churches: ChurchService;
  storage: FileStorage | null;
  jobs: JobQueue;
  credentialAttemptsPerMinute: number;
}

const idParams = z.object({ id: z.uuid() });

export const churchRoutes: FastifyPluginAsyncZod<ChurchRoutesOptions> = (
  app,
  { db, authService, churches, storage, jobs, credentialAttemptsPerMinute },
) => {
  const pastor = { preHandler: app.requireChurch('pastor') };
  const staff = { preHandler: app.requireChurch('pastor', 'leader') };
  const anyMember = { preHandler: app.requireChurch('pastor', 'leader', 'member') };

  // Public sign-up: creates the pastor's account and the pending church.
  app.post(
    '/churches/register',
    {
      config: { rateLimit: { max: credentialAttemptsPerMinute, timeWindow: '1 minute' } },
      schema: { body: churchRegistrationInputSchema, response: { 201: authResponseSchema } },
    },
    async (request, reply) => {
      const session = await authService.register(request.body.pastor);
      await churches.createApplication(session.user.id, request.body.church);
      return reply.status(201).send(session);
    },
  );

  app.get(
    '/me/church',
    { preHandler: app.authenticate, schema: { response: { 200: myChurchResponseSchema } } },
    async (request) => churches.mine(requireAuthUser(request).id),
  );

  app.get(
    '/churches/search',
    {
      preHandler: app.authenticate,
      schema: {
        querystring: churchSearchQuerySchema,
        response: { 200: churchSearchResponseSchema },
      },
    },
    async (request) => ({ churches: await churches.search(request.query) }),
  );

  app.post(
    '/church/join',
    {
      preHandler: app.authenticate,
      schema: { body: joinChurchInputSchema, response: { 200: myChurchResponseSchema } },
    },
    async (request) => {
      const { id } = requireAuthUser(request);
      await churches.join(id, request.body.code);
      return churches.mine(id);
    },
  );

  app.post(
    '/church/leave',
    { ...anyMember, schema: { response: { 204: z.null() } } },
    async (request, reply) => {
      await churches.leave(requireChurchContext(request));
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/churches/:id/contact',
    {
      preHandler: app.authenticate,
      schema: { params: idParams, body: contactRequestInputSchema, response: { 201: z.null() } },
    },
    async (request, reply) => {
      const churchId = request.params.id;
      await churches.contact(requireAuthUser(request).id, churchId, request.body.message);
      await jobs.enqueueCommunity({ kind: 'pastors', churchId, event: 'contact' });
      return reply.status(201).send(null);
    },
  );

  // Pastors and leaders -------------------------------------------------------

  app.get(
    '/church/dashboard',
    { ...staff, schema: { response: { 200: churchDashboardSchema } } },
    async (request) => churches.dashboard(requireChurchContext(request)),
  );

  app.get(
    '/church/settings',
    { ...staff, schema: { response: { 200: churchSettingsSchema } } },
    async (request) => churches.settings(requireChurchContext(request).church),
  );

  app.patch(
    '/church/settings',
    {
      ...pastor,
      schema: { body: updateChurchSettingsInputSchema, response: { 200: churchSettingsSchema } },
    },
    async (request) => churches.updateSettings(requireChurchContext(request).church, request.body),
  );

  app.post(
    '/church/join-code',
    { ...pastor, schema: { response: { 200: churchSettingsSchema } } },
    async (request) => churches.regenerateJoinCode(requireChurchContext(request).church),
  );

  app.get(
    '/church/members',
    { ...staff, schema: { response: { 200: churchMembersResponseSchema } } },
    async (request) => ({
      members: await churches.members(requireChurchContext(request).church.id),
    }),
  );

  app.patch(
    '/church/members/:id',
    {
      ...pastor,
      schema: { params: idParams, body: updateMemberRoleInputSchema, response: { 204: z.null() } },
    },
    async (request, reply) => {
      await churches.setMemberRole(
        requireChurchContext(request),
        request.params.id,
        request.body.role,
      );
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/church/uploads',
    { ...staff, schema: { body: uploadInputSchema, response: { 200: uploadResponseSchema } } },
    async (request) => {
      if (!storage) throw new AppError(503, 'errors.storageUnavailable');
      const { church } = requireChurchContext(request);
      const key = uploadKey(church.id, request.body.kind, request.body.contentType);
      return { key, uploadUrl: await storage.presignUpload(key, request.body.contentType) };
    },
  );

  // Push tokens ---------------------------------------------------------------

  app.post(
    '/me/devices',
    {
      preHandler: app.authenticate,
      schema: { body: deviceTokenInputSchema, response: { 204: z.null() } },
    },
    async (request, reply) => {
      const { id } = requireAuthUser(request);
      const { expoToken, platform } = request.body;
      // A device belongs to whoever signed in on it last.
      await db.deviceToken.upsert({
        where: { expoToken },
        create: { userId: id, expoToken, platform },
        update: { userId: id, platform },
      });
      return reply.status(204).send(null);
    },
  );

  app.delete(
    '/me/devices',
    {
      preHandler: app.authenticate,
      schema: {
        body: deviceTokenInputSchema.pick({ expoToken: true }),
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      await db.deviceToken.deleteMany({
        where: { userId: requireAuthUser(request).id, expoToken: request.body.expoToken },
      });
      return reply.status(204).send(null);
    },
  );

  // Super admin ---------------------------------------------------------------

  app.get(
    '/admin/churches',
    {
      preHandler: app.authorize('super_admin'),
      schema: {
        querystring: adminChurchesQuerySchema,
        response: { 200: adminChurchesResponseSchema },
      },
    },
    async (request) => ({ churches: await churches.adminList(request.query.status) }),
  );

  app.post(
    '/admin/churches/:id/status',
    {
      preHandler: app.authorize('super_admin'),
      schema: { params: idParams, body: setChurchStatusInputSchema, response: { 204: z.null() } },
    },
    async (request, reply) => {
      await churches.setStatus(request.params.id, request.body.status);
      return reply.status(204).send(null);
    },
  );

  return Promise.resolve();
};
