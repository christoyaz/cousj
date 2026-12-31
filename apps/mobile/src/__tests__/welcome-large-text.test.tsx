// The Welcome page at large text (PC manager, PR 1425, 28 Dec): the headline never breaks inside a word, and a
// page that does not fit keeps no empty room above the logo, so the sign-in button is a short scroll away and
// stays above the system bar.
import { fireEvent, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet, type ViewStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { renderWithI18n } from '../test/render';
import { WelcomeScreen } from '../features/auth/screens/WelcomeScreen';
import { TopOffset } from '../ui/RibbonFrame';

const noop = () => undefined;
const HEADLINE = 'Carpool with the USJ community';
const METRICS = {
  frame: { x: 0, y: 0, width: 360, height: 640 },
  // eslint-disable-next-line no-restricted-syntax -- the library's EdgeInsets are physical
  insets: { top: 24, left: 0, right: 0, bottom: 48 },
};
const hidden = { includeHiddenElements: true } as const;
const style = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID, hidden).props['style'] as ViewStyle);
const window = (width: number, height: number, fontScale: number) =>
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height, scale: 2, fontScale });
const welcome = (
  <SafeAreaProvider initialMetrics={METRICS}>
    <WelcomeScreen state={{ kind: 'ready' }} onSignIn={noop} onHelp={noop} />
  </SafeAreaProvider>
);

afterEach(() => jest.restoreAllMocks());

describe('Welcome at large text', () => {
  // 0.65 em a letter is wider than Inter ExtraBold's lower case runs, so "community" fits.
  it.each([320, 360])('caps the headline so its longest word fits %i dp', async (width) => {
    window(width, 640, 2);
    await renderWithI18n(welcome);
    const cap = Number(
      screen.getByRole('header', { name: HEADLINE }).props['maxFontSizeMultiplier'],
    );
    expect(cap * 28 * 0.65 * 'community'.length).toBeLessThanOrEqual(width - 64 + 0.01);
    expect(cap * 28).toBeGreaterThan(32); // well above the body text, which is 32 at 200 %
  });

  it('drops the room above the logo once the page does not fit, and ends above the system bar', async () => {
    window(360, 640, 2);
    await renderWithI18n(welcome);
    expect(Number(style('welcome.lead').height)).toBeGreaterThan(0);
    const page = screen.getByTestId('welcome.page');
    await fireEvent(page, 'layout', { nativeEvent: { layout: { height: 592 } } });
    await fireEvent(page, 'contentSizeChange', 360, 900);
    expect(style('welcome.lead').height).toBe(0);
    expect(style('welcome.frame').paddingBottom).toBe(48);
    expect(screen.getByRole('button', { name: /sign in/i })).toBeOnTheScreen();
  });

  it('keeps the room while the page fits', async () => {
    window(360, 800, 1);
    await renderWithI18n(welcome);
    const page = screen.getByTestId('welcome.page');
    await fireEvent(page, 'layout', { nativeEvent: { layout: { height: 800 } } });
    await fireEvent(page, 'contentSizeChange', 360, 800);
    expect(Number(style('welcome.lead').height)).toBeGreaterThan(0);
  });

  it("takes the environment ribbon's height off the room above the logo", async () => {
    window(360, 800, 1);
    await renderWithI18n(
      <TopOffset.Provider value={48}>
        <WelcomeScreen state={{ kind: 'ready' }} onSignIn={noop} onHelp={noop} />
      </TopOffset.Provider>,
    );
    expect(style('welcome.lead').height).toBe(132); // 180 less the head
  });
});
