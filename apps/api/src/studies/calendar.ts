import type { Streak } from '@bibleapp/shared';

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Calendar date (YYYY-MM-DD) of `date` in the user's time zone. */
export function localDate(date: Date, timeZone: string): string {
  const zone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function dayNumber(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000;
}

/**
 * Consecutive calendar days with at least one completed study day. The current
 * streak survives until the end of the day after the last completion.
 */
export function computeStreak(completions: readonly Date[], now: Date, timeZone: string): Streak {
  const days = [...new Set(completions.map((date) => dayNumber(localDate(date, timeZone))))].sort(
    (a, b) => a - b,
  );
  if (days.length === 0) return { current: 0, longest: 0 };

  let longest = 1;
  let run = 1;
  for (let i = 1; i < days.length; i += 1) {
    run = days[i] === (days[i - 1] ?? 0) + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }

  const today = dayNumber(localDate(now, timeZone));
  const last = days[days.length - 1] ?? 0;
  if (today - last > 1) return { current: 0, longest };
  let current = 1;
  for (let i = days.length - 1; i > 0 && days[i] === (days[i - 1] ?? 0) + 1; i -= 1) current += 1;
  return { current, longest };
}

/** One new day per calendar day: the next day opens once the last completion was before today. */
export function nextDayUnlocked(lastCompletion: Date | null, now: Date, timeZone: string): boolean {
  if (!lastCompletion) return true;
  return localDate(lastCompletion, timeZone) < localDate(now, timeZone);
}
