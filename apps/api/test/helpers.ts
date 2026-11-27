import type { AuthResponse, Role } from '@bibleapp/shared';
import type { FastifyInstance } from 'fastify';
import { type BuildAppOptions, buildApp } from '../src/app';
import { createDb, type Db } from '../src/db';
import { testEnv } from './test-env';

export interface TestContext {
  app: FastifyInstance;
  db: Db;
}

export async function createTestContext(
  options: Omit<BuildAppOptions, 'env' | 'db'> = {},
): Promise<TestContext> {
  const db = createDb(testEnv.DATABASE_URL);
  // High defaults so ordinary tests never trip the limiter; limiter tests override them.
  const app = await buildApp({
    env: testEnv,
    db,
    ...options,
    rateLimits: { credentialAttemptsPerMinute: 1000, writesPerMinute: 1000, ...options.rateLimits },
  });
  await app.ready();
  return { app, db };
}

export async function closeTestContext({ app, db }: TestContext): Promise<void> {
  await app.close();
  await db.$disconnect();
}

export async function resetDb(db: Db): Promise<void> {
  await db.$executeRawUnsafe(
    `TRUNCATE TABLE refresh_tokens, device_tokens, users, churches, passage_cache, passages,
      bible_versions, bible_api_calls, bible_sync_runs, fums_queue RESTART IDENTITY CASCADE`,
  );
}

let counter = 0;

export function uniqueEmail(): string {
  counter += 1;
  return `user${Date.now()}_${counter}@example.com`;
}

export const VALID_PASSWORD = 'correct-horse-battery';

export async function registerUser(
  app: FastifyInstance,
  overrides: Partial<{ email: string; password: string; displayName: string }> = {},
): Promise<AuthResponse> {
  const response = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: {
      email: overrides.email ?? uniqueEmail(),
      password: overrides.password ?? VALID_PASSWORD,
      displayName: overrides.displayName ?? 'Test User',
      locale: 'es',
      ageConfirmed: true,
    },
  });
  if (response.statusCode !== 201) {
    throw new Error(`register failed: ${response.statusCode} ${response.body}`);
  }
  return response.json<AuthResponse>();
}

/** Registers a user, assigns the role directly in the database and returns an access token. */
export async function userWithRole(ctx: TestContext, role: Role): Promise<string> {
  const { user, tokens } = await registerUser(ctx.app);
  await ctx.db.user.update({ where: { id: user.id }, data: { role } });
  return tokens.accessToken;
}
