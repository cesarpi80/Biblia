import { type MonthlyBookResponse, monthlyBookResponseSchema, segmentOn } from '@bibleapp/shared';
import { MONTHLY_BOOK_PATH } from './offline-sync';
import { useApiData } from './use-api-data';

export type MonthlyBookData = NonNullable<MonthlyBookResponse['book']>;

function isoDay(date: Date, utc: boolean): string {
  const year = utc ? date.getUTCFullYear() : date.getFullYear();
  const month = (utc ? date.getUTCMonth() : date.getMonth()) + 1;
  const day = utc ? date.getUTCDate() : date.getDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** The reader's calendar day, for the reading plan. */
export const localDay = (date: Date = new Date()): string => isoDay(date, false);

/** Plan days are calendar days; noon keeps them on the same date in any time zone. */
export const planDate = (iso: string): Date => new Date(`${iso}T12:00:00`);

/**
 * Whether a chapter can be opened: it belongs to the segment the server has
 * cached, and that segment is still in force (segments change on UTC days).
 * A copy saved on the device never opens a chapter of a segment that ended.
 */
export function canOpenChapter(book: MonthlyBookData, chapter: number, now = new Date()): boolean {
  const segment = segmentOn(book.segments, isoDay(now, true));
  if (!segment || segment.segmentNumber !== book.currentSegment) return false;
  return book.openChapters.some((item) => item.chapter === chapter);
}

export function useMonthlyBook() {
  return useApiData(MONTHLY_BOOK_PATH, monthlyBookResponseSchema, { offline: true });
}
