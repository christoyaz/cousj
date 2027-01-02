// The shell's pieces (B25): a titled tab's native stack (05 §3.3, S0-62) and the tab screens' shell
// (07 §5.11; the M12 and M14 boards: the empty state high under the title, the board's page colour).
import { tokens } from '@cousj/design-tokens';
import { cleanup, renderRouter, screen, within } from 'expo-router/testing-library';
import { Platform, StyleSheet } from 'react-native';
import * as safeArea from 'react-native-safe-area-context';
import { nativeHeader } from '../../../test/native-header';
import { renderWithI18n } from '../../../test/render';
import { TestRootLayout } from '../../../test/TestRootLayout';
import { LargeTitleBar } from '../LargeTitleBar';
import { TabShell, TabStack } from '..';

// The shell registers push at each boot (B25): a registrar that does nothing here (test/push-stub.ts).
jest.mock(
  '../../../lib/push-native',
  () => jest.requireActual<{ pushNativeStub: object }>('../../../test/push-stub').pushNativeStub,
);

// TabsLayout reads the boot gate (B25 part 3 review round 1), whose cache is AsyncStorage: its stand-in.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const { sys } = tokens.color;
const TITLE = 'Trips';
const LINE = 'No trips in the next 7 days.';

async function renderShell(page: 'background' | 'surface') {
  const Page = () => (
    <TabShell screen="trips" title={TITLE} page={page} empty={{ icon: 'tab.trips', text: LINE }} />
  );
  await Promise.resolve(
    renderRouter(
      { _layout: TestRootLayout, 'x/_layout': TabStack, 'x/index': Page },
      { initialUrl: '/x' },
    ),
  );
}

describe('TabStack: the native stack of a titled tab (05 §3.3)', () => {
  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
  });

  it('on iOS: the large title, both titles in the label colour', async () => {
    await renderShell('background');
    expect(nativeHeader(TITLE)).toMatchObject({
      largeTitle: true,
      largeTitleColor: sys.onSurface,
      titleColor: sys.onSurface,
    });
  });

  // 07 §5.12, S0-62 and the M12 to M15 boards: Material's 112 dp medium bar, drawn by us.
  it('on Android: the white bar with the navy title, no shadow', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderShell('background');
    expect(screen.getByTestId('large-title-bar')).toHaveStyle({ backgroundColor: sys.surface });
    expect(screen.getByRole('header', { name: TITLE })).toHaveStyle({ color: sys.primary });
    const bar = StyleSheet.flatten(screen.getByTestId('large-title-bar').props.style as object);
    for (const shadow of ['elevation', 'shadowOpacity', 'boxShadow'])
      expect(bar).not.toHaveProperty(shadow);
    // The native header stays, hidden: ours is the one drawn.
    expect(nativeHeader(TITLE)).toMatchObject({ hidden: true });
  });

  it('on Android: a 24 sp regular title (issue 1418, system-2 and system-3)', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderShell('background');
    expect(screen.getByRole('header', { name: TITLE })).toHaveStyle({
      fontSize: 24,
      fontWeight: '400',
    });
  });

  it('on Android: the action on its own 64 dp row above the title, 112 dp in all', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderShell('background');
    expect(screen.getByTestId('large-title-actions')).toHaveStyle({ minHeight: 64 });
    expect(screen.getByTestId('large-title-row')).toHaveStyle({ minHeight: 48 });
  });
});

describe('LargeTitleBar: clear of the safe area', () => {
  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
  });

  it('pads by the top and side insets (a cutout or the side navigation bar in landscape)', async () => {
    await renderWithI18n(
      <safeArea.SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 800, height: 360 },
          // eslint-disable-next-line no-restricted-syntax -- the library's EdgeInsets are physical
          insets: { top: 24, bottom: 0, left: 30, right: 48 },
        }}
      >
        <LargeTitleBar title={TITLE} />
      </safeArea.SafeAreaProvider>,
    );
    expect(screen.getByTestId('large-title-bar')).toHaveStyle({
      paddingTop: 24,
      paddingStart: 30,
      paddingEnd: 48,
    });
  });
});

describe('TabShell: a tab screen with its empty line (07 §5.11)', () => {
  afterEach(async () => {
    await cleanup();
  });

  it.each([
    ['background', sys.background],
    ['surface', sys.surface],
  ] as const)('paints the %s page', async (page, colour) => {
    await renderShell(page);
    expect(screen.getByTestId('trips')).toHaveStyle({ backgroundColor: colour });
  });

  it('puts the empty state high under the title, 60 dp down, as the M14 board draws it', async () => {
    await renderShell('surface');
    const content = screen.getByTestId('trips').props.contentContainerStyle as Record<
      string,
      unknown
    >;
    expect(content.justifyContent).toBeUndefined();
    expect(content.paddingTop).toBe(tokens.space['9'] + tokens.space['3']);
    expect(within(screen.getByTestId('trips.empty')).getByText(LINE)).toBeOnTheScreen();
  });
});
