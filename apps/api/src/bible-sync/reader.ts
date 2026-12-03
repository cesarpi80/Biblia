import type { Locale, PassageReadItem } from '@bibleapp/shared';
import type { Db } from '../db';
import { daysToMs, MAX_CACHE_AGE_DAYS } from './constants';

/**
 * Reads passages for users in the version that serves `language`. Only the
 * cache is consulted: users never cause a call to API.Bible. Entries older
 * than 30 days are withheld, so the app shows just the reference.
 */
export async function readPassages(
  db: Db,
  references: readonly string[],
  language: Locale,
  now: Date = new Date(),
): Promise<PassageReadItem[]> {
  const freshSince = new Date(now.getTime() - daysToMs(MAX_CACHE_AGE_DAYS));
  const version = await db.bibleVersion.findFirst({ where: { language, active: true } });
  const rows = version
    ? await db.passageCache.findMany({
        where: {
          bibleVersionId: version.id,
          fetchedAt: { gt: freshSince },
          passage: { reference: { in: [...references] } },
        },
        include: { passage: true },
      })
    : [];
  const byReference = new Map(rows.map((row) => [row.passage.reference, row]));

  return references.map((reference) => {
    const row = byReference.get(reference);
    if (!row || !version) return { reference, version: version?.code ?? null, available: false };
    return {
      reference,
      version: version.code,
      available: true,
      cacheId: row.id,
      content: row.content,
      copyright: version.copyrightText,
      fetchedAt: row.fetchedAt.toISOString(),
    };
  });
}
