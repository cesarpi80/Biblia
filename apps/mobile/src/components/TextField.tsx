import { colors, fontSizes, radii, sizes, spacing } from '@bibleapp/ui-tokens';
import { StyleSheet, TextInput, type TextInputProps, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { interFonts } from '@/lib/theme';
import { AppText } from './AppText';

interface TextFieldProps extends TextInputProps {
  label: string;
  /** i18n key of the field error. */
  error?: string | undefined;
}

export function TextField({ label, error, style, ...input }: TextFieldProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.textSecondary}
        style={[styles.input, error ? styles.inputError : null, style]}
        {...input}
      />
      {error ? (
        <AppText variant="error" accessibilityLiveRegion="polite">
          {t(error)}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing(1.5) },
  input: {
    minHeight: sizes.minTouchTarget,
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(2.5),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.input,
    backgroundColor: colors.surface,
    color: colors.textPrimary,
    fontFamily: interFonts.regular,
    fontSize: fontSizes.md,
  },
  inputError: { borderColor: colors.danger },
});
