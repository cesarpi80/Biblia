import { createHash } from 'node:crypto';
import {
  type ApiError,
  type BibleUsageResponse,
  type PassageReadResponse,
  ROLES,
  type Role,
} from '@bibleapp/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { daysToMs } from '../src/bible-sync/constants';
import { allPassagesProvider } from '../src/bible-sync/required-passages';
import { ensureBibleVersions } from '../src/bible-sync/versions';
import { createPassage } from './fake-api-bible';
import {
  closeTestContext,
  createTestContext,
  registerUser,
  resetDb,
  type TestContext,
  userWithRole,
} from './helpers';

let ctx: TestContext;

beforeAll(async () => {
  // These tests create bare passages without series, so every passage counts as in use.
  ctx = await createTestContext({ requiredPassages: allPassagesProvider });
});
afterAll(async () => {
  await closeTestContext(ctx);
});
beforeEach(async () => {
  await resetDb(ctx.db);
});

/** Caches a passage in RVR1960 as if fetched `ageDays` ago. */
async function cachePassage(reference: string, ageDays: number, fumsToken: string | null = 'tok') {
  const versions = await ensureBibleVersions(ctx.db, { RVR1960: 'rvr', KJV: 'kjv' });
  const rvr = versions.find((version) => version.code === 'RVR1960');
  if (!rvr) throw new Error('no RVR1960');
  await ctx.db.bibleVersion.update({
    where: { id: rvr.id },
    data: { copyrightText: 'Fake copyright' },
  });
  const passage = await createPassage(ctx.db, reference);
  return ctx.db.passageCache.create({
    data: {
      passageId: passage.id,
      bibleVersionId: rvr.id,
      content: [{ placeholder: true }],
      verseCount: passage.verseCount,
      fumsToken,
      fetchedAt: new Date(Date.now() - daysToMs(ageDays)),
    },
  });
}

describe('GET /bible/passages', () => {
  it('serves fresh passages and withholds stale or missing ones', async () => {
    const fresh = await cachePassage('JHN.3.16', 5);
    await cachePassage('ROM.8.28', 31);
    const token = await userWithRole(ctx, 'visitor');

    const response = await ctx.app.inject({
      method: 'GET',
      url: '/bible/passages?refs=JHN.3.16,ROM.8.28,PSA.23.1-PSA.23.6&version=RVR1960',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json<PassageReadResponse>().items).toEqual([
      {
        reference: 'JHN.3.16',
        version: 'RVR1960',
        available: true,
        cacheId: fresh.id,
        content: [{ placeholder: true }],
        copyright: 'Fake copyright',
        fetchedAt: fresh.fetchedAt.toISOString(),
      },
      { reference: 'ROM.8.28', version: 'RVR1960', available: false },
      { reference: 'PSA.23.1-PSA.23.6', version: 'RVR1960', available: false },
    ]);
  });

  it('rejects malformed references', async () => {
    const token = await userWithRole(ctx, 'member');
    const response = await ctx.app.inject({
      method: 'GET',
      url: '/bible/passages?refs=MAT.6&version=RVR1960',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<ApiError>().error.code).toBe('errors.validation');
  });

  it('requires a signed-in user', async () => {
    const response = await ctx.app.inject({
      method: 'GET',
      url: '/bible/passages?refs=JHN.3.16&version=KJV',
    });
    expect(response.statusCode).toBe(401);
  });

  it.each(ROLES)('is available to %s', async (role) => {
    const token = await userWithRole(ctx, role);
    const response = await ctx.app.inject({
      method: 'GET',
      url: '/bible/passages?refs=JHN.3.16&version=KJV',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
  });
});

describe('POST /bible/views', () => {
  it('queues one FUMS view per tokened passage with a hashed user id', async () => {
    const withToken = await cachePassage('JHN.3.16', 1, 'fums-abc');
    const withoutToken = await cachePassage('ROM.8.28', 1, null);
    const { user, tokens } = await registerUser(ctx.app);
    const deviceId = crypto.randomUUID();
    const sessionId = crypto.randomUUID();

    const response = await ctx.app.inject({
      method: 'POST',
      url: '/bible/views',
      headers: { authorization: `Bearer ${tokens.accessToken}` },
      payload: { cacheIds: [withToken.id, withoutToken.id], deviceId, sessionId },
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ queued: 1 });
    const [row] = await ctx.db.fumsQueue.findMany();
    expect(row).toMatchObject({ fumsToken: 'fums-abc', deviceId, sessionId, sentAt: null });
    expect(row?.userRef).toBe(createHash('sha256').update(user.id).digest('hex'));
    expect(row?.userRef).not.toContain(user.id);
  });
});

describe('GET /admin/bible/usage', () => {
  const expected: Record<Role, number> = {
    super_admin: 200,
    pastor: 403,
    leader: 403,
    member: 403,
    visitor: 403,
  };

  it.each(ROLES)('gives %s the expected status', async (role) => {
    const token = await userWithRole(ctx, role);
    const response = await ctx.app.inject({
      method: 'GET',
      url: '/admin/bible/usage',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(expected[role]);
  });

  it('reports usage, projection, blocks and stale entries', async () => {
    await cachePassage('JHN.3.16', 5);
    await cachePassage('ROM.8.28', 31);
    const month = new Date().toISOString().slice(0, 7);
    await ctx.db.bibleApiCall.create({ data: { month, count: 120 } });
    const token = await userWithRole(ctx, 'super_admin');

    const response = await ctx.app.inject({
      method: 'GET',
      url: '/admin/bible/usage',
      headers: { authorization: `Bearer ${token}` },
    });

    const usage = response.json<BibleUsageResponse>();
    expect(usage).toMatchObject({
      month,
      used: 120,
      hardLimit: 4500,
      planLimit: 5000,
      requiredPairs: 4,
      worstCaseMonthlyCalls: 8,
      stalePassages: 1,
    });
    // Two pairs of ROM.8.28 and the KJV pair of JHN.3.16 are due now.
    expect(usage.projectedMonthTotal).toBeGreaterThanOrEqual(123);
    expect(usage.additionalSeriesCapacity).toBe(Math.floor((4500 - 8) / 100));
    expect(usage.versions.find((v) => v.code === 'RVR1960')).toMatchObject({
      configured: true,
      cachedPassages: 2,
      maxConsecutiveBlock: 1,
    });
  });
});
