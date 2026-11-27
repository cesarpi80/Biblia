import { colors, fontSizes } from '@bibleapp/ui-tokens';
import { StyleSheet, Text, type TextProps } from 'react-native';
import { interFonts } from '@/lib/theme';

type Variant = 'title' | 'heading' | 'body' | 'secondary' | 'label' | 'error';

interface AppTextProps extends TextProps {
  variant?: Variant;
}

/** Text in Inter that follows the system font size (allowFontScaling stays on). */
export function AppText({ variant = 'body', style, ...props }: AppTextProps) {
  return <Text {...props} style={[styles.base, styles[variant], style]} />;
}

const styles = StyleSheet.create({
  base: {
    fontFamily: interFonts.regular,
    fontSize: fontSizes.md,
    lineHeight: fontSizes.md * 1.5,
    color: colors.textPrimary,
  },
  title: {
    fontFamily: interFonts.bold,
    fontSize: fontSizes.xxl,
    lineHeight: fontSizes.xxl * 1.25,
  },
  heading: {
    fontFamily: interFonts.semibold,
    fontSize: fontSizes.xl,
    lineHeight: fontSizes.xl * 1.3,
  },
  body: {},
  secondary: {
    color: colors.textSecondary,
  },
  label: {
    fontFamily: interFonts.semibold,
    fontSize: fontSizes.sm,
    lineHeight: fontSizes.sm * 1.4,
  },
  error: {
    fontSize: fontSizes.sm,
    lineHeight: fontSizes.sm * 1.4,
    color: colors.danger,
  },
});
