import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { useCurrentUser } from '@/lib/auth';

export default function TodayScreen() {
  const { t } = useTranslation();
  const user = useCurrentUser();
  return (
    <Screen>
      <AppText variant="title">{t('auth.welcome', { name: user.displayName })}</AppText>
      <Card>
        <AppText variant="secondary">{t('common.comingSoon')}</AppText>
      </Card>
    </Screen>
  );
}
