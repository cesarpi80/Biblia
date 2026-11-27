import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { LanguageToggle } from '@/components/LanguageToggle';
import { Screen } from '@/components/Screen';
import { useAuth, useCurrentUser } from '@/lib/auth';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const { signOut } = useAuth();
  const user = useCurrentUser();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    await signOut();
  }

  return (
    <Screen>
      <AppText variant="title">{user.displayName}</AppText>
      <Card>
        <AppText variant="label">{t('profile.email')}</AppText>
        <AppText>{user.email}</AppText>
        <AppText variant="label">{t('profile.role')}</AppText>
        <AppText>{t(`profile.roles.${user.role}`)}</AppText>
      </Card>
      <LanguageToggle />
      <Button
        label={t('auth.logout')}
        variant="secondary"
        onPress={() => void handleSignOut()}
        loading={signingOut}
      />
    </Screen>
  );
}
