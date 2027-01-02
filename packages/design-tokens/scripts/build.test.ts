// `pnpm tokens:build` and `pnpm tokens:check` (design 07 §3.1): scripts/build.ts turns tokens.json into the
// three committed files of dist/: tokens.ts for the app (07 §11.1), tokens.css for the console (07 §10) and
// map-colors.json for the map style build (07 §6.2). The expected values below come from the design and
// from tokens.json itself, read here by a few lines of their own, never from what the generator wrote.
// A planted case is always made on a copy or in a temporary folder, never in the committed files.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { tokens } from '../dist/tokens.ts';
import { buildOutputs, drift, type TokenTree } from './build.ts';

const source = JSON.parse(
  readFileSync(new URL('../tokens.json', import.meta.url), 'utf8'),
) as TokenTree;
const outputs = buildOutputs(source);
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const FILES = ['map-colors.json', 'tokens.css', 'tokens.ts'] as const;

function record(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${what} is not a group`);
  }
  return value as Record<string, unknown>;
}

/** The value at a dotted path, in the generated tokens or in tokens.json. */
function at(root: unknown, path: string): unknown {
  let node = root;
  for (const part of path.split('.')) {
    const group = record(node, path);
    if (!(part in group)) throw new Error(`nothing at ${path}`);
    node = group[part];
  }
  return node;
}

const REFERENCE = /^\{(.+)\}$/;
const DP = /^-?\d+(?:\.\d+)?px$/;

/** A token's value in tokens.json, its references followed (what the console's CSS gets). */
function resolved(path: string): unknown {
  const value = at(source, `${path}.$value`);
  const reference = typeof value === 'string' ? REFERENCE.exec(value)?.[1] : undefined;
  return reference === undefined ? value : resolved(reference);
}

/** What the app gets for a value: references followed, `px` (dp in the app) as a number. */
function plain(value: unknown): unknown {
  if (typeof value === 'string') {
    const reference = REFERENCE.exec(value)?.[1];
    if (reference !== undefined) return plain(resolved(reference));
    return DP.test(value) ? Number.parseFloat(value) : value;
  }
  if (Array.isArray(value)) return value.map((item) => plain(item));
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, plain(item)]));
  }
  return value;
}

/** A group of tokens.json as the app gets it: each token's plain value, no DTCG field. */
function expected(path: string): Record<string, unknown> {
  const walk = (node: unknown): unknown => {
    const group = record(node, path);
    if ('$value' in group) return plain(group['$value']);
    return Object.fromEntries(
      Object.entries(group)
        .filter(([key]) => !key.startsWith('$'))
        .map(([key, child]) => [key, walk(child)]),
    );
  };
  return record(walk(at(source, path)), path);
}

interface Entry {
  path: string;
  key: string;
  value: unknown;
}

/** Every key of a tree, groups and leaves, with its path. */
function entries(node: unknown, path: string): Entry[] {
  if (typeof node !== 'object' || node === null) return [];
  return Object.entries(node).flatMap(([key, value]: [string, unknown]) => [
    { path: `${path}.${key}`, key, value },
    ...entries(value, `${path}.${key}`),
  ]);
}

/** The custom properties a style sheet declares, each with every value it is given. */
function declarations(css: string): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const [, name = '', value = ''] of css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    found.set(name, [...(found.get(name) ?? []), value.trim()]);
  }
  return found;
}

// Paper 5.15.3's MD3Colors type (07 §3.2.2): 32 colours and the `elevation` group, 33 keys.
const MD3_COLOURS = [
  'primary',
  'primaryContainer',
  'secondary',
  'secondaryContainer',
  'tertiary',
  'tertiaryContainer',
  'surface',
  'surfaceVariant',
  'surfaceDisabled',
  'background',
  'error',
  'errorContainer',
  'onPrimary',
  'onPrimaryContainer',
  'onSecondary',
  'onSecondaryContainer',
  'onTertiary',
  'onTertiaryContainer',
  'onSurface',
  'onSurfaceVariant',
  'onSurfaceDisabled',
  'onError',
  'onErrorContainer',
  'onBackground',
  'outline',
  'outlineVariant',
  'inverseSurface',
  'inverseOnSurface',
  'inversePrimary',
  'shadow',
  'scrim',
  'backdrop',
];
const LEVELS = ['level0', 'level1', 'level2', 'level3', 'level4', 'level5'];

// 07 §3.3, the Android scale: Paper's 15 type keys as [key, weight, size, line height, letter spacing].
const MD3_TYPE: [string, number, number, number, number][] = [
  ['displayLarge', 400, 57, 64, -0.25],
  ['displayMedium', 400, 45, 52, 0],
  ['displaySmall', 400, 36, 44, 0],
  ['headlineLarge', 400, 32, 40, 0],
  ['headlineMedium', 400, 28, 36, 0],
  ['headlineSmall', 400, 24, 32, 0],
  ['titleLarge', 400, 22, 28, 0],
  ['titleMedium', 500, 16, 24, 0.15],
  ['titleSmall', 500, 14, 20, 0.1],
  ['bodyLarge', 400, 16, 24, 0.5],
  ['bodyMedium', 400, 14, 20, 0.25],
  ['bodySmall', 400, 12, 16, 0.4],
  ['labelLarge', 500, 14, 20, 0.1],
  ['labelMedium', 500, 12, 16, 0.5],
  ['labelSmall', 500, 11, 16, 0.5],
];

// 07 §3.3, "How code uses them": on iOS an MD3 key takes the iOS style of the role that uses it, as
// [key, weight, size, leading]: Headline, Subhead emphasized, Body, Subhead, Caption 1, Caption 1
// emphasized and, since S0-62, Large Title emphasized for headlineSmall.
const IOS_TYPE_OF_A_ROLE: [string, number, number, number][] = [
  ['titleLarge', 600, 17, 22],
  ['titleMedium', 600, 17, 22],
  ['labelLarge', 600, 17, 22],
  ['titleSmall', 600, 15, 20],
  ['bodyLarge', 400, 17, 22],
  ['bodyMedium', 400, 15, 20],
  ['bodySmall', 400, 12, 16],
  ['labelMedium', 600, 12, 16],
  ['headlineSmall', 700, 34, 41],
];
// The six keys no role uses "take the iOS style of the same rank" (07 §3.3, inferred, spike S-UI-1), and
// 07 §3.3 (amended B05a, item 1) names it, as [key, weight, size, leading]: Large Title 34/41 400 for the
// displays and the two larger headlines, Caption 2 11/13 400 for labelSmall.
const IOS_STYLE_OF_NO_ROLE: [string, number, number, number][] = [
  ['displayLarge', 400, 34, 41],
  ['displayMedium', 400, 34, 41],
  ['displaySmall', 400, 34, 41],
  ['headlineLarge', 400, 34, 41],
  ['headlineMedium', 400, 34, 41],
  ['labelSmall', 400, 11, 13],
];
const IOS_TYPE_OF_NO_ROLE = IOS_STYLE_OF_NO_ROLE.map(([key]) => key);

interface Role {
  role: string;
  /** [weight, size, leading, dynamicTypeRamp] */
  ios: [number, number, number, string];
  /** [weight, size, line height] */
  android: [number, number, number];
}
// 07 §3.3, the text roles (thirteen since S0-62).
const ROLES: Role[] = [
  { role: 'screenTitle', ios: [600, 17, 22, 'headline'], android: [400, 22, 28] },
  { role: 'screenTitleLarge', ios: [700, 34, 41, 'largeTitle'], android: [400, 24, 32] },
  { role: 'sectionTitle', ios: [600, 15, 20, 'subheadline'], android: [500, 14, 20] },
  { role: 'tripTime', ios: [700, 22, 28, 'title2'], android: [500, 22, 28] },
  { role: 'cardTitle', ios: [600, 17, 22, 'headline'], android: [500, 16, 24] },
  { role: 'body', ios: [400, 17, 22, 'body'], android: [400, 16, 24] },
  { role: 'secondary', ios: [400, 15, 20, 'subheadline'], android: [400, 14, 20] },
  { role: 'chip', ios: [600, 12, 16, 'caption1'], android: [500, 12, 16] },
  { role: 'button', ios: [600, 17, 22, 'headline'], android: [500, 16, 24] },
  { role: 'buttonLarge', ios: [600, 17, 22, 'headline'], android: [500, 18, 24] },
  { role: 'buttonText', ios: [600, 17, 22, 'headline'], android: [500, 14, 20] },
  { role: 'caption', ios: [400, 12, 16, 'caption1'], android: [400, 12, 16] },
  { role: 'tabLabel', ios: [400, 11, 13, 'caption2'], android: [500, 12, 16] },
];

// 07 §10: each shadcn variable and the token it takes its value from.
const CONSOLE: [string, string][] = [
  ['--background', 'color.sys.light.surface'],
  ['--foreground', 'color.sys.light.onSurface'],
  ['--card-foreground', 'color.sys.light.onSurface'],
  ['--popover-foreground', 'color.sys.light.onSurface'],
  ['--primary', 'color.sys.light.primary'],
  ['--primary-foreground', 'color.sys.light.onPrimary'],
  ['--secondary', 'color.sys.light.secondaryContainer'],
  ['--secondary-foreground', 'color.sys.light.onSecondaryContainer'],
  ['--muted', 'color.sys.light.surfaceVariant'],
  ['--muted-foreground', 'color.sys.light.onSurfaceVariant'],
  ['--accent', 'color.sys.light.primaryContainer'],
  ['--accent-foreground', 'color.sys.light.onPrimaryContainer'],
  ['--destructive', 'color.sys.light.error'],
  ['--border', 'color.sys.light.outlineVariant'],
  ['--input', 'color.sys.light.outline'],
  ['--ring', 'color.sys.light.primary'],
  ['--radius', 'radius.md'],
  ['--chart-1', 'color.sys.light.primary'],
  ['--chart-2', 'color.sys.light.tertiary'],
  ['--chart-3', 'color.sys.light.secondary'],
  ['--chart-4', 'color.ext.warning'],
  ['--chart-5', 'color.map.myLocation'],
  // B18b part 4 (Q44): the console's own success (teal) and warning (amber) text and border colours, from the
  // ext tokens (each measured on white in contrast-pairs.json; no foreground variable until a fill needs one).
  ['--success', 'color.ext.success'],
  ['--warning', 'color.ext.warning'],
  // The console's look B (Sun 27 Dec 2026): the page behind the cards, the destructive fill's text, the badge
  // tints, the brand tile's corner and the two shadows.
  ['--page', 'color.sys.light.background'],
  ['--destructive-foreground', 'color.sys.light.onError'],
  ['--error-container', 'color.sys.light.errorContainer'],
  ['--on-error-container', 'color.sys.light.onErrorContainer'],
  ['--warning-container', 'color.ext.warningContainer'],
  ['--on-warning-container', 'color.ext.onWarningContainer'],
  ['--success-container', 'color.ext.successContainer'],
  ['--on-success-container', 'color.ext.onSuccessContainer'],
  ['--tile', 'radius.tile'],
];

// 07 §3.2.4: our overlay colours on the map, by name.
const OVERLAY = [
  'route',
  'routeCasing',
  'routeAlt',
  'routeDetourPreview',
  'routePassed',
  'pinDriver',
  'pinMine',
  'pinOther',
  'pinCampus',
  'campusFill',
  'campusLine',
  'myLocation',
  'stale',
  'liveCarBody',
  'liveCarRoof',
  'liveCarGlass',
  'chip',
  'label',
  'labelAlt',
  'labelHalo',
];

describe('dist/tokens.ts: the typed tokens the app reads (07 §3.1, §11.1)', () => {
  const all = entries(tokens, 'tokens');

  it('is a typed const export named tokens', () => {
    expect(outputs['tokens.ts']).toMatch(/^export const tokens = /m);
    expect(outputs['tokens.ts']).toMatch(/\bas const\b/);
  });

  it('holds the groups the theme reads, and not the reference tier (components never use it)', () => {
    expect(Object.keys(tokens).sort()).toEqual(
      ['color', 'elevation', 'font', 'layout', 'motion', 'radius', 'size', 'space'].sort(),
    );
    expect(Object.keys(record(at(tokens, 'color'), 'color')).sort()).toEqual(['ext', 'map', 'sys']);
    for (const group of ['paper', 'role', 'brand']) {
      expect(record(at(tokens, 'font'), 'font')).toHaveProperty(group);
    }
  });

  it('follows every reference and carries no DTCG field, nor the mock-ups’ tracking', () => {
    expect(all.length).toBeGreaterThan(200);
    expect(all.filter(({ key }) => key.startsWith('$')).map(({ path }) => path)).toEqual([]);
    expect(all.filter(({ key }) => key === 'mockupTracking').map(({ path }) => path)).toEqual([]);
    expect(
      all
        .filter(({ value }) => typeof value === 'string' && /[{}]/.test(value))
        .map(({ path }) => path),
    ).toEqual([]);
  });

  it('names no fontFamily: app text is the phone’s own face (07 §3.3)', () => {
    expect(all.filter(({ key }) => key === 'fontFamily').map(({ path }) => path)).toEqual([]);
    expect(outputs['tokens.ts']).not.toContain('fontFamily');
  });

  it('gives every px value as a number: px means dp in the app', () => {
    expect(
      all
        .filter(({ value }) => typeof value === 'string' && /\dpx$/.test(value))
        .map(({ path }) => path),
    ).toEqual([]);
  });

  // 15 font.paper.android + 15 font.paper.ios + 13 roles on two platforms + 2 font.brand = 58.
  it('gives every fontWeight as a string, as Paper’s font type takes it (07 §3.3)', () => {
    const weights = all.filter(
      ({ path, key }) => path.startsWith('tokens.font.') && key === 'fontWeight',
    );
    expect(weights).toHaveLength(58);
    expect(
      weights.filter(({ value }) => typeof value !== 'string').map(({ path }) => path),
    ).toEqual([]);
  });

  describe('color.sys', () => {
    it('is the 33 keys of Paper MD3Colors, by name, with the six elevation levels', () => {
      const sys = record(at(tokens, 'color.sys'), 'color.sys');
      expect(Object.keys(sys).sort()).toEqual([...MD3_COLOURS, 'elevation'].sort());
      expect(Object.keys(record(sys['elevation'], 'elevation')).sort()).toEqual(LEVELS);
    });

    it('is the light scheme of tokens.json, value for value', () => {
      expect(at(tokens, 'color.sys')).toEqual(expected('color.sys.light'));
    });

    it('has the documented values (07 §3.2.2, §3.2.6)', () => {
      expect(at(tokens, 'color.sys')).toMatchObject({
        primary: '#232C69',
        onPrimary: '#FFFFFF',
        primaryContainer: '#DFE0FF',
        onPrimaryContainer: '#111A55',
        secondary: '#232C69',
        secondaryContainer: '#DFE0FF',
        tertiary: '#1D6B45',
        error: '#BA1A1A',
        errorContainer: '#FFDAD6',
        background: '#F6F7FB',
        surface: '#FFFFFF',
        onSurface: '#1B1B21',
        onSurfaceVariant: '#46464F',
        outline: '#767680',
        outlineVariant: '#DCDCE6',
        inversePrimary: '#BCC2FF',
        surfaceDisabled: 'rgba(27,27,33,0.12)',
        onSurfaceDisabled: 'rgba(27,27,33,0.38)',
        elevation: { level0: 'transparent', level2: '#F2F2F6' },
      });
    });
  });

  describe('color.ext', () => {
    it('is the extended roles of tokens.json, value for value', () => {
      expect(at(tokens, 'color.ext')).toEqual(expected('color.ext'));
    });

    it('has the documented values (07 §3.2.3; link is navy since tokens v1.10)', () => {
      expect(at(tokens, 'color.ext')).toMatchObject({
        link: '#232C69',
        success: '#007A74',
        onSuccess: '#FFFFFF',
        successContainer: '#C4F1EC',
        onSuccessContainer: '#00201E',
        warning: '#7A5300',
        warningContainer: '#FFDEA6',
        onWarningContainer: '#281800',
        testMode: '#FFD75E',
        onTestMode: '#231B00',
        testModeBorder: '#6E5400',
        info: '#232C69',
        infoContainer: '#DFE0FF',
        emergency: '#BA1A1A',
        skeleton: '#E6E7EE',
        skeletonHighlight: '#F3F4F8',
        iconTile: '#FFFFFF',
        onIconTile: '#232C69',
        tealWash: '#E8FAF7',
      });
    });
  });

  describe('color.map', () => {
    it('is the map colours of tokens.json without the retired baseHighContrast alias', () => {
      const map = expected('color.map');
      Reflect.deleteProperty(map, 'baseHighContrast');
      expect(at(tokens, 'color.map')).toEqual(map);
      expect(at(tokens, 'color.map')).not.toHaveProperty('baseHighContrast');
    });

    it('has the documented values (07 §3.2.4), a reference followed twice for the campus pin', () => {
      expect(at(tokens, 'color.map')).toMatchObject({
        route: '#232C69',
        routeCasing: '#FFFFFF',
        pinMine: '#007A74',
        pinCampus: '#232C69',
        liveCarGlass: '#DDE3F3',
        base: { background: '#F4F3F0', water: '#AFD0EE', poiLabel: '#61656D' },
      });
    });
  });

  describe('space, radius, layout, size, elevation and motion', () => {
    it('space is the 4 dp scale of 07 §3.4', () => {
      expect(at(tokens, 'space')).toEqual({
        0: 0,
        1: 4,
        2: 8,
        3: 12,
        4: 16,
        5: 20,
        6: 24,
        7: 32,
        8: 40,
        9: 48,
        10: 64,
      });
    });

    it('radius is the table of 07 §3.5', () => {
      expect(at(tokens, 'radius')).toEqual({
        none: 0,
        xs: 4,
        sm: 8,
        tile: 14,
        md: 16,
        lg: 20,
        xl: 28,
        full: 999,
      });
    });

    it('layout and size are those of tokens.json, in dp', () => {
      expect(at(tokens, 'layout')).toEqual(expected('layout'));
      expect(at(tokens, 'size')).toEqual(expected('size'));
    });

    it('layout and size have the documented values (07 §3.4, §5.7, §5.12)', () => {
      expect(at(tokens, 'layout')).toMatchObject({
        gutter: 16,
        cardPadding: 16,
        cardGap: 12,
        sectionGap: 24,
        maxContentWidth: 600,
        tabBarHeight: 80,
      });
      expect(at(tokens, 'size')).toMatchObject({
        touchMin: 48,
        iconSm: 18,
        iconMd: 24,
        iconLg: 32,
        iconStrip: 16,
        iconStripLarge: 20,
        iconTile: 48,
        iconTileRow: 44,
        countBadge: { android: 16, ios: 18 },
        buttonMd: 48,
        buttonLg: 56,
        pinWidth: 30,
        pinHeight: 40,
        pinHitArea: 48,
        liveCarWidth: 28,
        liveCarHeight: 40,
        liveCarHitArea: 48,
        stopNode: 28,
        avatarSm: 32,
        avatarMd: 40,
        avatarLg: 64,
        avatarXl: 80,
        mapRoute: { lineZ10: 4, lineZ16: 7, casingZ10: 8, casingZ16: 13, altLineZ10: 3.5 },
      });
    });

    it('elevation is the shadows of tokens.json, in dp (07 §3.6)', () => {
      expect(at(tokens, 'elevation')).toEqual(expected('elevation'));
      expect(at(tokens, 'elevation.1')).toEqual({
        color: '#111A5514',
        offsetX: 0,
        offsetY: 2,
        blur: 8,
        spread: 0,
      });
      expect(at(tokens, 'elevation.tile')).toEqual([
        { color: '#111A5524', offsetX: 0, offsetY: 1, blur: 2, spread: 0 },
        { color: '#111A5514', offsetX: 0, offsetY: 2, blur: 6, spread: 0 },
      ]);
    });

    it('motion is the durations in milliseconds and the easing curves of 07 §3.7', () => {
      expect(at(tokens, 'motion')).toEqual({
        duration: {
          short2: 100,
          short4: 200,
          medium2: 300,
          long2: 500,
          camera: 800,
          liveTick: 1000,
          pulse: 1600,
        },
        easing: {
          standard: [0.2, 0, 0, 1],
          emphasizedDecelerate: [0.05, 0.7, 0.1, 1],
          emphasizedAccelerate: [0.3, 0, 0.8, 0.15],
        },
      });
    });
  });

  describe('font.paper: what configureFonts takes, per platform (07 §3.3, §11.1)', () => {
    const keys = MD3_TYPE.map(([key]) => key).sort();

    it('holds the 15 MD3 type keys on each platform', () => {
      expect(Object.keys(record(at(tokens, 'font.paper'), 'font.paper')).sort()).toEqual([
        'android',
        'ios',
      ]);
      for (const platform of ['android', 'ios']) {
        const fonts = record(at(tokens, `font.paper.${platform}`), platform);
        expect(Object.keys(fonts).sort()).toEqual(keys);
      }
    });

    it.each(MD3_TYPE)(
      'android %s is the Material 3 style: %i, %i/%i, spacing %d',
      (key, weight, fontSize, lineHeight, letterSpacing) => {
        const style = record(at(tokens, `font.paper.android.${key}`), key);
        expect(style).toMatchObject({ fontSize, lineHeight, letterSpacing });
        expect(Number(style['fontWeight'])).toBe(weight);
      },
    );

    it.each(IOS_TYPE_OF_A_ROLE)(
      'ios %s is the iOS style of the role that uses it: %i, %i/%i',
      (key, weight, fontSize, lineHeight) => {
        const style = record(at(tokens, `font.paper.ios.${key}`), key);
        expect(style).toMatchObject({ fontSize, lineHeight });
        expect(Number(style['fontWeight'])).toBe(weight);
      },
    );

    it.each(IOS_TYPE_OF_NO_ROLE)(
      'ios %s, which no role uses, is a style of the iOS scale',
      (key) => {
        const style = record(at(tokens, `font.paper.ios.${key}`), key);
        const scale = Object.entries(record(at(source, 'font.ios'), 'font.ios'))
          .filter(([name]) => !name.startsWith('$'))
          .map(([name, token]) => ({
            ...record(plain(at(token, '$value')), name),
            emphasized: at(token, '$extensions.cousj.emphasizedWeight'),
          }));
        expect(scale).toHaveLength(11);
        expect(
          scale.some(
            (ios: Record<string, unknown>) =>
              ios['fontSize'] === style['fontSize'] &&
              ios['lineHeight'] === style['lineHeight'] &&
              [ios['fontWeight'], ios['emphasized']].includes(Number(style['fontWeight'])),
          ),
        ).toBe(true);
      },
    );

    it.each(IOS_STYLE_OF_NO_ROLE)(
      'ios %s, which no role uses, is the style 07 §3.3 gives it: %i, %i/%i',
      (key, weight, fontSize, lineHeight) => {
        const style = record(at(tokens, `font.paper.ios.${key}`), key);
        expect(style).toMatchObject({ fontSize, lineHeight });
        expect(style['fontWeight']).toBe(String(weight));
      },
    );

    it('sets no letter spacing on iOS: the system font applies its own tracking', () => {
      for (const key of keys) {
        expect(record(at(tokens, `font.paper.ios.${key}`), key)).not.toHaveProperty(
          'letterSpacing',
        );
      }
    });

    it('holds only what configureFonts takes: no family, no role extension (07 §3.3)', () => {
      const shape = {
        android: ['fontSize', 'fontWeight', 'letterSpacing', 'lineHeight'],
        ios: ['fontSize', 'fontWeight', 'lineHeight'],
      };
      for (const [platform, names] of Object.entries(shape)) {
        for (const key of keys) {
          const style = record(at(tokens, `font.paper.${platform}.${key}`), key);
          expect([platform, key, Object.keys(style).sort()]).toEqual([platform, key, names]);
          expect(typeof style['fontWeight']).toBe('string');
        }
      }
    });
  });

  describe('font.role: the text roles AppText asks for (07 §3.3)', () => {
    it('holds the thirteen roles, each with an iOS and an Android style', () => {
      const roles = record(at(tokens, 'font.role'), 'font.role');
      expect(Object.keys(roles).sort()).toEqual(ROLES.map(({ role }) => role).sort());
      for (const { role } of ROLES) {
        expect(Object.keys(record(roles[role], role)).sort()).toEqual(['android', 'ios']);
      }
    });

    it.each(ROLES)('$role is $ios on iOS and $android on Android', ({ role, ios, android }) => {
      const onIos = record(at(tokens, `font.role.${role}.ios`), role);
      expect(onIos).toMatchObject({
        fontSize: ios[1],
        lineHeight: ios[2],
        dynamicTypeRamp: ios[3],
      });
      expect(Number(onIos['fontWeight'])).toBe(ios[0]);
      expect(onIos).not.toHaveProperty('letterSpacing');

      const onAndroid = record(at(tokens, `font.role.${role}.android`), role);
      expect(onAndroid).toMatchObject({ fontSize: android[1], lineHeight: android[2] });
      expect(Number(onAndroid['fontWeight'])).toBe(android[0]);
      expect(onAndroid).not.toHaveProperty('dynamicTypeRamp');
    });

    it('keeps the Android letter spacing: 0.15 for button, 0 for buttonLarge, set by hand', () => {
      expect(at(tokens, 'font.role.button.android')).toMatchObject({ letterSpacing: 0.15 });
      expect(at(tokens, 'font.role.buttonLarge.android')).toMatchObject({ letterSpacing: 0 });
    });

    it('gives the trip time tabular figures on both platforms', () => {
      for (const platform of ['ios', 'android']) {
        expect(at(tokens, `font.role.tripTime.${platform}`)).toMatchObject({
          fontVariant: ['tabular-nums'],
        });
      }
    });
  });

  it('font.brand is Inter ExtraBold 36/44 and 28/36 with its tracking (07 §3.3)', () => {
    const display = record(at(tokens, 'font.brand.display'), 'display');
    expect(display).toMatchObject({ fontSize: 36, lineHeight: 44, letterSpacing: -0.6 });
    expect(Number(display['fontWeight'])).toBe(800);
    const headline = record(at(tokens, 'font.brand.headline'), 'headline');
    expect(headline).toMatchObject({ fontSize: 28, lineHeight: 36, letterSpacing: -0.4 });
    expect(Number(headline['fontWeight'])).toBe(800);
  });
});

describe('dist/tokens.css: the console’s shadcn variables (07 §10)', () => {
  const css = declarations(outputs['tokens.css']);

  it('declares them on :root', () => {
    expect(outputs['tokens.css']).toMatch(/:root\s*\{/);
  });

  it.each(CONSOLE)('%s takes the value of %s, once', (variable, path) => {
    expect(css.get(variable)).toEqual([resolved(path)]);
  });

  it.each(['--card', '--popover'])('%s is white, once', (variable) => {
    expect(css.get(variable)).toEqual(['#FFFFFF']);
  });

  it.each([
    ['--elevation-1', '0px 2px 8px 0px #111A5514'],
    ['--elevation-3', '0px 8px 24px 0px #111A552E'],
  ])('%s is the token’s shadow as CSS writes one, once', (variable, shadow) => {
    expect(css.get(variable)).toEqual([shadow]);
  });

  it('has today’s token values, not the older figures of §10’s value column, and px as px', () => {
    expect(css.get('--primary')).toEqual(['#232C69']);
    expect(css.get('--primary-foreground')).toEqual(['#FFFFFF']);
    expect(css.get('--radius')).toEqual(['16px']);
    expect(css.get('--background')).toEqual(['#FFFFFF']);
    expect(css.get('--secondary')).toEqual(['#DFE0FF']);
    expect(css.get('--secondary-foreground')).toEqual(['#111A55']);
    expect(css.get('--border')).toEqual(['#DCDCE6']);
    expect(css.get('--input')).toEqual(['#767680']);
    expect(css.get('--chart-5')).toEqual(['#0B57D0']);
  });
});

describe('dist/map-colors.json: what tools/map-style reads (07 §6.2)', () => {
  const colours = (text: string): Record<string, unknown> => {
    const parsed: unknown = JSON.parse(text);
    return record(parsed, 'map-colors.json');
  };
  const built = colours(outputs['map-colors.json']);

  it('overlay is our overlay colours by name, references followed', () => {
    const overlay = record(built['overlay'], 'overlay');
    expect(Object.keys(overlay).sort()).toEqual([...OVERLAY].sort());
    for (const name of OVERLAY) expect(overlay[name]).toBe(resolved(`color.map.${name}`));
    expect(overlay).toMatchObject({
      route: '#232C69',
      routeCasing: '#FFFFFF',
      routeAlt: '#8A8F99',
      routeDetourPreview: '#007A74',
      routePassed: '#80808C',
      pinDriver: '#232C69',
      pinMine: '#007A74',
      pinOther: '#6B5B4C',
      pinCampus: '#232C69',
      myLocation: '#0B57D0',
      campusFill: 'rgba(35,44,105,0.10)',
    });
  });

  it('base is map style D’s colours, as tokens.json holds them (07 §3.2.4)', () => {
    expect(built['base']).toEqual(expected('color.map.base'));
    expect(built['base']).toMatchObject({
      background: '#F4F3F0',
      water: '#AFD0EE',
      park: '#DDEDD6',
      building: '#E8E5E0',
      road: '#FFFFFF',
      roadMajor: '#F8E8C0',
      streetLabel: '#525761',
      waterLabel: '#3D5975',
      poiLabel: '#61656D',
      poiTransitLabel: '#52677E',
      wood: 'rgba(205,229,196,0.75)',
    });
  });
});

describe('the generator, on a planted copy of tokens.json', () => {
  const planted = (path: string, value: unknown): TokenTree => {
    const copy = structuredClone(source);
    record(at(copy, path), path)['$value'] = value;
    return copy;
  };

  it('carries a changed colour through its references into every file', () => {
    const built = buildOutputs(planted('color.ref.usj.blue', '#101B4D'));
    const css = declarations(built['tokens.css']);
    expect(css.get('--primary')).toEqual(['#101B4D']);
    expect(css.get('--ring')).toEqual(['#101B4D']);
    expect(css.get('--destructive')).toEqual(['#BA1A1A']);
    const parsed: unknown = JSON.parse(built['map-colors.json']);
    // pinCampus is {color.ext.brand}, which is {color.ref.usj.blue}; route is written out.
    expect(at(parsed, 'overlay.pinCampus')).toBe('#101B4D');
    expect(at(parsed, 'overlay.route')).toBe('#232C69');
    expect(built['tokens.ts']).toContain('#101B4D');
    expect(outputs['tokens.ts']).not.toContain('#101B4D');
  });

  // Several of §10's tokens hold the same colour today (primary and secondary, the two containers, error
  // and ext.emergency), so the committed values cannot tell which token a variable is taken from.
  it('takes each console variable from its own token, when every colour token has a colour of its own', () => {
    const copy = structuredClone(source);
    const own = new Map<string, string>();
    const plant = (node: unknown, path: string): void => {
      const group = record(node, path);
      if (!('$value' in group)) {
        for (const [key, child] of Object.entries(group)) {
          if (!key.startsWith('$')) plant(child, `${path}.${key}`);
        }
      } else if (typeof group['$value'] === 'string') {
        own.set(path, `#${(0x100000 + own.size).toString(16).toUpperCase()}`);
        group['$value'] = own.get(path);
      }
    };
    plant(at(copy, 'color'), 'color');
    expect(own.size).toBeGreaterThan(100);
    expect(new Set(own.values()).size).toBe(own.size);

    const css = declarations(buildOutputs(copy)['tokens.css']);
    const colours = CONSOLE.filter(([, path]) => path.startsWith('color.'));
    expect(colours).toHaveLength(CONSOLE.filter(([, path]) => !path.startsWith('radius.')).length);
    for (const [variable, path] of colours) {
      expect([variable, css.get(variable)]).toEqual([variable, [own.get(path)]]);
    }
    // Review round 2. §10 gives the card and the popover the literal white, not a token: on this copy no
    // token is white, so a variable taken from `surface` (white today) shows.
    for (const variable of ['--card', '--popover']) {
      expect([variable, css.get(variable)]).toEqual([variable, ['#FFFFFF']]);
    }
  });

  it('keeps px for the console', () => {
    const css = declarations(buildOutputs(planted('radius.md', '24px'))['tokens.css']);
    expect(css.get('--radius')).toEqual(['24px']);
  });

  // A dimension is a number of px and a duration a number of ms (07 §3.1): any other spelling would reach
  // the app as a string where it expects a number, so the generator stops and names the token.
  it.each(['0', '.5px', '+4px', '16PX', '16 px', '16dp', '1.5rem', '1.5', '16ms', ''])(
    'refuses the dimension %j, which the app would get as a string, and names the token',
    (value) => {
      expect(() => buildOutputs(planted('space.4', value))).toThrow(/space\.4/);
    },
  );

  it.each(['0.1s', '100', '100px', '1e2ms'])(
    'refuses the duration %j, and names the token',
    (value) => {
      expect(() => buildOutputs(planted('motion.duration.short2', value))).toThrow(
        /motion\.duration\.short2/,
      );
    },
  );

  it.each([
    ['font.md3.bodyLarge', 'lineHeight', '1.5'],
    ['font.md3.bodyLarge', 'letterSpacing', '0.5'],
    ['font.brand.display', 'fontSize', '36pt'],
    ['elevation.1', 'offsetY', '2'],
    ['elevation.1', 'blur', '0.5rem'],
  ])(
    'refuses %s with the %s %j, a length without px inside a composite value',
    (path, key, value) => {
      const copy = structuredClone(source);
      record(at(copy, `${path}.$value`), path)[key] = value;
      expect(() => buildOutputs(copy)).toThrow(`${path}.${key}: `);
    },
  );

  // Review round 2. A value that is not a string at all, the DTCG 2025.10 object form included: the app
  // would get an object or a list where it expects a number.
  it.each([
    [{ value: 16, unit: 'px' }],
    [{ value: 1, unit: 'rem' }],
    [['16px']],
    [[]],
    [{}],
    [16],
    [null],
  ])('refuses the dimension %j, which is not a string, and names the token', (value) => {
    expect(() => buildOutputs(planted('space.4', value))).toThrow(/space\.4: /);
  });

  it.each([[{ value: 100, unit: 'ms' }], [{ value: 0.1, unit: 's' }], [['100ms']]])(
    'refuses the duration %j, which is not a string, and names the token',
    (value) => {
      expect(() => buildOutputs(planted('motion.duration.short2', value))).toThrow(
        /motion\.duration\.short2: /,
      );
    },
  );

  it.each<[string, string, unknown]>([
    ['elevation.1', 'offsetX', '2'],
    ['elevation.1', 'spread', '1rem'],
    ['font.md3.bodyLarge', 'fontSize', { value: 16, unit: 'px' }],
    ['font.md3.bodyLarge', 'lineHeight', { value: 24, unit: 'px' }],
    ['font.md3.bodyLarge', 'lineHeight', ['24px']],
    ['font.brand.display', 'letterSpacing', []],
    ['elevation.1', 'blur', { value: 8, unit: 'px' }],
    ['elevation.1', 'offsetY', ['2px']],
  ])(
    'refuses %s with the %s %j, a length that is not a number of px inside a composite value',
    (path, key, value) => {
      const copy = structuredClone(source);
      record(at(copy, `${path}.$value`), path)[key] = value;
      expect(() => buildOutputs(copy)).toThrow(`${path}.${key}: `);
    },
  );

  // Review round 2. The px and ms rule hangs on the token's own `$type`: a token without one, or with one
  // the generator does not know, would get no rule at all and reach the app as it is written.
  it.each([
    ['a misspelt $type', { $type: 'dimention', $value: '0' }],
    ['no $type', { $value: '24PX' }],
    ['a $type in another case', { $type: 'Dimension', $value: '16px' }],
    ['a duration $type in another case', { $type: 'Duration', $value: '0.2s' }],
    ['a $type that is not a string', { $type: 7, $value: '16px' }],
    ['the DTCG object form', { $type: 'dimension', $value: { value: 16, unit: 'px' } }],
    ['a list', { $type: 'dimension', $value: ['24px'] }],
    ['a duration as an object', { $type: 'duration', $value: { value: 200, unit: 'ms' } }],
  ])('refuses a new layout token with %s, and names it', (_what, token) => {
    const copy = structuredClone(source);
    record(at(copy, 'layout'), 'layout')['probe'] = token;
    expect(() => buildOutputs(copy)).toThrow(/layout\.probe: /);
  });

  it.each(['color.map.base.boundary', 'space.4', 'elevation.1', 'motion.easing.standard'])(
    'refuses %s once its $type is gone, and names it',
    (path) => {
      const copy = structuredClone(source);
      Reflect.deleteProperty(record(at(copy, path), path), '$type');
      expect(() => buildOutputs(copy)).toThrow(`${path}: "$type" must be one of `);
    },
  );

  // Review round 2. A colour no contrast pair reads is still written into dist/: the generator reads every
  // colour with the parser of the contrast check, and names the token whose value is not one.
  it.each([
    '#12345G',
    '#12345',
    '#1234567',
    '#FF',
    '#',
    'B3B3B3',
    'hsl(0,0%,0%)',
    'navy',
    ' #B3B3B3',
    '#B3B3B3 ',
    'rgba(17,26,85,8%)',
    'rgb(256,0,0)',
    'rgba(17,26,85,1.5)',
    '',
  ])('refuses the colour %j, which no contrast pair would read, and names the token', (value) => {
    expect(() => buildOutputs(planted('color.map.base.boundary', value))).toThrow(
      /color\.map\.base\.boundary: /,
    );
  });

  it.each([[0], [null], [['#B3B3B3']], [{ hex: '#B3B3B3' }]])(
    'refuses the colour %j, which is not a string, and names the token',
    (value) => {
      expect(() => buildOutputs(planted('color.map.base.boundary', value))).toThrow(
        /color\.map\.base\.boundary: /,
      );
    },
  );

  it('refuses a shadow colour that is not a colour', () => {
    const copy = structuredClone(source);
    record(at(copy, 'elevation.2.$value'), 'elevation.2')['color'] = 'rgba(17,26,85,8%)';
    expect(() => buildOutputs(copy)).toThrow(/elevation\.2\.color: /);
  });

  it('refuses a bad colour in the second layer of a two-layer shadow', () => {
    const copy = structuredClone(source);
    const layers = at(copy, 'elevation.tile.$value');
    if (!Array.isArray(layers)) throw new Error('elevation.tile is not a list of layers');
    record(layers[1], 'elevation.tile')['color'] = '#111A551';
    expect(() => buildOutputs(copy)).toThrow(/elevation\.tile\.color: /);
  });

  it('refuses a colour token that refers to a token that is not a colour', () => {
    expect(() => buildOutputs(planted('color.map.base.boundary', '{space.4}'))).toThrow(
      /color\.map\.base\.boundary: /,
    );
  });

  it.each(['#FFF', '#abc8', '#b3b3b3', '#B3B3B380', 'rgb(179,179,179)', 'rgba(179,179,179,0.5)'])(
    'still takes the colour %j, as it is written',
    (value) => {
      const built = buildOutputs(planted('color.map.base.boundary', value));
      const parsed: unknown = JSON.parse(built['map-colors.json']);
      expect(at(parsed, 'base.boundary')).toBe(value);
    },
  );

  it('still takes a negative, a decimal and a zero length, and every value of tokens.json', () => {
    const built = buildOutputs(planted('space.4', '-3.5px'));
    expect(built['tokens.ts']).toContain('"4": -3.5,');
    expect(buildOutputs(planted('space.4', '0px'))['tokens.ts']).toContain('"4": 0,');
    expect(() => buildOutputs(source)).not.toThrow();
  });

  it('refuses a reference to a token that does not exist, and names it', () => {
    expect(() => buildOutputs(planted('color.ext.brand', '{color.ref.usj.nothing}'))).toThrow(
      /color\.ref\.usj\.nothing/,
    );
  });

  it('refuses a reference to a group', () => {
    expect(() => buildOutputs(planted('color.ext.brand', '{color.ref.usj}'))).toThrow(
      /color\.ref\.usj/,
    );
  });

  it('refuses a reference cycle', () => {
    const copy = planted('color.ext.brand', '{color.ext.onBrand}');
    record(at(copy, 'color.ext.onBrand'), 'onBrand')['$value'] = '{color.ext.brand}';
    expect(() => buildOutputs(copy)).toThrow(/cycle/);
  });

  it('refuses a tokens.json without a token the console needs', () => {
    const copy = structuredClone(source);
    Reflect.deleteProperty(record(at(copy, 'radius'), 'radius'), 'md');
    expect(() => buildOutputs(copy)).toThrow(/radius\.md/);
  });
});

