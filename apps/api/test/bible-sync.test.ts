import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CacheBlockLimitError, PassageCacheStore } from '../src/bible-sync/cache-store';
import { BibleApiClient } from '../src/bible-sync/client';
import { daysToMs } from '../src/bible-sync/constants';
import { QuotaGuard } from '../src/bible-sync/quota';
import { readPassages } from '../src/bible-sync/reader';
import { allPassagesProvider } from '../src/bible-sync/required-passages';
import { BibleSyncService } from '../src/bible-sync/sync';
import { type BibleVersionIds, ensureBibleVersions } from '../src/bible-sync/versions';
import { createDb, type Db } from '../src/db';
import { createFakeApiBible, createPassage, type FakeApiBible, noSleep } from './fake-api-bible';
import { resetDb } from './helpers';
import { testEnv } from './test-env';

let db: Db;
const NOW = new Date('2026-11-15T03:00:00Z');
const VERSION_IDS = { RVR1960: 'bible-rvr', KJV: 'bible-kjv' };

beforeAll(() => {
  db = createDb(testEnv.DATABASE_URL);
});
afterAll(async () => {
  await db.$disconnect();
});
beforeEach(async () => {
  await resetDb(db);
});

function makeSync(
  fake: FakeApiBible | null,
  {
    hardLimit = 4500,
    now = NOW,
    versionIds = VERSION_IDS,
  }: { hardLimit?: number; now?: Date; versionIds?: BibleVersionIds } = {},
) {
  const quota = new QuotaGuard(db, hardLimit);
  const store = new PassageCacheStore(db);
  const client = fake
    ? new BibleApiClient({
        baseUrl: 'https://api-bible.test/v1',
        apiKey: 'k',
        quota,
        fetch: fake.fetch,
        sleep: noSleep,
        now: () => now,
      })
    : null;
  const sync = new BibleSyncService({
    db,
    client,
    quota,
    store,
    requiredPassages: allPassagesProvider,
    versionIds,
    now: () => now,
  });
  return { sync, quota, store };
}

async function cacheCount(): Promise<number> {
  return db.passageCache.count();
}

