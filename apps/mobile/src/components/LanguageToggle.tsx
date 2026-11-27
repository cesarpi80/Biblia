import { type Locale, LOCALES } from '@bibleapp/shared';
import { colors, fontSizes, radii, sizes, spacing } from '@bibleapp/ui-tokens';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { interFonts } from '@/lib/theme';

const LABEL_KEY = { es: 'common.spanish', en: 'common.english' } as const;

/** Switches the interface language; `onSelect` also persists it for signed-in users. */
export function LanguageToggle({ onSelect }: { onSelect?: (locale: Locale) => void } = {}) {
  const { t, i18n } = useTranslation();
  return (
    <View style={styles.row} accessibilityLabel={t('common.language')}>
      {LOCALES.map((locale) => {
        const selected = i18n.language === locale;
        return (
          <Pressable
            key={locale}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => {
              void i18n.changeLanguage(locale);
              onSelect?.(locale);
            }}
            style={[styles.option, selected && styles.selected]}
          >
            <Text style={[styles.label, selected && styles.selectedLabel]}>
              {t(LABEL_KEY[locale])}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: spacing(2) },
  option: {
    minHeight: sizes.minTouchTarget,
    paddingHorizontal: spacing(4),
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.button,
    backgroundColor: colors.surface,
  },
  selected: { borderColor: colors.community.main, backgroundColor: colors.community.soft },
  label: { fontFamily: interFonts.regular, fontSize: fontSizes.sm, color: colors.textSecondary },
  selectedLabel: { fontFamily: interFonts.semibold, color: colors.community.dark },
});
