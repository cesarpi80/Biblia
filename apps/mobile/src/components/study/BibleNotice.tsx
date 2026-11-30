import type { PassageReadItem } from '@bibleapp/shared';
import { colors, sizes, spacing } from '@bibleapp/ui-tokens';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';

const API_BIBLE_URL = 'https://api.bible';

/**
 * Copyright returned by API.Bible plus the visible citation and link the
 * Starter plan requires (CLAUDE.md section 3, rules 7 and 10). Shown on every
 * screen with verses.
 */
export function BibleNotice({ items }: { items: readonly PassageReadItem[] }) {
  const { t } = useTranslation();
  const copyrights = [
    ...new Set(items.flatMap((item) => (item.available && item.copyright ? [item.copyright] : []))),
  ];
  return (
    <View style={styles.notice}>
      {copyrights.map((text) => (
        <AppText key={text} variant="secondary" style={styles.small}>
          {text}
        </AppText>
      ))}
      <Pressable
        accessibilityRole="link"
        onPress={() => void Linking.openURL(API_BIBLE_URL)}
        style={styles.linkTarget}
      >
        <AppText variant="label" style={styles.link}>
          {t('studies.attribution')} · api.bible
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    gap: spacing(1),
    paddingTop: spacing(4),
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  small: { fontSize: 12, lineHeight: 17 },
  linkTarget: { minHeight: sizes.minTouchTarget, justifyContent: 'center' },
  link: { color: colors.community.main, textDecorationLine: 'underline' },
});
