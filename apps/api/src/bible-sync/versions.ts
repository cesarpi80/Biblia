import type { Db } from '../db';
import type { BibleVersion } from '../generated/prisma/client';

export interface BibleVersionIds {
  RVR1960?: string | undefined;
  KJV?: string | undefined;
}

/**
 * Makes bible_versions match the configured API.Bible ids. A version without
 * an id is left inactive so the sync never asks for it.
 */
export async function ensureBibleVersions(db: Db, ids: BibleVersionIds): Promise<BibleVersion[]> {
  const configs = [
    { code: 'RVR1960', language: 'es', apiBibleId: ids.RVR1960 },
    { code: 'KJV', language: 'en', apiBibleId: ids.KJV },
  ] as const;

  for (const { code, language, apiBibleId } of configs) {
    await db.bibleVersion.upsert({
      where: { code },
      create: { code, language, apiBibleId: apiBibleId ?? '', active: Boolean(apiBibleId) },
      update: { apiBibleId: apiBibleId ?? '', active: Boolean(apiBibleId) },
    });
  }
  return db.bibleVersion.findMany({ where: { active: true }, orderBy: { code: 'asc' } });
}
