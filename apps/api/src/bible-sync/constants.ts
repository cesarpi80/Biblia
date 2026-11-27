/** API.Bible Starter plan allowance per calendar month. */
export const API_BIBLE_PLAN_MONTHLY_LIMIT = 5000;

/** Cached passages are refreshed when they reach this age (decided 2026-11-27). */
export const REFRESH_AFTER_DAYS = 28;

/** API.Bible terms: cached content must be updated at least every 30 days. */
export const MAX_CACHE_AGE_DAYS = 30;

/** License rule: never more than this many consecutive verses cached at once. */
export const MAX_CONSECUTIVE_CACHED_VERSES = 500;

/** Retries after the first attempt, with exponential backoff. */
export const API_MAX_RETRIES = 3;
export const API_RETRY_BASE_DELAY_MS = 1000;

export const FUMS_REPORT_URL = 'https://fums.api.bible/f3';

const DAY_MS = 24 * 60 * 60 * 1000;

export function daysToMs(days: number): number {
  return days * DAY_MS;
}

/** Calendar month key in UTC, e.g. 2026-11. */
export function monthKey(date: Date): string {
  return date.toISOString().slice(0, 7);
}

/** First instant of the next UTC month. */
export function startOfNextMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
}
