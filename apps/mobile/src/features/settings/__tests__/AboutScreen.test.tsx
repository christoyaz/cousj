import { fireEvent, screen } from '@testing-library/react-native';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import safeArea from 'react-native-safe-area-context/jest/mock';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import licences from '../licences.json';
import { AboutScreen } from '../screens/AboutScreen';

const APP = join(__dirname, '../../../..');
const REPO = join(APP, '../..');

const json = (path: string) =>
  JSON.parse(readFileSync(path, 'utf8')) as {
    license?: string;
    dependencies?: Record<string, string>;
  };

const mockInfo: {
  version: string | null;
  build: string | null;
  commit: string | null;
  environment: string | null;
} = { version: '1.0.0', build: '7', commit: 'abc1234', environment: 'development' };

const mockRouter = { back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => mockRouter,
}));
jest.mock('../../../lib/buildInfo', () => ({ getBuildInfo: () => mockInfo }));

/** The Back button's icon, drawn as a character and hidden from screen readers. */
const BACK_GLYPH = '\u{f004d}';

/** What docs/AI-USAGE.md records, in one line. */
const AI_USE =
  'Built with AI assistance: Claude Code, as the AI pair, wrote design, code, tests and documents, and other AI tools reviewed changes.';

/** ADEME's licence asks for the source and the date of its data (tools/data/sources/ademe-cars.source.json). */
const CAR_DATA =
  'Consumption figures of the listed car models: ADEME Car Labelling, Licence Ouverte 2.0, data of 15 December 2026, adjusted by CoUSJ.';

