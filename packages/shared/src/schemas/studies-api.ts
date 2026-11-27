import { z } from 'zod';
import { localeSchema, trackSchema } from '../enums';
import { passageRefSchema } from '../bible/reference';
import {
  blockAnswerSchema,
  blockTypeSchema,
  editorBlockSchema,
  editorDaySchema,
  seriesDocumentSchema,
  seriesIssueSchema,
} from './studies';

export const seriesScopeSchema = z.enum(['global', 'church']);
export const seriesStatusSchema = z.enum(['draft', 'published']);

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export const REMINDER_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const updateMeInputSchema = z
  .object({
    locale: localeSchema,
    track: trackSchema,
    /** Local "HH:MM", or null to turn reminders off. */
    reminderTime: z.string().regex(REMINDER_TIME_PATTERN, 'validation.timeInvalid').nullable(),
    /** IANA zone from the device, e.g. America/Mexico_City. */
    timeZone: z.string().min(1).max(64),
  })
  .partial();
export type UpdateMeInput = z.infer<typeof updateMeInputSchema>;

// ---------------------------------------------------------------------------
// Studies for users
// ---------------------------------------------------------------------------

export const topicSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  icon: z.string(),
  isSensitive: z.boolean(),
  /** Published series the user can see in this topic, for their track. */
  seriesCount: z.number().int(),
});
export type Topic = z.infer<typeof topicSchema>;

export const topicsResponseSchema = z.object({ topics: z.array(topicSchema) });

export const streakSchema = z.object({
  current: z.number().int(),
  longest: z.number().int(),
});
export type Streak = z.infer<typeof streakSchema>;

export const seriesProgressSchema = z.object({
  /** Next day to do (1-based). */
  currentDay: z.number().int(),
  completedDays: z.array(z.number().int()),
  startedAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
  /** False when the user already finished a day today: the next one opens tomorrow (they may advance). */
  nextDayUnlocked: z.boolean(),
});
export type SeriesProgress = z.infer<typeof seriesProgressSchema>;

export const seriesSummarySchema = z.object({
  id: z.uuid(),
  topicId: z.uuid(),
  topicSlug: z.string(),
  topicName: z.string(),
  track: trackSchema,
  scope: seriesScopeSchema,
  /** Language the texts below are in. */
  language: localeSchema,
  title: z.string(),
  summary: z.string(),
  daysCount: z.number().int(),
  progress: seriesProgressSchema.nullable(),
});
export type SeriesSummary = z.infer<typeof seriesSummarySchema>;

export const seriesListResponseSchema = z.object({ series: z.array(seriesSummarySchema) });

export const studyBlockSchema = z.object({
  id: z.uuid(),
  type: blockTypeSchema,
  /** Content in the series language, shaped by blockContentSchemas[type]. */
  content: z.unknown(),
  passages: z.array(z.string()),
  /** The user's own saved answer (choice / journal), decrypted for them only. */
  answer: blockAnswerSchema.nullable(),
});
export type StudyBlock = z.infer<typeof studyBlockSchema>;

export const studyDaySchema = z.object({
  id: z.uuid(),
  dayNumber: z.number().int(),
  title: z.string(),
  minutes: z.number().int(),
  completed: z.boolean(),
  blocks: z.array(studyBlockSchema),
});
export type StudyDay = z.infer<typeof studyDaySchema>;

export const seriesDetailSchema = seriesSummarySchema.extend({
  days: z.array(studyDaySchema),
});
export type SeriesDetail = z.infer<typeof seriesDetailSchema>;

export const seriesDetailResponseSchema = z.object({ series: seriesDetailSchema });

export const completeDayResponseSchema = z.object({
  progress: seriesProgressSchema,
  streak: streakSchema,
  seriesCompleted: z.boolean(),
  /** Offered when the series is completed: same topic first, then a nearby topic. */
  nextSuggestion: seriesSummarySchema.nullable(),
});
export type CompleteDayResponse = z.infer<typeof completeDayResponseSchema>;

