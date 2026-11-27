import { buildApp } from './app';
import { createDb } from './db';
import { loadEnv } from './env';

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
const app = await buildApp({
  env,
  db,
  logger: { level: env.NODE_ENV === 'production' ? 'info' : 'debug' },
});

const shutdown = async (): Promise<void> => {
  await app.close();
  await db.$disconnect();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

await app.listen({ port: env.PORT, host: '0.0.0.0' });
