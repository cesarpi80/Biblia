import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BibleApiClient, BibleApiError } from '../src/bible-sync/client';
import { QuotaGuard } from '../src/bible-sync/quota';
import { createDb, type Db } from '../src/db';
import { createFakeApiBible, passageResponse } from './fake-api-bible';
import { resetDb } from './helpers';
import { testEnv } from './test-env';

let db: Db;
const NOW = new Date('2026-11-15T12:00:00Z');

beforeAll(() => {
  db = createDb(testEnv.DATABASE_URL);
});
afterAll(async () => {
  await db.$disconnect();
});
beforeEach(async () => {
  await resetDb(db);
});

async function setUsed(count: number): Promise<void> {
  await db.bibleApiCall.create({ data: { month: '2026-11', count } });
}

function makeClient(fetchFn: typeof fetch, hardLimit = 4500) {
  const sleeps: number[] = [];
  const quota = new QuotaGuard(db, hardLimit);
  const client = new BibleApiClient({
    baseUrl: 'https://api-bible.test/v1',
    apiKey: 'secret-key',
    quota,
    fetch: fetchFn,
    now: () => NOW,
    sleep: (ms) => {
      sleeps.push(ms);
      return Promise.resolve();
    },
  });
  return { client, quota, sleeps };
}

describe('monthly quota (hard limit 4,500)', () => {
  it('counts each reservation and refuses once the limit is reached', async () => {
    const quota = new QuotaGuard(db, 3);
    const results = [];
    for (let i = 0; i < 5; i += 1) results.push(await quota.reserveCall(NOW));

    expect(results).toEqual([true, true, true, false, false]);
    expect(await quota.used(NOW)).toBe(3);
  });

  it('never lets concurrent callers pass 4,500', async () => {
    await setUsed(4495);
    const quota = new QuotaGuard(db, 4500);

    const results = await Promise.all(Array.from({ length: 20 }, () => quota.reserveCall(NOW)));

    expect(results.filter(Boolean)).toHaveLength(5);
    expect(await quota.used(NOW)).toBe(4500);
  });

  it('keeps a separate count per calendar month', async () => {
    await setUsed(4500);
    const quota = new QuotaGuard(db, 4500);

    expect(await quota.reserveCall(NOW)).toBe(false);
    expect(await quota.reserveCall(new Date('2026-12-01T00:00:00Z'))).toBe(true);
  });
});

describe('BibleApiClient', () => {
  it('requests the passage with the api-key header and counts one call', async () => {
    const fake = createFakeApiBible();
    const { client, quota } = makeClient(fake.fetch);

    const passage = await client.getPassage('bible-1', 'MAT.6.25-MAT.6.34');

    expect(fake.calls).toHaveLength(1);
    const url = fake.calls[0];
    expect(url?.pathname).toBe('/v1/bibles/bible-1/passages/MAT.6.25-MAT.6.34');
    expect(url?.searchParams.get('content-type')).toBe('json');
    expect(fake.lastHeaders()?.get('api-key')).toBe('secret-key');
    expect(passage).toMatchObject({
      verseCount: 10,
      fumsToken: 'fums-bible-1-MAT.6.25-MAT.6.34',
      copyright: 'Fake copyright for bible-1',
    });
    expect(await quota.used(NOW)).toBe(1);
  });

  it('retries server errors with growing waits and counts every attempt', async () => {
    const fake = createFakeApiBible((url, index) =>
      index < 2 ? new Response('busy', { status: 503 }) : passageResponse('b', 'JHN.3.16'),
    );
    const { client, quota, sleeps } = makeClient(fake.fetch);

    await client.getPassage('b', 'JHN.3.16');

    expect(fake.calls).toHaveLength(3);
    expect(sleeps).toEqual([1000, 2000]);
    expect(await quota.used(NOW)).toBe(3);
  });

  it('gives up after 3 retries', async () => {
    const fake = createFakeApiBible(() => {
      throw new TypeError('network down');
    });
    const { client, sleeps } = makeClient(fake.fetch);

    await expect(client.getPassage('b', 'JHN.3.16')).rejects.toMatchObject({ kind: 'network' });
    expect(fake.calls).toHaveLength(4);
    expect(sleeps).toEqual([1000, 2000, 4000]);
  });

  it('does not retry client errors', async () => {
    const fake = createFakeApiBible(() => new Response('nope', { status: 403 }));
    const { client } = makeClient(fake.fetch);

    await expect(client.getPassage('b', 'JHN.3.16')).rejects.toMatchObject({
      kind: 'http',
      status: 403,
    });
    expect(fake.calls).toHaveLength(1);
  });

  it('makes no request at all once the month reached 4,500', async () => {
    await setUsed(4500);
    const fake = createFakeApiBible();
    const { client } = makeClient(fake.fetch);

    await expect(client.getPassage('b', 'JHN.3.16')).rejects.toMatchObject({
      kind: 'quota_exhausted',
    });
    expect(fake.calls).toHaveLength(0);
  });

  it('stops retrying when the limit is hit mid-way', async () => {
    await setUsed(4498);
    const fake = createFakeApiBible(() => new Response('busy', { status: 500 }));
    const { client, quota } = makeClient(fake.fetch);

    const error: unknown = await client.getPassage('b', 'JHN.3.16').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(BibleApiError);
    expect((error as BibleApiError).kind).toBe('quota_exhausted');
    expect(fake.calls).toHaveLength(2);
    expect(await quota.used(NOW)).toBe(4500);
  });

  it('rejects a truncated passage', async () => {
    const fake = createFakeApiBible(() => passageResponse('b', 'GEN.1.1-GEN.1.10'));
    const { client } = makeClient(fake.fetch);

    await expect(client.getPassage('b', 'GEN.1.1-GEN.2.25')).rejects.toMatchObject({
      kind: 'invalid_response',
    });
  });

  it('accepts a single verse that API.Bible names without its range', async () => {
    const fake = createFakeApiBible(() => passageResponse('b', '1PE.5.7'));
    const { client } = makeClient(fake.fetch);

    const passage = await client.getPassage('b', '1PE.5.7-1PE.5.7');
    expect(passage.reference).toBe('1PE.5.7-1PE.5.7');
  });

  it('returns a null FUMS token when the response has none', async () => {
    const fake = createFakeApiBible(() => passageResponse('b', 'JHN.3.16', false));
    const { client } = makeClient(fake.fetch);

    expect((await client.getPassage('b', 'JHN.3.16')).fumsToken).toBeNull();
  });
});
