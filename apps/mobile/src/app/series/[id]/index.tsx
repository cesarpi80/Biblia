import { seriesDetailResponseSchema, seriesProgressSchema, type StudyDay } from '@bibleapp/shared';
import { colors, radii, sizes, spacing } from '@bibleapp/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, Lock } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { Button } from '@/components/Button';
import { LoadState } from '@/components/LoadState';
import { ProgressBar } from '@/components/ProgressBar';
import { Screen } from '@/components/Screen';
import { useAuth } from '@/lib/auth';
import { trackColors } from '@/lib/theme';
import { seriesPath } from '@/lib/offline-sync';
import { useApiData } from '@/lib/use-api-data';

export default function SeriesScreen() {
  const { t } = useTranslation();
  const { api } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const detail = useApiData(seriesPath(id), seriesDetailResponseSchema, { offline: true });
  const [starting, setStarting] = useState(false);

  const series = detail.data?.series;
  if (!series) {
    return (
      <Screen>
        <BackHeader />
        <LoadState
          loading={detail.loading}
          error={detail.error}
          onRetry={() => void detail.reload()}
        />
      </Screen>
    );
  }

  const accent = trackColors(series.track);
  const progress = series.progress;
  const done = progress?.completedDays.length ?? 0;
  const currentDay = progress?.currentDay ?? 1;
  const finished = Boolean(progress?.completedAt);

  const openDay = (day: number) =>
    router.push({ pathname: '/series/[id]/day/[day]', params: { id, day: String(day) } });

  async function start() {
    setStarting(true);
    const result = await api(`/studies/series/${encodeURIComponent(id)}/start`, {
      method: 'POST',
      schema: z.object({ progress: seriesProgressSchema }),
    });
    setStarting(false);
    if (result.ok) openDay(1);
  }

  const dayState = (day: StudyDay): 'done' | 'open' | 'locked' => {
    if (day.completed) return 'done';
    return day.dayNumber <= currentDay ? 'open' : 'locked';
  };

  return (
    <Screen>
      <BackHeader title={series.topicName} />
      <AppText variant="label" style={{ color: accent.dark }}>
        {t(`tracks.${series.track}`)}
      </AppText>
      <AppText variant="title">{series.title}</AppText>
      <AppText variant="secondary">{series.summary}</AppText>
      <ProgressBar value={done} total={series.daysCount} color={accent.main} />

      {!progress ? (
        <Button label={t('studies.start')} onPress={() => void start()} loading={starting} />
      ) : !finished ? (
        <>
          <Button
            label={t('studies.openDay', { day: currentDay })}
            onPress={() => openDay(currentDay)}
          />
          {!progress.nextDayUnlocked ? (
            <AppText variant="secondary">{t('studies.nextDayTomorrow')}</AppText>
          ) : null}
        </>
      ) : (
        <AppText variant="label" style={{ color: accent.dark }}>
          {t('studies.seriesCompletedTitle')}
        </AppText>
      )}

      <View style={{ gap: spacing(2) }}>
        {series.days.map((day) => {
          const state = dayState(day);
          return (
            <Pressable
              key={day.id}
              accessibilityRole="button"
              accessibilityState={{ disabled: state === 'locked' }}
              disabled={state === 'locked' || !progress}
              onPress={() => openDay(day.dayNumber)}
              style={({ pressed }) => [styles.day, pressed && { backgroundColor: accent.soft }]}
            >
              <View
                style={[
                  styles.badge,
                  state === 'done' && { backgroundColor: accent.main, borderColor: accent.main },
                ]}
              >
                {state === 'done' ? (
                  <Check color={colors.onAccent} size={18} />
                ) : state === 'locked' ? (
                  <Lock color={colors.textSecondary} size={16} />
                ) : (
                  <AppText variant="label">{day.dayNumber}</AppText>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="label">
                  {t('studies.dayOf', { day: day.dayNumber, total: series.daysCount })}
                </AppText>
                <AppText>{day.title}</AppText>
              </View>
              <AppText variant="secondary">{t('common.minutes', { count: day.minutes })}</AppText>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  day: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    minHeight: sizes.minTouchTarget,
    padding: spacing(4),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
  },
  badge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