describe('BibleSyncService', () => {
  it('fetches every passage in both versions and stores token and copyright', async () => {
    await createPassage(db, 'MAT.6.25-MAT.6.34');
    await createPassage(db, 'PSA.23.1-PSA.23.6');
    const fake = createFakeApiBible();
    const { sync, quota } = makeSync(fake);

    const result = await sync.run();

    expect(result).toMatchObject({ status: 'completed', plannedCalls: 4, madeCalls: 4 });
    expect(fake.calls).toHaveLength(4);
    expect(await quota.used(NOW)).toBe(4);
    const rows = await db.passageCache.findMany({ include: { bibleVersion: true } });
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => row.fumsToken?.startsWith('fums-'))).toBe(true);
    const rvr = await db.bibleVersion.findUniqueOrThrow({ where: { code: 'RVR1960' } });
    expect(rvr.copyrightText).toBe('Fake copyright for bible-rvr');
  });

  it('records a skipped run and calls nothing when API.Bible is not configured', async () => {
    await createPassage(db, 'JHN.3.16');
    const { sync } = makeSync(null);

    const result = await sync.run();

    expect(result.status).toBe('skipped_not_configured');
    expect(await cacheCount()).toBe(0);
  });

  it('does not start when the month would pass 4,500, and records the breakdown', async () => {
    for (const ref of ['JHN.3.16', 'ROM.8.28', 'PHP.4.6-PHP.4.7']) await createPassage(db, ref);
    await db.bibleApiCall.create({ data: { month: '2026-11', count: 4495 } });
    const fake = createFakeApiBible();
    const { sync } = makeSync(fake);

    const result = await sync.run();

    expect(result.status).toBe('skipped_budget');
    expect(fake.calls).toHaveLength(0);
    const run = await db.bibleSyncRun.findUniqueOrThrow({ where: { id: result.runId } });
    expect(run.details).toMatchObject({
      usedBefore: 4495,
      needed: 6,
      hardLimit: 4500,
      missing: 6,
      byVersion: { RVR1960: 3, KJV: 3 },
    });
  });

  it('refreshes entries that reach 28 days and leaves younger ones', async () => {
    const old = await createPassage(db, 'JHN.3.16');
    const young = await createPassage(db, 'ROM.8.28');
    await makeSync(createFakeApiBible(), {
      now: new Date(NOW.getTime() - daysToMs(28)),
    }).sync.run();
    await db.passageCache.updateMany({
      where: { passageId: young.id },
      data: { fetchedAt: new Date(NOW.getTime() - daysToMs(27)) },
    });

    const fake = createFakeApiBible();
    const result = await makeSync(fake).sync.run();

    expect(result.plannedCalls).toBe(2);
    expect(fake.calls.map((url) => url.pathname).sort()).toEqual([
      '/v1/bibles/bible-kjv/passages/JHN.3.16',
      '/v1/bibles/bible-rvr/passages/JHN.3.16',
    ]);
    const refreshed = await db.passageCache.findMany({ where: { passageId: old.id } });
    expect(refreshed.every((row) => row.fetchedAt.getTime() === NOW.getTime())).toBe(true);
  });

  it('deletes cached passages that are no longer required', async () => {
    const keep = await createPassage(db, 'JHN.3.16');
    const drop = await createPassage(db, 'ROM.8.28');
    await makeSync(createFakeApiBible()).sync.run();

    const quota = new QuotaGuard(db, 4500);
    const sync = new BibleSyncService({
      db,
      client: new BibleApiClient({
        baseUrl: 'https://api-bible.test/v1',
        apiKey: 'k',
        quota,
        fetch: createFakeApiBible().fetch,
        sleep: noSleep,
        now: () => NOW,
      }),
      quota,
      store: new PassageCacheStore(db),
      requiredPassages: () => db.passage.findMany({ where: { id: keep.id } }),
      versionIds: VERSION_IDS,
      now: () => NOW,
    });
    const result = await sync.run();

    const run = await db.bibleSyncRun.findUniqueOrThrow({ where: { id: result.runId } });
    expect(run.details).toMatchObject({ deleted: 2 });
    expect(await db.passageCache.count({ where: { passageId: drop.id } })).toBe(0);
    expect(await db.passageCache.count({ where: { passageId: keep.id } })).toBe(2);
  });

  it('never caches a block of more than 500 consecutive verses', async () => {
    await createPassage(db, 'PSA.1.1-PSA.1.300');
    await createPassage(db, 'PSA.1.301-PSA.1.500');
    await createPassage(db, 'PSA.1.501-PSA.1.501');
    await createPassage(db, 'JHN.3.16');
    const { sync, store } = makeSync(createFakeApiBible());

    const result = await sync.run();

    expect(result.status).toBe('completed_with_errors');
    const run = await db.bibleSyncRun.findUniqueOrThrow({ where: { id: result.runId } });
    expect(run.details).toMatchObject({
      blockLimitSkipped: expect.arrayContaining(['KJV PSA.1.501-PSA.1.501']) as unknown,
    });
    const blocks = await store.maxBlockByVersion();
    expect([...blocks.values()].every((size) => size <= 500)).toBe(true);
    expect([...blocks.values()]).toContain(500);
  });

  it('refuses a cache write that would exceed 500, even outside the sync', async () => {
    const [version] = await ensureBibleVersions(db, VERSION_IDS);
    if (!version) throw new Error('no version');
    const store = new PassageCacheStore(db);
    const big = await createPassage(db, 'PSA.1.1-PSA.1.500');
    const next = await createPassage(db, 'PSA.1.501-PSA.1.501');
    const base = { bibleVersionId: version.id, content: {}, fumsToken: null, fetchedAt: NOW };
    await store.save({ ...base, passage: big, verseCount: 500 });

    await expect(store.save({ ...base, passage: next, verseCount: 1 })).rejects.toBeInstanceOf(
      CacheBlockLimitError,
    );
    expect(await cacheCount()).toBe(1);
  });

  it('keeps serving cache under 30 days while the API fails, then withholds it', async () => {
    await createPassage(db, 'JHN.3.16');
    const fetchedAt = new Date(NOW.getTime() - daysToMs(29));
    await makeSync(createFakeApiBible(), { now: fetchedAt }).sync.run();

    const failing = createFakeApiBible(() => new Response('down', { status: 500 }));
    const result = await makeSync(failing).sync.run();

    expect(result.status).toBe('completed_with_errors');
    expect(failing.calls).toHaveLength(8); // 2 versions × (1 attempt + 3 retries)
    const atDay29 = await readPassages(db, ['JHN.3.16'], 'es', NOW);
    expect(atDay29[0]?.available).toBe(true);

    const justPast30 = new Date(fetchedAt.getTime() + daysToMs(30) + 1);
    const atDay30 = await readPassages(db, ['JHN.3.16'], 'es', justPast30);
    expect(atDay30[0]).toEqual({ reference: 'JHN.3.16', version: 'RVR1960', available: false });
  });

  it('on publish fetches only missing passages of that series and deletes nothing', async () => {
    const cached = await createPassage(db, 'JHN.3.16');
    await makeSync(createFakeApiBible()).sync.run();
    const fresh = await createPassage(db, 'ROM.8.28');
    const other = await createPassage(db, 'PSA.23.1-PSA.23.6');

    const fake = createFakeApiBible();
    const result = await makeSync(fake).sync.syncPassages([cached.id, fresh.id]);

    expect(result).toMatchObject({ status: 'completed', plannedCalls: 2 });
    expect(fake.calls.every((url) => url.pathname.endsWith('ROM.8.28'))).toBe(true);
    expect(await db.passageCache.count({ where: { passageId: other.id } })).toBe(0);
    expect(await cacheCount()).toBe(4);
  });
});

