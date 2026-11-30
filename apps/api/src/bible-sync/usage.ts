import { BIBLE_VERSION_CODES, type BibleUsageResponse } from '@bibleapp/shared';
import type { Db } from '../db';
import type { PassageCacheStore } from './cache-store';
import { MonthlyBookService, monthlyBookCalls } from './monthly-book';
import {
  API_BIBLE_PLAN_MONTHLY_LIMIT,
  daysToMs,
  MAX_CACHE_AGE_DAYS,
  monthKey,
  REFRESH_AFTER_DAYS,
  startOfNextMonth,
} from './constants';
import type { QuotaGuard } from './quota';
import type { RequiredPassagesProvider } from './required-passages';

/** Reference series size from CLAUDE.md section 8: 5 days × 5 passages. */
const PASSAGES_PER_SERIES = 25;
/** With a 28-day cycle a pair can be refreshed twice in a 31-day month. */
const WORST_CASE_CALLS_PER_PAIR = 2;

/** Calls a pair will need from `dueAt` until the month ends, one every 28 days. */
export function callsUntil(dueAt: Date, monthEnd: Date): number {
  if (dueAt >= monthEnd) return 0;
  return 1 + Math.floor((monthEnd.getTime() - 1 - dueAt.getTime()) / daysToMs(REFRESH_AFTER_DAYS));
}

export interface UsageDeps {
  db: Db;
  quota: QuotaGuard;
  store: PassageCacheStore;
  requiredPassages: RequiredPassagesProvider;
}

export async function bibleUsage(
  { db, quota, store, requiredPassages }: UsageDeps,
  now: Date = new Date(),
): Promise<BibleUsageResponse> {
  const [used, required, versions, cache, maxBlocks, runs] = await Promise.all([
    quota.used(now),
    requiredPassages(db),
    db.bibleVersion.findMany({ orderBy: { code: 'asc' } }),
    db.passageCache.findMany({
      select: { passageId: true, bibleVersionId: true, fetchedAt: true },
    }),
    store.maxBlockByVersion(),
    db.bibleSyncRun.findMany({ orderBy: { startedAt: 'desc' }, take: 20 }),
  ]);

  const activeVersions = versions.filter((version) => version.active);
  const fetchedAt = new Map(
    cache.map((row) => [`${row.passageId}:${row.bibleVersionId}`, row.fetchedAt]),
  );
  const monthEnd = startOfNextMonth(now);
  let remaining = 0;
  for (const passage of required) {
    for (const version of activeVersions) {
      const last = fetchedAt.get(`${passage.id}:${version.id}`);
      const dueAt = last ? new Date(last.getTime() + daysToMs(REFRESH_AFTER_DAYS)) : now;
      remaining += callsUntil(dueAt < now ? now : dueAt, monthEnd);
    }
  }

  const versionCount = activeVersions.length || BIBLE_VERSION_CODES.length;
  const book = await new MonthlyBookService(db).current(now);
  const monthlyBookWorstCase = book ? monthlyBookCalls(book, versionCount) : 0;
  if (book) {
    const today = now.toISOString().slice(0, 10);
    const chapters = await db.passage.findMany({
      where: { reference: { in: book.openChapters.map((item) => item.reference) } },
      select: { id: true },
    });
    for (const segment of book.segments) {
      const segmentEnd = new Date(`${segment.activeTo}T00:00:00Z`);
      const end = segmentEnd < monthEnd ? segmentEnd : monthEnd;
      if (segment.segmentNumber === book.currentSegment) {
        for (const chapter of chapters) {
          for (const version of activeVersions) {
            const last = fetchedAt.get(`${chapter.id}:${version.id}`);
            const dueAt = last ? new Date(last.getTime() + daysToMs(REFRESH_AFTER_DAYS)) : now;
            remaining += callsUntil(dueAt < now ? now : dueAt, end);
          }
        }
      } else if (segment.activeFrom > today) {
        const chapterCount = segment.toChapter - segment.fromChapter + 1;
        const start = new Date(`${segment.activeFrom}T00:00:00Z`);
        remaining += chapterCount * activeVersions.length * callsUntil(start, end);
      }
    }
  }
  const requiredPairs = required.length * activeVersions.length;
  const worstCaseMonthlyCalls = requiredPairs * WORST_CASE_CALLS_PER_PAIR + monthlyBookWorstCase;
  const callsPerSeries = PASSAGES_PER_SERIES * versionCount * WORST_CASE_CALLS_PER_PAIR;
  const staleBefore = now.getTime() - daysToMs(MAX_CACHE_AGE_DAYS);

  const [pending, failed, sentLast24h] = await Promise.all([
    db.fumsQueue.count({ where: { sentAt: null, failedAt: null } }),
    db.fumsQueue.count({ where: { failedAt: { not: null } } }),
    db.fumsQueue.count({ where: { sentAt: { gte: new Date(now.getTime() - daysToMs(1)) } } }),
  ]);

  return {
    month: monthKey(now),
    used,
    hardLimit: quota.limit,
    planLimit: API_BIBLE_PLAN_MONTHLY_LIMIT,
    projectedMonthTotal: used + remaining,
    requiredPairs,
    worstCaseMonthlyCalls,
    monthlyBookWorstCase,
    additionalSeriesCapacity: Math.max(
      0,
      Math.floor((quota.limit - worstCaseMonthlyCalls) / callsPerSeries),
    ),
    versions: versions.map((version) => ({
      code: version.code,
      configured: version.active,
      copyrightText: version.copyrightText,
      cachedPassages: cache.filter((row) => row.bibleVersionId === version.id).length,
      maxConsecutiveBlock: maxBlocks.get(version.id) ?? 0,
    })),
    stalePassages: cache.filter((row) => row.fetchedAt.getTime() <= staleBefore).length,
    fums: { pending, failed, sentLast24h },
    recentRuns: runs.map((run) => ({
      id: run.id,
      kind: run.kind,
      status: run.status,
      plannedCalls: run.plannedCalls,
      madeCalls: run.madeCalls,
      details: run.details,
      startedAt: run.startedAt.toISOString(),
      finishedAt: run.finishedAt?.toISOString() ?? null,
    })),
  };
}
