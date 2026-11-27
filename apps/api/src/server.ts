import { PgBoss } from 'pg-boss';
import { buildApp } from './app';
import { ensureQueues, pgBossJobQueue } from './bible-sync/jobs';
import { createDb } from './db';
import { loadEnv } from './env';

const env = loadEnv();
const db = createDb(env.DATABASE_URL);

// The API only enqueues jobs; the worker process runs them.
const boss = new PgBoss(env.DATABASE_URL);
boss.on('error', (error) => console.error('pg-boss error', error));
await boss.start();
await ensureQueues(boss);

const app = await buildApp({
  env,
  db,
  jobs: pgBossJobQueue(boss),
  logger: { level: env.NODE_ENV === 'production' ? 'info' : 'debug' },
});

const shutdown = async (): Promise<void> => {
  await app.close();
  await boss.stop();
  await db.$disconnect();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

await app.listen({ port: env.PORT, host: '0.0.0.0' });
