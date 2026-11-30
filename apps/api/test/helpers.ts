import type { AuthResponse, Role } from '@bibleapp/shared';
import type { FastifyInstance } from 'fastify';
import { type BuildAppOptions, buildApp } from '../src/app';
import type { BibleSyncJob, JobQueue } from '../src/bible-sync/jobs';
import { generateJoinCode } from '../src/community/churches';
import type { CommunityJob } from '../src/community/jobs';
import { type MailMessage, YouTubeClient } from '../src/community/services';
import { createDb, type Db } from '../src/db';
import type { Env } from '../src/env';
import { testEnv } from './test-env';

export interface TestContext {
  app: FastifyInstance;
  db: Db;
  /** Jobs the API enqueued; tests never run a real worker. */
  jobs: BibleSyncJob[];
  communityJobs: CommunityJob[];
  /** Emails the API sent through the fake mailer. */
  mails: MailMessage[];
}

/** A YouTube client that fails loudly if a test forgets to pass its own fake. */
const offlineYouTube = new YouTubeClient({
  apiKey: 'test-youtube-key',
  fetch: () => Promise.reject(new Error('tests never call YouTube')),
});

export async function createTestContext(
  options: Omit<BuildAppOptions, 'env' | 'db' | 'jobs'> & { env?: Partial<Env> } = {},
): Promise<TestContext> {
  const db = createDb(testEnv.DATABASE_URL);
  const jobs: BibleSyncJob[] = [];
  const communityJobs: CommunityJob[] = [];
  const jobQueue: JobQueue = {
    enqueueBibleSync: (job) => {
      jobs.push(job);
      return Promise.resolve();
    },
    enqueueCommunity: (job) => {
      communityJobs.push(job);
      return Promise.resolve();
    },
  };
  const mails: MailMessage[] = [];
  // High defaults so ordinary tests never trip the limiter; limiter tests override them.
  // External services are fakes: no test sends email, calls YouTube or touches S3.
  const app = await buildApp({
    db,
    jobs: jobQueue,
    mailer: {
      send: (message) => {
        mails.push(message);
        return Promise.resolve();
      },
    },
    youtube: offlineYouTube,
    storage: null,
    ...options,
    env: { ...testEnv, ...options.env },
    rateLimits: { credentialAttemptsPerMinute: 1000, writesPerMinute: 1000, ...options.rateLimits },
  });
  await app.ready();
  return { app, db, jobs, communityJobs, mails };
}

export async function closeTestContext({ app, db }: TestContext): Promise<void> {
  await app.close();
  await db.$disconnect();
}

export async function resetDb(db: Db): Promise<void> {
  await db.$executeRawUnsafe(
    `TRUNCATE TABLE reports, contact_requests, events, prayer_reactions, prayer_requests,
      sermons, announcements, user_block_answers, user_day_completions, user_series_progress,
      block_passages, day_blocks, series_days, series, topics, refresh_tokens, device_tokens,
      users, churches, passage_cache, passages, bible_versions, bible_api_calls,
      bible_sync_runs, fums_queue, monthly_plans, monthly_book, monthly_book_days,
      monthly_summaries, passage_word_counts, user_monthly_readings, user_badges, crisis_resources RESTART IDENTITY CASCADE`,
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

let churchCounter = 0;

/** Creates an approved church directly in the database. */
export async function createChurch(
  db: Db,
  overrides: Partial<{
    languageMode: 'es' | 'en' | 'bilingual';
    status: 'pending' | 'approved' | 'suspended';
  }> = {},
): Promise<string> {
  churchCounter += 1;
  const suffix = `${Date.now()}-${churchCounter}`;
  const church = await db.church.create({
    data: {
      name: `Iglesia ${suffix}`,
      slug: `iglesia-${suffix}`,
      city: 'Monterrey',
      country: 'MX',
      joinCode: generateJoinCode(),
      contactEmail: `pastor${suffix}@example.com`,
      languageMode: overrides.languageMode ?? 'es',
      status: overrides.status ?? 'approved',
    },
  });
  return church.id;
}

/** Registers a user with a role (and optionally a church); returns its id and access token. */
export async function member(
  ctx: TestContext,
  role: Role,
  churchId: string | null = null,
  data: Partial<{ locale: 'es' | 'en'; track: 'exploring' | 'growing'; timeZone: string }> = {},
): Promise<{ id: string; token: string }> {
  const { user, tokens } = await registerUser(ctx.app);
  await ctx.db.user.update({ where: { id: user.id }, data: { role, churchId, ...data } });
  return { id: user.id, token: tokens.accessToken };
}
