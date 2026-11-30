import { colors, sizes, spacing } from '@bibleapp/ui-tokens';
import { createContext, type ReactNode, useContext } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLayoutSize } from '@/lib/theme';

const EmbeddedContext = createContext(false);

/**
 * True inside the detail pane of a SplitView: a full screen shown there drops
 * its own scroll view and back button, since the pane provides both.
 */
export function useEmbedded(): boolean {
  return useContext(EmbeddedContext);
}

/**
 * Tablet layout (CLAUDE.md section 11): a list on the left and the selected
 * item's detail on the right, each scrolling on its own. The detail keeps the
 * 680 reading width.
 */
export function SplitView({ list, detail }: { list: ReactNode; detail: ReactNode }) {
  const listWidth = useLayoutSize() === 'largeTablet' ? 400 : 320;
  return (
    <SafeAreaView style={styles.root}>
      <ScrollView
        style={[styles.list, { width: listWidth }]}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
      >
        {list}
      </ScrollView>
      <ScrollView style={styles.detail} contentContainerStyle={styles.detailContent}>
        <EmbeddedContext.Provider value={true}>
          <View style={styles.reading}>{detail}</View>
        </EmbeddedContext.Provider>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row', backgroundColor: colors.background },
  list: { flexGrow: 0, borderRightWidth: 1, borderRightColor: colors.border },
  listContent: { padding: spacing(5), gap: spacing(4) },
  detail: { flex: 1 },
  detailContent: { padding: spacing(6) },
  reading: { width: '100%', maxWidth: sizes.readingMaxWidth, alignSelf: 'center', gap: spacing(6) },
});
