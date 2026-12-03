import type { Env } from '../src/env';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://bibleapp:bibleapp@localhost:5436/bibleapp_test';

export const testEnv: Env = {
  NODE_ENV: 'test',
  PORT: 0,
  TRUST_PROXY: 0,
  DATABASE_URL: TEST_DATABASE_URL,
  JWT_ACCESS_SECRET: 'test-access-secret-test-access-secret-0001',
  JWT_REFRESH_SECRET: 'test-refresh-secret-test-refresh-secret-0002',
  DATA_ENCRYPTION_KEY: '0f'.repeat(32),
  BIBLE_API_MONTHLY_HARD_LIMIT: 4500,
  // Tests never reach the real API.Bible: clients get a fake fetch.
  API_BIBLE_KEY: 'test-key',
  API_BIBLE_BASE_URL: 'https://api-bible.test/v1',
  API_BIBLE_ID_RVR1960: 'test-rvr1960',
  API_BIBLE_ID_RVR1909: undefined,
  API_BIBLE_ID_KJV: 'test-kjv',
  WEB_URL: 'http://panel.test',
  SMTP_HOST: undefined,
  SMTP_PORT: 587,
  SMTP_USER: undefined,
  SMTP_PASS: undefined,
  SMTP_FROM: undefined,
  YOUTUBE_API_KEY: 'test-youtube-key',
  S3_ENDPOINT: undefined,
  S3_REGION: 'us-east-1',
  S3_BUCKET: undefined,
  S3_ACCESS_KEY: undefined,
  S3_SECRET_KEY: undefined,
  EXPO_ACCESS_TOKEN: undefined,
  PRIVACY_URL: undefined,
  TERMS_URL: undefined,
  FEEDBACK_EMAIL: undefined,
  FEATURE_GIVING_LINK: false,
};
