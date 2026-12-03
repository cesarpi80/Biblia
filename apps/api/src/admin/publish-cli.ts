import { PgBoss } from 'pg-boss';
import { ensureQueues, pgBossJobQueue } from '../bible-sync/jobs';
import { publishedSeriesPassagesProvider } from '../bible-sync/required-passages';
import { createDb } from '../db';
import { loadEnv } from '../env';
import { AppError } from '../errors';
import { EditorService } from '../studies/editor';

/**
 * Usage: pnpm --filter @bibleapp/api admin:publish-drafts [topic-slug ...]
 * Publishes the global draft series (of the given topics, or all of them) with
 * the same rules and budget check as the panel; each one queues its verse sync.
 */
const slugs = process.argv.slice(2);

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
const boss = new PgBoss(env.DATABASE_URL);
await boss.start();
try {
  await ensureQueues(boss);
  const editor = new EditorService({
    db,
    requiredPassages: publishedSeriesPassagesProvider,
    hardLimit: env.BIBLE_API_MONTHLY_HARD_LIMIT,
    jobs: pgBossJobQueue(boss),
  });
  const drafts = await db.series.findMany({
    where: {
      scope: 'global',
      status: 'draft',
      ...(slugs.length > 0 ? { topic: { slug: { in: slugs } } } : {}),
    },
    include: { topic: { select: { slug: true, sortOrder: true } } },
  });
  drafts.sort((a, b) => a.topic.sortOrder - b.topic.sortOrder || a.track.localeCompare(b.track));

  for (const series of drafts) {
    const label = `${series.topic.slug} ${series.track}: ${series.titleEs}`;
    try {
      await editor.publish({ scope: 'global' }, series.id);
      console.warn(`published ${label}`);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      console.warn(`not published ${label} (${error.message})`);
      process.exitCode = 1;
    }
  }
  if (drafts.length === 0) console.warn('No global drafts to publish.');
} finally {
  await boss.stop({ graceful: true });
  await db.$disconnect();
}
