import { describe, expect, it } from 'vitest';
import { BOOK_CODES, type BookCode } from '../bible/books';
import { referenceLabel } from '../bible/reference';
import {
  bookVerseCount,
  chapterCount,
  chapterReference,
  VERSE_COUNTS,
  versePosition,
} from '../bible/verse-counts';

/** Chapters and verses per book in the KJV, the standard totals. */
// prettier-ignore
const BOOK_TOTALS: Record<BookCode, [chapters: number, verses: number]> = {
  GEN: [50, 1533], EXO: [40, 1213], LEV: [27, 859], NUM: [36, 1288], DEU: [34, 959],
  JOS: [24, 658], JDG: [21, 618], RUT: [4, 85], '1SA': [31, 810], '2SA': [24, 695],
  '1KI': [22, 816], '2KI': [25, 719], '1CH': [29, 942], '2CH': [36, 822], EZR: [10, 280],
  NEH: [13, 406], EST: [10, 167], JOB: [42, 1070], PSA: [150, 2461], PRO: [31, 915],
  ECC: [12, 222], SNG: [8, 117], ISA: [66, 1292], JER: [52, 1364], LAM: [5, 154],
  EZK: [48, 1273], DAN: [12, 357], HOS: [14, 197], JOL: [3, 73], AMO: [9, 146],
  OBA: [1, 21], JON: [4, 48], MIC: [7, 105], NAM: [3, 47], HAB: [3, 56], ZEP: [3, 53],
  HAG: [2, 38], ZEC: [14, 211], MAL: [4, 55],
  MAT: [28, 1071], MRK: [16, 678], LUK: [24, 1151], JHN: [21, 879], ACT: [28, 1007],
  ROM: [16, 433], '1CO': [16, 437], '2CO': [13, 257], GAL: [6, 149], EPH: [6, 155],
  PHP: [4, 104], COL: [4, 95], '1TH': [5, 89], '2TH': [3, 47], '1TI': [6, 113],
  '2TI': [4, 83], TIT: [3, 46], PHM: [1, 25], HEB: [13, 303], JAS: [5, 108],
  '1PE': [5, 105], '2PE': [3, 61], '1JN': [5, 105], '2JN': [1, 13], '3JN': [1, 14],
  JUD: [1, 25], REV: [22, 404],
};

describe('verse counts', () => {
  it('matches the chapter and verse totals of every book', () => {
    const mismatches = BOOK_CODES.filter((book) => {
      const [chapters, verses] = BOOK_TOTALS[book];
      return chapterCount(book) !== chapters || bookVerseCount(book) !== verses;
    }).map((book) => `${book}: ${chapterCount(book)}/${bookVerseCount(book)}`);
    expect(mismatches).toEqual([]);
  });

  it('adds up to 1,189 chapters and 31,102 verses', () => {
    const chapters = BOOK_CODES.reduce((sum, book) => sum + VERSE_COUNTS[book].length, 0);
    const verses = BOOK_CODES.reduce((sum, book) => sum + bookVerseCount(book), 0);
    expect([chapters, verses]).toEqual([1189, 31102]);
  });

  it('numbers verses across chapters and books', () => {
    expect(versePosition('GEN', 1, 1)).toBe(0);
    expect(versePosition('GEN', 2, 1)).toBe(31);
    expect(versePosition('MAL', 4, 6)! + 1).toBe(versePosition('MAT', 1, 1));
    // Verses past the table are clamped to the chapter end.
    expect(versePosition('GEN', 1, 40)).toBe(30);
    expect(versePosition('GEN', 51, 1)).toBeUndefined();
  });

  it('builds whole-chapter references', () => {
    expect(chapterReference('JHN', 3)).toBe('JHN.3.1-JHN.3.36');
    expect(() => chapterReference('JUD', 2)).toThrow();
  });
});

describe('referenceLabel', () => {
  const name = (code: string) => (code === 'MAT' ? 'Mateo' : code);
  it('formats ranges, single verses and ranges across chapters', () => {
    expect(referenceLabel('MAT.6.25-MAT.6.34', name)).toBe('Mateo 6:25-34');
    expect(referenceLabel('MAT.6.25', name)).toBe('Mateo 6:25');
    expect(referenceLabel('MAT.6.34-MAT.7.2', name)).toBe('Mateo 6:34-7:2');
    expect(referenceLabel('not a reference', name)).toBe('not a reference');
  });
});
