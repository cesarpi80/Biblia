import { colors, fontSizes, radii, sizes, spacing } from '@bibleapp/ui-tokens';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { interFonts } from '@/lib/theme';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
  loading?: boolean;
  disabled?: boolean;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
}: ButtonProps) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      // The spinner replaces the text while loading; screen readers keep the label.
      accessibilityLabel={label}
      accessibilityState={{ disabled: loading || disabled, busy: loading }}
      disabled={loading || disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        primary ? styles.primary : styles.secondary,
        pressed && (primary ? styles.primaryPressed : styles.secondaryPressed),
        disabled && styles.disabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? colors.onAccent : colors.community.main} />
      ) : (
        <Text style={[styles.label, primary ? styles.primaryLabel : styles.secondaryLabel]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: sizes.buttonHeight,
    borderRadius: radii.button,
    paddingHorizontal: spacing(6),
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: colors.community.main },
  primaryPressed: { backgroundColor: colors.community.dark },
  secondary: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.community.main,
  },
  secondaryPressed: { backgroundColor: colors.community.soft },
  disabled: { opacity: 0.5 },
  label: { fontFamily: interFonts.semibold, fontSize: fontSizes.md },
  primaryLabel: { color: colors.onAccent },
  secondaryLabel: { color: colors.community.dark },
});
