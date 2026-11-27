/**
 * Book codes used by API.Bible (USFM), in Protestant canonical order.
 * Metadata only: no scripture text lives in this repository.
 */
// prettier-ignore
export const OLD_TESTAMENT_BOOKS = [
  'GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA', '1KI', '2KI', '1CH',
  '2CH', 'EZR', 'NEH', 'EST', 'JOB', 'PSA', 'PRO', 'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK',
  'DAN', 'HOS', 'JOL', 'AMO', 'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL',
] as const;

// prettier-ignore
export const NEW_TESTAMENT_BOOKS = [
  'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH',
  '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS', '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD',
  'REV',
] as const;

export const BOOK_CODES = [...OLD_TESTAMENT_BOOKS, ...NEW_TESTAMENT_BOOKS] as const;
export type BookCode = (typeof BOOK_CODES)[number];

export type Testament = 'OT' | 'NT';

const BOOK_INDEX: ReadonlyMap<string, number> = new Map(BOOK_CODES.map((code, i) => [code, i]));
const OT_COUNT = OLD_TESTAMENT_BOOKS.length;

export function isBookCode(value: string): value is BookCode {
  return BOOK_INDEX.has(value);
}

/** Position of the book in canonical order (GEN = 0, REV = 65). */
export function bookIndex(code: BookCode): number {
  const index = BOOK_INDEX.get(code);
  if (index === undefined) throw new Error(`Unknown book code: ${code}`);
  return index;
}

export function testamentOf(code: BookCode): Testament {
  return bookIndex(code) < OT_COUNT ? 'OT' : 'NT';
}