describe('the three files of dist/', () => {
  it('are tokens.ts, tokens.css and map-colors.json', () => {
    expect(Object.keys(outputs).sort()).toEqual(FILES);
  });

  it.each(FILES)('%s has LF line endings and ends with one newline', (name) => {
    const text = outputs[name];
    expect(text).not.toContain('\r');
    expect(text.endsWith('\n')).toBe(true);
    expect(text.endsWith('\n\n')).toBe(false);
  });

  it.each(FILES)('%s has no baseHighContrast, retired at B05 (07 §3.2.4)', (name) => {
    expect(outputs[name]).not.toContain('baseHighContrast');
  });

  it('come out byte for byte the same from a second build', () => {
    expect(buildOutputs(structuredClone(source))).toEqual(outputs);
  });

  it('are committed as built: pnpm tokens:check finds no drift in the repository', () => {
    expect(drift(DIST, outputs)).toEqual([]);
  });
});

describe('07 §3.1’s file tree', () => {
  // A row is `├─ name   # comment`; the rows under dist/ are indented.
  const design = readFileSync(
    new URL('../../../docs/design/07-ui-design-system.md', import.meta.url),
    'utf8',
  ).split(/\r?\n/);
  const top = design.indexOf('packages/design-tokens/');
  const rows = design
    .slice(top + 1, design.indexOf('```', top))
    .map((row) => /^(\s*)(?:│\s*)?[├└]─ (\S+)(.*)$/.exec(row))
    .filter((row) => row !== null)
    .map(([, indent = '', name = '', comment = '']) => ({
      path: `${indent === '' ? '' : 'dist/'}${name}`,
      comment,
    }));

  it('names only what the package holds, or says which step brings a later file', () => {
    expect(rows).toHaveLength(10);
    const notBuilt = rows
      .filter(({ path }) => !existsSync(new URL(`../${path}`, import.meta.url)))
      .filter(({ comment }) => !/\(comes with B\d+[a-z]?[,)]/.test(comment))
      .map(({ path }) => path);
    expect(notBuilt).toEqual([]);
  });
});

