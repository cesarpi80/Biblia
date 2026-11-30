import { z } from 'zod';
import { BOOK_CODES } from '../bible/books';

export const bookCodeSchema = z.enum(BOOK_CODES);

/** Calendar month, YYYY-MM. */
export const monthKeySchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'validation.monthInvalid');

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const monthlySegmentSchema = z.object({
  segmentNumber: z.number().int().positive(),
  fromChapter: z.number().int().positive(),
  toChapter: z.number().int().positive(),
  verseCount: z.number().int().positive(),
  activeFrom: isoDay,
  /** Exclusive. */
  activeTo: isoDay,
});
export type MonthlySegment = z.infer<typeof monthlySegmentSchema>;

export const monthlyBookSchema = z.object({
  month: monthKeySchema,
  bookCode: bookCodeSchema,
  segments: z.array(monthlySegmentSchema),
  days: z.array(z.object({ date: isoDay, chapters: z.array(z.number().int().positive()) })),
});
export type MonthlyBook = z.infer<typeof monthlyBookSchema>;

/** GET /bible/monthly-book: the book of the current month, if one was chosen. */
export const monthlyBookResponseSchema = z.object({
  book: monthlyBookSchema
    .extend({
      /** Segment in force today; only its chapters can be opened. */
      currentSegment: z.number().int().positive().nullable(),
      /** API.Bible ids of the chapters of the current segment, in order. */
      openChapters: z.array(z.object({ chapter: z.number().int(), reference: z.string() })),
    })
    .nullable(),
});
export type MonthlyBookResponse = z.infer<typeof monthlyBookResponseSchema>;

export const monthlyBookInputSchema = z.object({ bookCode: bookCodeSchema });
export type MonthlyBookInput = z.infer<typeof monthlyBookInputSchema>;

export const adminMonthlyBooksResponseSchema = z.object({
  /** From the current month on. */
  items: z.array(monthlyBookSchema.extend({ estimatedCalls: z.number().int() })),
  currentMonth: monthKeySchema,
  hardLimit: z.number().int(),
  /** Worst-case monthly calls of published series, without the book of the month. */
  seriesWorstCase: z.number().int(),
});
export type AdminMonthlyBooksResponse = z.infer<typeof adminMonthlyBooksResponseSchema>;
