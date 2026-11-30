import type { FastifyBaseLogger } from 'fastify';
import type { PgBoss } from 'pg-boss';
import { z } from 'zod';
import { COMMUNITY_QUEUE, type CommunityJob, communityJobSchema } from '../community/jobs';
import type { Db } from '../db';
import { dispatchFums } from './fums';
import type { BibleSyncService } from './sync';

/** One queue for every sync so runs never overlap on the cache or the quota. */
export const BIBLE_SYNC_QUEUE = 'bible-sync';
export const FUMS_DISPATCH_QUEUE = 'fums-dispatch';

const syncJobSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('scheduled') }),
  z.object({ kind: z.literal('manual') }),
  z.object({ kind: z.literal('publish'), passageIds: z.array(z.uuid()).min(1) }),
]);
export type BibleSyncJob = z.infer<typeof syncJobSchema>;

/** How the API hands work to the worker process. */
export interface JobQueue {
  /** E.g. after a series is published. */
  enqueueBibleSync(job: BibleSyncJob): Promise<void>;
  /** Notifications and sermon imports. */
  enqueueCommunity(job: CommunityJob): Promise<void>;
}

/** Creates the queues; safe to call from both the API and the worker. */
export async function ensureQueues(boss: PgBoss): Promise<void> {
  // The sync retries API calls itself; a job retry would spend the budget twice.
  await boss.createQueue(BIBLE_SYNC_QUEUE, { policy: 'singleton', retryLimit: 0 });
  await boss.createQueue(FUMS_DISPATCH_QUEUE, { policy: 'exclusive' });
  await boss.createQueue(COMMUNITY_QUEUE, { retryLimit: 0 });
}

export function pgBossJobQueue(boss: PgBoss): JobQueue {
  return {
    async enqueueBibleSync(job) {
      await boss.send(BIBLE_SYNC_QUEUE, syncJobSchema.parse(job));
    },
    async enqueueCommunity(job) {
      await boss.send(COMMUNITY_QUEUE, communityJobSchema.parse(job));
    },
  };
}

export interface RegisterJobsOptions {
  boss: PgBoss;
  db: Db;
  sync: BibleSyncService;
  logger: Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>;
}

export async function registerBibleJobs({
  boss,
  db,
  sync,
  logger,
}: RegisterJobsOptions): Promise<void> {
  await ensureQueues(boss);

  await boss.schedule(BIBLE_SYNC_QUEUE, '0 3 * * *', { kind: 'scheduled' }, { tz: 'UTC' });
  await boss.schedule(FUMS_DISPATCH_QUEUE, '*/10 * * * *', null, { tz: 'UTC' });

  await boss.work(BIBLE_SYNC_QUEUE, async (jobs) => {
    for (const job of jobs) {
      const data = syncJobSchema.parse(job.data);
      if (data.kind === 'publish') await sync.syncPassages(data.passageIds);
      else await sync.run(data.kind);
    }
  });

  await boss.work(FUMS_DISPATCH_QUEUE, async () => {
    const result = await dispatchFums({ db });
    if (result.sent || result.failed) logger.info(result, 'FUMS dispatch');
  });
}
