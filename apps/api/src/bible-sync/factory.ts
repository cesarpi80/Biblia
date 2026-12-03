import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../db';
import type { Env } from '../env';
import { PassageCacheStore } from './cache-store';
import { BibleApiClient } from './client';
import { QuotaGuard } from './quota';
import { publishedSeriesPassagesProvider } from './required-passages';
import { BibleSyncService } from './sync';

export interface BibleEngine {
  quota: QuotaGuard;
  store: PassageCacheStore;
  client: BibleApiClient | null;
  sync: BibleSyncService;
}

/** Wires the bible engine from the environment. The API key never leaves the server. */
export function createBibleEngine(
  env: Env,
  db: Db,
  logger?: Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>,
): BibleEngine {
  const quota = new QuotaGuard(db, env.BIBLE_API_MONTHLY_HARD_LIMIT);
  const store = new PassageCacheStore(db);
  const client = env.API_BIBLE_KEY
    ? new BibleApiClient({ baseUrl: env.API_BIBLE_BASE_URL, apiKey: env.API_BIBLE_KEY, quota })
    : null;
  const sync = new BibleSyncService({
    db,
    client,
    quota,
    store,
    requiredPassages: publishedSeriesPassagesProvider,
    versionIds: {
      RVR1960: env.API_BIBLE_ID_RVR1960,
      RVR1909: env.API_BIBLE_ID_RVR1909,
      KJV: env.API_BIBLE_ID_KJV,
    },
    ...(logger ? { logger } : {}),
  });
  return { quota, store, client, sync };
}
