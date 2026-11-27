import { describe, expect, it } from 'vitest';
import { BOOK_CODES, testamentOf } from '../bible/books';
import { formatPassageRef, parsePassageRef, singleChapterVerseCount } from '../bible/reference';

describe('books', () => {
  it('lists the 66 books with 39 in the Old Testament', () => {
    expect(BOOK_CODES).toHaveLength(66);
    expect(new Set(BOOK_CODES).size).toBe(66);
    expect(testamentOf('MAL')).toBe('OT');
    expect(testamentOf('MAT')).toBe('NT');
  });
});

describe('parsePassageRef', () => {
  it('parses a range inside one chapter', () => {
    const span = parsePassageRef('MAT.6.25-MAT.6.34');
    expect(span).toEqual({
      bookCode: 'MAT',
      startChapter: 6,
      startVerse: 25,
      endChapter: 6,
      endVerse: 34,
    });
    expect(span && singleChapterVerseCount(span)).toBe(10);
  });

  it('parses a single verse and books starting with a digit', () => {
    expect(parsePassageRef('1JN.4.18')).toMatchObject({ bookCode: '1JN', endVerse: 18 });
  });

  it('parses ranges across chapters but cannot count them alone', () => {
    const span = parsePassageRef('PHP.3.20-PHP.4.7');
    expect(span).not.toBeNull();
    expect(span && singleChapterVerseCount(span)).toBeNull();
  });

  it.each([
    'MAT.6.34-MAT.6.25',
    'MAT.6.25-MRK.1.1',
    'XYZ.1.1',
    'MAT.6',
    'MAT.0.1',
    'MAT.6.25-MAT.6.30-MAT.6.34',
    '',
  ])('rejects %s', (reference) => {
    expect(parsePassageRef(reference)).toBeNull();
  });

  it('round-trips through formatPassageRef', () => {
    const span = parsePassageRef('PSA.23.1-PSA.23.6');
    expect(span && formatPassageRef(span)).toBe('PSA.23.1-PSA.23.6');
  });
});
