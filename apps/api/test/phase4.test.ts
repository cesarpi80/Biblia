import {
  type AdminMonthlyBooksResponse,
  type AdminMonthlyPlan,
  type BibleUsageResponse,
  type CrisisResponse,
  type MonthlyBookResponse,
  planMonth,
} from '@bibleapp/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PassageCacheStore } from '../src/bible-sync/cache-store';
import { BibleApiClient } from '../src/bible-sync/client';
import { MonthlyBookService, type StoredPlan } from '../src/bible-sync/monthly-book';
import { QuotaGuard } from '../src/bible-sync/quota';
import type { RequiredPassagesProvider } from '../src/bible-sync/required-passages';
import { BibleSyncService } from '../src/bible-sync/sync';
import { createFakeApiBible, noSleep } from './fake-api-bible';
import {
  closeTestContext,
  createChurch,
  createTestContext,
  member,
  resetDb,
  type TestContext,
  VALID_PASSWORD,
} from './helpers';

const NOW = new Date('2026-11-15T12:00:00Z');
const VERSION_IDS = { RVR1960: 'bible-rvr', KJV: 'bible-kjv' };
let ctx: TestContext;
let clock = NOW;

beforeAll(async () => {
  ctx = await createTestContext({ now: () => clock });
});
afterAll(async () => {
  await closeTestContext(ctx);
});
beforeEach(async () => {
  clock = NOW;
  ctx.jobs.length = 0;
  await resetDb(ctx.db);
});

function makeSync(now: Date, studies: RequiredPassagesProvider = () => Promise.resolve([])) {
  const fake = createFakeApiBible();
  const quota = new QuotaGuard(ctx.db, 4500);
  const store = new PassageCacheStore(ctx.db);
  const client = new BibleApiClient({
    baseUrl: 'https://api-bible.test/v1',
    apiKey: 'k',
    quota,
    fetch: fake.fetch,
    sleep: noSleep,
    now: () => now,
  });
  const sync = new BibleSyncService({
    db: ctx.db,
    client,
    quota,
    store,
    requiredPassages: studies,
    versionIds: VERSION_IDS,
    now: () => now,
  });
  return { sync, store, fake };
}

async function cachedChapters(): Promise<number[]> {
  const rows = await ctx.db.passageCache.findMany({ include: { passage: true } });
  return [...new Set(rows.map((row) => row.passage.startChapter))].sort((a, b) => a - b);
}

function segmentChapters(plan: StoredPlan, segmentNumber: number): number[] {
  return plan.days
    .filter((day) => day.segmentNumber === segmentNumber)
    .flatMap((day) => day.chapters.map((item) => item.chapter));
}

