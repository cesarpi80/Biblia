import { colors, sizes, spacing } from '@bibleapp/ui-tokens';
import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from './AppText';
import { useEmbedded } from './SplitView';

export function BackHeader({ title, onBack }: { title?: string; onBack?: () => void }) {
  const { t } = useTranslation();
  // A tablet detail pane has nowhere to go back to.
  if (useEmbedded()) return null;
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.back')}
        hitSlop={8}
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        style={styles.button}
      >
        <ChevronLeft color={colors.textPrimary} size={24} />
      </Pressable>
      {title ? (
        <AppText variant="label" numberOfLines={1} style={styles.title}>
          {title}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing(1), marginBottom: -spacing(2) },
  button: {
    width: sizes.minTouchTarget,
    height: sizes.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -spacing(3),
  },
  title: { flex: 1, color: colors.textSecondary },
});
