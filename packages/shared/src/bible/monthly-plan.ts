import type { BookCode } from './books';
import { VERSE_COUNTS } from './verse-counts';

/** License rule: one cached block of the book of the month holds 500 verses or fewer. */
export const MONTHLY_SEGMENT_MAX_VERSES = 500;

/** Reading speed used for every time estimate (decided 2026-11-30). */
export const READING_WORDS_PER_MINUTE = 180;
/** Words per verse assumed until the server has the text and counts the real words. */
export const ESTIMATED_WORDS_PER_VERSE = 25;
/** A month whose readings average more than this per day is refused. */
export const MAX_AVERAGE_DAILY_MINUTES = 15;
export const MAX_BOOKS_PER_MONTH = 8;

const DAY_MS = 86_400_000;

export interface PlanChapter {
  bookCode: BookCode;
  chapter: number;
}

export interface PlanDay {
  /** 1-based position in the month. */
  dayNumber: number;
  /** YYYY-MM-DD. */
  date: string;
  segmentNumber: number;
  /** Whole chapters, in reading order; empty on catch-up days. */
  chapters: PlanChapter[];
  verseCount: number;
}

export interface PlanSegment {
  segmentNumber: number;
  verseCount: number;
  /** First day of the segment, YYYY-MM-DD (UTC). */
  activeFrom: string;
  /** Day after the last day, YYYY-MM-DD (UTC); exclusive. */
  activeTo: string;
}

export interface MonthPlan {
  month: string;
  books: BookCode[];
  days: PlanDay[];
  segments: PlanSegment[];
}

export function estimatedMinutes(verses: number): number {
  return (verses * ESTIMATED_WORDS_PER_VERSE) / READING_WORDS_PER_MINUTE;
}

export function minutesForWords(words: number): number {
  return words / READING_WORDS_PER_MINUTE;
}

export function daysInMonth(month: string): number {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year ?? 0, monthNumber ?? 1, 0)).getUTCDate();
}

/** YYYY-MM-DD of day `offset` (0-based) of `month`; offset = days gives the 1st of next month. */
function dayOf(month: string, offset: number): string {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year ?? 0, (monthNumber ?? 1) - 1, offset + 1))
    .toISOString()
    .slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Splits `counts` into exactly `groups` contiguous, non-empty groups so the
 * largest group is as small as possible. Returns the start index of each group.
 */
function partition(counts: readonly number[], groups: number): number[] {
  const n = counts.length;
  const prefix = [0];
  for (const count of counts) prefix.push((prefix.at(-1) ?? 0) + count);
  const sum = (from: number, to: number): number => (prefix[to] ?? 0) - (prefix[from] ?? 0);

  // best[k][i]: smallest largest group for the first i items in k + 1 groups.
  const best: number[][] = [prefix.slice()];
  const cut: number[][] = [new Array<number>(n + 1).fill(0)];
  for (let k = 1; k < groups; k += 1) {
    const row = new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY);
    const cuts = new Array<number>(n + 1).fill(0);
    for (let i = k + 1; i <= n; i += 1) {
      for (let j = k; j < i; j += 1) {
        const value = Math.max(best[k - 1]?.[j] ?? Number.POSITIVE_INFINITY, sum(j, i));
        if (value < (row[i] ?? Number.POSITIVE_INFINITY)) {
          row[i] = value;
          cuts[i] = j;
        }
      }
    }
    best.push(row);
    cut.push(cuts);
  }

  const starts: number[] = [];
  let end = n;
  for (let k = groups - 1; k >= 0; k -= 1) {
    const start = k === 0 ? 0 : (cut[k]?.[end] ?? 0);
    starts.unshift(start);
    end = start;
  }
  return starts;
}

/** Fewest groups of at most `limit`, balanced. */
function partitionWithLimit(counts: readonly number[], limit: number): number[] {
  let groups = 1;
  let running = 0;
  for (const count of counts) {
    if (count > limit) throw new Error(`an item of ${count} is over ${limit}`);
    if (running + count > limit) {
      groups += 1;
      running = 0;
    }
    running += count;
  }
  return partition(counts, groups);
}

function chaptersOf(books: readonly BookCode[]) {
  return books.flatMap((bookCode) =>
    VERSE_COUNTS[bookCode].map((verses, index) => ({ bookCode, chapter: index + 1, verses })),
  );
}

export type MonthPlanIssue = 'noBooks' | 'tooManyBooks' | 'repeatedBook' | 'tooLong';

/** Why a list of books cannot be the reading of `month`, if it cannot. */
export function monthPlanIssue(books: readonly BookCode[], month: string): MonthPlanIssue | null {
  if (books.length === 0) return 'noBooks';
  if (books.length > MAX_BOOKS_PER_MONTH) return 'tooManyBooks';
  if (new Set(books).size !== books.length) return 'repeatedBook';
  const verses = chaptersOf(books).reduce((sum, item) => sum + item.verses, 0);
  if (estimatedMinutes(verses) / daysInMonth(month) > MAX_AVERAGE_DAILY_MINUTES) return 'tooLong';
  return null;
}

/**
 * The month's reading plan: whole chapters per day, as even as possible in
 * verses, in the order the books were chosen. With fewer chapters than days,
 * the readings spread over the month and the other days are for catching up.
 * Segments group consecutive days of 500 verses or fewer, so a segment always
 * changes between two days.
 */
export function planMonth(books: readonly BookCode[], month: string): MonthPlan {
  const issue = monthPlanIssue(books, month);
  if (issue) throw new Error(`cannot plan ${books.join(',')} for ${month}: ${issue}`);
  const chapters = chaptersOf(books);
  const dayCount = daysInMonth(month);

  const groups: (typeof chapters)[] = Array.from({ length: dayCount }, () => []);
  if (chapters.length <= dayCount) {
    chapters.forEach((item, index) => {
      groups[Math.floor((index * dayCount) / chapters.length)]?.push(item);
    });
  } else {
    const starts = partition(
      chapters.map((item) => item.verses),
      dayCount,
    );
    starts.forEach((start, index) => {
      groups[index] = chapters.slice(start, starts[index + 1] ?? chapters.length);
    });
  }

  const dayVerses = groups.map((group) => group.reduce((sum, item) => sum + item.verses, 0));
  const segmentStarts = partitionWithLimit(dayVerses, MONTHLY_SEGMENT_MAX_VERSES);
  const segmentOfDay = (day: number) => segmentStarts.filter((start) => start <= day).length;

  const days: PlanDay[] = groups.map((group, index) => ({
    dayNumber: index + 1,
    date: dayOf(month, index),
    segmentNumber: segmentOfDay(index),
    chapters: group.map(({ bookCode, chapter }) => ({ bookCode, chapter })),
    verseCount: dayVerses[index] ?? 0,
  }));
  const segments: PlanSegment[] = segmentStarts.map((start, index) => {
    const end = segmentStarts[index + 1] ?? dayCount;
    return {
      segmentNumber: index + 1,
      verseCount: dayVerses.slice(start, end).reduce((sum, count) => sum + count, 0),
      activeFrom: dayOf(month, start),
      activeTo: dayOf(month, end),
    };
  });
  return { month, books: [...books], days, segments };
}

/** The segment whose dates contain `date` (YYYY-MM-DD), if any. */
export function segmentOn<T extends { activeFrom: string; activeTo: string }>(
  segments: readonly T[],
  date: string,
): T | undefined {
  return segments.find((segment) => segment.activeFrom <= date && date < segment.activeTo);
}