describe('drift: what pnpm tokens:check reports (07 §3.1)', () => {
  const folders: string[] = [];
  /** A temporary dist/ holding a fresh build. */
  const freshDist = (): string => {
    const folder = mkdtempSync(join(tmpdir(), 'tokens-dist-'));
    folders.push(folder);
    for (const [name, text] of Object.entries(outputs)) writeFileSync(join(folder, name), text);
    return folder;
  };
  afterAll(() => {
    for (const folder of folders) rmSync(folder, { recursive: true, force: true });
  });

  it('nothing for a fresh build', () => {
    expect(drift(freshDist(), outputs)).toEqual([]);
  });

  it('a file edited by hand', () => {
    const folder = freshDist();
    const edited = outputs['tokens.css'].replace('#232C69', '#232C6A');
    expect(edited).not.toBe(outputs['tokens.css']);
    writeFileSync(join(folder, 'tokens.css'), edited);
    expect(drift(folder, outputs)).toEqual(['tokens.css']);
  });

  it('a file saved with CRLF line endings', () => {
    const folder = freshDist();
    writeFileSync(join(folder, 'tokens.ts'), outputs['tokens.ts'].replaceAll('\n', '\r\n'));
    expect(drift(folder, outputs)).toEqual(['tokens.ts']);
  });

  it('a missing file', () => {
    const folder = freshDist();
    rmSync(join(folder, 'map-colors.json'));
    expect(drift(folder, outputs)).toEqual(['map-colors.json']);
  });

  it.each(['tokens.js', 'extra.ts', 'tokens.old.css'])(
    'a file the generator does not write: %s',
    (name) => {
      const folder = freshDist();
      writeFileSync(join(folder, name), 'stale\n');
      expect(drift(folder, outputs)).toEqual([name]);
    },
  );

  it('a folder the generator does not write', () => {
    const folder = freshDist();
    mkdirSync(join(folder, 'sub'));
    writeFileSync(join(folder, 'sub', 'extra.js'), 'x\n');
    expect(drift(folder, outputs)).toEqual(['sub']);
  });

  it('a changed file, then the files the generator does not write, in name order', () => {
    const folder = freshDist();
    rmSync(join(folder, 'tokens.css'));
    writeFileSync(join(folder, 'z.ts'), 'stale\n');
    writeFileSync(join(folder, 'a.ts'), 'stale\n');
    expect(drift(folder, outputs)).toEqual(['tokens.css', 'a.ts', 'z.ts']);
  });

  it('nothing but the missing files for a folder that does not exist', () => {
    const folder = join(freshDist(), 'none');
    expect([...drift(folder, outputs)].sort()).toEqual(FILES);
  });

  it('every file that differs', () => {
    const folder = freshDist();
    for (const name of FILES) writeFileSync(join(folder, name), 'edited\n');
    expect([...drift(folder, outputs)].sort()).toEqual(FILES);
  });
});
