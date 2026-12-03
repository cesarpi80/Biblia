import { type PassageReadItem, referenceLabel, scriptureParagraphs } from '@bibleapp/shared';
import { colors, fontSizes, radii, spacing } from '@bibleapp/ui-tokens';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { interFonts, scriptureFont } from '@/lib/theme';

/**
 * Scripture text from our cache, labelled with the version the server used.
 * When the passage is not available (not yet synced, or older than 30 days)
 * only the reference is shown.
 */
export function ScriptureCard({
  reference,
  item,
  accent,
}: {
  reference: string;
  item: PassageReadItem | undefined;
  accent: string;
}) {
  const { t } = useTranslation();
  const paragraphs = item?.available ? scriptureParagraphs(item.content) : [];

  return (
    <View style={[styles.card, { borderLeftColor: accent }]}>
      <AppText variant="label" style={{ color: accent }}>
        {referenceLabel(reference, (code) => t(`books.${code}`))}
        {item?.version ? ` · ${t('studies.version', { version: item.version })}` : null}
      </AppText>
      {paragraphs.length > 0 ? (
        paragraphs.map((paragraph, index) => (
          <Text key={index} style={styles.scripture}>
            {paragraph.map((segment, segmentIndex) => (
              <Text key={segmentIndex}>
                {segment.verse ? <Text style={styles.verse}>{segment.verse} </Text> : null}
                {segment.text}
              </Text>
            ))}
          </Text>
        ))
      ) : (
        <AppText variant="secondary">{t('studies.passageUnavailable')}</AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing(2),
    padding: spacing(4),
    borderLeftWidth: 4,
    borderRadius: radii.input,
    backgroundColor: colors.surface,
  },
  scripture: {
    fontFamily: scriptureFont,
    fontSize: fontSizes.lg,
    lineHeight: fontSizes.lg * 1.6,
    color: colors.textPrimary,
  },
  verse: {
    fontFamily: interFonts.semibold,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
  },
});
