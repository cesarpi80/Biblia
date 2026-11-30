import { z } from 'zod';
import { BOOK_CODES, type BookCode } from '../bible/books';
import {
  ESTIMATED_WORDS_PER_VERSE,
  MAX_BOOKS_PER_MONTH,
  READING_WORDS_PER_MINUTE,
} from '../bible/monthly-plan';
import { parsePassageRef, singleChapterVerseCount } from '../bible/reference';
import { type Locale, LOCALES } from '../enums';
import {
  BLOCK_PASSAGE_COUNT,
  blockContentValid,
  type BlockType,
  editorBlockSchema,
  type EditorBlock,
  SERIES_RULES,
} from './studies';

export const bookCodeSchema = z.enum(BOOK_CODES);

/** Calendar month, YYYY-MM. */
export const monthKeySchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'validation.monthInvalid');

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const monthlySegmentSchema = z.object({
  segmentNumber: z.number().int().positive(),
  verseCount: z.number().int().positive(),
  activeFrom: isoDay,
  /** Exclusive. */
  activeTo: isoDay,
});
export type MonthlySegment = z.infer<typeof monthlySegmentSchema>;

export const readingChapterSchema = z.object({
  bookCode: bookCodeSchema,
  chapter: z.number().int().positive(),
  /** API.Bible id of the whole chapter, e.g. JHN.3.1-JHN.3.36. */
  reference: z.string(),
});
export type ReadingChapter = z.infer<typeof readingChapterSchema>;

export const readingDaySchema = z.object({
  dayNumber: z.number().int().positive(),
  date: isoDay,
  segmentNumber: z.number().int().positive(),
  /** Whole chapters; empty on catch-up days. */
  chapters: z.array(readingChapterSchema),
  verseCount: z.number().int().nonnegative(),
  /** Reading time at 180 words per minute, rounded; 0 on catch-up days. */
  minutes: z.number().int().nonnegative(),
});
export type ReadingDay = z.infer<typeof readingDaySchema>;

export const bookTotalSchema = z.object({
  bookCode: bookCodeSchema,
  verseCount: z.number().int().positive(),
  minutes: z.number().int().nonnegative(),
});

const monthlyPlanBase = z.object({
  month: monthKeySchema,
  books: z.array(bookCodeSchema),
  segments: z.array(monthlySegmentSchema),
  bookTotals: z.array(bookTotalSchema),
  totalMinutes: z.number().int().nonnegative(),
  /** Over the days that have a reading. */
  averageDailyMinutes: z.number().int().nonnegative(),
});

export const BADGE_CODES = ['month_complete', 'book_complete', 'streak_7', 'streak_30'] as const;
export const badgeCodeSchema = z.enum(BADGE_CODES);
export type BadgeCode = z.infer<typeof badgeCodeSchema>;
/** Consecutive days that earn a streak badge. */
export const STREAK_BADGES = [
  { code: 'streak_7', days: 7 },
  { code: 'streak_30', days: 30 },
] as const satisfies readonly { code: BadgeCode; days: number }[];

export const badgeSchema = z.object({
  code: badgeCodeSchema,
  /** The month, "YYYY-MM:BOOK" for a book, or "" for streaks. */
  ref: z.string(),
  earnedAt: z.iso.datetime(),
});
export type Badge = z.infer<typeof badgeSchema>;
export const badgesResponseSchema = z.object({ badges: z.array(badgeSchema) });
export type BadgesResponse = z.infer<typeof badgesResponseSchema>;

export const readingProgressSchema = z.object({
  readDays: z.number().int().nonnegative(),
  /** Days that have a reading. */
  readingDays: z.number().int().nonnegative(),
  /** Consecutive local days with a reading marked, up to today or yesterday. */
  streak: z.number().int().nonnegative(),
});
export type ReadingProgress = z.infer<typeof readingProgressSchema>;

