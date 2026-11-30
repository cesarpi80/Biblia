import {
  type AdminMonthlyPlan,
  type AdminSummaryResponse,
  type Badge,
  type BadgeCode,
  badgeCodeSchema,
  type BookCode,
  chapterReference,
  daysInMonth,
  ESTIMATED_WORDS_PER_VERSE,
  isBookCode,
  type Locale,
  type MarkReadingResponse,
  type MonthlyBookResponse,
  type MonthlySegment,
  type MonthlySummaryResponse,
  monthPlanIssue,
  parsePassageRef,
  planMonth,
  READING_WORDS_PER_MINUTE,
  type ReadingChapter,
  type ReadingDay,
  type ReadingProgress,
  segmentOn,
  singleChapterVerseCount,
  STREAK_BADGES,
  SUMMARY_BLOCK_TYPES,
  type SummaryDocument,
  summaryDocumentSchema,
  testamentOf,
  validateSummary,
  versesInChapter,
} from '@bibleapp/shared';
import type { Db } from '../db';
import { AppError, notFound } from '../errors';
import type { Passage, Prisma } from '../generated/prisma/client';
import { computeStreak, localDate } from '../studies/calendar';
import { daysToMs, monthKey, REFRESH_AFTER_DAYS } from './constants';

const DAY_MS = daysToMs(1);

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function utcDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

interface StoredDay {
  dayNumber: number;
  date: string;
  segmentNumber: number;
  chapters: ReadingChapter[];
  verseCount: number;
}

interface StoredSummary {
  status: 'draft' | 'published';
  document: SummaryDocument;
}

export interface StoredPlan {
  month: string;
  books: BookCode[];
  segments: MonthlySegment[];
  days: StoredDay[];
  summary: StoredSummary | null;
}

const planInclude = {
  segments: { orderBy: { segmentNumber: 'asc' } },
  days: { orderBy: { dayNumber: 'asc' } },
  summary: true,
} satisfies Prisma.MonthlyPlanInclude;
type PlanRow = Prisma.MonthlyPlanGetPayload<{ include: typeof planInclude }>;

function toChapter(reference: string): ReadingChapter {
  const span = parsePassageRef(reference);
  if (!span) throw new Error(`Bad chapter reference ${reference}`);
  return { bookCode: span.bookCode, chapter: span.startChapter, reference };
}

function toPlan(row: PlanRow): StoredPlan {
  const books = row.books.filter(isBookCode);
  const document = row.summary ? summaryDocumentSchema.safeParse(row.summary.blocks) : null;
  return {
    month: row.month,
    books,
    segments: row.segments.map((segment) => ({
      segmentNumber: segment.segmentNumber,
      verseCount: segment.verseCount,
      activeFrom: isoDay(segment.activeFrom),
      activeTo: isoDay(segment.activeTo),
    })),
    days: row.days.map((day) => ({
      dayNumber: day.dayNumber,
      date: isoDay(day.date),
      segmentNumber: day.segmentNumber,
      chapters: day.chapters.map(toChapter),
      verseCount: day.verseCount,
    })),
    summary:
      row.summary && document?.success
        ? { status: row.summary.status, document: document.data }
        : null,
  };
}

function planFromBooks(month: string, books: readonly BookCode[]): StoredPlan {
  const plan = planMonth(books, month);
  return {
    month,
    books: plan.books,
    segments: plan.segments,
    days: plan.days.map((day) => ({
      ...day,
      chapters: day.chapters.map((item) => ({
        ...item,
        reference: chapterReference(item.bookCode, item.chapter),
      })),
    })),
    summary: null,
  };
}

/** Fetches of one passage kept cached for `days`, refreshed every 28 days. */
function fetchesOver(days: number): number {
  return 1 + Math.floor((Math.max(days, 1) - 1) / REFRESH_AFTER_DAYS);
}

/**
 * Worst-case API.Bible calls for a month: every chapter of a segment is fetched
 * once per version and again every 28 days it stays, plus the passages of the
 * summary, kept for the whole month.
 */
export function monthlyBookCalls(
  plan: Pick<StoredPlan, 'month' | 'segments' | 'days'>,
  versions: number,
  summaryPassages = 0,
): number {
  const chapters = plan.segments.reduce((sum, segment) => {
    const days = Math.round(
      (utcDate(segment.activeTo).getTime() - utcDate(segment.activeFrom).getTime()) / DAY_MS,
    );
    const count = plan.days
      .filter((day) => day.segmentNumber === segment.segmentNumber)
      .reduce((total, day) => total + day.chapters.length, 0);
    return sum + count * versions * fetchesOver(days);
  }, 0);
  return chapters + summaryPassages * versions * fetchesOver(daysInMonth(plan.month));
}

