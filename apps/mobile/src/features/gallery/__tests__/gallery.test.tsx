// The developer-only gallery (07 §11.6, B05b): every component of the `ui` barrel is on it, and only a
// development or e2e build can open it.
import { tokens } from '@cousj/design-tokens';
import { screen, userEvent } from '@testing-library/react-native';
import { Redirect } from 'expo-router';
import type { ComponentType } from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import safeArea from 'react-native-safe-area-context/jest/mock';
import { renderWithI18n } from '../../../test/render';
import * as ui from '../../../ui';
import { catalogue, NOT_SHOWN } from '../catalogue';
import { S } from '../samples';
import { galleryAllowed, GalleryRoute } from '../screens/GalleryRoute';
import { GalleryScreen } from '../screens/GalleryScreen';

jest.mock('expo-router', () => ({
  ...jest.requireActual<typeof import('expo-router')>('expo-router'),
  Redirect: jest.fn(() => null),
}));
const mockExtra: { appEnv?: string } = {};
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: mockExtra };
    },
  },
}));

const components = Object.entries(ui)
  .filter(([name, value]) => /^[A-Z][a-z]/.test(name) && value !== null)
  .map(([name]) => name);

describe('who can open the gallery', () => {
  it.each(['development', 'e2e'])('a %s build shows it', async (appEnv) => {
    mockExtra.appEnv = appEnv;
    await renderWithI18n(<GalleryRoute />);
    expect(screen.getByTestId('gallery')).toBeOnTheScreen();
    expect(Redirect).not.toHaveBeenCalled();
  });

  it.each(['staging', 'production', undefined, 'Development'])(
    'a %s build goes home instead',
    async (appEnv) => {
      mockExtra.appEnv = appEnv;
      await renderWithI18n(<GalleryRoute />);
      expect(screen.queryByTestId('gallery')).not.toBeOnTheScreen();
      expect(jest.mocked(Redirect).mock.calls[0]?.[0]).toEqual({ href: '/' });
    },
  );

  it('refuses anything but the two developer profiles', () => {
    expect([galleryAllowed('staging'), galleryAllowed('production'), galleryAllowed(null)]).toEqual(
      [false, false, false],
    );
  });
});

describe('what the gallery shows', () => {
  it('has a section for every component of the ui barrel, but the listed ones', () => {
    expect([...Object.keys(catalogue), ...NOT_SHOWN].sort()).toEqual(components.sort());
  });

  it.each(Object.entries(catalogue))('draws %s', async (_name, Section) => {
    await renderWithI18n(<Section />);
    expect(screen.toJSON()).not.toBeNull();
  });

  it('gives the unavailable map, which fills its parent, a height of its own', async () => {
    const Section = catalogue['MapUnavailable'] as ComponentType;
    await renderWithI18n(<Section />);
    const frame = screen.getByTestId('gallery-map-frame');
    expect(StyleSheet.flatten(frame.props['style'] as ViewStyle).height).toBeGreaterThanOrEqual(
      tokens.space[8] * 3,
    );
  });

  it('keeps clear of the status and navigation bars', async () => {
    const metrics = safeArea.initialWindowMetrics;
    await renderWithI18n(
      <SafeAreaInsetsContext.Provider value={{ ...metrics.insets, top: 40, bottom: 30 }}>
        <GalleryScreen />
      </SafeAreaInsetsContext.Provider>,
    );
    const style = StyleSheet.flatten(
      screen.getByTestId('gallery').props['contentContainerStyle'] as ViewStyle,
    );
    expect([style.paddingTop, style.paddingBottom]).toEqual([
      tokens.space[4] + 40,
      tokens.space[4] + 30,
    ]);
  });

  // e2e/maestro/gallery.yaml finds each page's chip and the end of its scroll by these.
  it('names each page chip and marks the end of each page', async () => {
    const user = userEvent.setup();
    await renderWithI18n(<GalleryScreen />);
    for (const page of ['colours', 'type', 'components']) {
      await user.press(screen.getByTestId(`gallery-page-${page}`));
      expect(screen.getByTestId('gallery-end')).toBeOnTheScreen();
    }
  });

  it('switches between the colours, type and component pages', async () => {
    const user = userEvent.setup();
    await renderWithI18n(<GalleryScreen />);
    expect(screen.getByText('primary')).toBeOnTheScreen();
    await user.press(screen.getByRole('radio', { name: 'Type, space and icons' }));
    expect(screen.getByText('screenTitle')).toBeOnTheScreen();
    await user.press(screen.getByRole('radio', { name: 'Components' }));
    expect(screen.getByRole('header', { name: 'AppButton' })).toBeOnTheScreen();
  });

  // A spinner that loops never lets the screen settle, which a screenshot flow waits for.
  it('spins until held still, then draws no spinner on the components page', async () => {
    const spinners = () => screen.queryAllByRole('progressbar', { includeHiddenElements: true });
    const user = userEvent.setup();
    await renderWithI18n(<GalleryScreen />);
    await user.press(screen.getByTestId('gallery-page-components'));
    expect(spinners().length).toBeGreaterThan(0);
    await user.press(screen.getByTestId('gallery-still'));
    expect(screen.getByRole('checkbox', { name: S.holdStill })).toBeChecked();
    expect(spinners()).toEqual([]);
    expect(screen.getByText(S.spinnerHeldStill)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: S.loading })).toBeEnabled();
  });
});
