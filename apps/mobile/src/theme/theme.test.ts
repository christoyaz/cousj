// The Paper theme from the tokens (design 07 §11.1, §3.3; B05b). Paper's own components read it, so a key
// it misses would draw Paper's default purple, and a letter spacing it keeps on iOS would fight SF Pro's own
// tracking.
import { tokens } from '@cousj/design-tokens';
import { MD3LightTheme } from 'react-native-paper';
import { cousjTheme, themeFonts } from './theme';

// The 15 keys of Paper's MD3TypescaleKey (Paper 5.15.3, src/types.tsx).
const VARIANTS = [
  'displayLarge',
  'displayMedium',
  'displaySmall',
  'headlineLarge',
  'headlineMedium',
  'headlineSmall',
  'titleLarge',
  'titleMedium',
  'titleSmall',
  'labelLarge',
  'labelMedium',
  'labelSmall',
  'bodyLarge',
  'bodyMedium',
  'bodySmall',
] as const;

/** Every colour value of a theme's colours, the elevation tones included. */
function colourValues(colours: object): string[] {
  return Object.values(colours).flatMap((value: unknown) =>
    typeof value === 'string' ? [value] : colourValues(value as object),
  );
}

describe('cousjTheme: the colours (07 §11.1)', () => {
  it("has every key of Paper's MD3Colors in tokens.color.sys", () => {
    const missing = Object.keys(MD3LightTheme.colors).filter((key) => !(key in tokens.color.sys));
    expect(missing).toEqual([]);
  });

  it("keeps no colour equal to Paper's default primary (07 §11.1)", () => {
    const purple = MD3LightTheme.colors.primary.toUpperCase();
    expect(
      colourValues(cousjTheme.colors).filter((value) => value.toUpperCase() === purple),
    ).toEqual([]);
  });

  it('takes every MD3 key and every extension from the tokens', () => {
    expect(cousjTheme.colors).toMatchObject(tokens.color.sys);
    expect(cousjTheme.colors).toMatchObject(tokens.color.ext);
  });

  it('draws links in the primary navy (tokens v1.10, S0-76)', () => {
    expect(cousjTheme.colors.link).toBe(cousjTheme.colors.primary);
  });
});

describe('cousjTheme: the other token groups (07 §11.1)', () => {
  it('carries the map colours, spaces, radii, sizes and motion as the tokens give them', () => {
    expect(cousjTheme.map).toBe(tokens.color.map);
    expect(cousjTheme.space).toBe(tokens.space);
    expect(cousjTheme.radius).toBe(tokens.radius);
    expect(cousjTheme.size).toBe(tokens.size);
    expect(cousjTheme.motion).toBe(tokens.motion);
  });

  it("keeps Paper's roundness of 4; the wrappers set every radius from tokens.radius (§3.5)", () => {
    expect(cousjTheme.roundness).toBe(4);
  });
});

describe('themeFonts: the 15 font variants per platform (07 §3.3)', () => {
  it.each(['android', 'ios'] as const)(
    'on %s gives each variant the size, line height and weight of tokens.font.paper',
    (os) => {
      const fonts = themeFonts(os);
      for (const variant of VARIANTS) {
        const { fontSize, lineHeight, fontWeight } = tokens.font.paper[os][variant];
        const medium = os === 'android' && fontWeight === '500';
        expect({ variant, ...fonts[variant] }).toMatchObject({
          variant,
          fontSize,
          lineHeight,
          fontWeight: medium ? 'normal' : fontWeight,
          ...(medium ? { fontFamily: 'sans-serif-medium' } : {}),
        });
      }
    },
  );

  it('on Android keeps the letter spacing of the Material 3 scale', () => {
    const fonts = themeFonts('android');
    for (const variant of VARIANTS) {
      expect({ variant, letterSpacing: fonts[variant].letterSpacing }).toEqual({
        variant,
        letterSpacing: tokens.font.paper.android[variant].letterSpacing,
      });
    }
  });

  // configureFonts merges each variant over Paper's own type scale, which keeps 0.1 to 0.5 of tracking
  // on eight keys; iOS applies SF Pro's tracking itself (07 §3.3 item 4, §11.1; B05a review round 1).
  it("on iOS no theme.fonts variant keeps Paper's default letter spacing", () => {
    const fonts = themeFonts('ios');
    const spaced = Object.entries(fonts)
      .filter(([, style]) => 'letterSpacing' in style)
      .map(([variant]) => variant);
    expect(spaced).toEqual([]);
  });

  it('gives the theme the fonts of the platform it runs on (iOS under jest-expo)', () => {
    expect(cousjTheme.fonts).toEqual(themeFonts('ios'));
  });
});
