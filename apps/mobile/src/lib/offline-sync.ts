import {
  monthlyBookResponseSchema,
  monthlySummaryResponseSchema,
  myStudiesResponseSchema,
  seriesDetailResponseSchema,
} from '@bibleapp/shared';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuth, useCurrentUser } from './auth';
import { saveOffline } from './offline';
import { flushAnswers } from './pending';
import { flushPendingViews, prefetchPassages, VERSION_FOR_LOCALE } from './scripture';

/** Saved copies are refreshed at most this often while the app is in use. */
const PREFETCH_EVERY_MS = 6 * 60 * 60 * 1000;

export const MY_STUDIES_PATH = '/me/studies';
export const MONTHLY_BOOK_PATH = '/bible/monthly-book';
export const SUMMARY_PATH = '/bible/monthly-book/summary';
export const seriesPath = (id: string) => `/studies/series/${encodeURIComponent(id)}`;

let lastPrefetch = 0;

/**
 * Keeps the device ready to work offline (CLAUDE.md section 11): sends what
 * waited on the device and saves the active series and the book-of-the-month
 * segment in force, with their passages, for up to 30 days.
 */
export function useOfflineSync(): void {
  const { api } = useAuth();
  const user = useCurrentUser();

  useEffect(() => {
    let running = false;

    async function sync() {
      if (running) return;
      running = true;
      try {
        await flushAnswers(user.id, (blockId, answer) =>
          api(`/studies/blocks/${blockId}/answer`, { method: 'PUT', body: { answer } }),
        );
        await flushPendingViews(api, user.id);
        if (Date.now() - lastPrefetch < PREFETCH_EVERY_MS) return;

        const mine = await api(MY_STUDIES_PATH, { schema: myStudiesResponseSchema });
        if (!mine.ok) return;
        await saveOffline(user.id, MY_STUDIES_PATH, mine.data);
        const activeId = mine.data.today?.series.id ?? mine.data.inProgress[0]?.id;
        if (activeId) {
          const detail = await api(seriesPath(activeId), { schema: seriesDetailResponseSchema });
          if (detail.ok) {
            await saveOffline(user.id, seriesPath(activeId), detail.data);
            const { series } = detail.data;
            const refs = series.days.flatMap((day) => day.blocks.flatMap((b) => b.passages));
            await prefetchPassages(api, user.id, refs, VERSION_FOR_LOCALE[series.language]);
          }
        }

        const monthly = await api(MONTHLY_BOOK_PATH, { schema: monthlyBookResponseSchema });
        if (monthly.ok) {
          await saveOffline(user.id, MONTHLY_BOOK_PATH, monthly.data);
          // The whole cached segment, so the coming days can be read offline too.
          const book = monthly.data.book;
          const refs =
            book?.days
              .filter((day) => day.segmentNumber === book.currentSegment)
              .flatMap((day) => day.chapters.map((item) => item.reference)) ?? [];
          await prefetchPassages(api, user.id, refs, VERSION_FOR_LOCALE[user.locale]);
          if (book?.summary.available) {
            const summary = await api(SUMMARY_PATH, { schema: monthlySummaryResponseSchema });
            if (summary.ok) {
              await saveOffline(user.id, SUMMARY_PATH, summary.data);
              const keys = summary.data.blocks.flatMap((block) => block.passages);
              await prefetchPassages(api, user.id, keys, VERSION_FOR_LOCALE[user.locale]);
            }
          }
        }
        lastPrefetch = Date.now();
      } finally {
        running = false;
      }
    }

    void sync();
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') void sync();
    });
    return () => subscription.remove();
  }, [api, user.id, user.locale]);
}
