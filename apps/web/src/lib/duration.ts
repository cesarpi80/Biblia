import type { TFunction } from 'i18next';

/** "45 min" or "2 h 10 min". */
export function formatDuration(minutes: number, t: TFunction): string {
  const rounded = Math.round(minutes);
  if (rounded < 60) return t('monthlyBook.minutes', { count: rounded });
  return t('monthlyBook.hoursMinutes', { hours: Math.floor(rounded / 60), minutes: rounded % 60 });
}