export function publishedSummaryPassages(plan: StoredPlan): string[] {
  if (plan.summary?.status !== 'published') return [];
  return validateSummary(plan.summary.document, plan.books).passages;
}

/** Rows of `passages` for the references, created on demand like the editor does. */
async function ensurePassages(db: Db, references: readonly string[]): Promise<Passage[]> {
  const unique = [...new Set(references)];
  const rows = unique.flatMap((reference) => {
    const span = parsePassageRef(reference);
    if (!span) return [];
    return [
      {
        reference,
        testament: testamentOf(span.bookCode),
        verseCount:
          singleChapterVerseCount(span) ??
          (span.startVerse === 1 ? (versesInChapter(span.bookCode, span.startChapter) ?? 0) : 0),
        bookCode: span.bookCode,
        startChapter: span.startChapter,
        startVerse: span.startVerse,
        endChapter: span.endChapter,
        endVerse: span.endVerse,
      },
    ];
  });
  if (rows.length > 0) await db.passage.createMany({ data: rows, skipDuplicates: true });
  return db.passage.findMany({ where: { reference: { in: unique } } });
}

interface Timing {
  dayMinutes: (day: StoredDay) => number;
  rawMinutes: (chapters: readonly ReadingChapter[]) => number;
}

export class MonthlyBookService {
  constructor(private readonly db: Db) {}

  async plan(month: string): Promise<StoredPlan | null> {
    const row = await this.db.monthlyPlan.findUnique({ where: { month }, include: planInclude });
    return row ? toPlan(row) : null;
  }

  /** The current month and every month planned after it. */
  async fromMonth(month: string): Promise<StoredPlan[]> {
    const rows = await this.db.monthlyPlan.findMany({
      where: { month: { gte: month } },
      include: planInclude,
      orderBy: { month: 'asc' },
    });
    return rows.map(toPlan);
  }

  /** The plan `set` would store, without storing it. */
  preview(month: string, books: readonly BookCode[]): StoredPlan {
    const issue = monthPlanIssue(books, month);
    if (issue) throw new AppError(400, `errors.monthlyPlan_${issue}`);
    return planFromBooks(month, books);
  }

  /**
   * Plans `books` for `month`. Choosing other books resets the month's progress
   * (day numbers change) and sends a summary that no longer fits back to draft.
   */
  async set(month: string, books: readonly BookCode[], now: Date): Promise<StoredPlan> {
    if (month < monthKey(now)) throw new AppError(400, 'errors.monthInPast');
    const plan = this.preview(month, books);
    const existing = await this.plan(month);
    const sameBooks = existing?.books.join(',') === plan.books.join(',');
    const summaryFits =
      !existing?.summary || validateSummary(existing.summary.document, plan.books).canPublish;

    await this.db.$transaction(async (tx) => {
      await tx.monthlyPlan.upsert({
        where: { month },
        create: { month, books: plan.books },
        update: { books: plan.books },
      });
      await tx.monthlyBook.deleteMany({ where: { month } });
      await tx.monthlyBookDay.deleteMany({ where: { month } });
      if (!sameBooks) await tx.userMonthlyReading.deleteMany({ where: { month } });
      if (!summaryFits) {
        await tx.monthlySummary.updateMany({
          where: { month },
          data: { status: 'draft', publishedAt: null },
        });
      }
      await tx.monthlyBook.createMany({
        data: plan.segments.map((segment) => ({
          month,
          segmentNumber: segment.segmentNumber,
          verseCount: segment.verseCount,
          activeFrom: utcDate(segment.activeFrom),
          activeTo: utcDate(segment.activeTo),
        })),
      });
      await tx.monthlyBookDay.createMany({
        data: plan.days.map((day) => ({
          month,
          dayNumber: day.dayNumber,
          date: utcDate(day.date),
          segmentNumber: day.segmentNumber,
          chapters: day.chapters.map((item) => item.reference),
          verseCount: day.verseCount,
        })),
      });
    });
    await ensurePassages(
      this.db,
      plan.days.flatMap((day) => day.chapters.map((item) => item.reference)),
    );
    return (await this.plan(month)) ?? plan;
  }

  async remove(month: string, now: Date): Promise<void> {
    if (month < monthKey(now)) throw new AppError(400, 'errors.monthInPast');
    await this.db.monthlyPlan.deleteMany({ where: { month } });
  }

