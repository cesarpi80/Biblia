import {
  type BookCode,
  chapterReference,
  isBookCode,
  type MonthlyBook,
  type MonthlyBookResponse,
  type MonthlySegment,
  planMonthlyBook,
  readingPlan,
  segmentOn,
  testamentOf,
  versesInChapter,
} from '@bibleapp/shared';
import type { Db } from '../db';
import { AppError } from '../errors';
import type { MonthlyBook as MonthlyBookRow, Passage } from '../generated/prisma/client';
import { daysToMs, monthKey, REFRESH_AFTER_DAYS } from './constants';

const DAY_MS = daysToMs(1);

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function toSegment(row: MonthlyBookRow): MonthlySegment {
  return {
    segmentNumber: row.segmentNumber,
    fromChapter: row.fromChapter,
    toChapter: row.toChapter,
    verseCount: row.verseCount,
    activeFrom: isoDay(row.activeFrom),
    activeTo: isoDay(row.activeTo),
  };
}

function bookOf(rows: readonly MonthlyBookRow[]): BookCode {
  const code = rows[0]?.bookCode ?? '';
  if (!isBookCode(code)) throw new Error(`Unknown book code ${code}`);
  return code;
}

function toMonthlyBook(rows: readonly MonthlyBookRow[]): MonthlyBook {
  const bookCode = bookOf(rows);
  const segments = rows.map(toSegment);
  return {
    month: rows[0]?.month ?? '',
    bookCode,
    segments,
    days: readingPlan(bookCode, segments),
  };
}

/**
 * Worst-case API.Bible calls for a book in its month: every chapter of a
 * segment is fetched once per version, and again every 28 days it stays.
 */
export function monthlyBookCalls(book: MonthlyBook, versions: number): number {
  return book.segments.reduce((sum, segment) => {
    const days = Math.round(
      (Date.parse(`${segment.activeTo}T00:00:00Z`) -
        Date.parse(`${segment.activeFrom}T00:00:00Z`)) /
        DAY_MS,
    );
    const fetches = 1 + Math.floor((days - 1) / REFRESH_AFTER_DAYS);
    const chapters = segment.toChapter - segment.fromChapter + 1;
    return sum + chapters * versions * fetches;
  }, 0);
}

/** Rows of `passages` for whole chapters; created on demand like the editor does. */
async function chapterPassages(db: Db, book: BookCode, chapters: readonly number[]) {
  const rows = chapters.map((chapter) => ({
    reference: chapterReference(book, chapter),
    testament: testamentOf(book),
    verseCount: versesInChapter(book, chapter) ?? 0,
    bookCode: book,
    startChapter: chapter,
    startVerse: 1,
    endChapter: chapter,
    endVerse: versesInChapter(book, chapter) ?? 1,
  }));
  if (rows.length > 0) await db.passage.createMany({ data: rows, skipDuplicates: true });
  return db.passage.findMany({
    where: { reference: { in: rows.map((row) => row.reference) } },
    orderBy: { startChapter: 'asc' },
  });
}

export class MonthlyBookService {
  constructor(private readonly db: Db) {}

  async forMonth(month: string): Promise<MonthlyBook | null> {
    const rows = await this.db.monthlyBook.findMany({
      where: { month },
      orderBy: { segmentNumber: 'asc' },
    });
    return rows.length > 0 ? toMonthlyBook(rows) : null;
  }

  /** The current month and every month planned after it. */
  async fromMonth(month: string): Promise<MonthlyBook[]> {
    const rows = await this.db.monthlyBook.findMany({
      where: { month: { gte: month } },
      orderBy: [{ month: 'asc' }, { segmentNumber: 'asc' }],
    });
    const byMonth = new Map<string, MonthlyBookRow[]>();
    for (const row of rows) byMonth.set(row.month, [...(byMonth.get(row.month) ?? []), row]);
    return [...byMonth.values()].map(toMonthlyBook);
  }

  /** Segment in force at `now` (UTC day), with the chapters that can be opened. */
  async current(now: Date): Promise<MonthlyBookResponse['book']> {
    const book = await this.forMonth(monthKey(now));
    if (!book) return null;
    const segment = segmentOn(book.segments, isoDay(now));
    const openChapters = [];
    if (segment) {
      for (let chapter = segment.fromChapter; chapter <= segment.toChapter; chapter += 1) {
        openChapters.push({ chapter, reference: chapterReference(book.bookCode, chapter) });
      }
    }
    return { ...book, currentSegment: segment?.segmentNumber ?? null, openChapters };
  }

  /** Chapters of the segment in force; the sync keeps exactly these cached. */
  async currentPassages(now: Date): Promise<Passage[]> {
    const book = await this.current(now);
    if (!book || book.openChapters.length === 0) return [];
    return chapterPassages(
      this.db,
      book.bookCode,
      book.openChapters.map((item) => item.chapter),
    );
  }

  /** The plan `set` would store, without storing it. */
  preview(month: string, bookCode: BookCode): MonthlyBook {
    const segments = planMonthlyBook(bookCode, month);
    return { month, bookCode, segments, days: readingPlan(bookCode, segments) };
  }

  /** Plans `book` for `month`, replacing any earlier choice for that month. */
  async set(month: string, bookCode: BookCode, now: Date): Promise<MonthlyBook> {
    if (month < monthKey(now)) throw new AppError(400, 'errors.monthInPast');
    const plan = planMonthlyBook(bookCode, month);
    await this.db.$transaction([
      this.db.monthlyBook.deleteMany({ where: { month } }),
      this.db.monthlyBook.createMany({
        data: plan.map((segment) => ({
          month,
          bookCode,
          segmentNumber: segment.segmentNumber,
          fromChapter: segment.fromChapter,
          toChapter: segment.toChapter,
          verseCount: segment.verseCount,
          activeFrom: new Date(`${segment.activeFrom}T00:00:00Z`),
          activeTo: new Date(`${segment.activeTo}T00:00:00Z`),
        })),
      }),
    ]);
    return { month, bookCode, segments: plan, days: readingPlan(bookCode, plan) };
  }

  async remove(month: string, now: Date): Promise<void> {
    if (month < monthKey(now)) throw new AppError(400, 'errors.monthInPast');
    await this.db.monthlyBook.deleteMany({ where: { month } });
  }

  /** Largest worst-case month among the current and planned books. */
  async worstMonthCalls(now: Date, versions: number): Promise<number> {
    const books = await this.fromMonth(monthKey(now));
    return Math.max(0, ...books.map((book) => monthlyBookCalls(book, versions)));
  }
}
