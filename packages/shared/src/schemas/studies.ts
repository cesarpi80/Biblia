import { z } from 'zod';
import { type Locale, LOCALES, trackSchema } from '../enums';
import { parsePassageRef, singleChapterVerseCount } from '../bible/reference';
import { type Testament, testamentOf } from '../bible/books';

// ---------------------------------------------------------------------------
// Block content (CLAUDE.md section 7). Each block stores one content object per
// language; scripture is never stored here, only passage references.
// ---------------------------------------------------------------------------

export const BLOCK_TYPES = [
  'hook',
  'passage',
  'insight',
  'reveal',
  'choice',
  'journal',
  'compare',
  'action',
  'prayer',
  'memory',
  'connect',
] as const;
export const blockTypeSchema = z.enum(BLOCK_TYPES);
export type BlockType = z.infer<typeof blockTypeSchema>;

const text = (max: number) =>
  z.string().trim().min(1, 'validation.required').max(max, 'validation.tooLong');
const optionalText = (max: number) => z.string().trim().max(max, 'validation.tooLong').optional();

export const blockContentSchemas = {
  /** 2 to 4 sentences about a real-life situation. */
  hook: z.object({ text: text(600) }),
  /** Card with the scripture text; `intro` is an optional lead-in line. */
  passage: z.object({ intro: optionalText(300) }),
  insight: z.object({ title: text(120), body: text(1200) }),
  /** Question with a hidden answer revealed on tap. */
  reveal: z.object({ question: text(300), answer: text(1200) }),
  /** Reflection question with no right answer. */
  choice: z.object({ question: text(300), options: z.array(text(160)).min(2).max(5) }),
  /** Open question with a private text field. */
  journal: z.object({ prompt: text(300) }),
  /** Old and New Testament passages side by side with a connecting question. */
  compare: z.object({ question: text(300) }),
  /** "One step for today". */
  action: z.object({ text: text(400) }),
  /** Suggested prayer (growing track only). */
  prayer: z.object({ text: text(1200) }),
  /** Verse to memorise, with a practice mode that hides words. */
  memory: z.object({ intro: optionalText(300) }),
  /** "Would you like to talk to someone?" (exploring track only). */
  connect: z.object({ text: text(400) }),
} as const satisfies Record<BlockType, z.ZodType>;

export type BlockContent<T extends BlockType> = z.infer<(typeof blockContentSchemas)[T]>;

/** How many passage references each block type carries. */
export const BLOCK_PASSAGE_COUNT: Record<BlockType, number> = {
  hook: 0,
  passage: 1,
  insight: 0,
  reveal: 0,
  choice: 0,
  journal: 0,
  compare: 2,
  action: 0,
  prayer: 0,
  memory: 1,
  connect: 0,
};

/** Blocks that collect a private answer from the user. */
export const choiceAnswerSchema = z.object({ optionIndex: z.number().int().min(0).max(4) });
export const journalAnswerSchema = z.object({ text: z.string().max(5000) });
export const blockAnswerSchema = z.union([choiceAnswerSchema, journalAnswerSchema]);
export type BlockAnswer = z.infer<typeof blockAnswerSchema>;

// ---------------------------------------------------------------------------
// Content rules
// ---------------------------------------------------------------------------

export const SERIES_RULES = {
  minDays: 5,
  maxDays: 7,
  minMinutes: 8,
  maxMinutes: 12,
  minPassagesPerDay: 4,
  maxPassagesPerDay: 6,
  recommendedMaxVerses: 12,
  maxVerses: 20,
  maxBlocksPerDay: 20,
} as const;

/** Church series a church may publish per calendar month (decided 2026-11-27). */
export const CHURCH_SERIES_PER_MONTH = 4;

// ---------------------------------------------------------------------------
// Series document: what the editor loads and saves. Drafts may be incomplete;
// validateSeries() decides whether it can be published.
// ---------------------------------------------------------------------------

const localizedText = (max: number) =>
  z.object({
    es: z.string().trim().max(max, 'validation.tooLong'),
    en: z.string().trim().max(max, 'validation.tooLong'),
  });

export const editorBlockSchema = z.object({
  type: blockTypeSchema,
  /** Raw per-language content; checked against blockContentSchemas on validation. */
  content: z.object({ es: z.unknown().nullable(), en: z.unknown().nullable() }),
  passages: z.array(z.string().trim().max(40)).max(2),
});
export type EditorBlock = z.infer<typeof editorBlockSchema>;

export const editorDaySchema = z.object({
  title: localizedText(120),
  minutes: z.number().int().min(1).max(60),
  blocks: z.array(editorBlockSchema).max(SERIES_RULES.maxBlocksPerDay),
});
export type EditorDay = z.infer<typeof editorDaySchema>;

export const seriesDocumentSchema = z.object({
  topicId: z.uuid(),
  track: trackSchema,
  title: localizedText(120),
  summary: localizedText(600),
  days: z.array(editorDaySchema).min(1).max(SERIES_RULES.maxDays),
});
export type SeriesDocument = z.infer<typeof seriesDocumentSchema>;

// ---------------------------------------------------------------------------
// Validator, shared by the editor (live feedback) and the API (on publish).
// ---------------------------------------------------------------------------

export const SERIES_ISSUE_CODES = [
  'daysCount',
  'dayMinutes',
  'dayPassagesCount',
  'dayNeedsOldTestament',
  'dayNeedsNewTestament',
  'passageInvalid',
  'passageCrossChapter',
  'passageTooLong',
  'passageLong',
  'blockPassagesCount',
  'compareNeedsOtAndNt',
  'prayerOnlyGrowing',
  'connectOnlyExploring',
  'exploringLastDayNeedsConnect',
  'noCompleteLanguage',
  'languageIncomplete',
  'dayEmpty',
  'dayOrderStart',
  'dayOrderEnd',
] as const;
export type SeriesIssueCode = (typeof SERIES_ISSUE_CODES)[number];

