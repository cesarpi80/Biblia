import type { Env } from '../src/env';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://bibleapp:bibleapp@localhost:5436/bibleapp_test';

export const testEnv: Env = {
  NODE_ENV: 'test',
  PORT: 0,
  DATABASE_URL: TEST_DATABASE_URL,
  JWT_ACCESS_SECRET: 'test-access-secret-test-access-secret-0001',
  JWT_REFRESH_SECRET: 'test-refresh-secret-test-refresh-secret-0002',
  BIBLE_API_MONTHLY_HARD_LIMIT: 4500,
  FEATURE_GIVING_LINK: false,
};
