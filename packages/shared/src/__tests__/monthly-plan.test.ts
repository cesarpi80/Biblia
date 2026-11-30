import { describe, expect, it } from 'vitest';
import { BOOK_CODES, type BookCode } from '../bible/books';
import {
  daysInMonth,
  estimatedMinutes,
  MAX_AVERAGE_DAILY_MINUTES,
  monthPlanIssue,
  MONTHLY_SEGMENT_MAX_VERSES,
  planMonth,
  segmentOn,
} from '../bible/monthly-plan';
import { chapterCount, versesInChapter } from '../bible/verse-counts';
import { validateSummary } from '../schemas/monthly-book';

const plannable = BOOK_CODES.filter((book) => monthPlanIssue([book], '2027-02') === null);

function readOrder(books: readonly BookCode[], month: string) {
  return planMonth(books, month).days.flatMap((day) =>
    day.chapters.map((item) => `${item.bookCode}.${item.chapter}`),
  );
}

describe('month reading plan', () => {
  it('reads every chapter exactly once, in order, without splitting any', () => {
    for (const book of plannable) {
      const expected = Array.from({ length: chapterCount(book) }, (_, i) => `${book}.${i + 1}`);
      expect(readOrder([book], '2027-02')).toEqual(expected);
    }
  });

  it('has one entry per day and counts each day in whole chapters', () => {
    const plan = planMonth(['JHN'], '2027-01');
    expect(plan.days).toHaveLength(31);
    expect(plan.days.map((day) => day.dayNumber)).toEqual(
      Array.from({ length: 31 }, (_, i) => i + 1),
    );
    for (const day of plan.days) {
      const verses = day.chapters.reduce(
        (sum, item) => sum + (versesInChapter(item.bookCode, item.chapter) ?? 0),
        0,
      );
      expect(day.verseCount).toBe(verses);
    }
    expect(plan.days[0]?.date).toBe('2027-01-01');
    expect(plan.days[30]?.date).toBe('2027-01-31');
  });

  it('keeps every segment at 500 verses or fewer and changes it between two days', () => {
    for (const book of plannable) {
      const plan = planMonth([book], '2027-01');
      for (const segment of plan.segments) {
        expect(segment.verseCount).toBeLessThanOrEqual(MONTHLY_SEGMENT_MAX_VERSES);
        const days = plan.days.filter((day) => day.segmentNumber === segment.segmentNumber);
        expect(days[0]?.date).toBe(segment.activeFrom);
        expect(days.reduce((sum, day) => sum + day.verseCount, 0)).toBe(segment.verseCount);
      }
      expect(plan.segments[0]?.activeFrom).toBe('2027-01-01');
      expect(plan.segments.at(-1)?.activeTo).toBe('2027-02-01');
    }
  });

  it('balances the days of a long book', () => {
    // Genesis: 50 chapters, 1,533 verses over 31 days.
    const plan = planMonth(['GEN'], '2027-01');
    const readingDays = plan.days.filter((day) => day.chapters.length > 0);
    expect(readingDays).toHaveLength(31);
    const largest = Math.max(...plan.days.map((day) => day.verseCount));
    expect(largest).toBeLessThanOrEqual(90);
  });

  it('spreads a short book over the month and leaves catch-up days', () => {
    const plan = planMonth(['RUT'], '2027-02');
    const readingDays = plan.days.filter((day) => day.chapters.length > 0);
    expect(readingDays).toHaveLength(4);
    expect(plan.days[0]?.chapters).toEqual([{ bookCode: 'RUT', chapter: 1 }]);
    expect(plan.segments).toHaveLength(1);
  });

  it('reads several books in the order they were chosen', () => {
    const books: BookCode[] = ['1JN', '2JN', '3JN', 'JUD'];
    expect(readOrder(books, '2027-03')).toEqual([
      '1JN.1',
      '1JN.2',
      '1JN.3',
      '1JN.4',
      '1JN.5',
      '2JN.1',
      '3JN.1',
      'JUD.1',
    ]);
  });

  it('refuses repeated books, empty plans and months that are too long a day', () => {
    expect(monthPlanIssue([], '2027-01')).toBe('noBooks');
    expect(monthPlanIssue(['JHN', 'JHN'], '2027-01')).toBe('repeatedBook');
    // Psalms alone is about 12 minutes a day in February; with Proverbs, about 17.
    expect(monthPlanIssue(['PSA'], '2027-02')).toBeNull();
    expect(monthPlanIssue(['PSA', 'PRO'], '2027-02')).toBe('tooLong');
    expect(estimatedMinutes(2461 + 915) / daysInMonth('2027-02')).toBeGreaterThan(
      MAX_AVERAGE_DAILY_MINUTES,
    );
    expect(() => planMonth(['PSA', 'PRO'], '2027-02')).toThrow();
  });

  it('finds the segment of a date', () => {
    const plan = planMonth(['GEN'], '2027-01');
    expect(segmentOn(plan.segments, '2027-01-01')?.segmentNumber).toBe(1);
    expect(segmentOn(plan.segments, '2027-01-31')?.segmentNumber).toBe(plan.segments.length);
    expect(segmentOn(plan.segments, '2027-02-01')).toBeUndefined();
  });

  it('counts February in leap years', () => {
    expect(daysInMonth('2028-02')).toBe(29);
    expect(daysInMonth('2027-02')).toBe(28);
  });
});

describe('month summary validation', () => {
  const text = (words: number) => Array.from({ length: words }, () => 'palabra').join(' ');
  const insight = (words: number) => ({
    type: 'insight' as const,
    content: {
      es: { title: 'Idea', body: text(words) },
      en: null,
    },
    passages: [],
  });

  it('accepts a five-minute summary in one language with passages from the month', () => {
    const result = validateSummary(
      {
        blocks: [
          // Six ideas of 130 words plus a passage of 2 verses: about 830 words.
          ...Array.from({ length: 6 }, () => insight(130)),
          { type: 'passage', content: { es: {}, en: null }, passages: ['JHN.3.16-JHN.3.17'] },
        ],
      },
      ['JHN'],
    );
    expect(result.canPublish).toBe(true);
    expect(result.completeLanguages).toEqual(['es']);
    expect(result.minutes.es).toBe(5);
    expect(result.passages).toEqual(['JHN.3.16-JHN.3.17']);
  });

  it('refuses passages from other books, study-only blocks and empty summaries', () => {
    const result = validateSummary(
      {
        blocks: [
          { type: 'passage', content: { es: {}, en: {} }, passages: ['ROM.8.28-ROM.8.28'] },
          { type: 'journal', content: { es: { prompt: '¿Qué?' }, en: null }, passages: [] },
        ],
      },
      ['JHN'],
    );
    const codes = result.issues.map((issue) => issue.code);
    expect(codes).toContain('passageOutsideBooks');
    expect(codes).toContain('summaryBlockType');
    expect(result.canPublish).toBe(false);
    expect(validateSummary({ blocks: [] }, ['JHN']).canPublish).toBe(false);
  });

  it('allows at most five passages', () => {
    const blocks = Array.from({ length: 6 }, (_, i) => ({
      type: 'passage' as const,
      content: { es: {}, en: {} },
      passages: [`JHN.${i + 1}.1-JHN.${i + 1}.2`],
    }));
    const codes = validateSummary({ blocks }, ['JHN']).issues.map((issue) => issue.code);
    expect(codes).toContain('summaryPassagesCount');
  });
});