describe('book of the month in the bible cache', () => {
  it('caches only the segment in force and swaps it when the next one starts', async () => {
    const book = await new MonthlyBookService(ctx.db).set('2026-11', ['GEN'], NOW);
    const [first, second] = book.segments;
    if (!first || !second) throw new Error('Genesis should have several segments');

    const day1 = new Date(`${first.activeFrom}T03:00:00Z`);
    const run1 = makeSync(day1);
    expect((await run1.sync.run()).status).toBe('completed');
    expect(await cachedChapters()).toEqual(segmentChapters(book, 1));
    expect(await ctx.db.passageCache.count()).toBe(segmentChapters(book, 1).length * 2);
    // Only the number of words is kept beside the cache, for the reading times.
    expect(await ctx.db.passageWordCount.count()).toBe(segmentChapters(book, 1).length * 2);

    const day2 = new Date(`${second.activeFrom}T03:00:00Z`);
    const run2 = makeSync(day2);
    expect((await run2.sync.run()).status).toBe('completed');
    expect(await cachedChapters()).toEqual(segmentChapters(book, 2));
    for (const size of (await run2.store.maxBlockByVersion()).values()) {
      expect(size).toBeLessThanOrEqual(500);
    }
  });

  it('never lets a study passage next to the segment push a block past 500 verses', async () => {
    // Proverbs 1-16 is a 473-verse segment; Proverbs 17 (28 verses) would make 501.
    await new MonthlyBookService(ctx.db).set('2026-11', ['PRO'], NOW);
    // The plan already created the row for the whole chapter.
    const study = await ctx.db.passage.findUniqueOrThrow({
      where: { reference: 'PRO.17.1-PRO.17.28' },
    });
    const { sync, store } = makeSync(new Date('2026-11-01T03:00:00Z'), () =>
      Promise.resolve([study]),
    );

    const result = await sync.run();
    const run = await ctx.db.bibleSyncRun.findUniqueOrThrow({ where: { id: result.runId } });

    expect(result.status).toBe('completed_with_errors');
    // Which chapter is left out depends on the fetch order; one per version is.
    const details = run.details as { blockLimitSkipped?: string[] } | null;
    const skipped = details?.blockLimitSkipped ?? [];
    expect(skipped.map((item) => item.split(' ')[0]).sort()).toEqual(['KJV', 'RVR1960']);
    for (const size of (await store.maxBlockByVersion()).values()) {
      expect(size).toBeLessThanOrEqual(500);
    }
  });

  it('serves no chapter once its 30 days are over', async () => {
    await new MonthlyBookService(ctx.db).set('2026-11', ['JUD'], NOW);
    await makeSync(new Date('2026-11-01T03:00:00Z')).sync.run();
    const reader = await member(ctx, 'member');
    clock = new Date('2026-12-02T12:00:00Z');
    const response = await ctx.app.inject({
      method: 'GET',
      url: '/bible/passages?refs=JUD.1.1-JUD.1.25&language=es',
      headers: { authorization: `Bearer ${reader.token}` },
    });
    expect(response.json<{ items: { available: boolean }[] }>().items[0]?.available).toBe(false);
  });
});

