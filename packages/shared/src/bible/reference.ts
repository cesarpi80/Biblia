import { z } from 'zod';
import { type BookCode, isBookCode } from './books';

/** A verse range inside one book, as API.Bible passage ids express it. */
export interface PassageSpan {
  bookCode: BookCode;
  startChapter: number;
  startVerse: number;
  endChapter: number;
  endVerse: number;
}

const VERSE_ID = /^([1-3]?[A-Z]{2,3})\.(\d{1,3})\.(\d{1,3})$/;

function parseVerseId(value: string): { book: string; chapter: number; verse: number } | null {
  const match = VERSE_ID.exec(value);
  if (!match?.[1] || !match[2] || !match[3]) return null;
  return { book: match[1], chapter: Number(match[2]), verse: Number(match[3]) };
}

/**
 * Parses an API.Bible passage id such as `MAT.6.25-MAT.6.34` (or a single verse
 * `JHN.3.16`). Returns null for malformed ids, ranges across books, or ranges
 * that run backwards.
 */
export function parsePassageRef(reference: string): PassageSpan | null {
  const [startId, endId, ...rest] = reference.split('-');
  if (!startId || rest.length > 0) return null;
  const start = parseVerseId(startId);
  const end = endId === undefined ? start : parseVerseId(endId);
  if (!start || !end || start.book !== end.book || !isBookCode(start.book)) return null;
  if (start.chapter < 1 || start.verse < 1) return null;
  if (end.chapter < start.chapter) return null;
  if (end.chapter === start.chapter && end.verse < start.verse) return null;
  return {
    bookCode: start.book,
    startChapter: start.chapter,
    startVerse: start.verse,
    endChapter: end.chapter,
    endVerse: end.verse,
  };
}

/** Canonical id for a span, e.g. `MAT.6.25-MAT.6.34`. */
export function formatPassageRef(span: PassageSpan): string {
  return `${span.bookCode}.${span.startChapter}.${span.startVerse}-${span.bookCode}.${span.endChapter}.${span.endVerse}`;
}

/** Verse count for a range inside one chapter; null when it spans chapters (needs chapter lengths). */
export function singleChapterVerseCount(span: PassageSpan): number | null {
  if (span.startChapter !== span.endChapter) return null;
  return span.endVerse - span.startVerse + 1;
}

export const passageRefSchema = z
  .string()
  .trim()
  .refine((value) => parsePassageRef(value) !== null, 'validation.passageRefInvalid');

/**
 * Readable label for an API.Bible passage id, e.g. `Mateo 6:25-34` or
 * `Juan 3:36-4:2`. `bookName` turns a book code into the reader's language.
 */
export function referenceLabel(reference: string, bookName: (code: BookCode) => string): string {
  const span = parsePassageRef(reference);
  if (!span) return reference;
  const book = bookName(span.bookCode);
  const start = `${span.startChapter}:${span.startVerse}`;
  if (span.startChapter !== span.endChapter) {
    return `${book} ${start}-${span.endChapter}:${span.endVerse}`;
  }
  if (span.startVerse === span.endVerse) return `${book} ${start}`;
  return `${book} ${start}-${span.endVerse}`;
}
