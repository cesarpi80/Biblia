import { sermonsResponseSchema } from '@bibleapp/shared';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { SermonCard } from '@/components/church/SermonCard';
import { LoadState } from '@/components/LoadState';
import { Screen } from '@/components/Screen';
import { useApiData } from '@/lib/use-api-data';

export default function SermonsScreen() {
  const { t } = useTranslation();
  const list = useApiData('/church/sermons', sermonsResponseSchema);

  return (
    <Screen>
      <BackHeader />
      <AppText variant="title">{t('church.sermons')}</AppText>
      {!list.data ? (
        <LoadState loading={list.loading} error={list.error} onRetry={() => void list.reload()} />
      ) : list.data.sermons.length === 0 ? (
        <AppText variant="secondary">{t('church.noSermons')}</AppText>
      ) : (
        list.data.sermons.map((sermon) => <SermonCard key={sermon.id} sermon={sermon} />)
      )}
    </Screen>
  );
}