/** GET /bible/monthly-book: the current month's reading plan, if one was chosen. */
export const monthlyBookResponseSchema = z.object({
  book: monthlyPlanBase
    .extend({
      days: z.array(
        readingDaySchema.extend({
          /** In the cached segment and not in the future: it can be read and marked. */
          open: z.boolean(),
          read: z.boolean(),
        }),
      ),
      /** Segment in force today; only its chapters can be opened. */
      currentSegment: z.number().int().positive().nullable(),
      /** The user's local date. */
      today: isoDay,
      progress: readingProgressSchema,
      summary: z.object({
        /** Published in the user's language. */
        published: z.boolean(),
        /** Can be opened now. */
        available: z.boolean(),
        /** Date of the last reading; it opens then, or earlier once every reading is done. */
        opensOn: isoDay.nullable(),
      }),
    })
    .nullable(),
});
export type MonthlyBookResponse = z.infer<typeof monthlyBookResponseSchema>;
export type MonthlyReadingDay = NonNullable<MonthlyBookResponse['book']>['days'][number];

/** POST|DELETE /bible/monthly-book/days/:dayNumber/read */
export const markReadingResponseSchema = z.object({
  progress: readingProgressSchema,
  /** Badges earned by this mark. */
  newBadges: z.array(badgeSchema),
});
export type MarkReadingResponse = z.infer<typeof markReadingResponseSchema>;

export const monthlyPlanInputSchema = z.object({
  books: z
    .array(bookCodeSchema)
    .min(1, 'validation.required')
    .max(MAX_BOOKS_PER_MONTH, 'validation.tooLong')
    .refine((books) => new Set(books).size === books.length, 'validation.repeatedBook'),
});
export type MonthlyPlanInput = z.infer<typeof monthlyPlanInputSchema>;

export const adminMonthlyPlanSchema = monthlyPlanBase.extend({
  days: z.array(readingDaySchema),
  estimatedCalls: z.number().int(),
  summaryStatus: z.enum(['none', 'draft', 'published']),
});
export type AdminMonthlyPlan = z.infer<typeof adminMonthlyPlanSchema>;

export const adminMonthlyBooksResponseSchema = z.object({
  /** From the current month on. */
  items: z.array(adminMonthlyPlanSchema),
  currentMonth: monthKeySchema,
  hardLimit: z.number().int(),
  /** Worst-case monthly calls of published series, without the book of the month. */
  seriesWorstCase: z.number().int(),
});
export type AdminMonthlyBooksResponse = z.infer<typeof adminMonthlyBooksResponseSchema>;

// ---------------------------------------------------------------------------
// End-of-month summary (decided 2026-11-30): about 5 minutes of reading,
// written by the central team with the study editor's blocks.
// ---------------------------------------------------------------------------

export const SUMMARY_BLOCK_TYPES = [
  'insight',
  'reveal',
  'passage',
  'memory',
  'action',
  'prayer',
] as const satisfies readonly BlockType[];
export const SUMMARY_RULES = {
  maxBlocks: 20,
  maxPassages: 5,
  minMinutes: 3,
  targetMinutes: 5,
  maxMinutes: 7,
} as const;

export const summaryDocumentSchema = z.object({
  blocks: z.array(editorBlockSchema).max(SUMMARY_RULES.maxBlocks),
});
export type SummaryDocument = z.infer<typeof summaryDocumentSchema>;

export const SUMMARY_ISSUE_CODES = [
  'summaryEmpty',
  'summaryBlockType',
  'summaryPassagesCount',
  'blockPassagesCount',
  'passageInvalid',
  'passageCrossChapter',
  'passageTooLong',
  'passageOutsideBooks',
  'noCompleteLanguage',
  'languageIncomplete',
  'summaryLength',
] as const;

export const summaryIssueSchema = z.object({
  code: z.enum(SUMMARY_ISSUE_CODES),
  severity: z.enum(['error', 'warning']),
  /** 1-based block position. */
  block: z.number().int().optional(),
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});
export type SummaryIssue = z.infer<typeof summaryIssueSchema>;

export interface SummaryValidation {
  issues: SummaryIssue[];
  completeLanguages: Locale[];
  /** Distinct passage references. */
  passages: string[];
  /** Estimated reading minutes per language: text plus passages. */
  minutes: Record<Locale, number>;
  canPublish: boolean;
}

function wordsIn(value: unknown): number {
  if (typeof value === 'string') return value.trim() ? value.trim().split(/\s+/).length : 0;
  if (Array.isArray(value)) return value.reduce((sum: number, item) => sum + wordsIn(item), 0);
  if (value && typeof value === 'object') {
    return Object.values(value).reduce((sum: number, item) => sum + wordsIn(item), 0);
  }
  return 0;
}

