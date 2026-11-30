import type { PrayerRequest } from '@bibleapp/shared';
import { colors, radii, sizes, spacing } from '@bibleapp/ui-tokens';
import { HandHeart, Lock } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/lib/church';
import { interFonts } from '@/lib/theme';
import { AppText } from '../AppText';
import { Card } from '../Card';
import { ReportLink } from './ReportLink';

export function PrayerCard({
  prayer,
  onTogglePraying,
  onSetStatus,
  onDelete,
}: {
  prayer: PrayerRequest;
  onTogglePraying: () => void;
  onSetStatus: (status: 'open' | 'answered') => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const format = useDateFormat();
  const isPrivate = prayer.visibility === 'pastor_only';

  return (
    <Card>
      <View style={styles.meta}>
        <AppText variant="label">{prayer.authorName ?? t('prayer.anonymous')}</AppText>
        <AppText variant="secondary">{format.date(prayer.createdAt)}</AppText>
        {prayer.status !== 'open' ? (
          <View style={styles.badge}>
            <AppText variant="secondary" style={styles.badgeText}>
              {t(`prayer.statuses.${prayer.status}`)}
            </AppText>
          </View>
        ) : null}
        {isPrivate ? (
          <View style={[styles.badge, styles.row]}>
            <Lock color={colors.community.dark} size={12} />
            <AppText variant="secondary" style={styles.badgeText}>
              {t('prayer.privateBadge')}
            </AppText>
          </View>
        ) : null}
      </View>
      <AppText>{prayer.body}</AppText>

      {!isPrivate ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: prayer.iAmPraying }}
          onPress={onTogglePraying}
          style={[styles.praying, prayer.iAmPraying && styles.prayingOn]}
        >
          <HandHeart
            color={prayer.iAmPraying ? colors.onAccent : colors.community.main}
            size={18}
          />
          <AppText style={[styles.prayingText, prayer.iAmPraying && styles.prayingTextOn]}>
            {prayer.iAmPraying ? t('prayer.praying') : t('prayer.iAmPraying')}
          </AppText>
          <AppText variant="secondary" style={prayer.iAmPraying ? styles.prayingTextOn : undefined}>
            · {t('prayer.prayingCount', { count: prayer.prayingCount })}
          </AppText>
        </Pressable>
      ) : null}

      <View style={styles.actions}>
        {prayer.isMine && prayer.status !== 'hidden' ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => onSetStatus(prayer.status === 'answered' ? 'open' : 'answered')}
            style={styles.action}
          >
            <AppText variant="label" style={styles.actionText}>
              {prayer.status === 'answered' ? t('prayer.reopen') : t('prayer.markAnswered')}
            </AppText>
          </Pressable>
        ) : null}
        {prayer.isMine ? (
          <Pressable accessibilityRole="button" onPress={onDelete} style={styles.action}>
            <AppText variant="label" style={styles.deleteText}>
              {t('common.delete')}
            </AppText>
          </Pressable>
        ) : (
          <ReportLink targetType="prayer_request" targetId={prayer.id} />
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing(2) },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing(1) },
  badge: {
    paddingHorizontal: spacing(2),
    borderRadius: radii.button,
    backgroundColor: colors.community.soft,
  },
  badgeText: { color: colors.community.dark },
  praying: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing(2),
    minHeight: sizes.minTouchTarget,
    paddingHorizontal: spacing(4),
    borderWidth: 1,
    borderColor: colors.community.main,
    borderRadius: radii.button,
  },
  prayingOn: { backgroundColor: colors.community.main },
  prayingText: { fontFamily: interFonts.semibold, color: colors.community.dark },
  prayingTextOn: { color: colors.onAccent },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing(4) },
  action: { minHeight: sizes.minTouchTarget, justifyContent: 'center' },
  actionText: { color: colors.community.dark },
  deleteText: { color: colors.danger },
});
