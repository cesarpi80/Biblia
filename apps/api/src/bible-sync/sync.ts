import { scriptureWordCount } from '@bibleapp/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../db';
import type {
  BibleSyncKind,
  BibleSyncStatus,
  BibleVersion,
  Passage,
  Prisma,
} from '../generated/prisma/client';
import { CacheBlockLimitError, type PassageCacheStore } from './cache-store';
import { BibleApiError, type BibleApiClient } from './client';
import { daysToMs, monthKey, REFRESH_AFTER_DAYS } from './constants';
import { MonthlyBookService } from './monthly-book';
import type { QuotaGuard } from './quota';
import type { RequiredPassagesProvider } from './required-passages';
import { type BibleVersionIds, ensureBibleVersions } from './versions';

interface DuePair {
  passage: Passage;
  version: BibleVersion;
  reason: 'missing' | 'refresh';
}

interface PairFailure {
  reference: string;
  version: string;
  error: string;
  status?: number | undefined;
}

export interface SyncResult {
  runId: string;
  status: BibleSyncStatus;
  plannedCalls: number;
  madeCalls: number;
}

export interface BibleSyncServiceOptions {
  db: Db;
  /** Null when API.Bible is not configured (no key). */
  client: BibleApiClient | null;
  quota: QuotaGuard;
  store: PassageCacheStore;
  requiredPassages: RequiredPassagesProvider;
  versionIds: BibleVersionIds;
  now?: () => Date;
  logger?: Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>;
}

/**
 * Keeps passage_cache in line with the license: fetches missing passages,
 * refreshes those that reach 28 days, drops unused ones, and never starts a
 * run that would take the month past the hard limit.
 */
export class BibleSyncService {
  private readonly now: () => Date;

  constructor(private readonly options: BibleSyncServiceOptions) {
    this.now = options.now ?? (() => new Date());
  }

  /** Daily run (03:00 UTC) or a manual run from the panel. */
  run(kind: Extract<BibleSyncKind, 'scheduled' | 'manual'> = 'scheduled'): Promise<SyncResult> {
    return this.execute(kind, null);
  }

  /** When a series is published: fetch only the passages it is missing. */
  syncPassages(passageIds: readonly string[]): Promise<SyncResult> {
    return this.execute('publish', new Set(passageIds));
  }

