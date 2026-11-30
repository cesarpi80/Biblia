import { badgesResponseSchema } from '@bibleapp/shared';
import { colors, radii, sizes, spacing } from '@bibleapp/ui-tokens';
import { router } from 'expo-router';
import { Award, Check, ChevronRight, Circle, Lock } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { LoadState } from '@/components/LoadState';
import { OfflineNotice } from '@/components/OfflineNotice';
import { ProgressBar } from '@/components/ProgressBar';
import { Screen } from '@/components/Screen';
import { badgeName } from '@/lib/badges';
import { useDateFormat } from '@/lib/church';
import {
  canOpenDay,
  localDay,
  planDate,
  readingLabel,
  readingTime,
  useMonthlyBook,
} from '@/lib/monthly-book';
import { useApiData } from '@/lib/use-api-data';

/** The month's daily readings, progress, badges and summary. */
export default function MonthlyBookScreen() {
  const { t } = useTranslation();
  const format = useDateFormat();
  const monthly = useMonthlyBook();
  const badges = useApiData('/me/badges', badgesResponseSchema);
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

  const today = localDay();
  const hasMissed = book.days.some((day) => canOpenDay(book, day) && !day.read && day.date < today);

  return (
    <Screen>
      <BackHeader />
      {monthly.fromDevice ? <OfflineNotice /> : null}
      <AppText variant="label">{t('monthlyBook.title')}</AppText>
      <AppText variant="title">{book.books.map((code) => t(`books.${code}`)).join(', ')}</AppText>
      <AppText variant="secondary">
        {t('monthlyBook.perDay', { minutes: book.averageDailyMinutes })}
      </AppText>

      <Card>
        <ProgressBar
          value={book.progress.readDays}
          total={book.progress.readingDays}
          color={colors.community.main}
        />
        <AppText>
          {t('monthlyBook.progress', {
            read: book.progress.readDays,
            total: book.progress.readingDays,
          })}
        </AppText>
        {book.progress.streak > 0 ? (
          <AppText variant="secondary">
            {t('monthlyBook.streak', { count: book.progress.streak })}
          </AppText>
        ) : null}
        {hasMissed ? <AppText variant="secondary">{t('monthlyBook.catchUpHint')}</AppText> : null}
      </Card>

      {book.summary.published ? (
        <Card>
          <AppText variant="heading">{t('monthlyBook.summaryTitle')}</AppText>
          {book.summary.available ? (
            <>
              <AppText>{t('monthlyBook.summaryReady')}</AppText>
              <Button
                label={t('monthlyBook.openSummary')}
                onPress={() => router.push('/monthly-book/summary')}
              />
            </>
          ) : book.summary.opensOn ? (
            <AppText variant="secondary">
              {t('monthlyBook.summaryOpensOn', {
                date: format.longDate(planDate(book.summary.opensOn)),
              })}
            </AppText>
          ) : null}
        </Card>
      ) : null}

      <AppText variant="heading">{t('monthlyBook.badges')}</AppText>
      {badges.data && badges.data.badges.length > 0 ? (
        <View style={styles.badges}>
          {badges.data.badges.map((badge) => (
            <View key={`${badge.code}-${badge.ref}`} style={styles.badge}>
              <Award color={colors.community.dark} size={18} />
              <AppText variant="label" style={styles.badgeText}>
                {badgeName(badge, t)}
              </AppText>
            </View>
          ))}
        </View>
      ) : (
        <AppText variant="secondary">{t('monthlyBook.noBadges')}</AppText>
      )}

      <AppText variant="heading">{t('monthlyBook.readingPlan')}</AppText>
      <View style={styles.list}>
        {book.days.map((day) => {
          const isToday = day.date === today;
          const date = format.longDate(planDate(day.date));
          if (day.chapters.length === 0) {
            return (
              <View key={day.dayNumber} style={[styles.day, isToday && styles.today]}>
                <AppText variant="label">{date}</AppText>
                <AppText variant="secondary">{t('monthlyBook.catchUp')}</AppText>
              </View>
            );
          }
          const label = readingLabel(day, t);
          const time = readingTime(day.minutes, t);
          if (canOpenDay(book, day)) {
            const status = day.read ? t('monthlyBook.read') : t('monthlyBook.pending');
            return (
              <Pressable
                key={day.dayNumber}
                accessibilityRole="button"
                accessibilityLabel={`${date}. ${label}. ${time}. ${status}`}
                onPress={() =>
                  router.push({
                    pathname: '/monthly-book/day/[day]',
                    params: { day: String(day.dayNumber) },
                  })
                }
                style={({ pressed }) => [
                  styles.day,
                  styles.row,
                  isToday && styles.today,
                  pressed && styles.pressed,
                ]}
              >
                {day.read ? (
                  <Check color={colors.community.main} size={20} />
                ) : (
                  <Circle color={colors.textSecondary} size={20} />
                )}
                <View style={styles.text}>
                  <AppText variant="label">{date}</AppText>
                  <AppText>{label}</AppText>
                  <AppText variant="secondary">
                    {time} · {status}
                  </AppText>
                </View>
                <ChevronRight color={colors.community.main} size={18} />
              </Pressable>
            );
          }
          const upcoming = day.date > today;
          return (
            <View key={day.dayNumber} style={[styles.day, styles.row, isToday && styles.today]}>
              {day.read ? (
                <Check color={colors.community.main} size={20} />
              ) : (
                <Lock color={colors.textSecondary} size={18} />
              )}
              <View style={styles.text}>
                <AppText variant="label">{date}</AppText>
                <AppText variant="secondary">{label}</AppText>
                <AppText variant="secondary">
                  {time} ·{' '}
                  {day.read
                    ? t('monthlyBook.read')
                    : upcoming
                      ? t('monthlyBook.lockedUntil', { date })
                      : t('monthlyBook.closed')}
                </AppText>
              </View>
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
    minHeight: sizes.minTouchTarget,
    borderRadius: radii.input,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing(3) },
  text: { flex: 1, gap: spacing(0.5) },
  today: { borderColor: colors.community.main, backgroundColor: colors.community.soft },
  pressed: { opacity: 0.7 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    paddingHorizontal: spacing(3),
    minHeight: sizes.minTouchTarget,
    borderRadius: radii.button,
    backgroundColor: colors.community.soft,
  },
  badgeText: { color: colors.community.dark },
});
