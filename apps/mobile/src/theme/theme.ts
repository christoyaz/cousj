// The React Native Paper theme from the tokens (design 07 §11.1): Paper's MD3 light theme with every colour,
// font and size replaced by packages/design-tokens. Paper's own components read it; ours read it through
// useAppTheme().
import { tokens } from '@cousj/design-tokens';
import { Platform } from 'react-native';
import { MD3LightTheme, configureFonts, useTheme, type MD3Theme } from 'react-native-paper';
import { platformFace } from './android-medium';

type Os = 'ios' | 'android';

/**
 * theme.fonts for one platform: one entry per MD3 key, in the system faces (07 §3.3, S0-40). On iOS no
 * variant keeps a letter spacing: configureFonts merges each variant over Paper's own type scale, whose
 * tracking (0.1 to 0.5 on eight keys) would fight SF Pro's own (§3.3 item 4; B05a review round 1).
 */
export function themeFonts(os: Os): MD3Theme['fonts'] {
  const fonts = configureFonts({ config: tokens.font.paper[os] });
  if (os === 'android') {
    const faced = Object.entries(fonts).map(([variant, style]) => [
      variant,
      platformFace(style, os),
    ]);
    return Object.fromEntries(faced) as MD3Theme['fonts'];
  }
  const stripped = Object.fromEntries(
    Object.entries(fonts).map(([variant, style]) => [
      variant,
      Object.fromEntries(Object.entries(style).filter(([key]) => key !== 'letterSpacing')),
    ]),
  );
  // Paper's type asks for a letterSpacing that iOS must not get; its components spread the variant into a
  // style, where an absent key is no tracking.
  return stripped as unknown as MD3Theme['fonts'];
}

export const cousjTheme = {
  ...MD3LightTheme,
  roundness: 4, // Paper's default; every radius is set by the wrappers from tokens.radius (§3.5)
  colors: {
    ...MD3LightTheme.colors, // overwritten key by key below; nothing of the default purple survives
    ...tokens.color.sys, // the 33 MD3 keys, elevation level0 to level5 included
    ...tokens.color.ext, // success, link, warning, testMode, info, emergency, skeleton and the rest
  },
  fonts: themeFonts(Platform.OS === 'ios' ? 'ios' : 'android'),
  map: tokens.color.map, // read only by src/map/*
  space: tokens.space,
  radius: tokens.radius,
  size: tokens.size,
  motion: tokens.motion,
} as const;

export type AppTheme = typeof cousjTheme;

/** The theme with our extensions (Paper's documented pattern for extended themes). */
export const useAppTheme = () => useTheme<AppTheme>();