  private async execute(kind: BibleSyncKind, only: Set<string> | null): Promise<SyncResult> {
    const { db, client, quota, store, logger } = this.options;
    const startedAt = this.now();
    const run = await db.bibleSyncRun.create({ data: { kind, startedAt } });
    const finish = async (
      status: BibleSyncStatus,
      plannedCalls: number,
      madeCalls: number,
      details: Record<string, unknown>,
    ): Promise<SyncResult> => {
      await db.bibleSyncRun.update({
        where: { id: run.id },
        data: {
          status,
          plannedCalls,
          madeCalls,
          details: details as Prisma.InputJsonValue,
          finishedAt: this.now(),
        },
      });
      return { runId: run.id, status, plannedCalls, madeCalls };
    };

    try {
      const versions = await ensureBibleVersions(db, this.options.versionIds);
      if (!client || versions.length === 0) {
        logger?.warn('API.Bible is not configured; bible sync skipped');
        return await finish('skipped_not_configured', 0, 0, {
          reason: client ? 'no_bible_ids' : 'no_api_key',
        });
      }

      // Study passages plus the chapters of the book-of-the-month segment in force.
      const [studies, monthly] = await Promise.all([
        this.options.requiredPassages(db),
        new MonthlyBookService(db).currentPassages(startedAt),
      ]);
      const required = [...new Map([...studies, ...monthly].map((p) => [p.id, p])).values()];
      // Drop what is no longer used first: when the book of the month moves to its
      // next segment, the old one leaves the cache before the new one arrives.
      const deleted = only ? 0 : await store.deleteUnused(required.map((passage) => passage.id));
      const targets = only ? required.filter((passage) => only.has(passage.id)) : required;
      const due = await this.duePairs(targets, versions, kind === 'publish');

      const usedBefore = await quota.used(startedAt);
      const breakdown = {
        month: monthKey(startedAt),
        usedBefore,
        hardLimit: quota.limit,
        needed: due.length,
        monthlyBookChapters: monthly.length,
        missing: due.filter((pair) => pair.reason === 'missing').length,
        refresh: due.filter((pair) => pair.reason === 'refresh').length,
        byVersion: Object.fromEntries(
          versions.map((v) => [v.code, due.filter((pair) => pair.version.id === v.id).length]),
        ),
      };
      if (usedBefore + due.length > quota.limit) {
        logger?.warn(breakdown, 'bible sync skipped: monthly API.Bible budget would be exceeded');
        return await finish('skipped_budget', due.length, 0, { ...breakdown, deleted });
      }

      const failures: PairFailure[] = [];
      const blockLimitSkipped: string[] = [];
      let quotaExhausted = false;

      for (const pair of due) {
        const label = { reference: pair.passage.reference, version: pair.version.code };
        if (await store.wouldExceedLimit(pair.version.id, pair.passage)) {
          blockLimitSkipped.push(`${label.version} ${label.reference}`);
          continue;
        }
        try {
          const fetched = await client.getPassage(pair.version.apiBibleId, pair.passage.reference);
          await store.save({
            bibleVersionId: pair.version.id,
            passage: pair.passage,
            content: fetched.content,
            verseCount: fetched.verseCount,
            fumsToken: fetched.fumsToken,
            fetchedAt: this.now(),
          });
          // Only the number of words is kept, to time the readings after the cache moves on.
          const wordCount = scriptureWordCount(fetched.content);
          await db.passageWordCount.upsert({
            where: {
              passageId_bibleVersionId: {
                passageId: pair.passage.id,
                bibleVersionId: pair.version.id,
              },
            },
            create: { passageId: pair.passage.id, bibleVersionId: pair.version.id, wordCount },
            update: { wordCount },
          });
          if (!fetched.fumsToken) {
            logger?.warn(label, 'API.Bible response had no meta.fumsToken');
          }
          if (fetched.copyright && fetched.copyright !== pair.version.copyrightText) {
            await db.bibleVersion.update({
              where: { id: pair.version.id },
              data: { copyrightText: fetched.copyright },
            });
            pair.version.copyrightText = fetched.copyright;
          }
        } catch (error) {
          if (error instanceof CacheBlockLimitError) {
            blockLimitSkipped.push(`${label.version} ${label.reference}`);
          } else if (error instanceof BibleApiError) {
            failures.push({ ...label, error: error.kind, status: error.status });
            if (error.kind === 'quota_exhausted') {
              quotaExhausted = true;
              break;
            }
          } else {
            throw error;
          }
        }
      }

      const madeCalls = (await quota.used(this.now())) - usedBefore;
      const details = { ...breakdown, failures, blockLimitSkipped, quotaExhausted, deleted };
      const clean = failures.length === 0 && blockLimitSkipped.length === 0;
      logger?.info({ runId: run.id, madeCalls, failures: failures.length }, 'bible sync finished');
      return await finish(
        clean ? 'completed' : 'completed_with_errors',
        due.length,
        Math.max(0, madeCalls),
        details,
      );
    } catch (error) {
      logger?.error({ err: error }, 'bible sync failed');
      await finish('failed', 0, 0, { error: error instanceof Error ? error.message : 'unknown' });
      throw error;
    }
  }

  private async duePairs(
    passages: readonly Passage[],
    versions: readonly BibleVersion[],
    missingOnly: boolean,
  ): Promise<DuePair[]> {
    const cached = await this.options.db.passageCache.findMany({
      where: { passageId: { in: passages.map((passage) => passage.id) } },
      select: { passageId: true, bibleVersionId: true, fetchedAt: true },
    });
    const fetchedAt = new Map(
      cached.map((row) => [`${row.passageId}:${row.bibleVersionId}`, row.fetchedAt]),
    );
    const refreshBefore = this.now().getTime() - daysToMs(REFRESH_AFTER_DAYS);

    const due: DuePair[] = [];
    for (const passage of passages) {
      for (const version of versions) {
        const last = fetchedAt.get(`${passage.id}:${version.id}`);
        if (!last) due.push({ passage, version, reason: 'missing' });
        else if (!missingOnly && last.getTime() <= refreshBefore) {
          due.push({ passage, version, reason: 'refresh' });
        }
      }
    }
    return due;
  }
}
