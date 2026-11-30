import { contactRequestInputSchema } from '@bibleapp/shared';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import type { ClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** A visitor asks a church to get in touch; the pastor sees it in the panel. */
export default function ContactChurchScreen() {
  const { t } = useTranslation();
  const { api } = useAuth();
  const { id, name } = useLocalSearchParams<{ id: string; name: string }>();
  const [message, setMessage] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<ClientError | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function send() {
    const input = contactRequestInputSchema.safeParse({ message });
    if (!input.success) {
      setFieldError(input.error.issues[0]?.message);
      return;
    }
    setFieldError(undefined);
    setBusy(true);
    const result = await api(`/churches/${encodeURIComponent(id)}/contact`, {
      method: 'POST',
      body: input.data,
    });
    setBusy(false);
    if (result.ok) setSent(true);
    else setError(result.error);
  }

  return (
    <Screen>
      <BackHeader />
      <AppText variant="title">{t('church.contactTitle', { church: name })}</AppText>
      {sent ? (
        <Card>
          <AppText accessibilityLiveRegion="polite">{t('church.contactSent')}</AppText>
        </Card>
      ) : (
        <>
          <AppText variant="secondary">{t('church.contactBody')}</AppText>
          <TextField
            label={t('church.talkToSomeone')}
            placeholder={t('church.contactPlaceholder')}
            multiline
            maxLength={1000}
            value={message}
            onChangeText={setMessage}
            error={fieldError}
            style={{ minHeight: 140, textAlignVertical: 'top' }}
          />
          {error ? (
            <AppText variant="error" accessibilityRole="alert">
              {t(error.code)}
            </AppText>
          ) : null}
          <Button label={t('church.contactSend')} loading={busy} onPress={() => void send()} />
        </>
      )}
    </Screen>
  );
}