describe('book of the month routes', () => {
  it('lets only the super admin plan a book, and refuses past months', async () => {
    const admin = await member(ctx, 'super_admin');
    const pastor = await member(ctx, 'pastor', await createChurch(ctx.db));

    const denied = await ctx.app.inject({
      method: 'PUT',
      url: '/admin/monthly-books/2026-12',
      headers: { authorization: `Bearer ${pastor.token}` },
      payload: { books: ['JHN'] },
    });
    expect(denied.statusCode).toBe(403);

    const past = await ctx.app.inject({
      method: 'PUT',
      url: '/admin/monthly-books/2026-10',
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { books: ['JHN'] },
    });
    expect(past.statusCode).toBe(400);
    expect(past.json<{ error: { code: string } }>().error.code).toBe('errors.monthInPast');

    const next = await ctx.app.inject({
      method: 'PUT',
      url: '/admin/monthly-books/2026-12',
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { books: ['JHN'] },
    });
    expect(next.statusCode).toBe(200);
    const saved = next.json<AdminMonthlyPlan>();
    expect(saved.segments).toEqual(planMonth(['JHN'], '2026-12').segments);
    expect(saved.days).toHaveLength(31);
    // John has 21 chapters for 31 days: the other days are for catching up.
    const readingDays = saved.days.filter((day) => day.chapters.length > 0);
    expect(readingDays).toHaveLength(21);
    expect(readingDays.every((day) => day.minutes > 0)).toBe(true);
    expect(saved.bookTotals[0]?.bookCode).toBe('JHN');
    // Next month's book waits for the daily sync.
    expect(ctx.jobs).toEqual([]);

    const current = await ctx.app.inject({
      method: 'PUT',
      url: '/admin/monthly-books/2026-11',
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { books: ['MRK'] },
    });
    expect(current.statusCode).toBe(200);
    expect(ctx.jobs).toEqual([{ kind: 'manual' }]);

    const list = await ctx.app.inject({
      method: 'GET',
      url: '/admin/monthly-books',
      headers: { authorization: `Bearer ${admin.token}` },
    });
    const body = list.json<AdminMonthlyBooksResponse>();
    expect(body.items.map((item) => [item.month, item.books])).toEqual([
      ['2026-11', ['MRK']],
      ['2026-12', ['JHN']],
    ]);
    expect(body.items[0]?.estimatedCalls).toBeGreaterThan(0);
  });

  it('refuses a book that would take the month past the hard limit', async () => {
    const small = await createTestContext({
      now: () => NOW,
      env: { BIBLE_API_MONTHLY_HARD_LIMIT: 100 },
    });
    try {
      const admin = await member(small, 'super_admin');
      const response = await small.app.inject({
        method: 'PUT',
        url: '/admin/monthly-books/2026-12',
        headers: { authorization: `Bearer ${admin.token}` },
        payload: { books: ['PSA'] },
      });
      expect(response.statusCode).toBe(409);
      expect(response.json<{ error: { code: string } }>().error.code).toBe(
        'errors.bibleBudgetExceeded',
      );
    } finally {
      await closeTestContext(small);
    }
  });

  it('shows the app the daily readings and opens only the segment in force', async () => {
    const user = await member(ctx, 'visitor');
    const empty = await ctx.app.inject({
      method: 'GET',
      url: '/bible/monthly-book',
      headers: { authorization: `Bearer ${user.token}` },
    });
    expect(empty.json<MonthlyBookResponse>().book).toBeNull();

    const plan = await new MonthlyBookService(ctx.db).set('2026-11', ['GEN'], NOW);
    const response = await ctx.app.inject({
      method: 'GET',
      url: '/bible/monthly-book',
      headers: { authorization: `Bearer ${user.token}` },
    });
    const book = response.json<MonthlyBookResponse>().book;
    const inForce = plan.segments.find(
      (s) => s.activeFrom <= '2026-11-15' && '2026-11-15' < s.activeTo,
    );
    expect(book?.currentSegment).toBe(inForce?.segmentNumber);
    expect(book?.days).toHaveLength(30);
    expect(book?.today).toBe('2026-11-15');
    const open = book?.days.filter((day) => day.open).map((day) => day.date) ?? [];
    // Days of the segment in force, up to today.
    expect(open).toEqual(
      plan.days
        .filter((day) => day.segmentNumber === inForce?.segmentNumber && day.date <= '2026-11-15')
        .map((day) => day.date),
    );
    expect(book?.days[0]?.chapters[0]?.reference).toBe('GEN.1.1-GEN.1.31');
    expect(book?.totalMinutes).toBeGreaterThan(200);
  });

  it('adds the book of the month to the usage projection', async () => {
    const admin = await member(ctx, 'super_admin');
    await new MonthlyBookService(ctx.db).set('2026-11', ['RUT'], NOW);
    const response = await ctx.app.inject({
      method: 'GET',
      url: '/admin/bible/usage',
      headers: { authorization: `Bearer ${admin.token}` },
    });
    const usage = response.json<BibleUsageResponse>();
    // Ruth: 4 chapters, 2 versions, one 30-day segment fetched twice (28-day refresh).
    expect(usage.monthlyBookWorstCase).toBe(16);
    expect(usage.worstCaseMonthlyCalls).toBe(16);
  });
});

