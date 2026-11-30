import type { AppInfo } from '@bibleapp/shared';
import { colors, sizes, spacing } from '@bibleapp/ui-tokens';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from './AppText';

/** Terms of use and privacy policy, linked from sign-up and the profile (CLAUDE.md section 13). */
export function LegalLinks({ info, notice = false }: { info: AppInfo | null; notice?: boolean }) {
  const { t } = useTranslation();
  const links = [
    { label: t('legal.terms'), url: info?.termsUrl ?? null },
    { label: t('legal.privacy'), url: info?.privacyUrl ?? null },
  ].filter((link): link is { label: string; url: string } => link.url !== null);
  if (links.length === 0) return null;

  return (
    <View style={styles.wrap}>
      {notice ? (
        <AppText variant="secondary" style={styles.center}>
          {t('legal.notice')}
        </AppText>
      ) : null}
      <View style={styles.row}>
        {links.map((link) => (
          <Pressable
            key={link.url}
            accessibilityRole="link"
            onPress={() => void Linking.openURL(link.url)}
            style={styles.link}
          >
            <AppText style={styles.linkText}>{link.label}</AppText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing(1) },
  center: { textAlign: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing(4) },
  link: { minHeight: sizes.minTouchTarget, justifyContent: 'center' },
  linkText: { color: colors.community.main },
});
