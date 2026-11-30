import { colors, sizes, spacing } from '@bibleapp/ui-tokens';
import { router } from 'expo-router';
import { Flag } from 'lucide-react-native';
import { Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '../AppText';

/** "Report" button that opens the report form for one piece of content. */
export function ReportLink({
  targetType,
  targetId,
}: {
  targetType: 'prayer_request' | 'announcement' | 'event';
  targetId: string;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/church/report', params: { targetType, targetId } })}
      style={styles.link}
    >
      <Flag color={colors.textSecondary} size={16} />
      <AppText variant="secondary">{t('report.action')}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1.5),
    minHeight: sizes.minTouchTarget,
    alignSelf: 'flex-start',
  },
});
