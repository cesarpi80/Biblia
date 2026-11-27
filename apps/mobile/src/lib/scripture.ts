import {
  type BibleVersionCode,
  type Locale,
  type PassageReadItem,
  passageReadResponseSchema,
  passageViewsResponseSchema,
} from '@bibleapp/shared';
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { useAuth } from './auth';

const DEVICE_ID_KEY = 'bibleapp.deviceId';

/** Bible version per study language (CLAUDE.md section 2). */
export const VERSION_FOR_LOCALE: Record<Locale, BibleVersionCode> = { es: 'RVR1960', en: 'KJV' };

/** Regenerated on every app launch, as FUMS expects one session id per session. */
const sessionId = randomUUID();
let deviceId: Promise<string> | null = null;

/** Random id kept for the life of the install; never tied to the account. */
function getDeviceId(): Promise<string> {
  deviceId ??= (async () => {
    const stored = await SecureStore.getItemAsync(DEVICE_ID_KEY);
    if (stored) return stored;
    const created = randomUUID();
    await SecureStore.setItemAsync(DEVICE_ID_KEY, created);
    return created;
  })();
  return deviceId;
}

export interface PassagesState {
  items: Map<string, PassageReadItem>;
  loading: boolean;
}

/**
 * Reads cached passages from our API (never from API.Bible) and reports each
 * shown passage for FUMS. Passages not available show their reference only.
 */
export function usePassages(references: readonly string[], locale: Locale): PassagesState {
  const { api } = useAuth();
  const [state, setState] = useState<PassagesState>({ items: new Map(), loading: true });
  const key = [...new Set(references)].sort().join(',');

  useEffect(() => {
    if (!key) {
      setState({ items: new Map(), loading: false });
      return;
    }
    let cancelled = false;
    void (async () => {
      const version = VERSION_FOR_LOCALE[locale];
      const result = await api(
        `/bible/passages?refs=${encodeURIComponent(key)}&version=${version}`,
        { schema: passageReadResponseSchema },
      );
      if (cancelled) return;
      const items = new Map(
        result.ok ? result.data.items.map((item) => [item.reference, item] as const) : [],
      );
      setState({ items, loading: false });

      const cacheIds = [...items.values()].flatMap((item) =>
        item.available ? [item.cacheId] : [],
      );
      if (cacheIds.length > 0) {
        await api('/bible/views', {
          method: 'POST',
          body: { cacheIds, deviceId: await getDeviceId(), sessionId },
          schema: passageViewsResponseSchema,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, key, locale]);

  return state;
}