  /**
   * What the sync keeps cached for the reading plan: the chapters of the segment
   * in force and the passages of the published summary of the month.
   */
  async currentPassages(now: Date): Promise<Passage[]> {
    const plan = await this.plan(monthKey(now));
    if (!plan) return [];
    const segment = segmentOn(plan.segments, isoDay(now));
    const chapters = segment
      ? plan.days
          .filter((day) => day.segmentNumber === segment.segmentNumber)
          .flatMap((day) => day.chapters.map((item) => item.reference))
      : [];
    const references = [...chapters, ...publishedSummaryPassages(plan)];
    return references.length > 0 ? ensurePassages(this.db, references) : [];
  }

  /** Worst-case calls of a plan, counting its published summary. */
  calls(plan: StoredPlan, versions: number): number {
    return monthlyBookCalls(plan, versions, publishedSummaryPassages(plan).length);
  }

  /** Largest worst-case month among the current and planned months. */
  async worstMonthCalls(now: Date, versions: number): Promise<number> {
    const plans = await this.fromMonth(monthKey(now));
    return Math.max(0, ...plans.map((plan) => this.calls(plan, versions)));
  }

  /** Reading times in `locale`: real word counts where the server has them, else the estimate. */
  private async timing(plan: StoredPlan, locale: Locale): Promise<Timing> {
    const references = plan.days.flatMap((day) => day.chapters.map((item) => item.reference));
    const counts = await this.db.passageWordCount.findMany({
      where: {
        passage: { reference: { in: references } },
        bibleVersion: { language: locale, active: true },
      },
      select: { wordCount: true, passage: { select: { reference: true } } },
    });
    const words = new Map(counts.map((row) => [row.passage.reference, row.wordCount]));
    const rawMinutes = (chapters: readonly ReadingChapter[]) =>
      chapters.reduce((sum, item) => {
        const count =
          words.get(item.reference) ??
          (versesInChapter(item.bookCode, item.chapter) ?? 0) * ESTIMATED_WORDS_PER_VERSE;
        return sum + count / READING_WORDS_PER_MINUTE;
      }, 0);
    return {
      rawMinutes,
      dayMinutes: (day) =>
        day.chapters.length === 0 ? 0 : Math.max(1, Math.round(rawMinutes(day.chapters))),
    };
  }

  private totals(plan: StoredPlan, timing: Timing) {
    const chapters = plan.days.flatMap((day) => day.chapters);
    const total = timing.rawMinutes(chapters);
    const readingDays = plan.days.filter((day) => day.chapters.length > 0).length;
    return {
      bookTotals: plan.books.map((bookCode) => {
        const own = chapters.filter((item) => item.bookCode === bookCode);
        return {
          bookCode,
          verseCount: own.reduce(
            (sum, item) => sum + (versesInChapter(item.bookCode, item.chapter) ?? 0),
            0,
          ),
          minutes: Math.round(timing.rawMinutes(own)),
        };
      }),
      totalMinutes: Math.round(total),
      averageDailyMinutes: readingDays > 0 ? Math.round(total / readingDays) : 0,
    };
  }

  private publicDay(day: StoredDay, timing: Timing): ReadingDay {
    return { ...day, minutes: timing.dayMinutes(day) };
  }

  async adminPlans(month: string, locale: Locale, versions: number): Promise<AdminMonthlyPlan[]> {
    const plans = await this.fromMonth(month);
    return Promise.all(
      plans.map(async (plan) => {
        const timing = await this.timing(plan, locale);
        return {
          month: plan.month,
          books: plan.books,
          segments: plan.segments,
          days: plan.days.map((day) => this.publicDay(day, timing)),
          ...this.totals(plan, timing),
          estimatedCalls: this.calls(plan, versions),
          summaryStatus: plan.summary?.status ?? 'none',
        };
      }),
    );
  }

