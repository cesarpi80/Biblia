import type { BookCode } from './books';
import { VERSE_COUNTS } from './verse-counts';

/** License rule: one cached block of the book of the month holds 500 verses or fewer. */
export const MONTHLY_SEGMENT_MAX_VERSES = 500;

const DAY_MS = 86_400_000;

export interface ChapterRange {
  fromChapter: number;
  toChapter: number;
  verseCount: number;
}

export interface MonthlySegmentPlan extends ChapterRange {
  segmentNumber: number;
  /** First day of the segment, YYYY-MM-DD (UTC). */
  activeFrom: string;
  /** Day after the last day, YYYY-MM-DD (UTC); exclusive. */
  activeTo: string;
}

export interface ReadingDay {
  date: string;
  chapters: number[];
}

function monthParts(month: string): [year: number, monthIndex: number] {
  const [year, monthNumber] = month.split('-').map(Number);
  return [year ?? 0, (monthNumber ?? 1) - 1];
}

export function daysInMonth(month: string): number {
  const [year, monthIndex] = monthParts(month);
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/** YYYY-MM-DD of day `offset` (0-based) of `month`; offset = days gives the 1st of next month. */
function dayOf(month: string, offset: number): string {
  const [year, monthIndex] = monthParts(month);
  return new Date(Date.UTC(year, monthIndex, offset + 1)).toISOString().slice(0, 10);
}

/**
 * Splits a book into the fewest blocks of whole chapters of at most `limit`
 * verses, balanced so the largest block is as small as possible.
 */
export function splitBook(book: BookCode, limit = MONTHLY_SEGMENT_MAX_VERSES): ChapterRange[] {
  const counts = VERSE_COUNTS[book];
  if (counts.some((count) => count > limit)) throw new Error(`${book} has a chapter over ${limit}`);

  let segments = 1;
  let running = 0;
  for (const count of counts) {
    if (running + count > limit) {
      segments += 1;
      running = 0;
    }
    running += count;
  }

  const prefix = [0];
  for (const count of counts) prefix.push((prefix.at(-1) ?? 0) + count);
  const sum = (from: number, to: number): number => (prefix[to] ?? 0) - (prefix[from] ?? 0);
  const n = counts.length;

  // Linear partition: best[k][i] is the smallest largest block for the first i chapters in k blocks.
  const best: number[][] = [prefix.slice()];
  const cut: number[][] = [new Array<number>(n + 1).fill(0)];
  for (let k = 1; k < segments; k += 1) {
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

  const ranges: ChapterRange[] = [];
  let end = n;
  for (let k = segments - 1; k >= 0; k -= 1) {
    const start = k === 0 ? 0 : (cut[k]?.[end] ?? 0);
    ranges.unshift({ fromChapter: start + 1, toChapter: end, verseCount: sum(start, end) });
    end = start;
  }
  return ranges;
}

/**
 * Segments of the book of the month with their dates: each gets a share of
 * the month proportional to its verses, and at least one day.
 */
export function planMonthlyBook(book: BookCode, month: string): MonthlySegmentPlan[] {
  const ranges = splitBook(book);
  const days = daysInMonth(month);
  if (ranges.length > days) throw new Error(`${book} needs more segments than days in ${month}`);
  const total = ranges.reduce((acc, range) => acc + range.verseCount, 0);

  const starts: number[] = [];
  let before = 0;
  ranges.forEach((range, index) => {
    const ideal = Math.round((days * before) / total);
    const earliest = index === 0 ? 0 : (starts[index - 1] ?? 0) + 1;
    const latest = index === 0 ? 0 : days - (ranges.length - index);
    starts.push(Math.min(Math.max(ideal, earliest), latest));
    before += range.verseCount;
  });

  return ranges.map((range, index) => ({
    ...range,
    segmentNumber: index + 1,
    activeFrom: dayOf(month, starts[index] ?? 0),
    activeTo: dayOf(month, starts[index + 1] ?? days),
  }));
}

function dayDiff(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Reading calendar: every day of the month with the chapters to read (possibly none). */
export function readingPlan(
  book: BookCode,
  segments: readonly Omit<MonthlySegmentPlan, 'segmentNumber'>[],
): ReadingDay[] {
  const plan: ReadingDay[] = [];
  for (const segment of segments) {
    const days = dayDiff(segment.activeFrom, segment.activeTo);
    const first = plan.length;
    const start = Date.parse(`${segment.activeFrom}T00:00:00Z`);
    for (let offset = 0; offset < days; offset += 1) {
      plan.push({
        date: new Date(start + offset * DAY_MS).toISOString().slice(0, 10),
        chapters: [],
      });
    }
    let before = 0;
    for (let chapter = segment.fromChapter; chapter <= segment.toChapter; chapter += 1) {
      const day = Math.min(days - 1, Math.floor((days * before) / segment.verseCount));
      plan[first + day]?.chapters.push(chapter);
      before += VERSE_COUNTS[book][chapter - 1] ?? 0;
    }
  }
  return plan;
}

/** The segment whose dates contain `date` (YYYY-MM-DD), if any. */
export function segmentOn<T extends { activeFrom: string; activeTo: string }>(
  segments: readonly T[],
  date: string,
): T | undefined {
  return segments.find((segment) => segment.activeFrom <= date && date < segment.activeTo);
}
