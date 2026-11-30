import { type AuthTokens, authResponseSchema } from '@bibleapp/shared';
import { type NextRequest, NextResponse } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, sessionCookieOptions } from './lib/session-cookies';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

async function refreshTokens(
  refreshToken: string,
  client: string | null,
): Promise<AuthTokens | null> {
  try {
    const response = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      // Forward the visitor's address so the API rate-limits each person.
      headers: {
        'content-type': 'application/json',
        ...(client ? { 'x-forwarded-for': client } : {}),
      },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const parsed = authResponseSchema.safeParse(await response.json());
    return parsed.success ? parsed.data.tokens : null;
  } catch {
    return null;
  }
}

/**
 * Renews the access token with the refresh token when it has expired, and keeps
 * signed-out visitors out of the dashboard.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const isProtected = pathname.startsWith('/dashboard');
  const hasAccess = request.cookies.has(ACCESS_COOKIE);
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

  if (!hasAccess && refreshToken) {
    const tokens = await refreshTokens(refreshToken, request.headers.get('x-forwarded-for'));
    if (tokens) {
      // Expose the new cookies to this render and send them to the browser.
      request.cookies.set(ACCESS_COOKIE, tokens.accessToken);
      request.cookies.set(REFRESH_COOKIE, tokens.refreshToken);
      const response = NextResponse.next({ request });
      response.cookies.set(
        ACCESS_COOKIE,
        tokens.accessToken,
        sessionCookieOptions(tokens.accessTokenExpiresIn),
      );
      response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, sessionCookieOptions('refresh'));
      return response;
    }
    const response = isProtected
      ? NextResponse.redirect(new URL('/login', request.url))
      : NextResponse.next();
    response.cookies.delete(REFRESH_COOKIE);
    return response;
  }

  if (isProtected && !hasAccess) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/dashboard/:path*', '/login', '/register', '/register-church'],
};
