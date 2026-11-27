import { DEFAULT_LOCALE, i18nResources, type Locale, localeSchema } from '@bibleapp/shared';
import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

export function deviceLocale(): Locale {
  const parsed = localeSchema.safeParse(getLocales()[0]?.languageCode);
  return parsed.success ? parsed.data : DEFAULT_LOCALE;
}

void i18n.use(initReactI18next).init({
  lng: deviceLocale(),
  fallbackLng: DEFAULT_LOCALE,
  resources: i18nResources,
  interpolation: { escapeValue: false },
  initAsync: false,
});

export function currentLocale(): Locale {
  const parsed = localeSchema.safeParse(i18n.language);
  return parsed.success ? parsed.data : DEFAULT_LOCALE;
}

export { i18n };
