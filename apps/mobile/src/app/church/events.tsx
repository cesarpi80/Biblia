import { type ChurchEvent, eventsResponseSchema } from '@bibleapp/shared';
import { CalendarDialogResultActions, createEventInCalendarAsync } from 'expo-calendar/legacy';
import { CalendarPlus, MapPin } from 'lucide-react-native';
import { colors, sizes, spacing } from '@bibleapp/ui-tokens';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { Card } from '@/components/Card';
import { dayKey, MonthCalendar } from '@/components/church/MonthCalendar';
import { ReportLink } from '@/components/church/ReportLink';
import { LoadState } from '@/components/LoadState';
import { Screen } from '@/components/Screen';
import { useDateFormat } from '@/lib/church';
import { useApiData } from '@/lib/use-api-data';

/** Every local day an event covers, so multi-day events mark each day. */
function eventDays(event: ChurchEvent): string[] {
  const days: string[] = [];
  const cursor = new Date(event.startsAt);
  cursor.setHours(0, 0, 0, 0);
  const end = new Date(event.endsAt);
  while (cursor <= end && days.length < 62) {
    days.push(dayKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

function EventCard({ event }: { event: ChurchEvent }) {
  const { t } = useTranslation();
  const format = useDateFormat();
  const [added, setAdded] = useState(false);

  // The phone's own "new event" sheet: the user confirms there, so no calendar permission is needed.
  async function addToCalendar() {
    const result = await createEventInCalendarAsync({
      title: event.title,
      startDate: new Date(event.startsAt),
      endDate: new Date(event.endsAt),
      allDay: event.allDay,
      location: event.location,
      notes: event.description,
    });
    // Android always answers "done", even when the user backed out of the sheet.
    if (result.action === CalendarDialogResultActions.saved) setAdded(true);
  }

  return (
    <Card>
      <AppText variant="heading">{event.title}</AppText>
      <AppText variant="label">
        {event.allDay
          ? `${format.longDate(new Date(event.startsAt))} · ${t('church.allDay')}`
          : `${format.longDate(new Date(event.startsAt))} · ${format.time(event.startsAt)}–${format.time(event.endsAt)}`}
      </AppText>
      {event.location ? (
        <View style={styles.row}>
          <MapPin color={colors.textSecondary} size={16} />
          <AppText variant="secondary">{event.location}</AppText>
        </View>
      ) : null}
      {event.description ? <AppText>{event.description}</AppText> : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => void addToCalendar()}
        style={[styles.row, styles.action]}
      >
        <CalendarPlus color={colors.community.main} size={18} />
        <AppText variant="label" style={{ color: colors.community.dark }}>
          {added ? t('church.addedToCalendar') : t('church.addToCalendar')}
        </AppText>
      </Pressable>
      <ReportLink targetType="event" targetId={event.id} />
    </Card>
  );
}

export default function EventsScreen() {
  const { t } = useTranslation();
  const format = useDateFormat();
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selected, setSelected] = useState<string | null>(null);
  const from = new Date(month.getFullYear(), month.getMonth(), 1);
  const to = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  // Past events of the current month stay visible in the grid; the list starts today.
  const list = useApiData(
    `/church/events?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`,
    eventsResponseSchema,
  );
  const events = useMemo(() => list.data?.events ?? [], [list.data]);
  const marked = useMemo(() => new Set(events.flatMap(eventDays)), [events]);
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const shown = selected
    ? events.filter((event) => eventDays(event).includes(selected))
    : events.filter((event) => new Date(event.endsAt) >= todayStart);

  return (
    <Screen>
      <BackHeader />
      <AppText variant="title">{t('church.events')}</AppText>
      <MonthCalendar
        month={month}
        eventDays={marked}
        selected={selected}
        onSelect={setSelected}
        onChangeMonth={(delta) => {
          setSelected(null);
          setMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
        }}
      />
      <AppText variant="label">
        {selected
          ? t('church.eventsOn', {
              date: format.longDate(new Date(`${selected}T12:00:00`)),
            })
          : t('church.upcoming')}
      </AppText>
      {!list.data ? (
        <LoadState loading={list.loading} error={list.error} onRetry={() => void list.reload()} />
      ) : shown.length === 0 ? (
        <AppText variant="secondary">{t('church.noEvents')}</AppText>
      ) : (
        shown.map((event) => <EventCard key={event.id} event={event} />)
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing(2) },
  action: { minHeight: sizes.minTouchTarget },
});
