import { createDb } from '../db';
import { loadEnv } from '../env';
import { BibleApiClient } from './client';
import { QuotaGuard } from './quota';

/**
 * Prints the Bibles available to this API key that look like Reina-Valera or
 * KJV, so their ids can go into API_BIBLE_ID_RVR1960 / _RVR1909 / _KJV.
 * Costs one API.Bible call, counted in bible_api_calls.
 */
const env = loadEnv();
if (!env.API_BIBLE_KEY) {
  console.error('API_BIBLE_KEY is not set in .env');
  process.exit(1);
}

const db = createDb(env.DATABASE_URL);
try {
  const client = new BibleApiClient({
    baseUrl: env.API_BIBLE_BASE_URL,
    apiKey: env.API_BIBLE_KEY,
    quota: new QuotaGuard(db, env.BIBLE_API_MONTHLY_HARD_LIMIT),
  });
  const bibles = await client.listBibles();
  const wanted = /reina|valera|rvr|king james|kjv/i;
  const matches = bibles.filter((bible) =>
    [bible.abbreviation, bible.abbreviationLocal, bible.name, bible.nameLocal].some(
      (value) => value && wanted.test(value),
    ),
  );
  console.warn(
    `${bibles.length} Bibles available; ${matches.length} look like Reina-Valera or KJV:`,
  );
  for (const bible of matches) {
    console.warn(
      [bible.id, bible.abbreviation, bible.name, bible.language?.id].filter(Boolean).join('  |  '),
    );
  }
} finally {
  await db.$disconnect();
}
