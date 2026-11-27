import { loginInputSchema } from '@bibleapp/shared';
import { colors, sizes } from '@bibleapp/ui-tokens';
import { Link } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { LanguageToggle } from '@/components/LanguageToggle';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { type ClientError, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function LoginScreen() {
  const { t } = useTranslation();
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<ClientError | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit() {
    const input = loginInputSchema.safeParse({ email, password });
    if (!input.success) {
      setError({ code: 'errors.validation', fields: fieldErrors(input.error) });
      return;
    }
    setLoading(true);
    const result = await signIn(input.data);
    setLoading(false);
    if (!result.ok) setError(result.error);
  }

  const formError = error && error.code !== 'errors.validation' ? error.code : null;

  return (
    <Screen>
      <AppText variant="title" style={styles.brand}>
        {t('common.appName')}
      </AppText>
      <Card>
        <AppText variant="heading">{t('auth.loginTitle')}</AppText>
        {formError ? (
          <AppText variant="error" accessibilityRole="alert">
            {t(formError)}
          </AppText>
        ) : null}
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
          autoComplete="current-password"
          textContentType="password"
          error={error?.fields?.password}
        />
        <Button label={t('auth.loginButton')} onPress={() => void submit()} loading={loading} />
        <Link href="/register" style={styles.link}>
          <AppText style={styles.linkText}>{t('auth.noAccount')}</AppText>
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
