import {
  authResponseSchema,
  deleteAccountInputSchema,
  loginInputSchema,
  meResponseSchema,
  refreshInputSchema,
  registerInputSchema,
} from '@bibleapp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { type AuthService, toPublicUser } from '../auth/service';
import type { Db } from '../db';
import { unauthorized } from '../errors';
import { requireAuthUser } from '../plugins/auth';

export interface AuthRoutesOptions {
  db: Db;
  authService: AuthService;
  /** Max sign-in / sign-up attempts per IP per minute. */
  credentialAttemptsPerMinute: number;
}

export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = (
  app,
  { db, authService, credentialAttemptsPerMinute },
) => {
  const credentialRateLimit = { max: credentialAttemptsPerMinute, timeWindow: '1 minute' };

  app.post(
    '/auth/register',
    {
      config: { rateLimit: credentialRateLimit },
      schema: { body: registerInputSchema, response: { 201: authResponseSchema } },
    },
    async (request, reply) => reply.status(201).send(await authService.register(request.body)),
  );

  app.post(
    '/auth/login',
    {
      config: { rateLimit: credentialRateLimit },
      schema: { body: loginInputSchema, response: { 200: authResponseSchema } },
    },
    async (request) => authService.login(request.body),
  );

  app.post(
    '/auth/refresh',
    { schema: { body: refreshInputSchema, response: { 200: authResponseSchema } } },
    async (request) => authService.refresh(request.body.refreshToken),
  );

  app.post(
    '/auth/logout',
    { schema: { body: refreshInputSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await authService.logout(request.body.refreshToken);
      return reply.status(204).send(null);
    },
  );

  app.get(
    '/me',
    { preHandler: app.authenticate, schema: { response: { 200: meResponseSchema } } },
    async (request) => {
      const { id } = requireAuthUser(request);
      const user = await db.user.findUnique({ where: { id } });
      if (!user) throw unauthorized();
      return { user: toPublicUser(user) };
    },
  );

  app.delete(
    '/me',
    {
      preHandler: app.authenticate,
      config: { rateLimit: credentialRateLimit },
      schema: { body: deleteAccountInputSchema, response: { 204: z.null() } },
    },
    async (request, reply) => {
      const { id } = requireAuthUser(request);
      await authService.deleteAccount(id, request.body.password);
      return reply.status(204).send(null);
    },
  );

  return Promise.resolve();
};
