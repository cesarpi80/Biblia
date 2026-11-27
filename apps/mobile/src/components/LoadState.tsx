import { colors } from '@bibleapp/ui-tokens';
import { ActivityIndicator, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ClientError } from '@/lib/api';
import { AppText } from './AppText';
import { Button } from './Button';

/** Spinner while loading the first time; an error with a retry button otherwise. */
export function LoadState({
  loading,
  error,
  onRetry,
}: {
  loading: boolean;
  error: ClientError | null;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  if (error) {
    return (
      <View style={{ gap: 12 }}>
        <AppText variant="error" accessibilityRole="alert">
          {t(error.code)}
        </AppText>
        <Button label={t('common.retry')} variant="secondary" onPress={onRetry} />
      </View>
    );
  }
  if (loading) return <ActivityIndicator color={colors.community.main} />;
  return null;
}
