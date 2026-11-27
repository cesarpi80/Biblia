import { myStudiesResponseSchema } from '@bibleapp/shared';
import { colors, radii, spacing } from '@bibleapp/ui-tokens';
import { router } from 'expo-router';
import { Flame } from 'lucide-react-native';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { LoadState } from '@/components/LoadState';
import { ProgressBar } from '@/components/ProgressBar';
import { Screen } from '@/components/Screen';
import { useCurrentUser } from '@/lib/auth';
import { trackColors } from '@/lib/theme';
import { useApiData } from '@/lib/use-api-data';

/**
 * Today: the pending day of the active series. The month's book, the latest
 * announcement and the next sermon join this screen in later phases.
 */
export default function TodayScreen() {
  const { t } = useTranslation();
  const user = useCurrentUser();
  const mine = useApiData('/me/studies', myStudiesResponseSchema);
  const today = mine.data?.today;
  const streak = mine.data?.streak.current ?? 0;

  return (
    <Screen>
      <AppText variant="title">{t('auth.welcome', { name: user.displayName })}</AppText>
      {streak > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2) }}>
          <Flame color={colors.growing.main} size={20} />
          <AppText variant="label">
            {streak === 1 ? t('studies.streakOne') : t('studies.streak', { count: streak })}
          </AppText>
        </View>
      ) : null}

      {!mine.data ? (
        <LoadState loading={mine.loading} error={mine.error} onRetry={() => void mine.reload()} />
      ) : today ? (
        <View
          style={{
            gap: spacing(3),
            padding: spacing(5),
            borderRadius: radii.card,
            backgroundColor: trackColors(today.series.track).soft,
          }}
        >
          <AppText variant="label" style={{ color: trackColors(today.series.track).dark }}>
            {t('studies.today')} ·{' '}
            {t('studies.dayOf', { day: today.dayNumber, total: today.series.daysCount })}
          </AppText>
          <AppText variant="heading">{today.dayTitle}</AppText>
          <AppText variant="secondary">
            {today.series.title} · {t('common.minutes', { count: today.minutes })}
          </AppText>
          <ProgressBar
            value={today.series.progress?.completedDays.length ?? 0}
            total={today.series.daysCount}
            color={trackColors(today.series.track).main}
          />
          {today.series.progress && !today.series.progress.nextDayUnlocked ? (
            <AppText variant="secondary">{t('studies.nextDayTomorrow')}</AppText>
          ) : null}
          <Button
            label={
              today.series.progress?.nextDayUnlocked === false
                ? t('studies.advance')
                : t('studies.continue')
            }
            onPress={() =>
              router.push({
                pathname: '/series/[id]/day/[day]',
                params: { id: today.series.id, day: String(today.dayNumber) },
              })
            }
          />
        </View>
      ) : (
        <Card>
          <AppText>{t('studies.nothingToday')}</AppText>
          <Button
            label={t('studies.goToStudies')}
            variant="secondary"
            onPress={() => router.navigate('/studies')}
          />
        </Card>
      )}
    </Screen>
  );
}
