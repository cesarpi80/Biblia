import { meResponseSchema, myChurchResponseSchema } from '@bibleapp/shared';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ClientError } from './api';
import { useAuth } from './auth';
import { registerForPush } from './push';
import { useApiData } from './use-api-data';

/** The user's church (null without one) and their pending church application. */
export function useMyChurch() {
  return useApiData('/me/church', myChurchResponseSchema);
}

/** Date formatters in the app language. */
export function useDateFormat() {
  const { i18n } = useTranslation();
  const locale = i18n.language;
  return {
    date: (iso: string) =>
      new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(iso)),
    dateTime: (iso: string) =>
      new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(iso),
      ),
    time: (iso: string) =>
      new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(new Date(iso)),
    longDate: (date: Date) =>
      new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(
        date,
      ),
    month: (date: Date) =>
      new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(date),
    weekday: (date: Date) => new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(date),
  };
}

/** Joining and leaving refresh the signed-in user, whose role and church change. */
export function useChurchMembership() {
  const { api, updateUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);

  const refreshUser = useCallback(async () => {
    const me = await api('/me', { schema: meResponseSchema });
    if (me.ok) updateUser(me.data.user);
  }, [api, updateUser]);

  const join = useCallback(
    async (code: string): Promise<string | null> => {
      setBusy(true);
      setError(null);
      const result = await api('/church/join', {
        method: 'POST',
        body: { code: code.trim().toUpperCase() },
        schema: myChurchResponseSchema,
      });
      setBusy(false);
      if (!result.ok) {
        setError(result.error.fields?.code ? { code: 'errors.joinCodeInvalid' } : result.error);
        return null;
      }
      await refreshUser();
      // Church notifications start now: this is the moment to ask for permission.
      void registerForPush(api, { askPermission: true });
      return result.data.church?.name ?? null;
    },
    [api, refreshUser],
  );

  const leave = useCallback(async (): Promise<boolean> => {
    setBusy(true);
    setError(null);
    const result = await api('/church/leave', { method: 'POST' });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    await refreshUser();
    return true;
  }, [api, refreshUser]);

  return { join, leave, busy, error };
}