export function validateSummary(
  doc: SummaryDocument,
  books: readonly BookCode[],
): SummaryValidation {
  const issues: SummaryIssue[] = [];
  const passages = new Set<string>();
  let passageVerses = 0;
  const error = (issue: Omit<SummaryIssue, 'severity'>) =>
    issues.push({ ...issue, severity: 'error' });

  if (doc.blocks.length === 0) error({ code: 'summaryEmpty' });

  doc.blocks.forEach((block, index) => {
    const position = { block: index + 1 };
    if (!(SUMMARY_BLOCK_TYPES as readonly BlockType[]).includes(block.type)) {
      error({ code: 'summaryBlockType', ...position });
    }
    const expected = BLOCK_PASSAGE_COUNT[block.type];
    if (block.passages.length !== expected) {
      error({ code: 'blockPassagesCount', ...position, params: { expected } });
    }
    for (const reference of block.passages) {
      const span = parsePassageRef(reference);
      if (!span) {
        error({ code: 'passageInvalid', ...position, params: { reference } });
        continue;
      }
      const verses = singleChapterVerseCount(span);
      if (verses === null) {
        error({ code: 'passageCrossChapter', ...position, params: { reference } });
      } else if (verses > SERIES_RULES.maxVerses) {
        error({ code: 'passageTooLong', ...position, params: { reference, verses } });
      }
      if (!books.includes(span.bookCode)) {
        error({ code: 'passageOutsideBooks', ...position, params: { reference } });
      }
      if (!passages.has(reference)) passageVerses += verses ?? 0;
      passages.add(reference);
    }
  });

  if (passages.size > SUMMARY_RULES.maxPassages) {
    error({ code: 'summaryPassagesCount', params: { count: passages.size } });
  }

  const complete = (locale: Locale) =>
    doc.blocks.length > 0 &&
    doc.blocks.every((block: EditorBlock) => blockContentValid(block.type, block.content[locale]));
  const completeLanguages = LOCALES.filter(complete);
  if (completeLanguages.length === 0) {
    error({ code: 'noCompleteLanguage' });
  } else {
    for (const locale of LOCALES) {
      if (!completeLanguages.includes(locale)) {
        issues.push({
          code: 'languageIncomplete',
          severity: 'warning',
          params: { language: locale },
        });
      }
    }
  }

  const minutes = Object.fromEntries(
    LOCALES.map((locale) => {
      const words =
        doc.blocks.reduce((sum, block) => sum + wordsIn(block.content[locale]), 0) +
        passageVerses * ESTIMATED_WORDS_PER_VERSE;
      return [locale, Math.round(words / READING_WORDS_PER_MINUTE)];
    }),
  ) as Record<Locale, number>;
  for (const locale of completeLanguages) {
    const value = minutes[locale];
    if (value < SUMMARY_RULES.minMinutes || value > SUMMARY_RULES.maxMinutes) {
      issues.push({
        code: 'summaryLength',
        severity: 'warning',
        params: { language: locale, minutes: value },
      });
    }
  }

  return {
    issues,
    completeLanguages,
    passages: [...passages],
    minutes,
    canPublish: !issues.some((issue) => issue.severity === 'error'),
  };
}

/** GET|PUT /admin/monthly-books/:month/summary */
export const adminSummaryResponseSchema = z.object({
  month: monthKeySchema,
  books: z.array(bookCodeSchema),
  document: summaryDocumentSchema,
  status: z.enum(['draft', 'published']),
  /** False until the first save. */
  exists: z.boolean(),
});
export type AdminSummaryResponse = z.infer<typeof adminSummaryResponseSchema>;

/** GET /bible/monthly-book/summary: the summary in the user's language. */
export const monthlySummaryResponseSchema = z.object({
  month: monthKeySchema,
  books: z.array(bookCodeSchema),
  minutes: z.number().int().nonnegative(),
  blocks: z.array(
    z.object({
      id: z.string(),
      type: z.enum(SUMMARY_BLOCK_TYPES),
      content: z.unknown(),
      passages: z.array(z.string()),
    }),
  ),
});
export type MonthlySummaryResponse = z.infer<typeof monthlySummaryResponseSchema>;
