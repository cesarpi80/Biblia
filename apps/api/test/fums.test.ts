import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { daysToMs } from '../src/bible-sync/constants';
import { dispatchFums } from '../src/bible-sync/fums';
import { createDb, type Db } from '../src/db';
import { createFakeApiBible } from './fake-api-bible';
import { resetDb } from './helpers';
import { testEnv } from './test-env';

let db: Db;
const NOW = new Date('2026-11-15T12:00:00Z');
const REPORT_URL = 'https://fums.test/f3';

beforeAll(() => {
  db = createDb(testEnv.DATABASE_URL);
});
afterAll(async () => {
  await db.$disconnect();
});
beforeEach(async () => {
  await resetDb(db);
});

async function queue(token: string, deviceId: string, sessionId = 'session-1') {
  return db.fumsQueue.create({
    data: { fumsToken: token, userRef: 'hashed-user', deviceId, sessionId, viewedAt: NOW },
  });
}

describe('dispatchFums', () => {
  it('sends tokens in batches per device and session and marks them sent', async () => {
    await queue('t1', 'device-a');
    await queue('t2', 'device-a');
    await queue('t3', 'device-b');
    const fake = createFakeApiBible(() => new Response(null, { status: 200 }));

    const result = await dispatchFums({
      db,
      fetch: fake.fetch,
      now: () => NOW,
      reportUrl: REPORT_URL,
    });

    expect(result).toEqual({ sent: 3, failed: 0, purged: 0 });
    expect(fake.calls).toHaveLength(2);
    const deviceA = fake.calls.find((url) => url.searchParams.get('dId') === 'device-a');
    expect(deviceA?.origin + (deviceA?.pathname ?? '')).toBe(REPORT_URL);
    expect(deviceA?.searchParams.getAll('t')).toEqual(['t1', 't2']);
    expect(deviceA?.searchParams.get('sId')).toBe('session-1');
    expect(deviceA?.searchParams.get('uId')).toBe('hashed-user');
    expect(await db.fumsQueue.count({ where: { sentAt: null } })).toBe(0);
  });

  it('splits large groups into several requests', async () => {
    for (let i = 0; i < 5; i += 1) await queue(`t${i}`, 'device-a');
    const fake = createFakeApiBible(() => new Response(null, { status: 200 }));

    await dispatchFums({ db, fetch: fake.fetch, reportUrl: REPORT_URL, tokensPerRequest: 2 });

    expect(fake.calls.map((url) => url.searchParams.getAll('t').length)).toEqual([2, 2, 1]);
  });

  it('retries failures later and gives up after the maximum attempts', async () => {
    await queue('t1', 'device-a');
    const failing = createFakeApiBible(() => new Response(null, { status: 503 }));
    const options = { db, fetch: failing.fetch, reportUrl: REPORT_URL, maxAttempts: 2 };

    expect(await dispatchFums(options)).toMatchObject({ sent: 0, failed: 1 });
    expect(await db.fumsQueue.findFirstOrThrow()).toMatchObject({ attempts: 1, failedAt: null });

    await dispatchFums(options);
    const row = await db.fumsQueue.findFirstOrThrow();
    expect(row.attempts).toBe(2);
    expect(row.failedAt).not.toBeNull();

    await dispatchFums(options);
    expect(failing.calls).toHaveLength(2);
  });

  it('purges rows sent more than 30 days ago', async () => {
    const row = await queue('t1', 'device-a');
    await db.fumsQueue.update({
      where: { id: row.id },
      data: { sentAt: new Date(NOW.getTime() - daysToMs(31)) },
    });

    const result = await dispatchFums({ db, now: () => NOW, reportUrl: REPORT_URL });

    expect(result.purged).toBe(1);
    expect(await db.fumsQueue.count()).toBe(0);
  });
});
