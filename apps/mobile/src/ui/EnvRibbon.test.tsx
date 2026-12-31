// EnvRibbon (05 §4.7; 07 §5.9 UI-9, §9.2, DR-14): the full-width bar under the status bar of every build
// whose APP_ENV is not production, part of the layout, never over content: "STAGING · fictitious data" in
// labelMedium, inverseOnSurface on inverseSurface (the tokens envRibbon and onEnvRibbon), at least
// envRibbonHeight (24 dp) and growing with the text. One accessible element, "Staging build, fictitious
// data". Production renders nothing. The name can come from app.environment_label later (`label`).
import { tokens } from '@cousj/design-tokens';
import { pseudoLocalize } from '@cousj/i18n';
import { screen } from '@testing-library/react-native';
import { Platform, StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import type { AppEnv } from '../lib/env';
import { renderWithI18n, visibleTexts } from '../test/render';
import { EnvRibbon } from './EnvRibbon';
import { androidFace } from '../test/android-face';

const { ext, sys } = tokens.color;
const ID = 'envRibbon';
const STAGING = 'STAGING · fictitious data';
const STAGING_NAME = 'Staging build, fictitious data';
const DEMO = 'DEMO';
const ribbon = () => screen.getByTestId(ID);
const flat = () => StyleSheet.flatten(ribbon().props.style) as Record<string, unknown>;

describe('EnvRibbon (05 §4.7; 07 §5.9)', () => {
  afterEach(() => jest.restoreAllMocks());

  const BUILDS: [Exclude<AppEnv, 'production'>, string, string][] = [
    ['development', 'DEVELOPMENT · fictitious data', 'Development build, fictitious data'],
    ['e2e', 'E2E · fictitious data', 'E2E build, fictitious data'],
    ['staging', STAGING, STAGING_NAME],
  ];

  it.each(BUILDS)('%s: shows %p, one element named %p', async (appEnv, text, name) => {
    await renderWithI18n(<EnvRibbon appEnv={appEnv} />);
    expect(visibleTexts()).toEqual([text]);
    expect(screen.getByRole('text', { name })).toBe(ribbon());
    expect(ribbon()).toHaveProp('accessible', true);
  });

  it('production: renders nothing at all, no text, no bar, no space kept', async () => {
    await renderWithI18n(<EnvRibbon appEnv="production" />);
    expect(screen.queryByTestId(ID, { includeHiddenElements: true })).toBeNull();
    expect(visibleTexts()).toEqual([]);
    expect(screen.queryAllByLabelText(/fictitious/, { includeHiddenElements: true })).toEqual([]);
  });

  it('production: renders nothing even with a label', async () => {
    await renderWithI18n(<EnvRibbon appEnv="production" label={DEMO} />);
    expect(screen.queryByTestId(ID, { includeHiddenElements: true })).toBeNull();
    expect(visibleTexts()).toEqual([]);
  });

  it('is read as one element: the bar has the name, the words inside have none of their own', async () => {
    await renderWithI18n(<EnvRibbon appEnv="staging" />);
    expect(ribbon()).toHaveProp('accessibilityRole', 'text');
    expect(ribbon()).toHaveProp('accessibilityLabel', STAGING_NAME);
    expect(screen.getByText(STAGING).props.accessibilityLabel).toBeUndefined();
    expect(screen.queryAllByLabelText(/fictitious data/, { includeHiddenElements: true })).toEqual([
      ribbon(),
    ]);
  });

  it('is inverseOnSurface on inverseSurface, through the tokens envRibbon and onEnvRibbon', async () => {
    expect(ext.envRibbon).toBe(sys.inverseSurface);
    expect(ext.onEnvRibbon).toBe(sys.inverseOnSurface);
    await renderWithI18n(<EnvRibbon appEnv="staging" />);
    expect(ribbon()).toHaveStyle({ backgroundColor: ext.envRibbon });
    expect(screen.getByText(STAGING)).toHaveStyle({ color: ext.onEnvRibbon });
  });

  it('is a full-width bar of at least envRibbonHeight (24 dp) that grows with the text', async () => {
    expect(tokens.layout.envRibbonHeight).toBe(24);
    await renderWithI18n(<EnvRibbon appEnv="staging" />);
    expect(ribbon()).toHaveStyle({
      minHeight: tokens.layout.envRibbonHeight,
      alignSelf: 'stretch',
      justifyContent: 'center',
    });
    // No fixed height and no line limit: at 200 % text the bar grows and nothing is cut (07 §3.3).
    expect(flat()['height']).toBeUndefined();
    expect(flat()['maxHeight']).toBeUndefined();
    expect(screen.getByText(STAGING).props.numberOfLines).toBeUndefined();
    expect(screen.getByText(STAGING).props.allowFontScaling).toBe(true);
  });

  it('uses logical styles only: no left or right', async () => {
    await renderWithI18n(<EnvRibbon appEnv="staging" />);
    const keys = [
      ...Object.keys(flat()),
      ...Object.keys(
        StyleSheet.flatten(screen.getByText(STAGING).props.style as StyleProp<TextStyle>) ?? {},
      ),
    ];
    expect(keys.filter((key) => /Left|Right|^left$|^right$/.test(key))).toEqual([]);
  });

  it('sets its words in labelMedium on iOS', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await renderWithI18n(<EnvRibbon appEnv="staging" />);
    const { fontSize, lineHeight, fontWeight } = tokens.font.paper.ios.labelMedium;
    expect(screen.getByText(STAGING)).toHaveStyle({ fontSize, lineHeight, fontWeight });
  });

  it('sets its words in labelMedium on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(<EnvRibbon appEnv="staging" />);
    const { fontSize, lineHeight, fontWeight, letterSpacing } =
      tokens.font.paper.android.labelMedium;
    expect(screen.getByText(STAGING)).toHaveStyle({
      fontSize,
      lineHeight,
      ...androidFace(fontWeight),
      letterSpacing,
    });
  });

  it('takes the name from a label (app.environment_label, later): shown and said', async () => {
    await renderWithI18n(<EnvRibbon appEnv="staging" label={DEMO} />);
    expect(visibleTexts()).toEqual(['DEMO · fictitious data']);
    expect(screen.getByRole('text', { name: 'DEMO build, fictitious data' })).toBe(ribbon());
  });

  it.each(['', '   '])(
    'an empty label (%p, the setting’s default) keeps the build’s name',
    async (label) => {
      await renderWithI18n(<EnvRibbon appEnv="staging" label={label} />);
      expect(visibleTexts()).toEqual([STAGING]);
      expect(screen.getByRole('text', { name: STAGING_NAME })).toBe(ribbon());
    },
  );

  it('shows its words in the pseudo-locale in full', async () => {
    await renderWithI18n(<EnvRibbon appEnv="staging" />, { pseudo: true });
    const pseudo = pseudoLocalize('{{name}} · fictitious data').replace(
      '{{name}}',
      pseudoLocalize('STAGING'),
    );
    expect(visibleTexts()).toEqual([pseudo]);
    expect(screen.getByText(pseudo).props.numberOfLines).toBeUndefined();
  });
});
