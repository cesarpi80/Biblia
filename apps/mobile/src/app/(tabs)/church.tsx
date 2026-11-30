import { announcementsResponseSchema, type MyChurch } from '@bibleapp/shared';
import { colors, radii, spacing } from '@bibleapp/ui-tokens';
import { router } from 'expo-router';
import {
  CalendarDays,
  HandHeart,
  HeartHandshake,
  Mail,
  Megaphone,
  Search,
  Video,
} from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Image, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { AnnouncementCard } from '@/components/church/AnnouncementCard';
import { ListRow } from '@/components/church/ListRow';
import { LoadState } from '@/components/LoadState';
import { Screen } from '@/components/Screen';
import { SplitView } from '@/components/SplitView';
import { TextField } from '@/components/TextField';
import { useChurchMembership, useMyChurch } from '@/lib/church';
import { useLayoutSize } from '@/lib/theme';
import { useApiData } from '@/lib/use-api-data';
import AnnouncementsScreen from '../church/announcements';
import EventsScreen from '../church/events';
import PrayersScreen from '../church/prayers';
import SermonsScreen from '../church/sermons';

const SECTIONS = {
  announcements: AnnouncementsScreen,
  sermons: SermonsScreen,
  prayers: PrayersScreen,
  events: EventsScreen,
} as const;
type Section = keyof typeof SECTIONS;

function JoinChurch({ onJoined }: { onJoined: () => void }) {
  const { t } = useTranslation();
  const { join, busy, error } = useChurchMembership();
  const [code, setCode] = useState('');
  const [joined, setJoined] = useState<string | null>(null);

  return (
    <Card>
      <AppText variant="heading">{t('church.joinTitle')}</AppText>
      <TextField
        label={t('church.codeLabel')}
        placeholder={t('church.codePlaceholder')}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={8}
        value={code}
        onChangeText={setCode}
        error={error?.code}
      />
      <Button
        label={t('church.join')}
        loading={busy}
        onPress={() => {
          void join(code).then((name) => {
            if (name === null) return;
            setJoined(name);
            onJoined();
          });
        }}
      />
      {joined ? (
        <AppText variant="label" accessibilityLiveRegion="polite">
          {t('church.joined', { church: joined })}
        </AppText>
      ) : null}
      <AppText variant="secondary">{t('church.qrHint')}</AppText>
    </Card>
  );
}

function ChurchHome({
  church,
  onLeft,
  selected,
  onSelect,
}: {
  church: MyChurch;
  onLeft: () => void;
  /** Tablet: the section open in the detail pane; phones navigate instead. */
  selected?: Section;
  onSelect?: (section: Section) => void;
}) {
  const { t } = useTranslation();
  const open = (section: Section) =>
    onSelect ? onSelect(section) : router.push(`/church/${section}`);
  const { leave, error } = useChurchMembership();
  const announcements = useApiData('/church/announcements', announcementsResponseSchema);
  const latest = announcements.data?.announcements[0];

  const confirmLeave = () =>
    Alert.alert(t('church.leave'), t('church.leaveConfirm', { church: church.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('church.leave'),
        style: 'destructive',
        onPress: () => {
          void leave().then((left) => {
            if (left) onLeft();
          });
        },
      },
    ]);

  return (
    <>
      <View style={styles.header}>
        {church.logoUrl ? (
          <Image
            source={{ uri: church.logoUrl }}
            style={styles.logo}
            accessibilityIgnoresInvertColors
          />
        ) : null}
        <View style={styles.headerText}>
          <AppText variant="title">{church.name}</AppText>
          <AppText variant="secondary">
            {church.city}, {church.country}
          </AppText>
        </View>
      </View>

      {latest && !onSelect ? (
        <View style={styles.section}>
          <AppText variant="label">{t('church.latestAnnouncement')}</AppText>
          <AnnouncementCard item={latest} compact />
        </View>
      ) : null}

      <View style={styles.section}>
        <ListRow
          icon={Megaphone}
          label={t('church.announcements')}
          selected={selected === undefined ? undefined : selected === 'announcements'}
          onPress={() => open('announcements')}
        />
        <ListRow
          icon={Video}
          label={t('church.sermons')}
          selected={selected === undefined ? undefined : selected === 'sermons'}
          onPress={() => open('sermons')}
        />
        <ListRow
          icon={HandHeart}
          label={t('church.prayers')}
          selected={selected === undefined ? undefined : selected === 'prayers'}
          onPress={() => open('prayers')}
        />
        <ListRow
          icon={CalendarDays}
          label={t('church.events')}
          selected={selected === undefined ? undefined : selected === 'events'}
          onPress={() => open('events')}
        />
        {church.givingUrl ? (
          <ListRow
            icon={HeartHandshake}
            label={t('church.giving')}
            hint={t('church.givingHint')}
            onPress={() => void Linking.openURL(church.givingUrl ?? '')}
          />
        ) : null}
        <ListRow
          icon={Mail}
          label={church.contactEmail}
          onPress={() => void Linking.openURL(`mailto:${church.contactEmail}`)}
        />
      </View>

      <Pressable accessibilityRole="button" onPress={confirmLeave} style={styles.leave}>
        <AppText variant="label" style={styles.leaveText}>
          {t('church.leave')}
        </AppText>
      </Pressable>
      {error ? (
        <AppText variant="error" accessibilityRole="alert">
          {t(error.code)}
        </AppText>
      ) : null}
    </>
  );
}

