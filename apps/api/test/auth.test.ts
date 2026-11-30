import type { ApiError, AuthResponse, MeResponse } from '@bibleapp/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  closeTestContext,
  createTestContext,
  registerUser,
  resetDb,
  type TestContext,
  uniqueEmail,
  VALID_PASSWORD,
} from './helpers';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await closeTestContext(ctx);
});
beforeEach(async () => {
  await resetDb(ctx.db);
});

describe('POST /auth/register', () => {
  it('creates a visitor and returns tokens', async () => {
    const body = await registerUser(ctx.app, { email: '  New.User@Example.com ' });

    expect(body.user.email).toBe('new.user@example.com');
    expect(body.user.role).toBe('visitor');
    expect(body.user.churchId).toBeNull();
    expect(body.tokens.accessToken).toBeTruthy();
    expect(body.tokens.refreshToken).toBeTruthy();
  });

  it('stores an argon2id hash, never the plain password', async () => {
    const { user } = await registerUser(ctx.app);
    const stored = await ctx.db.user.findUniqueOrThrow({ where: { id: user.id } });

    expect(stored.passwordHash).not.toBe(VALID_PASSWORD);
    expect(stored.passwordHash.startsWith('$argon2id$')).toBe(true);
  });

  it('rejects a duplicate email', async () => {
    const email = uniqueEmail();
    await registerUser(ctx.app, { email });

    const response = await ctx.app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        email: email.toUpperCase(),
        password: VALID_PASSWORD,
        displayName: 'Again',
        locale: 'en',
        ageConfirmed: true,
      },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json<ApiError>().error.code).toBe('errors.emailTaken');
  });

  it('returns i18n keys for invalid fields', async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'not-an-email', password: 'short', displayName: 'X', locale: 'es' },
    });

    expect(response.statusCode).toBe(400);
    const { error } = response.json<ApiError>();
    expect(error.code).toBe('errors.validation');
    expect(error.fields).toMatchObject({
      email: 'validation.emailInvalid',
      password: 'validation.passwordTooShort',
      ageConfirmed: 'validation.ageConfirmationRequired',
    });
  });
});

describe('POST /auth/login', () => {
  it('signs in with the right password', async () => {
    const email = uniqueEmail();
    await registerUser(ctx.app, { email });

    const response = await ctx.app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: VALID_PASSWORD },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json<AuthResponse>().user.email).toBe(email);
  });

  it('gives the same error for a wrong password and an unknown email', async () => {
    const email = uniqueEmail();
    await registerUser(ctx.app, { email });

    const wrongPassword = await ctx.app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: 'wrong-password' },
    });
    const unknownEmail = await ctx.app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: uniqueEmail(), password: VALID_PASSWORD },
    });

    for (const response of [wrongPassword, unknownEmail]) {
      expect(response.statusCode).toBe(401);
      expect(response.json<ApiError>().error.code).toBe('errors.invalidCredentials');
    }
  });
});

describe('GET /me', () => {
  it('returns the current user with a valid access token', async () => {
    const { user, tokens } = await registerUser(ctx.app);

    const response = await ctx.app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${tokens.accessToken}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json<MeResponse>().user.id).toBe(user.id);
  });

  it('rejects missing and invalid tokens', async () => {
    const { tokens } = await registerUser(ctx.app);
    const cases = [undefined, 'Bearer garbage', `Bearer ${tokens.refreshToken}`];

    for (const authorization of cases) {
      const response = await ctx.app.inject({
        method: 'GET',
        url: '/me',
        headers: authorization ? { authorization } : {},
      });
      expect(response.statusCode).toBe(401);
      expect(response.json<ApiError>().error.code).toBe('errors.unauthorized');
    }
  });
});

