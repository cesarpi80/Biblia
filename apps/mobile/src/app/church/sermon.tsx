import { colors, radii } from '@bibleapp/ui-tokens';
import { useLocalSearchParams } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { WebView } from 'react-native-webview';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';

const VIDEO_ID = /^[\w-]{6,20}$/;

/**
 * Plays a sermon in YouTube's embedded player (privacy-enhanced domain). The
 * video is never downloaded. Some videos only play on YouTube itself, so the
 * screen also offers to open it there.
 */
export default function SermonScreen() {
  const { t } = useTranslation();
  const { videoId, title } = useLocalSearchParams<{ videoId: string; title: string }>();
  const valid = VIDEO_ID.test(videoId);
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#000}iframe{border:0;width:100%;height:100%}</style></head><body><iframe src="https://www.youtube-nocookie.com/embed/${videoId}?playsinline=1&rel=0" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></body></html>`;

  return (
    <Screen>
      <BackHeader />
      <AppText variant="heading">{title}</AppText>
      {valid ? (
        <View style={styles.player}>
          <WebView
            source={{ html, baseUrl: 'https://www.youtube-nocookie.com' }}
            allowsInlineMediaPlayback
            allowsFullscreenVideo
            mediaPlaybackRequiresUserAction={false}
            originWhitelist={['https://*']}
            style={styles.webview}
          />
        </View>
      ) : null}
      {valid ? (
        <Button
          label={t('church.openInYouTube')}
          variant="secondary"
          onPress={() => void Linking.openURL(`https://www.youtube.com/watch?v=${videoId}`)}
        />
      ) : (
        <AppText variant="error">{t('errors.notFound')}</AppText>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  player: {
    width: '100%',
    aspectRatio: 16 / 9,
    overflow: 'hidden',
    borderRadius: radii.card,
    backgroundColor: colors.textPrimary,
  },
  webview: { flex: 1, backgroundColor: 'transparent' },
});