export interface SeriesIssue {
  code: SeriesIssueCode;
  severity: 'error' | 'warning';
  /** 1-based day number. */
  day?: number;
  /** 1-based block position inside the day. */
  block?: number;
  params?: Record<string, string | number>;
}

export const seriesIssueSchema = z.object({
  code: z.enum(SERIES_ISSUE_CODES),
  severity: z.enum(['error', 'warning']),
  day: z.number().int().optional(),
  block: z.number().int().optional(),
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});

export interface SeriesValidation {
  issues: SeriesIssue[];
  /** Languages in which every text of the series is present and valid. */
  completeLanguages: Locale[];
  /** Distinct passage references used by the series. */
  passages: string[];
  canPublish: boolean;
}

const CLOSING_BLOCKS: readonly BlockType[] = ['prayer', 'memory', 'connect'];

export function blockContentValid(type: BlockType, content: unknown): boolean {
  return (
    content !== null &&
    content !== undefined &&
    blockContentSchemas[type].safeParse(content).success
  );
}

function languageComplete(doc: SeriesDocument, locale: Locale): boolean {
  if (!doc.title[locale] || !doc.summary[locale]) return false;
  return doc.days.every(
    (day) =>
      Boolean(day.title[locale]) &&
      day.blocks.every((block) => blockContentValid(block.type, block.content[locale])),
  );
}

export function validateSeries(doc: SeriesDocument): SeriesValidation {
  const issues: SeriesIssue[] = [];
  const allPassages = new Set<string>();
  const error = (issue: Omit<SeriesIssue, 'severity'>) =>
    issues.push({ ...issue, severity: 'error' });
  const warning = (issue: Omit<SeriesIssue, 'severity'>) =>
    issues.push({ ...issue, severity: 'warning' });

  if (doc.days.length < SERIES_RULES.minDays || doc.days.length > SERIES_RULES.maxDays) {
    error({ code: 'daysCount', params: { count: doc.days.length } });
  }

  doc.days.forEach((day, dayIndex) => {
    const dayNumber = dayIndex + 1;
    const isLastDay = dayIndex === doc.days.length - 1;

    if (day.minutes < SERIES_RULES.minMinutes || day.minutes > SERIES_RULES.maxMinutes) {
      error({ code: 'dayMinutes', day: dayNumber, params: { minutes: day.minutes } });
    }
    if (day.blocks.length === 0) {
      error({ code: 'dayEmpty', day: dayNumber });
      return;
    }

    const dayPassages = new Set<string>();
    const testaments = new Set<Testament>();

    day.blocks.forEach((block, blockIndex) => {
      const position = { day: dayNumber, block: blockIndex + 1 };
      const expected = BLOCK_PASSAGE_COUNT[block.type];
      if (block.passages.length !== expected) {
        error({ code: 'blockPassagesCount', ...position, params: { expected } });
      }

      const blockTestaments: Testament[] = [];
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
        } else if (verses > SERIES_RULES.recommendedMaxVerses) {
          warning({ code: 'passageLong', ...position, params: { reference, verses } });
        }
        const testament = testamentOf(span.bookCode);
        blockTestaments.push(testament);
        testaments.add(testament);
        dayPassages.add(reference);
        allPassages.add(reference);
      }

      if (
        block.type === 'compare' &&
        block.passages.length === 2 &&
        (blockTestaments[0] !== 'OT' || blockTestaments[1] !== 'NT')
      ) {
        error({ code: 'compareNeedsOtAndNt', ...position });
      }
      if (block.type === 'prayer' && doc.track !== 'growing') {
        error({ code: 'prayerOnlyGrowing', ...position });
      }
      if (block.type === 'connect' && doc.track !== 'exploring') {
        error({ code: 'connectOnlyExploring', ...position });
      }
    });

    const count = dayPassages.size;
    if (count < SERIES_RULES.minPassagesPerDay || count > SERIES_RULES.maxPassagesPerDay) {
      error({ code: 'dayPassagesCount', day: dayNumber, params: { count } });
    }
    if (!testaments.has('OT')) error({ code: 'dayNeedsOldTestament', day: dayNumber });
    if (!testaments.has('NT')) error({ code: 'dayNeedsNewTestament', day: dayNumber });

    if (doc.track === 'exploring' && isLastDay && !day.blocks.some((b) => b.type === 'connect')) {
      error({ code: 'exploringLastDayNeedsConnect', day: dayNumber });
    }
    if (day.blocks[0]?.type !== 'hook') warning({ code: 'dayOrderStart', day: dayNumber });
    const last = day.blocks[day.blocks.length - 1];
    if (!last || !CLOSING_BLOCKS.includes(last.type)) {
      warning({ code: 'dayOrderEnd', day: dayNumber });
    }
  });

  const completeLanguages = LOCALES.filter((locale) => languageComplete(doc, locale));
  if (completeLanguages.length === 0) {
    error({ code: 'noCompleteLanguage' });
  } else {
    for (const locale of LOCALES) {
      if (!completeLanguages.includes(locale)) {
        warning({ code: 'languageIncomplete', params: { language: locale } });
      }
    }
  }

  return {
    issues,
    completeLanguages,
    passages: [...allPassages],
    canPublish: !issues.some((issue) => issue.severity === 'error'),
  };
}
