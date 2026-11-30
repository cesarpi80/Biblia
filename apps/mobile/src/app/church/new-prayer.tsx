import { prayerInputSchema, prayerRequestSchema } from '@bibleapp/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { Button } from '@/components/Button';
import { Checkbox } from '@/components/Checkbox';
import { Pill } from '@/components/Pill';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import type { ClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function NewPrayerScreen() {
  const { t } = useTranslation();
  const { api } = useAuth();
  const [body, setBody] = useState('');
  const [visibility, setVisibility] = useState<'church' | 'pastor_only'>('church');
  const [anonymous, setAnonymous] = useState(false);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<ClientError | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    const input = prayerInputSchema.safeParse({ body, visibility, anonymous });
    if (!input.success) {
      setFieldError(input.error.issues[0]?.message);
      return;
    }
    setFieldError(undefined);
    setBusy(true);
    const result = await api('/church/prayers', {
      method: 'POST',
      body: input.data,
      schema: prayerRequestSchema,
    });
    setBusy(false);
    if (result.ok) router.back();
    else setError(result.error);
  }

  return (
    <Screen>
      <BackHeader />
      <AppText variant="title">{t('prayer.new')}</AppText>
      <TextField
        label={t('prayer.new')}
        placeholder={t('prayer.bodyPlaceholder')}
        multiline
        maxLength={1000}
        value={body}
        onChangeText={setBody}
        error={fieldError}
        style={{ minHeight: 140, textAlignVertical: 'top' }}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Pill
          label={t('prayer.visibilityChurch')}
          selected={visibility === 'church'}
          onPress={() => setVisibility('church')}
        />
        <Pill
          label={t('prayer.visibilityPastor')}
          selected={visibility === 'pastor_only'}
          onPress={() => setVisibility('pastor_only')}
        />
      </View>
      {visibility === 'pastor_only' ? (
        <AppText variant="secondary">{t('prayer.visibilityPastorHint')}</AppText>
      ) : null}
      <Checkbox label={t('prayer.anonymousLabel')} checked={anonymous} onChange={setAnonymous} />
      {error ? (
        <AppText variant="error" accessibilityRole="alert">
          {t(error.code)}
        </AppText>
      ) : null}
      <Button label={t('prayer.send')} loading={busy} onPress={() => void send()} />
    </Screen>
  );
}
