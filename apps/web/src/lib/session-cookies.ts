export const ACCESS_COOKIE = 'ba_access';
export const REFRESH_COOKIE = 'ba_refresh';
export const LOCALE_COOKIE = 'ba_locale';

const REFRESH_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export function sessionCookieOptions(maxAge: number | 'refresh') {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAge === 'refresh' ? REFRESH_MAX_AGE_SECONDS : maxAge,
  };
}
