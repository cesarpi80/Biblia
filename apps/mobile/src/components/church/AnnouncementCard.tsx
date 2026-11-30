import type { Announcement } from '@bibleapp/shared';
import { colors, radii, spacing } from '@bibleapp/ui-tokens';
import { Pin } from 'lucide-react-native';
import { Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/lib/church';
import { AppText } from '../AppText';
import { Card } from '../Card';
import { ReportLink } from './ReportLink';

export function AnnouncementCard({
  item,
  compact = false,
}: {
  item: Announcement;
  /** Shorter version for the Today and church home screens. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const format = useDateFormat();
  return (
    <Card>
      <View style={styles.meta}>
        {item.pinned ? (
          <View style={styles.pinned}>
            <Pin color={colors.community.dark} size={14} />
            <AppText variant="secondary" style={styles.pinnedText}>
              {t('panel.pinnedBadge')}
            </AppText>
          </View>
        ) : null}
        <AppText variant="secondary">{format.date(item.publishAt)}</AppText>
      </View>
      <AppText variant="heading">{item.title}</AppText>
      {item.imageUrl && !compact ? (
        <Image
          source={{ uri: item.imageUrl }}
          style={styles.image}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <AppText numberOfLines={compact ? 3 : undefined}>{item.body}</AppText>
      {!compact ? <ReportLink targetType="announcement" targetId={item.id} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing(3) },
  pinned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1),
    paddingHorizontal: spacing(2),
    borderRadius: radii.button,
    backgroundColor: colors.community.soft,
  },
  pinnedText: { color: colors.community.dark },
  image: { width: '100%', aspectRatio: 16 / 9, borderRadius: radii.input },
});