/** Mi iglesia: the church's space, or how to join or find one. */
export default function ChurchScreen() {
  const { t } = useTranslation();
  const mine = useMyChurch();
  const reload = () => void mine.reload();
  const isTablet = useLayoutSize() !== 'phone';
  const [section, setSection] = useState<Section>('announcements');

  if (!mine.data) {
    return (
      <Screen>
        <AppText variant="title">{t('nav.church')}</AppText>
        <LoadState loading={mine.loading} error={mine.error} onRetry={reload} />
      </Screen>
    );
  }

  const { church, application } = mine.data;
  // Tablets: the church's sections on the left, the chosen one on the right.
  if (church && isTablet) {
    const Detail = SECTIONS[section];
    return (
      <SplitView
        list={
          <ChurchHome church={church} onLeft={reload} selected={section} onSelect={setSection} />
        }
        detail={<Detail key={section} />}
      />
    );
  }
  return (
    <Screen>
      {church ? (
        <ChurchHome church={church} onLeft={reload} />
      ) : (
        <>
          <AppText variant="title">{t('nav.church')}</AppText>
          {application ? (
            <View style={styles.pending} accessibilityRole="summary">
              <AppText variant="label" style={styles.pendingText}>
                {t('registerChurch.pendingTitle')}
              </AppText>
              <AppText style={styles.pendingText}>
                {t('registerChurch.pendingBody', { church: application.name })}
              </AppText>
            </View>
          ) : (
            <View style={styles.section}>
              <AppText variant="heading">{t('church.noChurchTitle')}</AppText>
              <AppText variant="secondary">{t('church.noChurchBody')}</AppText>
            </View>
          )}
          <JoinChurch onJoined={reload} />
          <ListRow
            icon={Search}
            label={t('church.searchLink')}
            onPress={() => router.push('/church/search')}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing(4) },
  headerText: { flex: 1, gap: spacing(1) },
  logo: { width: 64, height: 64, borderRadius: radii.card, backgroundColor: colors.border },
  section: { gap: spacing(3) },
  pending: {
    gap: spacing(2),
    padding: spacing(5),
    borderRadius: radii.card,
    backgroundColor: colors.community.soft,
  },
  pendingText: { color: colors.community.dark },
  leave: { minHeight: 44, justifyContent: 'center', alignSelf: 'center' },
  leaveText: { color: colors.danger },
});
