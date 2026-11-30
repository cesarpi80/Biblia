import { announcementsResponseSchema } from '@bibleapp/shared';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { AnnouncementCard } from '@/components/church/AnnouncementCard';
import { LoadState } from '@/components/LoadState';
import { Screen } from '@/components/Screen';
import { useApiData } from '@/lib/use-api-data';

export default function AnnouncementsScreen() {
  const { t } = useTranslation();
  const list = useApiData('/church/announcements', announcementsResponseSchema);

  return (
    <Screen>
      <BackHeader />
      <AppText variant="title">{t('church.announcements')}</AppText>
      {!list.data ? (
        <LoadState loading={list.loading} error={list.error} onRetry={() => void list.reload()} />
      ) : list.data.announcements.length === 0 ? (
        <AppText variant="secondary">{t('church.noAnnouncements')}</AppText>
      ) : (
        list.data.announcements.map((item) => <AnnouncementCard key={item.id} item={item} />)
      )}
    </Screen>
  );
}