describe('AboutScreen (M66b): version, build, commit, environment, map credits, licences, Back', () => {
  beforeEach(() => {
    Object.assign(mockInfo, {
      version: '1.0.0',
      build: '7',
      commit: 'abc1234',
      environment: 'development',
    });
    delete process.env.EXPO_PUBLIC_AUTHORS;
  });

  it.each([
    ['android', -12],
    ['ios', 0],
  ] as const)('on %s starts the bar %i dp from the page padding (find-6)', async (os, start) => {
    jest.replaceProperty(Platform, 'OS', os);
    await renderWithI18n(<AboutScreen />);
    expect(screen.getByTestId('about-bar')).toHaveStyle({ marginStart: start });
    jest.restoreAllMocks();
  });

  it('has a Back button that goes back, or to the start when opened first (07 §5.12)', async () => {
    await renderWithI18n(<AboutScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    mockRouter.canGoBack.mockReturnValueOnce(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('shows its title and each value under its label', async () => {
    await renderWithI18n(<AboutScreen />);
    expect(screen.getByRole('header', { name: 'About' })).toBeOnTheScreen();
    for (const [label, value] of [
      ['Version', '1.0.0'],
      ['Build', '7'],
      ['Commit', 'abc1234'],
      ['Environment', 'development'],
    ] as const) {
      expect(screen.getByText(label)).toBeOnTheScreen();
      expect(screen.getByText(value)).toBeOnTheScreen();
    }
  });

  // The title sat under the status bar on the emulator, where Maestro rightly called it not visible (B04d).
  it('starts below the status bar, at the top safe-area inset', async () => {
    const { frame, insets } = safeArea.initialWindowMetrics;
    const metrics = { frame, insets: { ...insets, top: 40 } };
    await renderWithI18n(
      <SafeAreaProvider initialMetrics={metrics}>
        <AboutScreen />
      </SafeAreaProvider>,
    );
    expect(screen.getByRole('header', { name: 'About' }).parent).toHaveStyle({ paddingTop: 40 });
  });

  it('ends above the navigation bar, at the bottom safe-area inset', async () => {
    const { frame, insets } = safeArea.initialWindowMetrics;
    const metrics = { frame, insets: { ...insets, bottom: 48 } };
    await renderWithI18n(
      <SafeAreaProvider initialMetrics={metrics}>
        <AboutScreen />
      </SafeAreaProvider>,
    );
    // the page's own 24 dp of padding comes on top of the inset
    expect(screen.getByRole('header', { name: 'About' }).parent?.parent).toHaveStyle({
      paddingBottom: 48,
    });
  });

  it('says so when the phone does not report a value', async () => {
    Object.assign(mockInfo, { build: null, commit: null, environment: null });
    await renderWithI18n(<AboutScreen />);
    expect(screen.getAllByText('Not available')).toHaveLength(3);
  });

  it('puts each value right after its own label (review round 1)', async () => {
    await renderWithI18n(<AboutScreen />);
    expect(visibleTexts()).toEqual([
      BACK_GLYPH,
      'About',
      'Version',
      '1.0.0',
      'Build',
      '7',
      'Commit',
      'abc1234',
      'Environment',
      'development',
      'Map credits',
      'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
      'Map style adapted from OSM Liberty (CC BY 4.0)',
      CAR_DATA,
      'Open-source licences',
      AI_USE,
      'Report a problem or a person to privacy@demo.usj.test. We answer within 2 working days.',
    ]);
  });

  it('shows no hard-coded text under the pseudo-locale (05 §13.2)', async () => {
    await renderWithI18n(<AboutScreen />, { pseudo: true });
    const data = new Set([BACK_GLYPH, '1.0.0', '7', 'abc1234', 'development']);
    const texts = visibleTexts();
    expect(texts.length).toBeGreaterThanOrEqual(9);
    for (const text of texts) {
      expect(data.has(text) || /^\[[^A-Za-z]*\]$/.test(text)).toBe(true);
    }
  });

  it("credits the map and the style's design (05 M66b, S0-21)", async () => {
    await renderWithI18n(<AboutScreen />);
    expect(
      screen.getByRole('link', { name: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap' }),
    ).toBeOnTheScreen();
    expect(screen.getByText('Map style adapted from OSM Liberty (CC BY 4.0)')).toBeOnTheScreen();
  });

  it("credits the car figures' source and its date (Licence Ouverte 2.0)", async () => {
    await renderWithI18n(<AboutScreen />);
    expect(screen.getByText(CAR_DATA)).toBeOnTheScreen();
  });

  it('says that AI was used to build it (05 M66b, the AI-use line)', async () => {
    await renderWithI18n(<AboutScreen />);
    expect(screen.getByText(AI_USE)).toBeOnTheScreen();
  });

  it('names the authors the build was given, as written (05 M66b)', async () => {
    process.env.EXPO_PUBLIC_AUTHORS = " Demo O'Author & Sample Person ";
    await renderWithI18n(<AboutScreen />);
    expect(screen.getByText("Made by Demo O'Author & Sample Person")).toBeOnTheScreen();
  });

  it.each([undefined, '', '   '])(
    'has no authors line when the build names none (%j)',
    async (value) => {
      if (value !== undefined) process.env.EXPO_PUBLIC_AUTHORS = value;
      await renderWithI18n(<AboutScreen />);
      expect(screen.queryByText(/^Made by/)).toBeNull();
    },
  );

  it('words the authors line with a key too (05 §13.2)', async () => {
    // digits only, so the pseudo-locale's check can tell the name from a hard-coded word
    process.env.EXPO_PUBLIC_AUTHORS = '42';
    await renderWithI18n(<AboutScreen />, { pseudo: true });
    const line = visibleTexts().find((text) => text.includes('42'));
    expect(line).toMatch(/^\[[^A-Za-z]*42[^A-Za-z]*\]$/);
  });

  it('opens the licences in place: each library, and the map style notices (07 §6.1)', async () => {
    await renderWithI18n(<AboutScreen />);
    const button = screen.getByRole('button', { name: 'Open-source licences' });
    expect(button).toBeCollapsed();
    expect(screen.queryByText(licences.mapStyleNotices)).toBeNull();
    await fireEvent.press(button);
    expect(screen.getByRole('button', { name: 'Open-source licences' })).toBeExpanded();
    expect(screen.getByText('expo-router · MIT')).toBeOnTheScreen();
    expect(screen.getByText(licences.mapStyleNotices)).toBeOnTheScreen();
  });
});

describe('licences.json', () => {
  it('lists every library the app ships, with the licence its package declares', () => {
    const names = Object.keys(json(join(APP, 'package.json')).dependencies ?? {})
      .filter((name) => !name.startsWith('@cousj/'))
      .sort();
    expect(licences.libraries.map((library) => library.name)).toEqual(names);
    for (const { name, licence } of licences.libraries) {
      const found = [APP, REPO]
        .map((root) => join(root, 'node_modules', name, 'package.json'))
        .find((path) => existsSync(path));
      expect([name, json(found ?? '').license]).toEqual([name, licence]);
    }
  });

  it("carries the map style's notices as tools/map-style keeps them", () => {
    expect(licences.mapStyleNotices).toBe(
      readFileSync(join(REPO, 'tools/map-style/LICENSES.txt'), 'utf8'),
    );
  });
});
