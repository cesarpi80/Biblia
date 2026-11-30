import { colors, radii, sizes, spacing } from '@bibleapp/ui-tokens';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../AppText';

/** A tappable row with an icon, a label, an optional hint and a chevron. */
export function ListRow({
  icon: Icon,
  label,
  hint,
  onPress,
  selected,
}: {
  icon: LucideIcon;
  label: string;
  hint?: string | undefined;
  onPress: () => void;
  /** Tablet list: the row whose detail is open on the right. */
  selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, selected && styles.selected, pressed && styles.pressed]}
    >
      <View style={styles.icon}>
        <Icon color={colors.community.main} size={22} />
      </View>
      <View style={styles.text}>
        <AppText variant="label">{label}</AppText>
        {hint ? (
          <AppText variant="secondary" numberOfLines={2}>
            {hint}
          </AppText>
        ) : null}
      </View>
      <ChevronRight color={colors.textSecondary} size={20} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    minHeight: sizes.minTouchTarget + spacing(4),
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
  },
  pressed: { backgroundColor: colors.community.soft },
  selected: { borderColor: colors.community.main, backgroundColor: colors.community.soft },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.community.soft,
  },
  text: { flex: 1, gap: spacing(0.5) },
});
