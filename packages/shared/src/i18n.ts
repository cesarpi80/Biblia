import en from '../i18n/en.json';
import es from '../i18n/es.json';
import type { Locale } from './enums';

export const i18nResources = {
  es: { translation: es },
  en: { translation: en },
} as const satisfies Record<Locale, { translation: typeof es }>;
