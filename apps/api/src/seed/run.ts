import { createDb } from '../db';
import { loadEnv } from '../env';
import { seedFiles, seedStudies } from './studies';

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
try {
  const result = await seedStudies(db, await seedFiles());
  console.warn(
    `Seed: ${result.topics} topics, ${result.createdSeries} series created, ${result.skippedSeries} already present (drafts).`,
  );
} finally {
  await db.$disconnect();
}
