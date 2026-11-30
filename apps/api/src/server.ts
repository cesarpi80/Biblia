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

if (env.NODE_ENV === 'production') {
  // The server runs without these, but the pilot needs them (README, "Piloto").
  const missing = (['API_BIBLE_KEY', 'SMTP_HOST', 'PRIVACY_URL', 'TERMS_URL'] as const).filter(
    (key) => !env[key],
  );
  if (missing.length > 0) app.log.warn({ missing }, 'production settings not configured yet');
}

const shutdown = async (): Promise<void> => {
  await app.close();
  await boss.stop();
  await db.$disconnect();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

await app.listen({ port: env.PORT, host: '0.0.0.0' });
