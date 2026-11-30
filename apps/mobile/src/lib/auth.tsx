import {
  type AuthResponse,
  authResponseSchema,
  type LoginInput,
  type PublicUser,
  type RegisterInput,
} from '@bibleapp/shared';
import * as SecureStore from 'expo-secure-store';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { z } from 'zod';
import { type ClientResult, request, type RequestOptions } from './api';
import { i18n } from './i18n';
import { takeStoredPushToken } from './push';

const REFRESH_TOKEN_KEY = 'bibleapp.refreshToken';

export type AuthState =
  { status: 'loading' } | { status: 'signedOut' } | { status: 'signedIn'; user: PublicUser };

interface AuthContextValue {
  state: AuthState;
  signIn: (input: LoginInput) => Promise<ClientResult<AuthResponse>>;
  signUp: (input: RegisterInput) => Promise<ClientResult<AuthResponse>>;
  signOut: () => Promise<void>;
  /** Authenticated request; renews the access token once on 401. */
  api: <S extends z.ZodType>(
    path: string,
    options?: Omit<RequestOptions<S>, 'accessToken'>,
  ) => Promise<ClientResult<z.infer<S>>>;
  /** Replaces the signed-in user after a profile change. */
  updateUser: (user: PublicUser) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Keeps the access token in memory only; the refresh token lives in the
 * device's secure storage (Keychain / Keystore) and is rotated on every use.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const accessToken = useRef<string | null>(null);
  // Refresh tokens rotate and reuse revokes every session, so only one renewal may run at a time.
  const renewing = useRef<Promise<boolean> | null>(null);

  const applySession = useCallback(async (session: AuthResponse) => {
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, session.tokens.refreshToken);
    accessToken.current = session.tokens.accessToken;
    await i18n.changeLanguage(session.user.locale);
    setState({ status: 'signedIn', user: session.user });
  }, []);

  const clearSession = useCallback(async () => {
    accessToken.current = null;
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
    setState({ status: 'signedOut' });
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      const refreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
      if (!refreshToken) {
        if (!cancelled) setState({ status: 'signedOut' });
        return;
      }
      const result = await request('/auth/refresh', {
        method: 'POST',
        body: { refreshToken },
        schema: authResponseSchema,
      });
      if (cancelled) return;
      if (result.ok) {
        await applySession(result.data);
      } else if (result.status === 401) {
        await clearSession();
      } else {
        // Offline or server error: keep the stored token and ask to sign in again later.
        setState({ status: 'signedOut' });
      }
    }
    void restore();
    return () => {
      cancelled = true;
    };
  }, [applySession, clearSession]);

  const signIn = useCallback(
    async (input: LoginInput) => {
      const result = await request('/auth/login', {
        method: 'POST',
        body: input,
        schema: authResponseSchema,
      });
      if (result.ok) await applySession(result.data);
      return result;
    },
    [applySession],
  );

  const signUp = useCallback(
    async (input: RegisterInput) => {
      const result = await request('/auth/register', {
        method: 'POST',
        body: input,
        schema: authResponseSchema,
      });
      if (result.ok) await applySession(result.data);
      return result;
    },
    [applySession],
  );

  const signOut = useCallback(async () => {
    // This device stops receiving the account's church notifications.
    const pushToken = await takeStoredPushToken();
    if (pushToken && accessToken.current) {
      await request('/me/devices', {
        method: 'DELETE',
        body: { expoToken: pushToken },
        accessToken: accessToken.current,
      });
    }
    const refreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    if (refreshToken) {
      await request('/auth/logout', { method: 'POST', body: { refreshToken } });
    }
    await clearSession();
  }, [clearSession]);

  const renew = useCallback((): Promise<boolean> => {
    renewing.current ??= (async () => {
      try {
        const refreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
        if (!refreshToken) return false;
        const result = await request('/auth/refresh', {
          method: 'POST',
          body: { refreshToken },
          schema: authResponseSchema,
        });
        if (result.ok) {
          await applySession(result.data);
          return true;
        }
        if (result.status === 401) await clearSession();
        return false;
      } finally {
        renewing.current = null;
      }
    })();
    return renewing.current;
  }, [applySession, clearSession]);

  const api = useCallback(
    async <S extends z.ZodType>(
      path: string,
      options: Omit<RequestOptions<S>, 'accessToken'> = {},
    ): Promise<ClientResult<z.infer<S>>> => {
      const first = await request(path, { ...options, accessToken: accessToken.current });
      if (first.ok || first.status !== 401) return first;
      if (!(await renew())) return first;
      return request(path, { ...options, accessToken: accessToken.current });
    },
    [renew],
  );

  const updateUser = useCallback((user: PublicUser) => {
    void i18n.changeLanguage(user.locale);
    setState({ status: 'signedIn', user });
  }, []);

  const value = useMemo(
    () => ({ state, signIn, signUp, signOut, api, updateUser }),
    [state, signIn, signUp, signOut, api, updateUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

/** The signed-in user. Only use inside screens guarded by the signed-in stack. */
export function useCurrentUser(): PublicUser {
  const { state } = useAuth();
  if (state.status !== 'signedIn') throw new Error('No signed-in user');
  return state.user;
}
