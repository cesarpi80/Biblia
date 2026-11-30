import { describe, expect, it } from 'vitest';
import { containsBlockedWords } from '../moderation';

describe('containsBlockedWords', () => {
  it('matches whole words regardless of case and accents', () => {
    expect(containsBlockedWords('Qué MIERDA')).toBe(true);
    expect(containsBlockedWords('what the f-u-c-k, shit!')).toBe(true);
    expect(containsBlockedWords('cabrón')).toBe(true);
  });

  it('leaves ordinary words alone', () => {
    expect(containsBlockedWords('Oren por mi familia en Asís')).toBe(false);
    expect(containsBlockedWords('Dickens wrote books')).toBe(false);
    expect(containsBlockedWords('computadora')).toBe(false);
  });
});
