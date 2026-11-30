import type { Badge } from '@bibleapp/shared';
import type { TFunction } from 'i18next';

/** "Libro terminado: Juan", "7 días seguidos"... */
export function badgeName(badge: Badge, t: TFunction): string {
  if (badge.code === 'book_complete') {
    const book = badge.ref.split(':')[1] ?? '';
    return t('badges.book_complete', { book: t(`books.${book}`) });
  }
  return t(`badges.${badge.code}`);
}