describe('Spanish stand-in version (RVR1909)', () => {
  it('serves Spanish with RVR1909 only while RVR1960 has no id', async () => {
    const only1909 = await ensureBibleVersions(db, { RVR1909: 'bible-rvr09', KJV: 'bible-kjv' });
    expect(only1909.map((version) => version.code).sort()).toEqual(['KJV', 'RVR1909']);

    const both = await ensureBibleVersions(db, {
      RVR1960: 'bible-rvr',
      RVR1909: 'bible-rvr09',
      KJV: 'bible-kjv',
    });
    expect(both.map((version) => version.code).sort()).toEqual(['KJV', 'RVR1960']);
  });

  it('names the version it serves and drops RVR1909 once RVR1960 arrives', async () => {
    await createPassage(db, 'JHN.3.16');
    const standIn = { RVR1909: 'bible-rvr09', KJV: 'bible-kjv' };
    const first = createFakeApiBible();
    await makeSync(first, { versionIds: standIn }).sync.run();
    expect(first.calls.map((url) => url.pathname.split('/')[3]).sort()).toEqual([
      'bible-kjv',
      'bible-rvr09',
    ]);
    const [spanish] = await readPassages(db, ['JHN.3.16'], 'es', NOW);
    expect(spanish).toMatchObject({ version: 'RVR1909', available: true });

    const second = createFakeApiBible();
    await makeSync(second, { versionIds: { ...standIn, RVR1960: 'bible-rvr' } }).sync.run();
    // KJV is still fresh: only RVR1960 is fetched, and the RVR1909 copy is gone.
    expect(second.calls.map((url) => url.pathname.split('/')[3])).toEqual(['bible-rvr']);
    const rows = await db.passageCache.findMany({ include: { bibleVersion: true } });
    expect(rows.map((row) => row.bibleVersion.code).sort()).toEqual(['KJV', 'RVR1960']);
    const [after] = await readPassages(db, ['JHN.3.16'], 'es', NOW);
    expect(after).toMatchObject({ version: 'RVR1960', available: true });
  });

  it('answers with no version when nothing serves the language', async () => {
    await ensureBibleVersions(db, { KJV: 'bible-kjv' });
    expect(await readPassages(db, ['JHN.3.16'], 'es', NOW)).toEqual([
      { reference: 'JHN.3.16', version: null, available: false },
    ]);
  });
});