  private async userContext(userId: string) {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { locale: true, timeZone: true },
    });
    if (!user) throw notFound();
    return user;
  }

  private async progress(
    userId: string,
    plan: StoredPlan,
    now: Date,
    timeZone: string,
  ): Promise<{ progress: ReadingProgress; read: Set<number>; longestStreak: number }> {
    const readings = await this.db.userMonthlyReading.findMany({
      where: { userId },
      select: { month: true, dayNumber: true, readAt: true },
    });
    const read = new Set(
      readings.filter((row) => row.month === plan.month).map((row) => row.dayNumber),
    );
    const streak = computeStreak(
      readings.map((row) => row.readAt),
      now,
      timeZone,
    );
    const readingDays = plan.days.filter((day) => day.chapters.length > 0);
    return {
      read,
      longestStreak: streak.longest,
      progress: {
        readDays: readingDays.filter((day) => read.has(day.dayNumber)).length,
        readingDays: readingDays.length,
        streak: streak.current,
      },
    };
  }

  /** A day can be read and marked when it is in the cached segment and not in the future. */
  private isOpen(plan: StoredPlan, day: StoredDay, now: Date, today: string): boolean {
    const segment = segmentOn(plan.segments, isoDay(now));
    return (
      day.chapters.length > 0 && segment?.segmentNumber === day.segmentNumber && day.date <= today
    );
  }

  private summaryState(plan: StoredPlan, locale: Locale, today: string, allRead: boolean) {
    const published =
      plan.summary?.status === 'published' &&
      validateSummary(plan.summary.document, plan.books).completeLanguages.includes(locale);
    const opensOn = plan.days.filter((day) => day.chapters.length > 0).at(-1)?.date ?? null;
    return {
      published,
      available: published && (allRead || (opensOn !== null && today >= opensOn)),
      opensOn,
    };
  }

  async forUser(userId: string, now: Date): Promise<MonthlyBookResponse['book']> {
    const plan = await this.plan(monthKey(now));
    if (!plan) return null;
    const user = await this.userContext(userId);
    const today = localDate(now, user.timeZone);
    const [timing, state] = await Promise.all([
      this.timing(plan, user.locale),
      this.progress(userId, plan, now, user.timeZone),
    ]);
    const allRead =
      state.progress.readingDays > 0 && state.progress.readDays === state.progress.readingDays;
    return {
      month: plan.month,
      books: plan.books,
      segments: plan.segments,
      ...this.totals(plan, timing),
      days: plan.days.map((day) => ({
        ...this.publicDay(day, timing),
        open: this.isOpen(plan, day, now, today),
        read: state.read.has(day.dayNumber),
      })),
      currentSegment: segmentOn(plan.segments, isoDay(now))?.segmentNumber ?? null,
      today,
      progress: state.progress,
      summary: this.summaryState(plan, user.locale, today, allRead),
    };
  }

  /** Marks (or unmarks) a reading of the current month and awards the badges it earns. */
  async mark(
    userId: string,
    dayNumber: number,
    read: boolean,
    now: Date,
  ): Promise<MarkReadingResponse> {
    const plan = await this.plan(monthKey(now));
    const day = plan?.days.find((item) => item.dayNumber === dayNumber);
    if (!plan || !day) throw notFound();
    const user = await this.userContext(userId);
    if (!this.isOpen(plan, day, now, localDate(now, user.timeZone))) {
      throw new AppError(409, 'errors.readingNotOpen');
    }

    if (read) {
      await this.db.userMonthlyReading.createMany({
        data: [{ userId, month: plan.month, dayNumber, readAt: now }],
        skipDuplicates: true,
      });
    } else {
      await this.db.userMonthlyReading.deleteMany({
        where: { userId, month: plan.month, dayNumber },
      });
    }

    const state = await this.progress(userId, plan, now, user.timeZone);
    if (!read) return { progress: state.progress, newBadges: [] };

    const earned: { code: BadgeCode; ref: string }[] = [];
    const readingDays = plan.days.filter((item) => item.chapters.length > 0);
    if (readingDays.every((item) => state.read.has(item.dayNumber))) {
      earned.push({ code: 'month_complete', ref: plan.month });
    }
    for (const bookCode of plan.books) {
      const bookDays = readingDays.filter((item) =>
        item.chapters.some((chapter) => chapter.bookCode === bookCode),
      );
      if (bookDays.every((item) => state.read.has(item.dayNumber))) {
        earned.push({ code: 'book_complete', ref: `${plan.month}:${bookCode}` });
      }
    }
    for (const badge of STREAK_BADGES) {
      if (state.longestStreak >= badge.days) earned.push({ code: badge.code, ref: '' });
    }
    return { progress: state.progress, newBadges: await this.award(userId, earned, now) };
  }

  /** Stores the badges the user does not have yet and returns those. */
  private async award(
    userId: string,
    earned: readonly { code: BadgeCode; ref: string }[],
    now: Date,
  ): Promise<Badge[]> {
    if (earned.length === 0) return [];
    const existing = await this.db.userBadge.findMany({
      where: { userId },
      select: { code: true, ref: true },
    });
    const have = new Set(existing.map((badge) => `${badge.code}|${badge.ref}`));
    const fresh = earned.filter((badge) => !have.has(`${badge.code}|${badge.ref}`));
    if (fresh.length === 0) return [];
    await this.db.userBadge.createMany({
      data: fresh.map((badge) => ({ userId, ...badge, earnedAt: now })),
      skipDuplicates: true,
    });
    return fresh.map((badge) => ({ ...badge, earnedAt: now.toISOString() }));
  }

  async badges(userId: string): Promise<Badge[]> {
    const rows = await this.db.userBadge.findMany({
      where: { userId },
      orderBy: { earnedAt: 'desc' },
    });
    return rows.flatMap((row) => {
      const code = badgeCodeSchema.safeParse(row.code);
      return code.success
        ? [{ code: code.data, ref: row.ref, earnedAt: row.earnedAt.toISOString() }]
        : [];
    });
  }

  // -------------------------------------------------------------------------
  // Summary
  // -------------------------------------------------------------------------

  private async requirePlan(month: string): Promise<StoredPlan> {
    const plan = await this.plan(month);
    if (!plan) throw notFound();
    return plan;
  }

  private adminSummary(plan: StoredPlan): AdminSummaryResponse {
    return {
      month: plan.month,
      books: plan.books,
      document: plan.summary?.document ?? { blocks: [] },
      status: plan.summary?.status ?? 'draft',
      exists: plan.summary !== null,
    };
  }

  async summaryForAdmin(month: string): Promise<AdminSummaryResponse> {
    return this.adminSummary(await this.requirePlan(month));
  }

  /** Saves the draft; a published summary is re-checked and stays published only if valid. */
  async saveSummary(
    month: string,
    document: SummaryDocument,
    authorId: string,
  ): Promise<AdminSummaryResponse> {
    const plan = await this.requirePlan(month);
    const validation = validateSummary(document, plan.books);
    const keepPublished = plan.summary?.status === 'published' && validation.canPublish;
    await ensurePassages(this.db, validation.passages);
    const blocks = document as unknown as Prisma.InputJsonValue;
    await this.db.monthlySummary.upsert({
      where: { month },
      create: { month, blocks, authorId, status: 'draft' },
      update: {
        blocks,
        authorId,
        ...(keepPublished ? {} : { status: 'draft', publishedAt: null }),
      },
    });
    return this.summaryForAdmin(month);
  }

  /**
   * Publishes or unpublishes. `budget` returns the calls the month may use
   * besides the series; publishing is refused if the summary would pass it.
   */
  async setSummaryStatus(
    month: string,
    status: 'draft' | 'published',
    now: Date,
    budget: { versions: number; available: number },
  ): Promise<AdminSummaryResponse> {
    const plan = await this.requirePlan(month);
    if (!plan.summary) throw notFound();
    if (status === 'published') {
      const validation = validateSummary(plan.summary.document, plan.books);
      if (!validation.canPublish) throw new AppError(400, 'errors.summaryInvalid');
      const calls = monthlyBookCalls(plan, budget.versions, validation.passages.length);
      if (calls > budget.available) throw new AppError(409, 'errors.bibleBudgetExceeded');
    }
    await this.db.monthlySummary.update({
      where: { month },
      data: { status, publishedAt: status === 'published' ? now : null },
    });
    return this.summaryForAdmin(month);
  }

  async summaryForUser(userId: string, now: Date): Promise<MonthlySummaryResponse> {
    const plan = await this.requirePlan(monthKey(now));
    const user = await this.userContext(userId);
    const today = localDate(now, user.timeZone);
    const state = await this.progress(userId, plan, now, user.timeZone);
    const allRead =
      state.progress.readingDays > 0 && state.progress.readDays === state.progress.readingDays;
    const summary = this.summaryState(plan, user.locale, today, allRead);
    if (!plan.summary || !summary.published) throw notFound();
    if (!summary.available) throw new AppError(409, 'errors.summaryNotOpen');

    const validation = validateSummary(plan.summary.document, plan.books);
    return {
      month: plan.month,
      books: plan.books,
      minutes: validation.minutes[user.locale],
      blocks: plan.summary.document.blocks.flatMap((block, index) => {
        const type = SUMMARY_BLOCK_TYPES.find((item) => item === block.type);
        return type
          ? [
              {
                id: `${plan.month}-${index + 1}`,
                type,
                content: block.content[user.locale],
                passages: block.passages,
              },
            ]
          : [];
      }),
    };
  }
}
