import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import type { z } from 'zod';
import type { ClientError } from './api';
import { useAuth } from './auth';
import { readOffline, saveOffline } from './offline';

export interface ApiData<T> {
  data: T | null;
  error: ClientError | null;
  loading: boolean;
  /** True when the data came from the copy saved on the device (no connection). */
  fromDevice: boolean;
  reload: () => Promise<void>;
}

/**
 * Loads `path` whenever the screen gains focus; keeps the last data while
 * reloading. With `offline`, each response is saved on the device and shown
 * again when there is no connection (CLAUDE.md section 11).
 */
export function useApiData<S extends z.ZodType>(
  path: string | null,
  schema: S,
  { offline = false }: { offline?: boolean } = {},
): ApiData<z.infer<S>> {
  const { api, state } = useAuth();
  const userId = state.status === 'signedIn' ? state.user.id : null;
  const [data, setData] = useState<z.infer<S> | null>(null);
  const [error, setError] = useState<ClientError | null>(null);
  const [loading, setLoading] = useState(true);
  const [fromDevice, setFromDevice] = useState(false);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!path) return;
    const call = ++latest.current;
    setLoading(true);
    const result = await api(path, { schema });
    if (call !== latest.current) return;
    if (result.ok) {
      setData(result.data);
      setError(null);
      setFromDevice(false);
      if (offline && userId) void saveOffline(userId, path, result.data);
    } else {
      const saved =
        offline && userId && result.error.code === 'errors.network'
          ? schema.safeParse(await readOffline(userId, path))
          : null;
      if (call !== latest.current) return;
      if (saved?.success) {
        setData(saved.data);
        setError(null);
        setFromDevice(true);
      } else {
        setError(result.error);
      }
    }
    setLoading(false);
  }, [api, offline, path, schema, userId]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  return { data, error, loading, fromDevice, reload };
}
