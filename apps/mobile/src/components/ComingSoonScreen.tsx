import { useTranslation } from 'react-i18next';
import { AppText } from './AppText';
import { Card } from './Card';
import { Screen } from './Screen';

export function ComingSoonScreen({ titleKey }: { titleKey: string }) {
  const { t } = useTranslation();
  return (
    <Screen>
      <AppText variant="title">{t(titleKey)}</AppText>
      <Card>
        <AppText variant="secondary">{t('common.comingSoon')}</AppText>
      </Card>
    </Screen>
  );
}
