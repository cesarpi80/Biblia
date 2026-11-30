import { colors, radii, spacing } from '@bibleapp/ui-tokens';
import { WifiOff } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from './AppText';

/** Says the screen shows the copy saved on the device because there is no connection. */
export function OfflineNotice() {
  const { t } = useTranslation();
  return (
    <View style={styles.notice} accessibilityRole="alert">
      <WifiOff color={colors.textSecondary} size={18} />
      <AppText variant="secondary" style={styles.text}>
        {t('offline.banner')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    padding: spacing(3),
    borderRadius: radii.input,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  text: { flex: 1 },
});
