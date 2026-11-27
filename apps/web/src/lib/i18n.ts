import 'server-only';
import { DEFAULT_LOCALE, i18nResources, type Locale, localeSchema } from '@bibleapp/shared';
import { createInstance, type TFunction } from 'i18next';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { LOCALE_COOKIE } from './session-cookies';

/** Locale from the user's cookie, then the browser's Accept-Language, then Spanish. */
export const getLocale = cache(async (): Promise<Locale> => {
  const fromCookie = localeSchema.safeParse((await cookies()).get(LOCALE_COOKIE)?.value);
  if (fromCookie.success) return fromCookie.data;

  const acceptLanguage = (await headers()).get('accept-language') ?? '';
  const preferred = acceptLanguage.split(',')[0]?.trim().slice(0, 2).toLowerCase();
  const fromHeader = localeSchema.safeParse(preferred);
  return fromHeader.success ? fromHeader.data : DEFAULT_LOCALE;
});

export const getT = cache(async (): Promise<TFunction> => {
  const instance = createInstance();
  await instance.init({
    lng: await getLocale(),
    fallbackLng: DEFAULT_LOCALE,
    resources: i18nResources,
    interpolation: { escapeValue: false },
  });
  return instance.t;
});
