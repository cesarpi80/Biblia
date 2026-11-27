import { bookIndex, type BookCode, type PassageSpan } from '@bibleapp/shared';

export interface CachedSpan extends PassageSpan {
  verseCount: number;
}

function compareStart(a: CachedSpan, b: CachedSpan): number {
  return (
    bookIndex(a.bookCode) - bookIndex(b.bookCode) ||
    a.startChapter - b.startChapter ||
    a.startVerse - b.startVerse
  );
}

interface RunEnd {
  bookCode: BookCode;
  chapter: number;
  verse: number;
}

/**
 * Whether `next` continues the block ending at `end`. Chapter lengths are not
 * known here, so the check is deliberately conservative: a span starting at
 * verse 1 of the following chapter, or at 1:1 of the following book, is
 * treated as touching the block. That can only overstate a block, never hide one.
 */
function continuesRun(end: RunEnd, next: CachedSpan): boolean {
  if (next.bookCode === end.bookCode) {
    if (next.startChapter < end.chapter) return true;
    if (next.startChapter === end.chapter) return next.startVerse <= end.verse + 1;
    return next.startChapter === end.chapter + 1 && next.startVerse === 1;
  }
  return (
    bookIndex(next.bookCode) === bookIndex(end.bookCode) + 1 &&
    next.startChapter === 1 &&
    next.startVerse === 1
  );
}

function isAfter(a: RunEnd, span: CachedSpan): boolean {
  return a.chapter > span.endChapter || (a.chapter === span.endChapter && a.verse >= span.endVerse);
}

/**
 * Sizes of the consecutive blocks formed by the given spans of one Bible
 * version. Overlapping spans are added in full, so sizes are upper bounds.
 */
export function consecutiveRuns(spans: readonly CachedSpan[]): number[] {
  const sorted = [...spans].sort(compareStart);
  const runs: number[] = [];
  let end: RunEnd | null = null;
  let size = 0;

  for (const span of sorted) {
    if (end && continuesRun(end, span)) {
      size += span.verseCount;
      if (span.bookCode !== end.bookCode || !isAfter(end, span)) {
        end = { bookCode: span.bookCode, chapter: span.endChapter, verse: span.endVerse };
      }
    } else {
      if (end) runs.push(size);
      size = span.verseCount;
      end = { bookCode: span.bookCode, chapter: span.endChapter, verse: span.endVerse };
    }
  }
  if (end) runs.push(size);
  return runs;
}

export function maxConsecutiveRun(spans: readonly CachedSpan[]): number {
  return Math.max(0, ...consecutiveRuns(spans));
}