export const saveAnswerInputSchema = z.object({ answer: blockAnswerSchema });

export const myStudiesResponseSchema = z.object({
  inProgress: z.array(seriesSummarySchema),
  completed: z.array(seriesSummarySchema),
  streak: streakSchema,
  /** The pending day of the most recently active series, for the Today screen. */
  today: z
    .object({
      series: seriesSummarySchema,
      dayNumber: z.number().int(),
      dayTitle: z.string(),
      minutes: z.number().int(),
    })
    .nullable(),
});
export type MyStudiesResponse = z.infer<typeof myStudiesResponseSchema>;

// ---------------------------------------------------------------------------
// Series editor (pastors and super admins)
// ---------------------------------------------------------------------------

/** Passage references must parse before a draft can be saved. */
export const editorSaveDocumentSchema = seriesDocumentSchema.extend({
  days: z
    .array(
      editorDaySchema.extend({
        blocks: z.array(editorBlockSchema.extend({ passages: z.array(passageRefSchema).max(2) })),
      }),
    )
    .min(1)
    .max(7),
});

export const createSeriesInputSchema = z.object({
  topicId: z.uuid(),
  track: trackSchema,
});

export const editorTopicSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  nameEs: z.string(),
  nameEn: z.string(),
  icon: z.string(),
  sortOrder: z.number().int(),
  isSensitive: z.boolean(),
});
export type EditorTopic = z.infer<typeof editorTopicSchema>;

export const editorTopicsResponseSchema = z.object({ topics: z.array(editorTopicSchema) });

export const topicInputSchema = z.object({
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'validation.slugInvalid')
    .max(60),
  nameEs: z.string().trim().min(1, 'validation.required').max(80),
  nameEn: z.string().trim().min(1, 'validation.required').max(80),
  icon: z.string().trim().min(1).max(40),
  sortOrder: z.number().int().min(0).max(9999),
  isSensitive: z.boolean(),
});

export const editorSeriesListItemSchema = z.object({
  id: z.uuid(),
  topicId: z.uuid(),
  track: trackSchema,
  scope: seriesScopeSchema,
  status: seriesStatusSchema,
  title: z.object({ es: z.string(), en: z.string() }),
  daysCount: z.number().int(),
  updatedAt: z.iso.datetime(),
  publishedAt: z.iso.datetime().nullable(),
});
export type EditorSeriesListItem = z.infer<typeof editorSeriesListItemSchema>;

export const editorSeriesListResponseSchema = z.object({
  series: z.array(editorSeriesListItemSchema),
});

/** API.Bible cost of publishing, shown next to the validator. */
export const publishEstimateSchema = z.object({
  /** Passages of this series not yet used by any published series. */
  newPassages: z.number().int(),
  /** Calls to fetch them now (one per passage and Bible version). */
  callsNow: z.number().int(),
  /** Worst-case calls per month after publishing (two refreshes per pair). */
  worstCaseMonthlyCallsAfter: z.number().int(),
  hardLimit: z.number().int(),
  withinBudget: z.boolean(),
  /** Church series only: series this church published this month, and the limit. */
  churchPublishedThisMonth: z.number().int().nullable(),
  churchMonthlyLimit: z.number().int().nullable(),
});
export type PublishEstimate = z.infer<typeof publishEstimateSchema>;

export const editorValidationSchema = z.object({
  issues: z.array(seriesIssueSchema),
  completeLanguages: z.array(localeSchema),
  canPublish: z.boolean(),
});

export const editorSeriesResponseSchema = z.object({
  id: z.uuid(),
  status: seriesStatusSchema,
  scope: seriesScopeSchema,
  document: seriesDocumentSchema,
  validation: editorValidationSchema,
  estimate: publishEstimateSchema,
});
export type EditorSeriesResponse = z.infer<typeof editorSeriesResponseSchema>;
