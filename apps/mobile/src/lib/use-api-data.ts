import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import type { z } from 'zod';
import type { ClientError } from './api';
import { useAuth } from './auth';

export interface ApiData<T> {
  data: T | null;
  error: ClientError | null;
  loading: boolean;
  reload: () => Promise<void>;
}

/** Loads `path` whenever the screen gains focus; keeps the last data while reloading. */
export function useApiData<S extends z.ZodType>(
  path: string | null,
  schema: S,
): ApiData<z.infer<S>> {
  const { api } = useAuth();
  const [data, setData] = useState<z.infer<S> | null>(null);
  const [error, setError] = useState<ClientError | null>(null);
  const [loading, setLoading] = useState(true);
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
    } else {
      setError(result.error);
    }
    setLoading(false);
  }, [api, path, schema]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  return { data, error, loading, reload };
}
