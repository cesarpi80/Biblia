import { seriesListResponseSchema } from '@bibleapp/shared';
import { colors, spacing } from '@bibleapp/ui-tokens';
import { useLocalSearchParams } from 'expo-router';
import { LifeBuoy } from 'lucide-react-native';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { Card } from '@/components/Card';
import { LoadState } from '@/components/LoadState';
import { Screen } from '@/components/Screen';
import { SeriesCard } from '@/components/study/SeriesCard';
import { useCurrentUser } from '@/lib/auth';
import { useApiData } from '@/lib/use-api-data';

/**
 * Crisis topics never open with a study: they point to human help first
 * (CLAUDE.md section 7). Country help lines arrive with crisis_resources in Phase 4.
 */
function SensitiveTopic({ name }: { name: string }) {
  const { t } = useTranslation();
  const user = useCurrentUser();
  return (
    <Screen>
      <BackHeader title={name} />
      <View style={{ alignItems: 'center', paddingVertical: spacing(4) }}>
        <LifeBuoy color={colors.community.main} size={48} strokeWidth={1.5} />
      </View>
      <AppText variant="title">{t('studies.sensitiveTitle')}</AppText>
      <Card>
        <AppText>{t('studies.sensitiveBody')}</AppText>
        {user.churchId ? <AppText>{t('studies.sensitiveChurch')}</AppText> : null}
      </Card>
    </Screen>
  );
}

export default function TopicScreen() {
  const { t } = useTranslation();
  const user = useCurrentUser();
  const { slug, name, sensitive } = useLocalSearchParams<{
    slug: string;
    name?: string;
    sensitive?: string;
  }>();
  const series = useApiData(
    sensitive === '1'
      ? null
      : `/studies/topics/${encodeURIComponent(slug)}/series?track=${user.track ?? 'exploring'}`,
    seriesListResponseSchema,
  );

  if (sensitive === '1') return <SensitiveTopic name={name ?? ''} />;

  return (
    <Screen>
      <BackHeader title={t('nav.studies')} />
      <AppText variant="title">{name}</AppText>
      {series.data ? (
        series.data.series.length === 0 ? (
          <AppText variant="secondary">{t('studies.noSeries')}</AppText>
        ) : (
          series.data.series.map((item) => <SeriesCard key={item.id} series={item} />)
        )
      ) : (
        <LoadState
          loading={series.loading}
          error={series.error}
          onRetry={() => void series.reload()}
        />
      )}
    </Screen>
  );
}
