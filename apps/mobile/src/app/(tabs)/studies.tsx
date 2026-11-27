import { myStudiesResponseSchema, topicsResponseSchema } from '@bibleapp/shared';
import { colors, radii, spacing } from '@bibleapp/ui-tokens';
import { router } from 'expo-router';
import {
  Baby,
  BookOpen,
  Briefcase,
  CloudRain,
  HandHeart,
  HeartCrack,
  HeartHandshake,
  LifeBuoy,
  ShieldAlert,
  Sunrise,
  UserRound,
  Wallet,
} from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { LoadState } from '@/components/LoadState';
import { Screen } from '@/components/Screen';
import { SeriesCard } from '@/components/study/SeriesCard';
import { useCurrentUser } from '@/lib/auth';
import { useLayoutSize } from '@/lib/theme';
import { useApiData } from '@/lib/use-api-data';

/** lucide icons available for topics (topics.icon); unknown names fall back to a book. */
const TOPIC_ICONS: Record<string, typeof BookOpen> = {
  baby: Baby,
  'book-open': BookOpen,
  briefcase: Briefcase,
  'cloud-rain': CloudRain,
  'hand-heart': HandHeart,
  'heart-crack': HeartCrack,
  'heart-handshake': HeartHandshake,
  'life-buoy': LifeBuoy,
  'shield-alert': ShieldAlert,
  sunrise: Sunrise,
  'user-round': UserRound,
  wallet: Wallet,
};

export default function StudiesScreen() {
  const { t } = useTranslation();
  const user = useCurrentUser();
  const columns = useLayoutSize() === 'phone' ? 2 : 3;
  const topics = useApiData(
    `/studies/topics?track=${user.track ?? 'exploring'}`,
    topicsResponseSchema,
  );
  const mine = useApiData('/me/studies', myStudiesResponseSchema);

  return (
    <Screen>
      <AppText variant="title">{t('studies.question')}</AppText>
      {topics.data ? (
        <View style={styles.grid}>
          {topics.data.topics.map((topic) => {
            const Icon = TOPIC_ICONS[topic.icon] ?? BookOpen;
            return (
              <Pressable
                key={topic.id}
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: '/topic/[slug]',
                    params: {
                      slug: topic.slug,
                      name: topic.name,
                      sensitive: topic.isSensitive ? '1' : '0',
                    },
                  })
                }
                style={({ pressed }) => [
                  styles.topic,
                  { width: `${100 / columns - 3}%` },
                  pressed && styles.pressed,
                ]}
              >
                <Icon color={colors.community.main} size={28} strokeWidth={1.75} />
                <AppText variant="label">{topic.name}</AppText>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <LoadState
          loading={topics.loading}
          error={topics.error}
          onRetry={() => void topics.reload()}
        />
      )}

      <AppText variant="heading">{t('studies.myStudies')}</AppText>
      {mine.data ? (
        mine.data.inProgress.length + mine.data.completed.length === 0 ? (
          <AppText variant="secondary">{t('studies.noStudiesYet')}</AppText>
        ) : (
          <>
            {mine.data.inProgress.length > 0 ? (
              <AppText variant="label">{t('studies.inProgress')}</AppText>
            ) : null}
            {mine.data.inProgress.map((series) => (
              <SeriesCard key={series.id} series={series} />
            ))}
            {mine.data.completed.length > 0 ? (
              <AppText variant="label">{t('studies.completed')}</AppText>
            ) : null}
            {mine.data.completed.map((series) => (
              <SeriesCard key={series.id} series={series} />
            ))}
          </>
        )
      ) : (
        <LoadState loading={mine.loading} error={mine.error} onRetry={() => void mine.reload()} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(3) },
  topic: {
    flexGrow: 1,
    minHeight: 96,
    gap: spacing(2),
    padding: spacing(4),
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
  },
  pressed: { backgroundColor: colors.community.soft },
});
