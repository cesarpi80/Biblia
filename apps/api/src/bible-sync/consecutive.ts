import { chapterCount, type PassageSpan, versePosition, versesInChapter } from '@bibleapp/shared';

export interface CachedSpan extends PassageSpan {
  verseCount: number;
}

/**
 * A span placed on one numbering of every verse of the Bible. `start > end`
 * when the span lies wholly past the table (another versification): it still
 * touches its neighbours, and all its verses count as `extra`.
 */
interface Interval {
  start: number;
  end: number;
  /** Verses the table cannot place, added in full so sizes stay upper bounds. */
  extra: number;
}

/** Position of a verse; verses past the end of the table map just after the chapter. */
function place(span: PassageSpan, chapter: number, verse: number, edge: 'start' | 'end'): number {
  const lastChapter = chapterCount(span.bookCode);
  const inBook = Math.min(chapter, lastChapter);
  const verses = versesInChapter(span.bookCode, inBook) ?? 1;
  const last = versePosition(span.bookCode, inBook, verses) ?? 0;
  if (chapter > lastChapter || verse > verses) return edge === 'start' ? last + 1 : last;
  return versePosition(span.bookCode, chapter, verse) ?? last;
}

function toInterval(span: CachedSpan): Interval {
  const start = place(span, span.startChapter, span.startVerse, 'start');
  const end = place(span, span.endChapter, span.endVerse, 'end');
  const placed = Math.max(0, end - start + 1);
  return { start, end, extra: Math.max(0, span.verseCount - placed) };
}

/**
 * Sizes of the consecutive blocks formed by the given spans of one Bible
 * version, using the verses-per-chapter table, so a passage that ends a
 * chapter touches one that starts the next. Overlapping verses count once.
 */
export function consecutiveRuns(spans: readonly CachedSpan[]): number[] {
  const intervals = spans.map(toInterval).sort((a, b) => a.start - b.start || a.end - b.end);
  const runs: number[] = [];
  let current: { end: number; size: number } | null = null;

  for (const interval of intervals) {
    if (current && interval.start <= current.end + 1) {
      current.size +=
        Math.max(0, interval.end - Math.max(current.end, interval.start - 1)) + interval.extra;
      current.end = Math.max(current.end, interval.end, interval.start - 1);
    } else {
      if (current) runs.push(current.size);
      current = {
        end: Math.max(interval.end, interval.start - 1),
        size: Math.max(0, interval.end - interval.start + 1) + interval.extra,
      };
    }
  }
  if (current) runs.push(current.size);
  return runs;
}

export function maxConsecutiveRun(spans: readonly CachedSpan[]): number {
  return Math.max(0, ...consecutiveRuns(spans));
}
