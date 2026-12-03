import { isBookCode } from '@bibleapp/shared';
import type { Db } from '../db';
import type { Passage, Prisma } from '../generated/prisma/client';
import { type CachedSpan, maxConsecutiveRun } from './consecutive';
import { MAX_CONSECUTIVE_CACHED_VERSES } from './constants';

export class CacheBlockLimitError extends Error {
  constructor(
    readonly reference: string,
    readonly blockSize: number,
  ) {
    super(`Caching ${reference} would create a block of ${blockSize} consecutive verses`);
    this.name = 'CacheBlockLimitError';
  }
}

type DbClient = Db | Prisma.TransactionClient;

function toSpan(passage: Passage, verseCount: number): CachedSpan {
  if (!isBookCode(passage.bookCode)) throw new Error(`Unknown book code ${passage.bookCode}`);
  return {
    bookCode: passage.bookCode,
    startChapter: passage.startChapter,
    startVerse: passage.startVerse,
    endChapter: passage.endChapter,
    endVerse: passage.endVerse,
    verseCount,
  };
}

export interface SavePassageInput {
  bibleVersionId: string;
  passage: Passage;
  content: unknown;
  verseCount: number;
  fumsToken: string | null;
  fetchedAt: Date;
}

/**
 * Writes to passage_cache. Every write re-checks, under a per-version lock,
 * that no block of consecutive cached verses would exceed the license limit.
 */
export class PassageCacheStore {
  constructor(
    private readonly db: Db,
    private readonly blockLimit: number = MAX_CONSECUTIVE_CACHED_VERSES,
  ) {}

  /** Largest block the version would have if `candidate` were cached as well. */
  async blockSizeWith(
    bibleVersionId: string,
    candidate: Passage,
    candidateVerseCount = candidate.verseCount,
    client: DbClient = this.db,
  ): Promise<number> {
    const cached = await client.passageCache.findMany({
      where: { bibleVersionId, passageId: { not: candidate.id } },
      include: { passage: true },
    });
    const spans = cached.map((row) => toSpan(row.passage, row.verseCount));
    spans.push(toSpan(candidate, candidateVerseCount));
    return maxConsecutiveRun(spans);
  }

  async wouldExceedLimit(bibleVersionId: string, candidate: Passage): Promise<boolean> {
    return (await this.blockSizeWith(bibleVersionId, candidate)) > this.blockLimit;
  }

  async save(input: SavePassageInput): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.bibleVersionId}))`;
      const blockSize = await this.blockSizeWith(
        input.bibleVersionId,
        input.passage,
        input.verseCount,
        tx,
      );
      if (blockSize > this.blockLimit) {
        throw new CacheBlockLimitError(input.passage.reference, blockSize);
      }
      const data = {
        content: input.content as Prisma.InputJsonValue,
        verseCount: input.verseCount,
        fumsToken: input.fumsToken,
        fetchedAt: input.fetchedAt,
      };
      await tx.passageCache.upsert({
        where: {
          passageId_bibleVersionId: {
            passageId: input.passage.id,
            bibleVersionId: input.bibleVersionId,
          },
        },
        create: { ...data, passageId: input.passage.id, bibleVersionId: input.bibleVersionId },
        update: data,
      });
    });
  }

  /**
   * Removes cached passages that no published series uses any more, and every
   * copy of a version that is no longer active.
   */
  async deleteUnused(requiredPassageIds: readonly string[]): Promise<number> {
    const { count } = await this.db.passageCache.deleteMany({
      where: {
        OR: [
          { passageId: { notIn: [...requiredPassageIds] } },
          { bibleVersion: { active: false } },
        ],
      },
    });
    return count;
  }

  /** Largest consecutive block currently cached, per version id. */
  async maxBlockByVersion(): Promise<Map<string, number>> {
    const rows = await this.db.passageCache.findMany({ include: { passage: true } });
    const byVersion = new Map<string, CachedSpan[]>();
    for (const row of rows) {
      const spans = byVersion.get(row.bibleVersionId) ?? [];
      spans.push(toSpan(row.passage, row.verseCount));
      byVersion.set(row.bibleVersionId, spans);
    }
    return new Map([...byVersion].map(([id, spans]) => [id, maxConsecutiveRun(spans)]));
  }
}
