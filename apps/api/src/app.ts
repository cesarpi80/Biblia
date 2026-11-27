import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AuthService } from './auth/service';
import { PassageCacheStore } from './bible-sync/cache-store';
import { QuotaGuard } from './bible-sync/quota';
import type { JobQueue } from './bible-sync/jobs';
import {
  publishedSeriesPassagesProvider,
  type RequiredPassagesProvider,
} from './bible-sync/required-passages';
import { TokenService } from './auth/tokens';
import { Sealer } from './crypto/sealed';
import type { Db } from './db';
import type { Env } from './env';
import { authPlugin } from './plugins/auth';
import { registerErrorHandling } from './plugins/errors';
import { authRoutes } from './routes/auth';
import { bibleRoutes } from './routes/bible';
import { editorRoutes } from './routes/editor';
import { studyRoutes } from './routes/studies';
import { EditorService } from './studies/editor';
import { StudyService } from './studies/service';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface RateLimits {
  /** Sign-in and sign-up attempts per IP per minute. */
  credentialAttemptsPerMinute: number;
  /** Default for every other write route, per IP per minute. */
  writesPerMinute: number;
}

const DEFAULT_RATE_LIMITS: RateLimits = {
  credentialAttemptsPerMinute: 10,
  writesPerMinute: 60,
};

export interface BuildAppOptions {
  env: Env;
  db: Db;
  logger?: FastifyServerOptions['logger'];
  rateLimits?: Partial<RateLimits>;
  /** Passages the bible cache must hold; defaults to those of published series. */
  requiredPassages?: RequiredPassagesProvider;
  /** Background jobs (pg-boss in production, a recorder in tests). */
  jobs: JobQueue;
  /** Clock override for tests. */
  now?: () => Date;
  /** Extra routes registered after the core ones (used by tests). */
  extraRoutes?: (app: FastifyInstance) => Promise<void> | void;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const limits = { ...DEFAULT_RATE_LIMITS, ...options.rateLimits };
  const app = Fastify({ logger: options.logger ?? false }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandling(app);

  // Every write route gets a rate limit unless it declares a stricter one.
  app.addHook('onRoute', (route) => {
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    if (!methods.some((method) => WRITE_METHODS.has(method))) return;
    if (route.config?.rateLimit !== undefined) return;
    route.config = {
      ...route.config,
      rateLimit: { max: limits.writesPerMinute, timeWindow: '1 minute' },
    };
  });
  await app.register(rateLimit, { global: false });

  const tokens = new TokenService({
    access: options.env.JWT_ACCESS_SECRET,
    refresh: options.env.JWT_REFRESH_SECRET,
  });
  await app.register(authPlugin, { db: options.db, tokens });

  app.get(
    '/health',
    { schema: { response: { 200: z.object({ status: z.literal('ok') }) } } },
    () => ({ status: 'ok' as const }),
  );

  await app.register(authRoutes, {
    db: options.db,
    authService: new AuthService(options.db, tokens),
    credentialAttemptsPerMinute: limits.credentialAttemptsPerMinute,
  });

  const requiredPassages = options.requiredPassages ?? publishedSeriesPassagesProvider;
  await app.register(bibleRoutes, {
    db: options.db,
    quota: new QuotaGuard(options.db, options.env.BIBLE_API_MONTHLY_HARD_LIMIT),
    store: new PassageCacheStore(options.db),
    requiredPassages,
  });

  const sealer = new Sealer(options.env.DATA_ENCRYPTION_KEY);
  await app.register(studyRoutes, {
    db: options.db,
    studies: new StudyService(options.db, sealer, options.now),
  });
  await app.register(editorRoutes, {
    db: options.db,
    editor: new EditorService({
      db: options.db,
      requiredPassages,
      hardLimit: options.env.BIBLE_API_MONTHLY_HARD_LIMIT,
      jobs: options.jobs,
      ...(options.now ? { now: options.now } : {}),
    }),
  });

  if (options.extraRoutes) await options.extraRoutes(app);

  return app;
}
