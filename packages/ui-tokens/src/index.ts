export const colors = {
  background: '#F4F7F6',
  surface: '#FFFFFF',
  textPrimary: '#12262B',
  textSecondary: '#4F6367',
  border: '#B9C7C6',
  exploring: { main: '#1F6F78', soft: '#DDEBEA', dark: '#16535A' },
  growing: { main: '#8A4B12', soft: '#F3E4D3', dark: '#6B3A0E' },
  community: { main: '#3B4E9A', soft: '#E1E5F5', dark: '#2C3B78' },
  onAccent: '#FFFFFF',
  danger: '#A61B1B',
} as const;

export const fontFamilies = {
  ui: 'Inter',
  scripture: 'Source Serif 4',
} as const;

export const fontSizes = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 18,
  xl: 22,
  xxl: 28,
} as const;

export const fontWeights = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const;

/** Base spacing unit is 4. */
export const spacingUnit = 4;

export function spacing(multiplier: number): number {
  return spacingUnit * multiplier;
}

export const radii = {
  card: 16,
  button: 26,
  input: 12,
} as const;

export const sizes = {
  buttonHeight: 52,
  minTouchTarget: 44,
  readingMaxWidth: 680,
} as const;

/** Layout breakpoints: phone < 600, tablet 600–1023, large tablet >= 1024. */
export const breakpoints = {
  tablet: 600,
  largeTablet: 1024,
} as const;

export type LayoutSize = 'phone' | 'tablet' | 'largeTablet';

export function layoutSizeForWidth(width: number): LayoutSize {
  if (width >= breakpoints.largeTablet) return 'largeTablet';
  if (width >= breakpoints.tablet) return 'tablet';
  return 'phone';
}
