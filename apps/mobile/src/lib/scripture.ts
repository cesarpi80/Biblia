import {
  type BibleVersionCode,
  type Locale,
  MAX_PASSAGES_PER_READ,
  type PassageReadItem,
  passageReadItemSchema,
  passageReadResponseSchema,
  passageViewsResponseSchema,
} from '@bibleapp/shared';
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import type { ClientResult, RequestOptions } from './api';
import { useAuth } from './auth';
import { OFFLINE_MAX_AGE_MS, readOffline, saveOffline } from './offline';

const DEVICE_ID_KEY = 'bibleapp.deviceId';
/** Views shown offline, reported to FUMS once the device is back online. */
const PENDING_VIEWS_KEY = 'fums:pendingViews';
const MAX_PENDING_VIEWS = 1000;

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

type Api = <S extends z.ZodType>(
  path: string,
  options?: Omit<RequestOptions<S>, 'accessToken'>,
) => Promise<ClientResult<z.infer<S>>>;

const passageKey = (version: BibleVersionCode, reference: string) =>
  `passage:${version}:${reference}`;

/** Saves each available passage until 30 days after the server fetched it. */
async function savePassages(userId: string, items: readonly PassageReadItem[]): Promise<void> {
  for (const item of items) {
    if (!item.available) continue;
    const expiresAt = Date.parse(item.fetchedAt) + OFFLINE_MAX_AGE_MS;
    await saveOffline(userId, passageKey(item.version, item.reference), item, expiresAt);
  }
}

/** Reads passages from our API in batches; never from API.Bible. */
async function fetchPassages(
  api: Api,
  references: readonly string[],
  version: BibleVersionCode,
): Promise<ClientResult<PassageReadItem[]>> {
  const items: PassageReadItem[] = [];
  for (let i = 0; i < references.length; i += MAX_PASSAGES_PER_READ) {
    const batch = references.slice(i, i + MAX_PASSAGES_PER_READ).join(',');
    const result = await api(
      `/bible/passages?refs=${encodeURIComponent(batch)}&version=${version}`,
      { schema: passageReadResponseSchema },
    );
    if (!result.ok) return result;
    items.push(...result.data.items);
  }
  return { ok: true, data: items };
}

/** Saves passages on the device ahead of time (active series, book of the month). */
export async function prefetchPassages(
  api: Api,
  userId: string,
  references: readonly string[],
  version: BibleVersionCode,
): Promise<boolean> {
  if (references.length === 0) return true;
  const result = await fetchPassages(api, [...new Set(references)], version);
  if (result.ok) await savePassages(userId, result.data);
  return result.ok;
}

const pendingViewsSchema = z.array(z.uuid());

async function postViews(api: Api, cacheIds: readonly string[]): Promise<boolean> {
  for (let i = 0; i < cacheIds.length; i += MAX_PASSAGES_PER_READ) {
    const result = await api('/bible/views', {
      method: 'POST',
      body: {
        cacheIds: cacheIds.slice(i, i + MAX_PASSAGES_PER_READ),
        deviceId: await getDeviceId(),
        sessionId,
      },
      schema: passageViewsResponseSchema,
    });
    if (!result.ok && result.error.code === 'errors.network') return false;
  }
  return true;
}

/** Reports views for FUMS; views shown offline wait on the device. */
async function reportViews(api: Api, userId: string, cacheIds: readonly string[]): Promise<void> {
  const saved = pendingViewsSchema.safeParse(await readOffline(userId, PENDING_VIEWS_KEY));
  const pending = saved.success ? saved.data : [];
  const all = [...pending, ...cacheIds];
  if (all.length === 0) return;
  if (await postViews(api, all)) {
    if (pending.length > 0) await saveOffline(userId, PENDING_VIEWS_KEY, []);
  } else {
    await saveOffline(userId, PENDING_VIEWS_KEY, all.slice(-MAX_PENDING_VIEWS));
  }
}

/** Sends views that were shown while offline. */
export function flushPendingViews(api: Api, userId: string): Promise<void> {
  return reportViews(api, userId, []);
}

export interface PassagesState {
  items: Map<string, PassageReadItem>;
  loading: boolean;
  /** Shown from the copy saved on the device. */
  fromDevice: boolean;
}

/**
 * Reads cached passages from our API (never from API.Bible) and reports each
 * shown passage for FUMS. Without a connection, the copies saved on the
 * device are used while they are under 30 days old. Passages not available
 * show their reference only.
 */
export function usePassages(references: readonly string[], locale: Locale): PassagesState {
  const { api, state } = useAuth();
  const userId = state.status === 'signedIn' ? state.user.id : null;
  const [passages, setPassages] = useState<PassagesState>({
    items: new Map(),
    loading: true,
    fromDevice: false,
  });
  const key = [...new Set(references)].sort().join(',');

  useEffect(() => {
    if (!key || !userId) {
      setPassages({ items: new Map(), loading: false, fromDevice: false });
      return;
    }
    let cancelled = false;
    void (async () => {
      const version = VERSION_FOR_LOCALE[locale];
      const refs = key.split(',');
      const result = await fetchPassages(api, refs, version);
      let items: PassageReadItem[] = [];
      let fromDevice = false;
      if (result.ok) {
        items = result.data;
        void savePassages(userId, items);
      } else if (result.error.code === 'errors.network') {
        fromDevice = true;
        for (const reference of refs) {
          const saved = passageReadItemSchema.safeParse(
            await readOffline(userId, passageKey(version, reference)),
          );
          items.push(saved.success ? saved.data : { reference, version, available: false });
        }
      }
      if (cancelled) return;
      setPassages({
        items: new Map(items.map((item) => [item.reference, item] as const)),
        loading: false,
        fromDevice,
      });
      const cacheIds = items.flatMap((item) => (item.available ? [item.cacheId] : []));
      if (cacheIds.length > 0) await reportViews(api, userId, cacheIds);
    })();
    return () => {
      cancelled = true;
    };
  }, [api, key, locale, userId]);

  return passages;
}
