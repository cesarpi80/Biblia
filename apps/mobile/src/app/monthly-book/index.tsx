import { colors, radii, sizes, spacing } from '@bibleapp/ui-tokens';
import { router } from 'expo-router';
import { ChevronRight, Lock } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { Card } from '@/components/Card';
import { LoadState } from '@/components/LoadState';
import { OfflineNotice } from '@/components/OfflineNotice';
import { Screen } from '@/components/Screen';
import { useDateFormat } from '@/lib/church';
import { canOpenChapter, localDay, planDate, useMonthlyBook } from '@/lib/monthly-book';

/** Reading plan of the book of the month; only the segment in force can be opened. */
export default function MonthlyBookScreen() {
  const { t } = useTranslation();
  const format = useDateFormat();
  const monthly = useMonthlyBook();
  const book = monthly.data?.book;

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

  if (!book) {
    return (
      <Screen>
        <BackHeader />
        <AppText variant="title">{t('monthlyBook.title')}</AppText>
        <AppText variant="secondary">{t('monthlyBook.noneApp')}</AppText>
      </Screen>
    );
  }

  const bookName = t(`books.${book.bookCode}`);
  const today = localDay();
  const current = book.segments.find((segment) => segment.segmentNumber === book.currentSegment);

  return (
    <Screen>
      <BackHeader />
      {monthly.fromDevice ? <OfflineNotice /> : null}
      <AppText variant="label">{t('monthlyBook.title')}</AppText>
      <AppText variant="title">{bookName}</AppText>
      {current ? (
        <Card>
          <AppText variant="label">
            {t('monthlyBook.segment', { number: current.segmentNumber })} ·{' '}
            {t('monthlyBook.current')}
          </AppText>
          <AppText>
            {t('monthlyBook.openHint', { from: current.fromChapter, to: current.toChapter })}
          </AppText>
        </Card>
      ) : null}

      <AppText variant="heading">{t('monthlyBook.readingPlan')}</AppText>
      <View style={styles.list}>
        {book.days.map((day) => {
          const segment = book.segments.find(
            (item) => item.activeFrom <= day.date && day.date < item.activeTo,
          );
          const isToday = day.date === today;
          return (
            <View key={day.date} style={[styles.day, isToday && styles.today]}>
              <AppText variant="label" style={isToday ? styles.todayText : undefined}>
                {format.longDate(planDate(day.date))}
              </AppText>
              {day.chapters.length === 0 ? (
                <AppText variant="secondary">{t('monthlyBook.restDay')}</AppText>
              ) : (
                day.chapters.map((chapter) => {
                  const label = t('monthlyBook.reference', { book: bookName, chapter });
                  if (canOpenChapter(book, chapter)) {
                    return (
                      <Pressable
                        key={chapter}
                        accessibilityRole="button"
                        accessibilityLabel={label}
                        onPress={() =>
                          router.push({
                            pathname: '/monthly-book/[chapter]',
                            params: { chapter: String(chapter) },
                          })
                        }
                        style={({ pressed }) => [styles.chapter, pressed && styles.pressed]}
                      >
                        <AppText style={styles.chapterText}>{label}</AppText>
                        <ChevronRight color={colors.community.main} size={18} />
                      </Pressable>
                    );
                  }
                  const upcoming = segment !== undefined && segment.activeFrom > today;
                  return (
                    <View key={chapter} style={styles.chapter}>
                      <AppText variant="secondary" style={styles.chapterText}>
                        {label}
                      </AppText>
                      <Lock color={colors.textSecondary} size={14} />
                      <AppText variant="secondary">
                        {upcoming && segment
                          ? t('monthlyBook.lockedUntil', {
                              date: format.longDate(planDate(segment.activeFrom)),
                            })
                          : t('monthlyBook.closed')}
                      </AppText>
                    </View>
                  );
                })
              )}
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing(2) },
  day: {
    gap: spacing(1),
    padding: spacing(3),
    borderRadius: radii.input,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  today: { borderColor: colors.community.main, backgroundColor: colors.community.soft },
  todayText: { color: colors.community.dark },
  chapter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    minHeight: sizes.minTouchTarget,
  },
  chapterText: { flex: 1 },
  pressed: { opacity: 0.7 },
});
