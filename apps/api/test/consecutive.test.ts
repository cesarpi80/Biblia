import { parsePassageRef } from '@bibleapp/shared';
import { describe, expect, it } from 'vitest';
import { type CachedSpan, consecutiveRuns, maxConsecutiveRun } from '../src/bible-sync/consecutive';
import { callsUntil } from '../src/bible-sync/usage';

function span(reference: string, verseCount?: number): CachedSpan {
  const parsed = parsePassageRef(reference);
  if (!parsed) throw new Error(reference);
  const count =
    verseCount ??
    (parsed.startChapter === parsed.endChapter ? parsed.endVerse - parsed.startVerse + 1 : 1);
  return { ...parsed, verseCount: count };
}

describe('consecutive cached blocks', () => {
  it('keeps scattered passages as separate blocks', () => {
    const runs = consecutiveRuns([
      span('MAT.6.25-MAT.6.34'),
      span('PSA.23.1-PSA.23.6'),
      span('PHP.4.6-PHP.4.7'),
    ]);
    expect(runs.sort()).toEqual([10, 2, 6].sort());
  });

  it('joins passages that touch inside a chapter, whatever the input order', () => {
    expect(maxConsecutiveRun([span('MAT.6.31-MAT.6.34'), span('MAT.6.25-MAT.6.30')])).toBe(10);
  });

  it('keeps a one-verse gap as two blocks', () => {
    expect(consecutiveRuns([span('MAT.6.25-MAT.6.29'), span('MAT.6.31-MAT.6.34')])).toEqual([5, 4]);
  });

  it('joins the end of a chapter with the start of the next', () => {
    expect(maxConsecutiveRun([span('MAT.6.25-MAT.6.34'), span('MAT.7.1-MAT.7.5')])).toBe(15);
  });

  it('keeps a chapter apart when the previous one does not reach its last verse', () => {
    expect(consecutiveRuns([span('MAT.6.25-MAT.6.33'), span('MAT.7.1-MAT.7.5')])).toEqual([9, 5]);
  });

  it('joins the last verse of a book with 1:1 of the next book', () => {
    expect(maxConsecutiveRun([span('MAL.4.5-MAL.4.6'), span('MAT.1.1-MAT.1.3')])).toBe(5);
  });

  it('counts overlapping verses once', () => {
    expect(maxConsecutiveRun([span('MAT.6.25-MAT.6.34'), span('MAT.6.30-MAT.6.34')])).toBe(10);
  });

  it('adds verses beyond the table in full (other versifications)', () => {
    // Joel has 3 chapters in the table; a 4-chapter versification still counts every verse.
    expect(maxConsecutiveRun([span('JOL.3.20-JOL.3.21'), span('JOL.4.1-JOL.4.3', 3)])).toBe(5);
  });

  it('measures whole chapters across a chapter boundary', () => {
    expect(maxConsecutiveRun([span('JHN.3.1-JHN.3.36'), span('JHN.4.1-JHN.4.54', 54)])).toBe(90);
  });

  it('does not merge a passage nested inside a longer one into a later gap', () => {
    expect(
      consecutiveRuns([
        span('ROM.8.1-ROM.8.20'),
        span('ROM.8.5-ROM.8.6'),
        span('ROM.8.30-ROM.8.31'),
      ]),
    ).toEqual([20, 2]);
  });

  it('measures exactly 500 and 501', () => {
    const fiveHundred = [span('PSA.1.1-PSA.1.300', 300), span('PSA.1.301-PSA.1.500', 200)];
    expect(maxConsecutiveRun(fiveHundred)).toBe(500);
    expect(maxConsecutiveRun([...fiveHundred, span('PSA.1.501-PSA.1.501')])).toBe(501);
  });
});

describe('callsUntil (28-day refresh projection)', () => {
  const monthEnd = new Date('2026-12-01T00:00:00Z');

  it('counts one call when the next refresh falls inside the month', () => {
    expect(callsUntil(new Date('2026-11-20T00:00:00Z'), monthEnd)).toBe(1);
  });

  it('counts two calls when a second refresh also fits', () => {
    expect(callsUntil(new Date('2026-11-01T00:00:00Z'), monthEnd)).toBe(2);
  });

  it('counts nothing when the refresh is due next month', () => {
    expect(callsUntil(monthEnd, monthEnd)).toBe(0);
  });
});
