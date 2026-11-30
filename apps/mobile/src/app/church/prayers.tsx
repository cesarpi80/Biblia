import { prayerRequestSchema, prayersResponseSchema } from '@bibleapp/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { Button } from '@/components/Button';
import { PrayerCard } from '@/components/church/PrayerCard';
import { LoadState } from '@/components/LoadState';
import { Pill } from '@/components/Pill';
import { Screen } from '@/components/Screen';
import type { ClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApiData } from '@/lib/use-api-data';

/** The church's shared requests, or the user's own (including pastor-only ones). */
export default function PrayersScreen() {
  const { t } = useTranslation();
  const { api } = useAuth();
  const [scope, setScope] = useState<'church' | 'mine'>('church');
  const list = useApiData(`/church/prayers?scope=${scope}`, prayersResponseSchema);
  const [error, setError] = useState<ClientError | null>(null);

  async function run(path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: object) {
    const result = await api(path, {
      method,
      ...(body ? { body } : {}),
      ...(method === 'DELETE' ? {} : { schema: prayerRequestSchema }),
    });
    setError(result.ok ? null : result.error);
    await list.reload();
  }

  return (
    <Screen>
      <BackHeader />
      <AppText variant="title">{t('church.prayers')}</AppText>
      <Button label={t('prayer.new')} onPress={() => router.push('/church/new-prayer')} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pill
          label={t('prayer.tabChurch')}
          selected={scope === 'church'}
          onPress={() => setScope('church')}
        />
        <Pill
          label={t('prayer.tabMine')}
          selected={scope === 'mine'}
          onPress={() => setScope('mine')}
        />
      </View>
      {error ? (
        <AppText variant="error" accessibilityRole="alert">
          {t(error.code)}
        </AppText>
      ) : null}
      {!list.data ? (
        <LoadState loading={list.loading} error={list.error} onRetry={() => void list.reload()} />
      ) : list.data.prayers.length === 0 ? (
        <AppText variant="secondary">{t('prayer.noPrayers')}</AppText>
      ) : (
        list.data.prayers.map((prayer) => (
          <PrayerCard
            key={prayer.id}
            prayer={prayer}
            onTogglePraying={() => void run(`/church/prayers/${prayer.id}/praying`, 'POST')}
            onSetStatus={(status) =>
              void run(`/church/prayers/${prayer.id}/status`, 'PATCH', { status })
            }
            onDelete={() =>
              Alert.alert(t('prayer.deleteConfirm'), undefined, [
                { text: t('common.cancel'), style: 'cancel' },
                {
                  text: t('common.delete'),
                  style: 'destructive',
                  onPress: () => void run(`/church/prayers/${prayer.id}`, 'DELETE'),
                },
              ])
            }
          />
        ))
      )}
    </Screen>
  );
}
