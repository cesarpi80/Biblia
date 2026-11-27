import { colors, fontSizes, radii, sizes, spacingUnit } from '@bibleapp/ui-tokens';

/** CSS custom properties generated from @bibleapp/ui-tokens, the single source of colors. */
export function tokensCss(): string {
  const vars: Record<string, string | number> = {
    '--color-background': colors.background,
    '--color-surface': colors.surface,
    '--color-text': colors.textPrimary,
    '--color-text-secondary': colors.textSecondary,
    '--color-border': colors.border,
    '--color-on-accent': colors.onAccent,
    '--color-danger': colors.danger,
    '--color-community': colors.community.main,
    '--color-community-soft': colors.community.soft,
    '--color-community-dark': colors.community.dark,
    '--color-exploring': colors.exploring.main,
    '--color-exploring-soft': colors.exploring.soft,
    '--color-exploring-dark': colors.exploring.dark,
    '--color-growing': colors.growing.main,
    '--color-growing-soft': colors.growing.soft,
    '--color-growing-dark': colors.growing.dark,
    '--space': `${spacingUnit}px`,
    '--radius-card': `${radii.card}px`,
    '--radius-button': `${radii.button}px`,
    '--radius-input': `${radii.input}px`,
    '--button-height': `${sizes.buttonHeight}px`,
    '--touch-min': `${sizes.minTouchTarget}px`,
    '--font-size-xs': `${fontSizes.xs}px`,
    '--font-size-sm': `${fontSizes.sm}px`,
    '--font-size-lg': `${fontSizes.lg}px`,
    '--font-size-md': `${fontSizes.md}px`,
    '--font-size-xl': `${fontSizes.xl}px`,
    '--font-size-xxl': `${fontSizes.xxl}px`,
  };
  const body = Object.entries(vars)
    .map(([name, value]) => `${name}:${value};`)
    .join('');
  return `:root{${body}}`;
}
