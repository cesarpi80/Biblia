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

/**
 * Account deletion inside the app (store requirement, CLAUDE.md section 13).
 * The password confirms it; the server removes answers and prayer requests
 * and the device forgets everything it saved.
 */
export default function DeleteAccountScreen() {
  const { t } = useTranslation();
  const { deleteAccount } = useAuth();
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);

  async function confirm() {
    setDeleting(true);
    setError(null);
    const result = await deleteAccount(password);
    // On success the session ends and the app returns to sign-in on its own.
    if (!result.ok) {
      setError(result.error);
      setDeleting(false);
    }
  }

  return (
    <Screen>
      <BackHeader />
      <AppText variant="title">{t('profile.deleteTitle')}</AppText>
      <Card>
        <AppText>{t('profile.deleteBody')}</AppText>
      </Card>
      <TextField
        label={t('profile.deletePassword')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
      />
      {error ? (
        <AppText variant="error" accessibilityRole="alert">
          {t(error.code)}
        </AppText>
      ) : null}
      <Button
        label={t('profile.deleteConfirm')}
        onPress={() => void confirm()}
        loading={deleting}
        disabled={password.length === 0}
      />
    </Screen>
  );
}
