import { type Badge, markReadingResponseSchema } from '@bibleapp/shared';
import { colors, spacing } from '@bibleapp/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { Award } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { LoadState } from '@/components/LoadState';
import { OfflineNotice } from '@/components/OfflineNotice';
import { Screen } from '@/components/Screen';
import { BibleNotice } from '@/components/study/BibleNotice';
import { ScriptureCard } from '@/components/study/ScriptureCard';
import type { ClientError } from '@/lib/api';
import { useAuth, useCurrentUser } from '@/lib/auth';
import { badgeName } from '@/lib/badges';
import { useDateFormat } from '@/lib/church';
import {
  canOpenDay,
  planDate,
  readingLabel,
  readingTime,
  useMonthlyBook,
} from '@/lib/monthly-book';
import { usePassages, VERSION_FOR_LOCALE } from '@/lib/scripture';

/** One daily reading of whole chapters, from our cache (never from API.Bible). */
export default function MonthlyDayScreen() {
  const { t } = useTranslation();
  const { api } = useAuth();
  const user = useCurrentUser();
  const format = useDateFormat();
  const dayNumber = Number.parseInt(useLocalSearchParams<{ day: string }>().day, 10);
  const monthly = useMonthlyBook();
  const book = monthly.data?.book ?? null;
  const day = book?.days.find((item) => item.dayNumber === dayNumber);
  const open = book !== null && day !== undefined && canOpenDay(book, day);
  const references = open ? day.chapters.map((item) => item.reference) : [];
  const passages = usePassages(references, user.locale);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);
  const [earned, setEarned] = useState<Badge[]>([]);

  if (!monthly.data) {
    return (
      <Screen>
        <BackHeader />
        <LoadState
          loading={monthly.loading}
          error={monthly.error}
          onRetry={() => void monthly.reload()}
        />
      </Screen>
    );
  }

  if (!book || !day || !open) {
    return (
      <Screen>
        <BackHeader title={t('monthlyBook.title')} />
        <AppText variant="secondary">{t('errors.readingNotOpen')}</AppText>
      </Screen>
    );
  }

  const openDays = book.days.filter((item) => canOpenDay(book, item));
  const index = openDays.findIndex((item) => item.dayNumber === dayNumber);
  const next = openDays[index + 1];
  const go = (target: number) =>
    router.replace({ pathname: '/monthly-book/day/[day]', params: { day: String(target) } });

  async function setRead(read: boolean) {
    setSaving(true);
    setError(null);
    const result = await api(`/bible/monthly-book/days/${dayNumber}/read`, {
      method: read ? 'POST' : 'DELETE',
      schema: markReadingResponseSchema,
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (result.data.newBadges.length > 0) setEarned(result.data.newBadges);
    await monthly.reload();
  }

  return (
    <Screen>
      <BackHeader title={t('monthlyBook.title')} />
      {monthly.fromDevice || passages.fromDevice ? <OfflineNotice /> : null}
      <AppText variant="label">
        {t('monthlyBook.day', { number: day.dayNumber })} · {format.longDate(planDate(day.date))}
      </AppText>
      <AppText variant="title">{readingLabel(day, t)}</AppText>
      <AppText variant="secondary">{readingTime(day.minutes, t)}</AppText>

      {passages.loading ? (
        <LoadState loading error={null} onRetry={() => undefined} />
      ) : (
        day.chapters.map((item) => (
          <ScriptureCard
            key={item.reference}
            reference={item.reference}
            item={passages.items.get(item.reference)}
            accent={colors.community.main}
            version={VERSION_FOR_LOCALE[user.locale]}
          />
        ))
      )}

      {earned.length > 0 ? (
        <Card>
          {earned.map((badge) => (
            <View
              key={`${badge.code}-${badge.ref}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2) }}
              accessibilityLiveRegion="polite"
            >
              <Award color={colors.community.dark} size={22} />
              <AppText variant="heading">
                {t('monthlyBook.newBadge', { name: badgeName(badge, t) })}
              </AppText>
            </View>
          ))}
        </Card>
      ) : null}

      {error ? (
        <AppText variant="error" accessibilityRole="alert">
          {t(error.code)}
        </AppText>
      ) : null}

      <View style={{ gap: spacing(3) }}>
        {day.read ? (
          <Button
            label={t('monthlyBook.unmark')}
            variant="secondary"
            loading={saving}
            onPress={() => void setRead(false)}
          />
        ) : (
          <Button
            label={t('monthlyBook.markRead')}
            loading={saving}
            onPress={() => void setRead(true)}
          />
        )}
        {next ? (
          <Button
            label={readingLabel(next, t)}
            variant="secondary"
            onPress={() => go(next.dayNumber)}
          />
        ) : null}
        {book.summary.available ? (
          <Button
            label={t('monthlyBook.openSummary')}
            variant="secondary"
            onPress={() => router.push('/monthly-book/summary')}
          />
        ) : null}
      </View>
      <BibleNotice items={[...passages.items.values()]} />
    </Screen>
  );
}
