import {
  type MonthlyBookResponse,
  monthlyBookResponseSchema,
  type MonthlyReadingDay,
  segmentOn,
} from '@bibleapp/shared';
import type { TFunction } from 'i18next';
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
 * Whether a day can be read: it has chapters, it is not in the future, and it
 * belongs to the segment the server has cached, which is still in force
 * (segments change on UTC days). A copy saved on the device never opens a day
 * of a segment that ended.
 */
export function canOpenDay(
  book: MonthlyBookData,
  day: MonthlyReadingDay,
  now = new Date(),
): boolean {
  const segment = segmentOn(book.segments, isoDay(now, true));
  return (
    day.chapters.length > 0 &&
    segment !== undefined &&
    segment.segmentNumber === book.currentSegment &&
    day.segmentNumber === segment.segmentNumber &&
    day.date <= localDay(now)
  );
}

/** "Juan 3, 4" or "1 Juan 5, 2 Juan 1" in reading order. */
export function readingLabel(day: MonthlyReadingDay, t: TFunction): string {
  const groups: { bookCode: string; chapters: number[] }[] = [];
  for (const item of day.chapters) {
    const last = groups.at(-1);
    if (last?.bookCode === item.bookCode) last.chapters.push(item.chapter);
    else groups.push({ bookCode: item.bookCode, chapters: [item.chapter] });
  }
  return groups
    .map((group) => `${t(`books.${group.bookCode}`)} ${group.chapters.join(', ')}`)
    .join(' · ');
}

/** Minutes as "≈ 6 min de lectura". */
export function readingTime(minutes: number, t: TFunction): string {
  return t('monthlyBook.readingTime', { minutes: Math.max(1, minutes) });
}

export function useMonthlyBook() {
  return useApiData(MONTHLY_BOOK_PATH, monthlyBookResponseSchema, { offline: true });
}