describe('crisis resources', () => {
  it('is edited only by the super admin and needs a phone or a link', async () => {
    const admin = await member(ctx, 'super_admin');
    const pastor = await member(ctx, 'pastor', await createChurch(ctx.db));
    const payload = { country: 'mx', name: 'Línea de prueba', phone: '000 000 0000', url: null };

    const denied = await ctx.app.inject({
      method: 'POST',
      url: '/admin/crisis-resources',
      headers: { authorization: `Bearer ${pastor.token}` },
      payload,
    });
    expect(denied.statusCode).toBe(403);

    const invalid = await ctx.app.inject({
      method: 'POST',
      url: '/admin/crisis-resources',
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { ...payload, phone: '', url: '' },
    });
    expect(invalid.statusCode).toBe(400);

    const created = await ctx.app.inject({
      method: 'POST',
      url: '/admin/crisis-resources',
      headers: { authorization: `Bearer ${admin.token}` },
      payload,
    });
    expect(created.statusCode).toBe(201);
    const { id, country } = created.json<{ id: string; country: string }>();
    expect(country).toBe('MX');

    const updated = await ctx.app.inject({
      method: 'PUT',
      url: `/admin/crisis-resources/${id}`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { ...payload, url: 'https://example.test/ayuda' },
    });
    expect(updated.json<{ url: string }>().url).toBe('https://example.test/ayuda');

    const removed = await ctx.app.inject({
      method: 'DELETE',
      url: `/admin/crisis-resources/${id}`,
      headers: { authorization: `Bearer ${admin.token}` },
    });
    expect(removed.statusCode).toBe(204);
    expect(await ctx.db.crisisResource.count()).toBe(0);
  });

  it("uses the church's country and contact, or the device's country without a church", async () => {
    await ctx.db.crisisResource.createMany({
      data: [
        { country: 'MX', name: 'Ayuda MX', phone: '111' },
        { country: 'US', name: 'Help US', url: 'https://example.test/help' },
      ],
    });
    const churchId = await createChurch(ctx.db);
    const inChurch = await member(ctx, 'member', churchId);
    const visitor = await member(ctx, 'visitor');

    const church = await ctx.app.inject({
      method: 'GET',
      url: '/crisis?country=US',
      headers: { authorization: `Bearer ${inChurch.token}` },
    });
    const churchBody = church.json<CrisisResponse>();
    expect(churchBody.country).toBe('MX');
    expect(churchBody.resources.map((r) => r.name)).toEqual(['Ayuda MX']);
    expect(churchBody.church?.contactEmail).toContain('@example.com');

    const device = await ctx.app.inject({
      method: 'GET',
      url: '/crisis?country=us',
      headers: { authorization: `Bearer ${visitor.token}` },
    });
    expect(device.json<CrisisResponse>()).toMatchObject({
      country: 'US',
      church: null,
      resources: [{ name: 'Help US' }],
    });

    const unknown = await ctx.app.inject({
      method: 'GET',
      url: '/crisis',
      headers: { authorization: `Bearer ${visitor.token}` },
    });
    expect(unknown.json<CrisisResponse>()).toEqual({ country: null, resources: [], church: null });
  });
});

describe('account deletion', () => {
  it('needs the password and removes the account with its private data', async () => {
    const churchId = await createChurch(ctx.db);
    const user = await member(ctx, 'member', churchId);
    await ctx.db.prayerRequest.create({
      data: { churchId, userId: user.id, body: { sealed: 'x' }, visibility: 'pastor_only' },
    });

    const wrong = await ctx.app.inject({
      method: 'DELETE',
      url: '/me',
      headers: { authorization: `Bearer ${user.token}` },
      payload: { password: 'not-the-password' },
    });
    expect(wrong.statusCode).toBe(403);
    expect(wrong.json<{ error: { code: string } }>().error.code).toBe('errors.wrongPassword');

    const deleted = await ctx.app.inject({
      method: 'DELETE',
      url: '/me',
      headers: { authorization: `Bearer ${user.token}` },
      payload: { password: VALID_PASSWORD },
    });
    expect(deleted.statusCode).toBe(204);
    expect(await ctx.db.user.count({ where: { id: user.id } })).toBe(0);
    expect(await ctx.db.prayerRequest.count()).toBe(0);

    const after = await ctx.app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${user.token}` },
    });
    expect(after.statusCode).toBe(401);
  });

  it('keeps the last pastor until someone else leads the church', async () => {
    const pastor = await member(ctx, 'pastor', await createChurch(ctx.db));
    const response = await ctx.app.inject({
      method: 'DELETE',
      url: '/me',
      headers: { authorization: `Bearer ${pastor.token}` },
      payload: { password: VALID_PASSWORD },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('errors.lastPastor');
  });

  it('withdraws a church application that is still pending', async () => {
    const applicant = await member(ctx, 'visitor');
    const pending = await createChurch(ctx.db, { status: 'pending' });
    await ctx.db.church.update({ where: { id: pending }, data: { applicantId: applicant.id } });

    const response = await ctx.app.inject({
      method: 'DELETE',
      url: '/me',
      headers: { authorization: `Bearer ${applicant.token}` },
      payload: { password: VALID_PASSWORD },
    });
    expect(response.statusCode).toBe(204);
    expect(await ctx.db.church.count({ where: { id: pending } })).toBe(0);
  });
});
