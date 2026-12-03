import type { Db } from '../db';
import type { BibleVersion } from '../generated/prisma/client';

export interface BibleVersionIds {
  RVR1960?: string | undefined;
  RVR1909?: string | undefined;
  KJV?: string | undefined;
}

/**
 * Versions per language, preferred first. RVR1909 serves Spanish only until
 * the API.Bible account gets RVR1960 (decided by Cesar, 2026-12-03).
 */
const VERSIONS = [
  { code: 'RVR1960', language: 'es' },
  { code: 'RVR1909', language: 'es' },
  { code: 'KJV', language: 'en' },
] as const;

/**
 * Makes bible_versions match the configured API.Bible ids. Each language has
 * at most one active version, the first configured one, so the sync never
 * spends calls on two versions of the same language.
 */
export async function ensureBibleVersions(db: Db, ids: BibleVersionIds): Promise<BibleVersion[]> {
  const served = new Set<string>();
  for (const { code, language } of VERSIONS) {
    const apiBibleId = ids[code] ?? '';
    const active = apiBibleId !== '' && !served.has(language);
    if (active) served.add(language);
    await db.bibleVersion.upsert({
      where: { code },
      create: { code, language, apiBibleId, active },
      update: { apiBibleId, active },
    });
  }
  return db.bibleVersion.findMany({ where: { active: true }, orderBy: { code: 'asc' } });
}
