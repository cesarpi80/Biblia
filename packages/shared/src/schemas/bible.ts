import { z } from 'zod';
import { passageRefSchema } from '../bible/reference';
import { localeSchema } from '../enums';

/** RVR1909 stands in for RVR1960 until the API.Bible account has it (see apps/api versions.ts). */
export const BIBLE_VERSION_CODES = ['RVR1960', 'RVR1909', 'KJV'] as const;
export const bibleVersionCodeSchema = z.enum(BIBLE_VERSION_CODES);
export type BibleVersionCode = z.infer<typeof bibleVersionCodeSchema>;

export const MAX_PASSAGES_PER_READ = 50;

/**
 * `?refs=MAT.6.25-MAT.6.34,PSA.23.1-PSA.23.6&language=es`. The server answers
 * in the version that serves that language; each item names it.
 */
export const passageReadQuerySchema = z.object({
  refs: z
    .string()
    .transform((value) =>
      value
        .split(',')
        .map((ref) => ref.trim())
        .filter(Boolean),
    )
    .pipe(z.array(passageRefSchema).min(1).max(MAX_PASSAGES_PER_READ)),
  language: localeSchema,
});

export const passageReadItemSchema = z.discriminatedUnion('available', [
  z.object({
    reference: z.string(),
    version: bibleVersionCodeSchema,
    available: z.literal(true),
    /** Pass back in POST /bible/views when the passage is shown. */
    cacheId: z.uuid(),
    content: z.unknown(),
    copyright: z.string().nullable(),
    /** When the server got it from API.Bible; copies on a device expire 30 days later. */
    fetchedAt: z.iso.datetime(),
  }),
  z.object({
    reference: z.string(),
    /** Null when no version serves the language yet. */
    version: bibleVersionCodeSchema.nullable(),
    /** Not cached or older than 30 days: show only the reference. */
    available: z.literal(false),
  }),
]);
export type PassageReadItem = z.infer<typeof passageReadItemSchema>;

export const passageReadResponseSchema = z.object({
  items: z.array(passageReadItemSchema),
});
export type PassageReadResponse = z.infer<typeof passageReadResponseSchema>;

/** Reported by the app or panel each time scripture is shown (FUMS). */
export const passageViewsInputSchema = z.object({
  cacheIds: z.array(z.uuid()).min(1).max(MAX_PASSAGES_PER_READ),
  /** Random id generated once per device install. */
  deviceId: z.uuid(),
  /** Random id regenerated at the start of every app/panel session. */
  sessionId: z.uuid(),
});
export type PassageViewsInput = z.infer<typeof passageViewsInputSchema>;

export const passageViewsResponseSchema = z.object({ queued: z.number().int().nonnegative() });

export const BIBLE_SYNC_STATUSES = [
  'running',
  'completed',
  'completed_with_errors',
  'skipped_budget',
  'skipped_not_configured',
  'failed',
] as const;

export const bibleUsageResponseSchema = z.object({
  month: z.string(),
  used: z.number().int(),
  hardLimit: z.number().int(),
  planLimit: z.number().int(),
  /** Calls expected by month end if every due refresh happens. */
  projectedMonthTotal: z.number().int(),
  /** Passage × version pairs that the sync keeps cached. */
  requiredPairs: z.number().int(),
  /** Worst-case calls in one month (two refreshes per pair in 31-day months). */
  worstCaseMonthlyCalls: z.number().int(),
  /** Part of the worst case that belongs to the book of the month. */
  monthlyBookWorstCase: z.number().int(),
  /** How many more 5-day series (5 passages a day, all versions) fit in the worst case. */
  additionalSeriesCapacity: z.number().int(),
  versions: z.array(
    z.object({
      code: bibleVersionCodeSchema,
      configured: z.boolean(),
      copyrightText: z.string().nullable(),
      cachedPassages: z.number().int(),
      maxConsecutiveBlock: z.number().int(),
    }),
  ),
  stalePassages: z.number().int(),
  fums: z.object({
    pending: z.number().int(),
    failed: z.number().int(),
    sentLast24h: z.number().int(),
  }),
  recentRuns: z.array(
    z.object({
      id: z.uuid(),
      kind: z.enum(['scheduled', 'publish', 'manual']),
      status: z.enum(BIBLE_SYNC_STATUSES),
      plannedCalls: z.number().int(),
      madeCalls: z.number().int(),
      details: z.unknown(),
      startedAt: z.iso.datetime(),
      finishedAt: z.iso.datetime().nullable(),
    }),
  ),
});
export type BibleUsageResponse = z.infer<typeof bibleUsageResponseSchema>;
