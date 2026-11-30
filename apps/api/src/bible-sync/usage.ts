import { BIBLE_VERSION_CODES, type BibleUsageResponse, segmentOn } from '@bibleapp/shared';
import type { Db } from '../db';
import type { PassageCacheStore } from './cache-store';
import { MonthlyBookService, publishedSummaryPassages } from './monthly-book';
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
  const monthly = new MonthlyBookService(db);
  const plan = await monthly.plan(monthKey(now));
  const monthlyBookWorstCase = plan ? monthly.calls(plan, versionCount) : 0;
  if (plan) {
    const today = now.toISOString().slice(0, 10);
    const current = segmentOn(plan.segments, today);
    const chaptersOf = (segmentNumber: number) =>
      plan.days
        .filter((day) => day.segmentNumber === segmentNumber)
        .flatMap((day) => day.chapters.map((item) => item.reference));
    // What is cached now: the current segment until it ends, the summary until the month ends.
    const cachedUntil = new Map<string, Date>();
    for (const reference of publishedSummaryPassages(plan)) cachedUntil.set(reference, monthEnd);
    if (current) {
      const segmentEnd = new Date(`${current.activeTo}T00:00:00Z`);
      for (const reference of chaptersOf(current.segmentNumber)) {
        cachedUntil.set(reference, segmentEnd < monthEnd ? segmentEnd : monthEnd);
      }
    }
    const passages = await db.passage.findMany({
      where: { reference: { in: [...cachedUntil.keys()] } },
      select: { id: true, reference: true },
    });
    for (const passage of passages) {
      const end = cachedUntil.get(passage.reference) ?? monthEnd;
      for (const version of activeVersions) {
        const last = fetchedAt.get(`${passage.id}:${version.id}`);
        const dueAt = last ? new Date(last.getTime() + daysToMs(REFRESH_AFTER_DAYS)) : now;
        remaining += callsUntil(dueAt < now ? now : dueAt, end);
      }
    }
    for (const segment of plan.segments.filter((item) => item.activeFrom > today)) {
      const start = new Date(`${segment.activeFrom}T00:00:00Z`);
      const segmentEnd = new Date(`${segment.activeTo}T00:00:00Z`);
      remaining +=
        chaptersOf(segment.segmentNumber).length *
        activeVersions.length *
        callsUntil(start, segmentEnd < monthEnd ? segmentEnd : monthEnd);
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
