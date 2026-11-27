import type { SeriesSummary } from '@bibleapp/shared';
import { colors, radii, spacing } from '@bibleapp/ui-tokens';
import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { ProgressBar } from '@/components/ProgressBar';
import { trackColors } from '@/lib/theme';

export function SeriesCard({ series }: { series: SeriesSummary }) {
  const { t } = useTranslation();
  const accent = trackColors(series.track);
  const done = series.progress?.completedDays.length ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/series/[id]', params: { id: series.id } })}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <AppText variant="label" style={{ color: accent.dark }}>
        {t(`tracks.${series.track}`)} · {series.topicName}
      </AppText>
      <AppText variant="heading">{series.title}</AppText>
      <AppText variant="secondary" numberOfLines={3}>
        {series.summary}
      </AppText>
      {series.progress ? (
        <>
          <ProgressBar value={done} total={series.daysCount} color={accent.main} />
          <AppText variant="secondary">
            {t('studies.dayOf', {
              day: Math.min(series.progress.currentDay, series.daysCount),
              total: series.daysCount,
            })}
          </AppText>
        </>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing(2),
    padding: spacing(5),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
  },
  pressed: { backgroundColor: colors.background },
});
