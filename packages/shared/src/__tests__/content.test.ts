import { describe, expect, it } from 'vitest';
import { scriptureParagraphs, scripturePlainText } from '../bible/content';

// Placeholder words only: tests never contain real scripture.
const verse = (number: string) => ({
  name: 'verse',
  type: 'tag',
  attrs: { number, style: 'v' },
  items: [{ text: number, type: 'text' }],
});
const text = (value: string) => ({ text: value, type: 'text', attrs: { verseId: 'X' } });
const para = (...items: unknown[]) => ({ name: 'para', type: 'tag', attrs: { style: 'p' }, items });

describe('scriptureParagraphs', () => {
  it('splits paragraphs and attaches verse numbers to the following text', () => {
    const content = [
      para(verse('1'), text('alfa beta '), verse('2'), text('gama delta')),
      para(text('epsilon '), verse('3'), text('zeta')),
    ];
    expect(scriptureParagraphs(content)).toEqual([
      [
        { verse: '1', text: 'alfa beta ' },
        { verse: '2', text: 'gama delta' },
      ],
      [{ text: 'epsilon ' }, { verse: '3', text: 'zeta' }],
    ]);
  });

  it('skips footnotes and tolerates unknown wrappers', () => {
    const content = {
      items: [
        para(verse('4'), text('eta '), { name: 'note', items: [text('nota')] }, text('theta')),
      ],
    };
    expect(scripturePlainText(content)).toBe('eta theta');
  });

  it('accepts HTML strings as a single paragraph', () => {
    expect(scriptureParagraphs('<p class="p"><span>uno</span>  dos</p>')).toEqual([
      [{ text: 'uno dos' }],
    ]);
  });

  it('returns nothing for empty or unexpected content', () => {
    expect(scriptureParagraphs(null)).toEqual([]);
    expect(scriptureParagraphs(42)).toEqual([]);
    expect(scriptureParagraphs([{ placeholder: true }])).toEqual([]);
  });
});
