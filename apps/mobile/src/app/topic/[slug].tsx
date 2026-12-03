import { crisisResponseSchema, seriesListResponseSchema } from '@bibleapp/shared';
import { colors, spacing } from '@bibleapp/ui-tokens';
import { getLocales } from 'expo-localization';
import { router, useLocalSearchParams } from 'expo-router';
import { LifeBuoy } from 'lucide-react-native';
import { Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { LoadState } from '@/components/LoadState';
import { Screen } from '@/components/Screen';
import { SeriesCard } from '@/components/study/SeriesCard';
import { useCurrentUser } from '@/lib/auth';
import { useApiData } from '@/lib/use-api-data';

/** Keeps the star and hash of short codes such as *4141; the hash must be encoded. */
function dialUrl(phone: string): string {
  return `tel:${phone.replace(/[^\d+*#]/g, '').replace(/#/g, '%23')}`;
}

/**
 * Crisis topics never open with a study: they point to human help first
 * (CLAUDE.md section 7): the emergency number, the country's help lines and
 * the person's church.
 */
function SensitiveTopic({ name }: { name: string }) {
  const { t } = useTranslation();
  const country = getLocales()[0]?.regionCode ?? null;
  const help = useApiData(
    `/crisis${country ? `?country=${encodeURIComponent(country)}` : ''}`,
    crisisResponseSchema,
  );

  return (
    <Screen>
      <BackHeader title={name} />
      <View style={{ alignItems: 'center', paddingVertical: spacing(4) }}>
        <LifeBuoy color={colors.community.main} size={48} strokeWidth={1.5} />
      </View>
      <AppText variant="title">{t('studies.sensitiveTitle')}</AppText>
      <Card>
        <AppText variant="label" accessibilityRole="alert">
          {t('crisis.emergency')}
        </AppText>
        <AppText>{t('studies.sensitiveBody')}</AppText>
      </Card>

      {help.data?.church ? (
        <Card>
          <AppText variant="label">{t('crisis.yourChurch')}</AppText>
          <AppText variant="heading">{help.data.church.name}</AppText>
          <AppText>{t('studies.sensitiveChurch')}</AppText>
          <Button
            label={t('crisis.writeChurch', { church: help.data.church.name })}
            variant="secondary"
            onPress={() => void Linking.openURL(`mailto:${help.data?.church?.contactEmail ?? ''}`)}
          />
        </Card>
      ) : null}

      <AppText variant="heading">{t('crisis.helpLines')}</AppText>
      {!help.data ? (
        <LoadState loading={help.loading} error={help.error} onRetry={() => void help.reload()} />
      ) : help.data.resources.length === 0 ? (
        <AppText variant="secondary">{t('crisis.noLines')}</AppText>
      ) : (
        help.data.resources.map((resource) => (
          <Card key={resource.id}>
            <AppText variant="heading">{resource.name}</AppText>
            {resource.phone ? (
              <Button
                label={t('crisis.call', { phone: resource.phone })}
                onPress={() => void Linking.openURL(dialUrl(resource.phone ?? ''))}
              />
            ) : null}
            {resource.url ? (
              <Button
                label={t('crisis.openLink')}
                variant="secondary"
                onPress={() => void Linking.openURL(resource.url ?? '')}
              />
            ) : null}
          </Card>
        ))
      )}

      {help.data && !help.data.church ? (
        <Button
          label={t('crisis.findChurch')}
          variant="secondary"
          onPress={() => router.push('/church/search')}
        />
      ) : null}
    </Screen>
  );
}

/** Series of a topic for the user's track, or human help for crisis topics. */
export function TopicContent({
  slug,
  name,
  sensitive,
}: {
  slug: string;
  name: string;
  sensitive: boolean;
}) {
  const { t } = useTranslation();
  const user = useCurrentUser();
  const series = useApiData(
    sensitive
      ? null
      : `/studies/topics/${encodeURIComponent(slug)}/series?track=${user.track ?? 'exploring'}`,
    seriesListResponseSchema,
  );

  if (sensitive) return <SensitiveTopic name={name} />;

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

export default function TopicScreen() {
  const { slug, name, sensitive } = useLocalSearchParams<{
    slug: string;
    name?: string;
    sensitive?: string;
  }>();
  return <TopicContent slug={slug} name={name ?? ''} sensitive={sensitive === '1'} />;
}