describe('refresh token rotation', () => {
  async function refresh(refreshToken: string) {
    return ctx.app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken } });
  }

  it('issues a new pair and invalidates the old refresh token', async () => {
    const { tokens } = await registerUser(ctx.app);

    const first = await refresh(tokens.refreshToken);
    expect(first.statusCode).toBe(200);
    const rotated = first.json<AuthResponse>().tokens;
    expect(rotated.refreshToken).not.toBe(tokens.refreshToken);

    const reused = await refresh(tokens.refreshToken);
    expect(reused.statusCode).toBe(401);
  });

  it('revokes every session when an old refresh token is reused', async () => {
    const { tokens } = await registerUser(ctx.app);
    const rotated = (await refresh(tokens.refreshToken)).json<AuthResponse>().tokens;

    await refresh(tokens.refreshToken);

    const afterTheft = await refresh(rotated.refreshToken);
    expect(afterTheft.statusCode).toBe(401);
  });

  it('rejects an access token used as a refresh token', async () => {
    const { tokens } = await registerUser(ctx.app);
    expect((await refresh(tokens.accessToken)).statusCode).toBe(401);
  });

  it('logout revokes the refresh token', async () => {
    const { tokens } = await registerUser(ctx.app);

    const logout = await ctx.app.inject({
      method: 'POST',
      url: '/auth/logout',
      payload: { refreshToken: tokens.refreshToken },
    });
    expect(logout.statusCode).toBe(204);

    expect((await refresh(tokens.refreshToken)).statusCode).toBe(401);
  });
});

describe('rate limits', () => {
  it('limits sign-in attempts', async () => {
    const limited = await createTestContext({ rateLimits: { credentialAttemptsPerMinute: 3 } });
    try {
      const attempt = () =>
        limited.app.inject({
          method: 'POST',
          url: '/auth/login',
          payload: { email: uniqueEmail(), password: 'whatever-password' },
        });
      for (let i = 0; i < 3; i += 1) expect((await attempt()).statusCode).toBe(401);

      const blocked = await attempt();
      expect(blocked.statusCode).toBe(429);
      expect(blocked.json<ApiError>().error.code).toBe('errors.rateLimited');
    } finally {
      await closeTestContext(limited);
    }
  });

  it('applies the default limit to every other write route', async () => {
    const limited = await createTestContext({ rateLimits: { writesPerMinute: 2 } });
    try {
      const attempt = () =>
        limited.app.inject({
          method: 'POST',
          url: '/auth/logout',
          payload: { refreshToken: 'not-a-token' },
        });
      expect((await attempt()).statusCode).toBe(204);
      expect((await attempt()).statusCode).toBe(204);
      expect((await attempt()).statusCode).toBe(429);
    } finally {
      await closeTestContext(limited);
    }
  });

  it('counts each client separately behind the proxy', async () => {
    const limited = await createTestContext({
      env: { TRUST_PROXY: 1 },
      rateLimits: { credentialAttemptsPerMinute: 1 },
    });
    try {
      const attempt = (ip: string) =>
        limited.app.inject({
          method: 'POST',
          url: '/auth/login',
          headers: { 'x-forwarded-for': ip },
          payload: { email: uniqueEmail(), password: 'whatever-password' },
        });
      expect((await attempt('203.0.113.1')).statusCode).toBe(401);
      expect((await attempt('203.0.113.2')).statusCode).toBe(401);
      expect((await attempt('203.0.113.1')).statusCode).toBe(429);
    } finally {
      await closeTestContext(limited);
    }
  });
});

describe('app info', () => {
  it('is public and null until configured', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/app-info' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ privacyUrl: null, termsUrl: null, feedbackEmail: null });
  });

  it('returns the configured legal pages and feedback address', async () => {
    const configured = await createTestContext({
      env: {
        PRIVACY_URL: 'https://example.test/privacidad',
        TERMS_URL: 'https://example.test/terminos',
        FEEDBACK_EMAIL: 'piloto@example.test',
      },
    });
    try {
      const response = await configured.app.inject({ method: 'GET', url: '/app-info' });
      expect(response.json()).toEqual({
        privacyUrl: 'https://example.test/privacidad',
        termsUrl: 'https://example.test/terminos',
        feedbackEmail: 'piloto@example.test',
      });
    } finally {
      await closeTestContext(configured);
    }
  });
});
