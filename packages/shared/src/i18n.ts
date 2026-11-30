import en from '../i18n/en.json';
import es from '../i18n/es.json';
import type { Locale } from './enums';

export const i18nResources = {
  es: { translation: es },
  en: { translation: en },
} as const satisfies Record<Locale, { translation: typeof es }>;

/**
 * Minimal lookup for server-side texts (push notifications, emails), where a
 * full i18next instance is not needed. Falls back to Spanish, then to the key.
 */
export function translate(
  locale: Locale,
  key: string,
  params: Record<string, string | number> = {},
): string {
  const lookup = (root: unknown): string | undefined => {
    let node: unknown = root;
    for (const part of key.split('.')) {
      if (typeof node !== 'object' || node === null) return undefined;
      node = (node as Record<string, unknown>)[part];
    }
    return typeof node === 'string' ? node : undefined;
  };
  const template = lookup(i18nResources[locale].translation) ?? lookup(es) ?? key;
  return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}
