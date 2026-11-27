import 'server-only';
import { type AuthTokens, meResponseSchema, type PublicUser } from '@bibleapp/shared';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { apiRequest } from './api';
import { ACCESS_COOKIE, REFRESH_COOKIE, sessionCookieOptions } from './session-cookies';

export async function saveSession(tokens: AuthTokens): Promise<void> {
  const store = await cookies();
  store.set(ACCESS_COOKIE, tokens.accessToken, sessionCookieOptions(tokens.accessTokenExpiresIn));
  store.set(REFRESH_COOKIE, tokens.refreshToken, sessionCookieOptions('refresh'));
}

export async function clearSession(): Promise<string | undefined> {
  const store = await cookies();
  const refreshToken = store.get(REFRESH_COOKIE)?.value;
  store.delete(ACCESS_COOKIE);
  store.delete(REFRESH_COOKIE);
  return refreshToken;
}

/** The signed-in user, or null. Access-token renewal happens in proxy.ts. */
export const getCurrentUser = cache(async (): Promise<PublicUser | null> => {
  const store = await cookies();
  const accessToken = store.get(ACCESS_COOKIE)?.value;
  if (!accessToken) return null;
  const result = await apiRequest('/me', { accessToken, schema: meResponseSchema });
  return result.ok ? result.data.user : null;
});

/** Access token for server-side API calls; renewed by proxy.ts before it expires. */
export async function getAccessToken(): Promise<string | undefined> {
  return (await cookies()).get(ACCESS_COOKIE)?.value;
}
