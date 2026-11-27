import { colors, fontSizes, radii, sizes, spacing } from '@bibleapp/ui-tokens';
import { Pressable, StyleSheet, Text } from 'react-native';
import { interFonts } from '@/lib/theme';

interface Accent {
  main: string;
  soft: string;
  dark: string;
}

/** Selectable rounded option, used for choices, tracks and reminder times. */
export function Pill({
  label,
  selected,
  onPress,
  accent = colors.community,
  disabled = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  accent?: Accent;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.pill, selected && { borderColor: accent.main, backgroundColor: accent.soft }]}
    >
      <Text
        style={[styles.label, selected && { color: accent.dark, fontFamily: interFonts.semibold }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: sizes.minTouchTarget,
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(2),
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.button,
    backgroundColor: colors.surface,
  },
  label: {
    fontFamily: interFonts.regular,
    fontSize: fontSizes.md,
    lineHeight: fontSizes.md * 1.4,
    color: colors.textPrimary,
  },
});
