import { colors, spacing } from '@bibleapp/ui-tokens';
import { router } from 'expo-router';
import { BookMarked, Check } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  canOpenDay,
  localDay,
  type MonthlyBookData,
  readingLabel,
  readingTime,
} from '@/lib/monthly-book';
import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';
import { ProgressBar } from './ProgressBar';

/** Today screen: today's reading of the book of the month and the month's progress. */
export function MonthlyBookCard({ book }: { book: MonthlyBookData }) {
  const { t } = useTranslation();
  const today = book.days.find((day) => day.date === localDay());
  const hasReading = today !== undefined && today.chapters.length > 0;
  const openToday = today !== undefined && canOpenDay(book, today);

  return (
    <Card>
      <View style={styles.header}>
        <BookMarked color={colors.community.main} size={20} />
        <AppText variant="label">{t('monthlyBook.title')}</AppText>
      </View>
      <AppText variant="secondary">
        {book.books.map((code) => t(`books.${code}`)).join(', ')}
      </AppText>
      {hasReading ? (
        <>
          <AppText variant="heading">{readingLabel(today, t)}</AppText>
          <View style={styles.header}>
            <AppText variant="secondary">{readingTime(today.minutes, t)}</AppText>
            {today.read ? (
              <>
                <Check color={colors.community.main} size={16} />
                <AppText variant="secondary">{t('monthlyBook.read')}</AppText>
              </>
            ) : null}
          </View>
        </>
      ) : (
        <AppText variant="secondary">{t('monthlyBook.noReadingToday')}</AppText>
      )}
      <ProgressBar
        value={book.progress.readDays}
        total={book.progress.readingDays}
        color={colors.community.main}
      />
      <AppText variant="secondary">
        {t('monthlyBook.progress', {
          read: book.progress.readDays,
          total: book.progress.readingDays,
        })}
        {book.progress.streak > 0
          ? ` · ${t('monthlyBook.streak', { count: book.progress.streak })}`
          : ''}
      </AppText>
      {openToday && !today.read ? (
        <Button
          label={t('monthlyBook.todayReading')}
          onPress={() =>
            router.push({
              pathname: '/monthly-book/day/[day]',
              params: { day: String(today.dayNumber) },
            })
          }
        />
      ) : null}
      {book.summary.available ? (
        <Button
          label={t('monthlyBook.openSummary')}
          onPress={() => router.push('/monthly-book/summary')}
        />
      ) : null}
      <Button
        label={t('monthlyBook.readingPlan')}
        variant="secondary"
        onPress={() => router.push('/monthly-book')}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing(2) },
});
