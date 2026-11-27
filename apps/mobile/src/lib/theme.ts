import type { Track } from '@bibleapp/shared';
import { colors, layoutSizeForWidth, type LayoutSize } from '@bibleapp/ui-tokens';
import { useWindowDimensions } from 'react-native';

/** Inter weights loaded in the root layout, keyed by font weight. */
export const interFonts = {
  regular: 'Inter_400Regular',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export function useLayoutSize(): LayoutSize {
  const { width } = useWindowDimensions();
  return layoutSizeForWidth(width);
}

/** Source Serif 4, loaded in the root layout, for scripture text. */
export const scriptureFont = 'SourceSerif4_400Regular';

/** Accent colors of each study track. */
export function trackColors(track: Track) {
  return track === 'exploring' ? colors.exploring : colors.growing;
}
