import { reportInputSchema } from '@bibleapp/shared';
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

/** Reports a prayer request, announcement or event to the church's pastor. */
export default function ReportScreen() {
  const { t } = useTranslation();
  const { api } = useAuth();
  const params = useLocalSearchParams<{ targetType: string; targetId: string }>();
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<ClientError | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function send() {
    const input = reportInputSchema.safeParse({
      targetType: params.targetType,
      targetId: params.targetId,
      reason,
    });
    if (!input.success) {
      setFieldError(input.error.issues[0]?.message);
      return;
    }
    setFieldError(undefined);
    setBusy(true);
    const result = await api('/church/reports', { method: 'POST', body: input.data });
    setBusy(false);
    if (result.ok) setSent(true);
    else setError(result.error);
  }

  return (
    <Screen>
      <BackHeader />
      <AppText variant="title">{t('report.title')}</AppText>
      {sent ? (
        <Card>
          <AppText accessibilityLiveRegion="polite">{t('report.sent')}</AppText>
        </Card>
      ) : (
        <>
          <TextField
            label={t('report.reason')}
            placeholder={t('report.reasonPlaceholder')}
            multiline
            maxLength={500}
            value={reason}
            onChangeText={setReason}
            error={fieldError}
            style={{ minHeight: 100, textAlignVertical: 'top' }}
          />
          {error ? (
            <AppText variant="error" accessibilityRole="alert">
              {t(error.code)}
            </AppText>
          ) : null}
          <Button label={t('report.send')} loading={busy} onPress={() => void send()} />
        </>
      )}
    </Screen>
  );
}
