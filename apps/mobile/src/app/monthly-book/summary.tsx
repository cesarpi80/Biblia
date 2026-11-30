import { monthlySummaryResponseSchema } from '@bibleapp/shared';
import { colors } from '@bibleapp/ui-tokens';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { LoadState } from '@/components/LoadState';
import { OfflineNotice } from '@/components/OfflineNotice';
import { Screen } from '@/components/Screen';
import { BibleNotice } from '@/components/study/BibleNotice';
import { StudyBlockView } from '@/components/study/StudyBlockView';
import { useCurrentUser } from '@/lib/auth';
import { readingTime } from '@/lib/monthly-book';
import { SUMMARY_PATH } from '@/lib/offline-sync';
import { usePassages, VERSION_FOR_LOCALE } from '@/lib/scripture';
import { useApiData } from '@/lib/use-api-data';

/** End-of-month summary: the key points of the month's books, about 5 minutes. */
export default function MonthlySummaryScreen() {
  const { t } = useTranslation();
  const user = useCurrentUser();
  const summary = useApiData(SUMMARY_PATH, monthlySummaryResponseSchema, { offline: true });
  const blocks = summary.data?.blocks ?? [];
  const passages = usePassages(
    blocks.flatMap((block) => block.passages),
    user.locale,
  );

  if (!summary.data) {
    return (
      <Screen>
        <BackHeader title={t('monthlyBook.title')} />
        <LoadState
          loading={summary.loading}
          error={summary.error}
          onRetry={() => void summary.reload()}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <BackHeader title={t('monthlyBook.title')} />
      {summary.fromDevice || passages.fromDevice ? <OfflineNotice /> : null}
      <AppText variant="label">
        {summary.data.books.map((code) => t(`books.${code}`)).join(', ')}
      </AppText>
      <AppText variant="title">{t('monthlyBook.summaryTitle')}</AppText>
      <AppText variant="secondary">{readingTime(summary.data.minutes, t)}</AppText>
      {blocks.map((block) => (
        <StudyBlockView
          key={block.id}
          block={{ ...block, answer: null }}
          accent={colors.community}
          version={VERSION_FOR_LOCALE[user.locale]}
          passages={passages.items}
          // Summary blocks never ask for answers.
          onSaveAnswer={() => Promise.resolve(false)}
        />
      ))}
      <BibleNotice items={[...passages.items.values()]} />
    </Screen>
  );
}
