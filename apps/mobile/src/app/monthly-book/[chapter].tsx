import { colors, spacing } from '@bibleapp/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { Button } from '@/components/Button';
import { LoadState } from '@/components/LoadState';
import { OfflineNotice } from '@/components/OfflineNotice';
import { Screen } from '@/components/Screen';
import { BibleNotice } from '@/components/study/BibleNotice';
import { ScriptureCard } from '@/components/study/ScriptureCard';
import { useCurrentUser } from '@/lib/auth';
import { canOpenChapter, useMonthlyBook } from '@/lib/monthly-book';
import { usePassages, VERSION_FOR_LOCALE } from '@/lib/scripture';

/** One chapter of the book of the month, from our cache (never from API.Bible). */
export default function MonthlyChapterScreen() {
  const { t } = useTranslation();
  const user = useCurrentUser();
  const chapter = Number.parseInt(useLocalSearchParams<{ chapter: string }>().chapter, 10);
  const monthly = useMonthlyBook();
  const book = monthly.data?.book ?? null;
  const open = book !== null && canOpenChapter(book, chapter);
  const reference = open
    ? (book.openChapters.find((item) => item.chapter === chapter)?.reference ?? null)
    : null;
  const passages = usePassages(reference ? [reference] : [], user.locale);

  if (!monthly.data) {
    return (
      <Screen>
        <BackHeader />
        <LoadState
          loading={monthly.loading}
          error={monthly.error}
          onRetry={() => void monthly.reload()}
        />
      </Screen>
    );
  }

  if (!book || !reference) {
    return (
      <Screen>
        <BackHeader title={t('monthlyBook.title')} />
        <AppText variant="secondary">{t('monthlyBook.closed')}</AppText>
      </Screen>
    );
  }

  const bookName = t(`books.${book.bookCode}`);
  const index = book.openChapters.findIndex((item) => item.chapter === chapter);
  const previous = book.openChapters[index - 1];
  const next = book.openChapters[index + 1];
  const go = (target: number) =>
    router.replace({ pathname: '/monthly-book/[chapter]', params: { chapter: String(target) } });

  return (
    <Screen>
      <BackHeader title={t('monthlyBook.title')} />
      {monthly.fromDevice || passages.fromDevice ? <OfflineNotice /> : null}
      <AppText variant="title">{t('monthlyBook.reference', { book: bookName, chapter })}</AppText>
      {passages.loading ? (
        <LoadState loading error={null} onRetry={() => undefined} />
      ) : (
        <ScriptureCard
          reference={reference}
          item={passages.items.get(reference)}
          accent={colors.community.main}
          version={VERSION_FOR_LOCALE[user.locale]}
        />
      )}
      <View style={{ gap: spacing(3) }}>
        {next ? (
          <Button
            label={t('monthlyBook.reference', { book: bookName, chapter: next.chapter })}
            onPress={() => go(next.chapter)}
          />
        ) : null}
        {previous ? (
          <Button
            label={t('monthlyBook.reference', { book: bookName, chapter: previous.chapter })}
            variant="secondary"
            onPress={() => go(previous.chapter)}
          />
        ) : null}
      </View>
      <BibleNotice items={[...passages.items.values()]} />
    </Screen>
  );
}
