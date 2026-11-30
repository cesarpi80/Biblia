import { registerInputSchema } from '@bibleapp/shared';
import { colors, sizes } from '@bibleapp/ui-tokens';
import { Link } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Checkbox } from '@/components/Checkbox';
import { LanguageToggle } from '@/components/LanguageToggle';
import { LegalLinks } from '@/components/LegalLinks';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { type ClientError, fieldErrors } from '@/lib/api';
import { useAppInfo } from '@/lib/app-info';
import { useAuth } from '@/lib/auth';
import { currentLocale } from '@/lib/i18n';

export default function RegisterScreen() {
  const { t } = useTranslation();
  const { signUp } = useAuth();
  const appInfo = useAppInfo();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit() {
    const input = registerInputSchema.safeParse({
      displayName,
      email,
      password,
      ageConfirmed,
      locale: currentLocale(),
    });
    if (!input.success) {
      setError({ code: 'errors.validation', fields: fieldErrors(input.error) });
      return;
    }
    setLoading(true);
    const result = await signUp(input.data);
    setLoading(false);
    if (!result.ok) setError(result.error);
  }

  const formError = error && error.code !== 'errors.validation' ? error.code : null;
  const ageError = error?.fields?.ageConfirmed;

  return (
    <Screen>
      <AppText variant="title" style={styles.brand}>
        {t('common.appName')}
      </AppText>
      <Card>
        <AppText variant="heading">{t('auth.registerTitle')}</AppText>
        {formError ? (
          <AppText variant="error" accessibilityRole="alert">
            {t(formError)}
          </AppText>
        ) : null}
        <TextField
          label={t('auth.displayName')}
          value={displayName}
          onChangeText={setDisplayName}
          autoComplete="name"
          textContentType="name"
          error={error?.fields?.displayName}
        />
        <TextField
          label={t('auth.email')}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          error={error?.fields?.email}
        />
        <TextField
          label={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          error={error?.fields?.password}
        />
        <Checkbox
          label={t('auth.ageConfirmation')}
          checked={ageConfirmed}
          onChange={setAgeConfirmed}
        />
        {ageError ? <AppText variant="error">{t(ageError)}</AppText> : null}
        <Button label={t('auth.registerButton')} onPress={() => void submit()} loading={loading} />
        <LegalLinks info={appInfo} notice />
        <Link href="/login" style={styles.link}>
          <AppText style={styles.linkText}>{t('auth.haveAccount')}</AppText>
        </Link>
      </Card>
      <LanguageToggle />
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { textAlign: 'center', color: colors.community.dark },
  link: { alignSelf: 'center', minHeight: sizes.minTouchTarget, paddingVertical: 12 },
  linkText: { color: colors.community.main },
});
