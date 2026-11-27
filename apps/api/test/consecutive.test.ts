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

  it('assumes a chapter that starts at verse 1 may continue the previous one', () => {
    expect(maxConsecutiveRun([span('MAT.6.25-MAT.6.34'), span('MAT.7.1-MAT.7.5')])).toBe(15);
  });

  it('assumes 1:1 of the next book may continue the previous book', () => {
    expect(maxConsecutiveRun([span('MAL.4.5-MAL.4.6'), span('MAT.1.1-MAT.1.3')])).toBe(5);
  });

  it('counts overlapping passages in full (upper bound)', () => {
    expect(maxConsecutiveRun([span('MAT.6.25-MAT.6.34'), span('MAT.6.30-MAT.6.34')])).toBe(15);
  });

  it('does not merge a passage nested inside a longer one into a later gap', () => {
    expect(
      consecutiveRuns([
        span('ROM.8.1-ROM.8.20'),
        span('ROM.8.5-ROM.8.6'),
        span('ROM.8.30-ROM.8.31'),
      ]),
    ).toEqual([22, 2]);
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
