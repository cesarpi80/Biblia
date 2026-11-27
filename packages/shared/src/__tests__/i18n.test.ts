import { describe, expect, it } from 'vitest';
import en from '../../i18n/en.json';
import es from '../../i18n/es.json';
import { API_ERROR_CODES } from '../schemas/errors';

function flattenKeys(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe('i18n resources', () => {
  it('es and en define exactly the same keys', () => {
    expect(flattenKeys(en).sort()).toEqual(flattenKeys(es).sort());
  });

  it('every API error code has a translation', () => {
    const keys = new Set(flattenKeys(es));
    for (const code of API_ERROR_CODES) {
      expect(keys.has(code)).toBe(true);
    }
  });
});
