import pino from 'pino';
import { PgBoss } from 'pg-boss';
import { createBibleEngine } from './bible-sync/factory';
import { registerBibleJobs } from './bible-sync/jobs';
import { registerCommunityJobs } from './community/jobs';
import { Notifier } from './community/notifier';
import { SermonService } from './community/sermons';
import { ExpoPushSender, YouTubeClient } from './community/services';
import { createDb } from './db';
import { loadEnv } from './env';

/**
 * Background worker: bible sync (daily 03:00 UTC), FUMS dispatch (every 10
 * minutes), community notifications (every 5 minutes) and sermon feeds (every 6 hours).
 */
const env = loadEnv();
const logger = pino({ level: env.NODE_ENV === 'production' ? 'info' : 'debug' });
const db = createDb(env.DATABASE_URL);
const engine = createBibleEngine(env, db, logger);

const boss = new PgBoss(env.DATABASE_URL);
boss.on('error', (error) => logger.error({ err: error }, 'pg-boss error'));
await boss.start();
await registerBibleJobs({ boss, db, sync: engine.sync, logger });
await registerCommunityJobs({
  boss,
  notifier: new Notifier(db, new ExpoPushSender({ accessToken: env.EXPO_ACCESS_TOKEN }), logger),
  sermons: new SermonService(db, new YouTubeClient({ apiKey: env.YOUTUBE_API_KEY }), logger),
  logger,
});
logger.info('worker started');

const shutdown = async (): Promise<void> => {
  await boss.stop();
  await db.$disconnect();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
