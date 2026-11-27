import type { Locale, Role, Track } from '@bibleapp/shared';
import type { Db } from '../db';
import { unauthorized } from '../errors';
import type { ChurchStatus, LanguageMode, Prisma } from '../generated/prisma/client';

/** Who is reading studies: decides which series they see and in which language. */
export interface Viewer {
  id: string;
  role: Role;
  locale: Locale;
  track: Track | null;
  timeZone: string;
  church: { id: string; languageMode: LanguageMode; status: ChurchStatus } | null;
}

export async function loadViewer(db: Db, userId: string): Promise<Viewer> {
  const user = await db.user.findUnique({
    where: { id: userId },
    include: { church: { select: { id: true, languageMode: true, status: true } } },
  });
  if (!user) throw unauthorized();
  return {
    id: user.id,
    role: user.role,
    locale: user.locale,
    track: user.track,
    timeZone: user.timeZone,
    church: user.church,
  };
}

/**
 * Languages a series must be complete in to be shown (CLAUDE.md section 7):
 * the church's language mode, or the user's own language without a church.
 */
export function requiredLanguages(viewer: Viewer): Locale[] {
  if (!viewer.church) return [viewer.locale];
  if (viewer.church.languageMode === 'bilingual') return ['es', 'en'];
  return [viewer.church.languageMode];
}

/**
 * The single place that decides series visibility: published, complete in
 * the required languages, and either global or from the viewer's approved church.
 */
export function visibleSeriesWhere(viewer: Viewer): Prisma.SeriesWhereInput {
  const languages = requiredLanguages(viewer);
  const ownChurch =
    viewer.church?.status === 'approved'
      ? [{ scope: 'church' as const, churchId: viewer.church.id }]
      : [];
  return {
    status: 'published',
    ...(languages.includes('es') ? { completeEs: true } : {}),
    ...(languages.includes('en') ? { completeEn: true } : {}),
    OR: [{ scope: 'global' }, ...ownChurch],
  };
}

/** The viewer's language when the series has it, otherwise the language it does have. */
export function displayLanguage(
  series: { completeEs: boolean; completeEn: boolean },
  viewer: Viewer,
): Locale {
  const complete = { es: series.completeEs, en: series.completeEn };
  if (complete[viewer.locale]) return viewer.locale;
  return viewer.locale === 'es' ? 'en' : 'es';
}

export function pick<T>(locale: Locale, values: { es: T; en: T }): T {
  return values[locale];
}
