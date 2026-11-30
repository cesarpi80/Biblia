import { colors, sizes, spacing } from '@bibleapp/ui-tokens';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEmbedded } from './SplitView';

/**
 * Scrollable screen with the reading width capped at 680 so tablets stay
 * comfortable. Inside a tablet SplitView pane it is plain content.
 */
export function Screen({ children }: { children: ReactNode }) {
  if (useEmbedded()) return <View style={styles.embedded}>{children}</View>;
  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  embedded: { gap: spacing(6) },
  safeArea: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: sizes.readingMaxWidth,
    alignSelf: 'center',
    padding: spacing(6),
    gap: spacing(6),
  },
});
