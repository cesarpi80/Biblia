import { describe, expect, it } from 'vitest';
import { BOOK_CODES } from '../bible/books';
import {
  daysInMonth,
  MONTHLY_SEGMENT_MAX_VERSES,
  planMonthlyBook,
  readingPlan,
  segmentOn,
  splitBook,
} from '../bible/monthly-plan';
import { bookVerseCount, chapterCount } from '../bible/verse-counts';

describe('book of the month segments', () => {
  it('keeps every segment of every book at 500 verses or fewer, in whole chapters', () => {
    for (const book of BOOK_CODES) {
      const ranges = splitBook(book);
      expect(ranges[0]?.fromChapter).toBe(1);
      expect(ranges.at(-1)?.toChapter).toBe(chapterCount(book));
      ranges.forEach((range, index) => {
        expect(range.verseCount).toBeLessThanOrEqual(MONTHLY_SEGMENT_MAX_VERSES);
        if (index > 0) expect(range.fromChapter).toBe((ranges[index - 1]?.toChapter ?? 0) + 1);
      });
      expect(ranges.reduce((sum, range) => sum + range.verseCount, 0)).toBe(bookVerseCount(book));
    }
  });

  it('uses one segment for books under 500 verses', () => {
    expect(splitBook('JHN')).toHaveLength(2);
    expect(splitBook('ROM')).toEqual([{ fromChapter: 1, toChapter: 16, verseCount: 433 }]);
  });

  it('uses the fewest segments and balances them', () => {
    const genesis = splitBook('GEN');
    expect(genesis).toHaveLength(4);
    const sizes = genesis.map((range) => range.verseCount);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThan(100);
  });

  it('dates the segments across the whole month without gaps', () => {
    const plan = planMonthlyBook('PSA', '2027-02');
    expect(plan[0]?.activeFrom).toBe('2027-02-01');
    expect(plan.at(-1)?.activeTo).toBe('2027-03-01');
    plan.forEach((segment, index) => {
      if (index > 0) expect(segment.activeFrom).toBe(plan[index - 1]?.activeTo);
      expect(segment.activeFrom < segment.activeTo).toBe(true);
    });
  });

  it('builds a reading calendar that covers every chapter once', () => {
    const segments = planMonthlyBook('MAT', '2026-12');
    const days = readingPlan('MAT', segments);
    expect(days).toHaveLength(daysInMonth('2026-12'));
    expect(days.flatMap((day) => day.chapters)).toEqual(
      Array.from({ length: 28 }, (_, index) => index + 1),
    );
  });

  it('spreads a one-chapter book over the month', () => {
    const days = readingPlan('JUD', planMonthlyBook('JUD', '2026-12'));
    expect(days[0]?.chapters).toEqual([1]);
    expect(days.filter((day) => day.chapters.length > 0)).toHaveLength(1);
  });

  it('finds the segment in force on a date', () => {
    const plan = planMonthlyBook('GEN', '2026-12');
    expect(segmentOn(plan, '2026-12-01')?.segmentNumber).toBe(1);
    expect(segmentOn(plan, '2026-12-31')?.segmentNumber).toBe(4);
    expect(segmentOn(plan, '2027-01-01')).toBeUndefined();
  });
});
