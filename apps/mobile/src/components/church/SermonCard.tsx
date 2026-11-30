import type { Sermon } from '@bibleapp/shared';
import { colors, radii, spacing } from '@bibleapp/ui-tokens';
import { router } from 'expo-router';
import { Play } from 'lucide-react-native';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useDateFormat } from '@/lib/church';
import { AppText } from '../AppText';

export function SermonCard({ sermon }: { sermon: Sermon }) {
  const format = useDateFormat();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={sermon.title}
      onPress={() =>
        router.push({
          pathname: '/church/sermon',
          params: { videoId: sermon.youtubeVideoId, title: sermon.title },
        })
      }
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.thumbWrap}>
        {sermon.thumbnailUrl ? (
          <Image
            source={{ uri: sermon.thumbnailUrl }}
            style={styles.thumb}
            accessibilityIgnoresInvertColors
          />
        ) : null}
        <View style={styles.play}>
          <Play color={colors.onAccent} size={20} fill={colors.onAccent} />
        </View>
      </View>
      <View style={styles.text}>
        <AppText variant="label" numberOfLines={3}>
          {sermon.title}
        </AppText>
        <AppText variant="secondary">{format.date(sermon.publishedAt)}</AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: spacing(3),
    padding: spacing(3),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
  },
  pressed: { backgroundColor: colors.community.soft },
  thumbWrap: { width: 128, aspectRatio: 16 / 9, justifyContent: 'center', alignItems: 'center' },
  thumb: {
    ...StyleSheet.absoluteFill,
    borderRadius: radii.input,
    backgroundColor: colors.border,
  },
  play: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.community.dark,
  },
  text: { flex: 1, gap: spacing(1) },
});
