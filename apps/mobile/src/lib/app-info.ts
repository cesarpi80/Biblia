import { type AppInfo, appInfoResponseSchema } from '@bibleapp/shared';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { request } from './api';

export const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';

/** Legal pages and the feedback address. Read before sign-in, so no token. */
export function useAppInfo(): AppInfo | null {
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    let active = true;
    void request('/app-info', { schema: appInfoResponseSchema }).then((result) => {
      if (active && result.ok) setInfo(result.data);
    });
    return () => {
      active = false;
    };
  }, []);
  return info;
}

/** A mailto link that adds the app version and platform, never account data. */
export function feedbackUrl(email: string, subject: string, body: string): string {
  const footer = `${APP_VERSION} · ${Platform.OS} ${String(Platform.Version)}`;
  const text = `${body}\n\n\n---\n${footer}`;
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
}
