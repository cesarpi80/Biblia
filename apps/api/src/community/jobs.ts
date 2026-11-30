import type { FastifyBaseLogger } from 'fastify';
import type { PgBoss } from 'pg-boss';
import { z } from 'zod';
import type { Notifier } from './notifier';
import type { SermonService } from './sermons';

export const COMMUNITY_QUEUE = 'community';

export const communityJobSchema = z.discriminatedUnion('kind', [
  /** Due announcements and event reminders. */
  z.object({ kind: z.literal('tick') }),
  z.object({
    kind: z.literal('pastors'),
    churchId: z.uuid(),
    event: z.enum(['contact', 'privatePrayer']),
  }),
  z.object({ kind: z.literal('sermons'), churchId: z.uuid() }),
  z.object({ kind: z.literal('sermonsAll') }),
]);
export type CommunityJob = z.infer<typeof communityJobSchema>;

export async function registerCommunityJobs({
  boss,
  notifier,
  sermons,
  logger,
}: {
  boss: PgBoss;
  notifier: Notifier;
  sermons: SermonService;
  logger: Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>;
}): Promise<void> {
  await boss.schedule(COMMUNITY_QUEUE, '*/5 * * * *', { kind: 'tick' }, { tz: 'UTC' });
  await boss.schedule(COMMUNITY_QUEUE, '0 */6 * * *', { kind: 'sermonsAll' }, { tz: 'UTC' });

  await boss.work(COMMUNITY_QUEUE, async (jobs) => {
    for (const job of jobs) {
      const data = communityJobSchema.parse(job.data);
      try {
        if (data.kind === 'tick') await notifier.runTick();
        else if (data.kind === 'pastors') await notifier.notifyPastors(data.churchId, data.event);
        else if (data.kind === 'sermons') await sermons.syncChurch(data.churchId);
        else await sermons.syncAll();
      } catch (error) {
        logger.error({ err: error, job: data.kind }, 'community job failed');
      }
    }
  });
}
