import {
  type BlockAnswer,
  completeDayResponseSchema,
  seriesDetailResponseSchema,
} from '@bibleapp/shared';
import { spacing } from '@bibleapp/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { OfflineNotice } from '@/components/OfflineNotice';
import { Button } from '@/components/Button';
import { LoadState } from '@/components/LoadState';
import { ProgressBar } from '@/components/ProgressBar';
import { Screen } from '@/components/Screen';
import { BibleNotice } from '@/components/study/BibleNotice';
import { StudyBlockView } from '@/components/study/StudyBlockView';
import type { ClientError } from '@/lib/api';
import { useAuth, useCurrentUser } from '@/lib/auth';
import { seriesPath } from '@/lib/offline-sync';
import { pendingAnswer, queueAnswer } from '@/lib/pending';
import { usePassages, VERSION_FOR_LOCALE } from '@/lib/scripture';
import { trackColors } from '@/lib/theme';
import { useApiData } from '@/lib/use-api-data';

export default function DayScreen() {
  const { t } = useTranslation();
  const { api } = useAuth();
  const user = useCurrentUser();
  const params = useLocalSearchParams<{ id: string; day: string }>();
  const dayNumber = Number.parseInt(params.day, 10);
  const detail = useApiData(seriesPath(params.id), seriesDetailResponseSchema, { offline: true });
  const series = detail.data?.series;
  const day = series?.days.find((item) => item.dayNumber === dayNumber);
  const references = day?.blocks.flatMap((block) => block.passages) ?? [];
  const passages = usePassages(references, series?.language ?? 'es');
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);
  const [queued, setQueued] = useState(false);
  // Answers written offline that have not reached the server yet.
  const [waiting, setWaiting] = useState<ReadonlyMap<string, BlockAnswer>>(new Map());
  const blockIds = day?.blocks.map((block) => block.id).join(',') ?? '';

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const found = new Map<string, BlockAnswer>();
      for (const blockId of blockIds ? blockIds.split(',') : []) {
        const answer = await pendingAnswer(user.id, blockId);
        if (answer) found.set(blockId, answer);
      }
      if (!cancelled) setWaiting(found);
    })();
    return () => {
      cancelled = true;
    };
  }, [blockIds, user.id]);

  const saveAnswer = useCallback(
    async (blockId: string, answer: BlockAnswer) => {
      const result = await api(`/studies/blocks/${blockId}/answer`, {
        method: 'PUT',
        body: { answer },
      });
      if (!result.ok && result.error.code === 'errors.network') {
        // Kept in the device's secure storage and sent when the connection is back.
        await queueAnswer(user.id, blockId, answer);
        setQueued(true);
        return true;
      }
      if (!result.ok) setError(result.error);
      return result.ok;
    },
    [api, user.id],
  );

  if (!series || !day) {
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
  const version = VERSION_FOR_LOCALE[series.language];
  // The next day opens one calendar day later, but users may choose to go ahead.
  const isAhead =
    !day.completed &&
    series.progress !== null &&
    !series.progress.nextDayUnlocked &&
    dayNumber === series.progress.currentDay;

  async function complete() {
    setCompleting(true);
    const result = await api(
      `/studies/series/${encodeURIComponent(params.id)}/days/${dayNumber}/complete`,
      { method: 'POST', schema: completeDayResponseSchema },
    );
    setCompleting(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (result.data.seriesCompleted && !day?.completed) {
      router.replace({
        pathname: '/series/[id]/complete',
        params: {
          id: params.id,
          streak: String(result.data.streak.current),
          suggestionId: result.data.nextSuggestion?.id ?? '',
          suggestionTitle: result.data.nextSuggestion?.title ?? '',
        },
      });
    } else {
      router.back();
    }
  }

  return (
    <Screen>
      <BackHeader title={series.title} />
      <AppText variant="label" style={{ color: accent.dark }}>
        {t('studies.dayOf', { day: dayNumber, total: series.daysCount })}
      </AppText>
      <ProgressBar
        value={series.progress?.completedDays.length ?? 0}
        total={series.daysCount}
        color={accent.main}
      />
      {detail.fromDevice || passages.fromDevice ? <OfflineNotice /> : null}
      <AppText variant="title">{day.title}</AppText>
      <AppText variant="secondary">{t('common.minutes', { count: day.minutes })}</AppText>
      {isAhead ? <AppText variant="secondary">{t('studies.nextDayTomorrow')}</AppText> : null}

      <View style={{ gap: spacing(6) }}>
        {day.blocks.map((block) => (
          <StudyBlockView
            key={waiting.has(block.id) ? `${block.id}:waiting` : block.id}
            block={{ ...block, answer: waiting.get(block.id) ?? block.answer }}
            accent={accent}
            version={version}
            passages={passages.items}
            onSaveAnswer={saveAnswer}
          />
        ))}
      </View>

      {queued ? (
        <AppText variant="secondary" accessibilityLiveRegion="polite">
          {t('offline.journalQueued')}
        </AppText>
      ) : null}
      {error ? (
        <AppText variant="error" accessibilityRole="alert">
          {t(error.code)}
        </AppText>
      ) : null}
      <Button
        label={day.completed ? t('studies.dayCompleted') : t('studies.completeDay')}
        onPress={() => (day.completed ? router.back() : void complete())}
        loading={completing}
      />
      {references.length > 0 ? <BibleNotice items={[...passages.items.values()]} /> : null}
    </Screen>
  );
}
