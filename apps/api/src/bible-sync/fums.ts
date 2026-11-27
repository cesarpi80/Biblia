import { createHash } from 'node:crypto';
import type { PassageViewsInput } from '@bibleapp/shared';
import type { Db } from '../db';
import { daysToMs, FUMS_REPORT_URL } from './constants';

/** FUMS receives a SHA-256 of the user id, never the id itself. */
export function fumsUserRef(userId: string): string {
  return createHash('sha256').update(userId).digest('hex');
}

/** Queues one FUMS view per shown passage that carries a token. */
export async function enqueueViews(
  db: Db,
  userId: string,
  input: PassageViewsInput,
  viewedAt: Date = new Date(),
): Promise<number> {
  const rows = await db.passageCache.findMany({
    where: { id: { in: input.cacheIds }, fumsToken: { not: null } },
    select: { fumsToken: true },
  });
  const userRef = fumsUserRef(userId);
  const data = rows.flatMap((row) =>
    row.fumsToken
      ? [
          {
            fumsToken: row.fumsToken,
            userRef,
            deviceId: input.deviceId,
            sessionId: input.sessionId,
            viewedAt,
          },
        ]
      : [],
  );
  if (data.length === 0) return 0;
  const { count } = await db.fumsQueue.createMany({ data });
  return count;
}

export interface DispatchFumsOptions {
  db: Db;
  fetch?: typeof fetch;
  now?: () => Date;
  reportUrl?: string;
  /** Rows taken from the queue per dispatch. */
  batchSize?: number;
  /** Tokens per HTTP request (sent as repeated `t` parameters). */
  tokensPerRequest?: number;
  /** After this many failed attempts a row is marked failed and left alone. */
  maxAttempts?: number;
  /** Sent rows are deleted after this many days. */
  retainSentDays?: number;
}

export interface DispatchFumsResult {
  sent: number;
  failed: number;
  purged: number;
}

/**
 * Reports queued views with `GET https://fums.api.bible/f3?t=…&dId=…&sId=…&uId=…`
 * (https://docs.api.bible/resources/fair-use), grouping by device, session and user.
 */
export async function dispatchFums({
  db,
  fetch: fetchFn = globalThis.fetch,
  now = () => new Date(),
  reportUrl = FUMS_REPORT_URL,
  batchSize = 500,
  tokensPerRequest = 50,
  maxAttempts = 10,
  retainSentDays = 30,
}: DispatchFumsOptions): Promise<DispatchFumsResult> {
  const pending = await db.fumsQueue.findMany({
    where: { sentAt: null, failedAt: null },
    orderBy: { viewedAt: 'asc' },
    take: batchSize,
  });

  const groups = new Map<string, typeof pending>();
  for (const row of pending) {
    const key = `${row.deviceId}|${row.sessionId}|${row.userRef}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  let sent = 0;
  let failed = 0;
  for (const rows of groups.values()) {
    for (let i = 0; i < rows.length; i += tokensPerRequest) {
      const chunk = rows.slice(i, i + tokensPerRequest);
      const first = chunk[0];
      if (!first) continue;
      const url = new URL(reportUrl);
      for (const row of chunk) url.searchParams.append('t', row.fumsToken);
      url.searchParams.set('dId', first.deviceId);
      url.searchParams.set('sId', first.sessionId);
      url.searchParams.set('uId', first.userRef);

      let ok: boolean;
      try {
        ok = (await fetchFn(url, { method: 'GET' })).ok;
      } catch {
        ok = false;
      }

      const ids = chunk.map((row) => row.id);
      if (ok) {
        await db.fumsQueue.updateMany({ where: { id: { in: ids } }, data: { sentAt: now() } });
        sent += chunk.length;
      } else {
        await db.fumsQueue.updateMany({
          where: { id: { in: ids } },
          data: { attempts: { increment: 1 } },
        });
        await db.fumsQueue.updateMany({
          where: { id: { in: ids }, attempts: { gte: maxAttempts } },
          data: { failedAt: now() },
        });
        failed += chunk.length;
      }
    }
  }

  const { count: purged } = await db.fumsQueue.deleteMany({
    where: { sentAt: { lt: new Date(now().getTime() - daysToMs(retainSentDays)) } },
  });
  return { sent, failed, purged };
}
