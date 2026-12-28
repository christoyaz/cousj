// M02, the sign-in page (05 M02 as amended by S0-73, S0-74, S0-75, S0-76), and M03's "Signing you in…"
// screen (S0-73), as pure screens: each state draws what the boards draw, by role and name; the sign-in
// button is the one way in; every word is the catalogue's; USJ membership is plain text, never a badge.
import en from '@cousj/i18n/en.json';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet, type ImageStyle, type ViewStyle } from 'react-native';
import { I18nextProvider } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import safeArea from 'react-native-safe-area-context/jest/mock';
import { createI18n } from '../../../lib/i18n';
import { AppThemeProvider } from '../../../theme/AppThemeProvider';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { cousjTheme } from '../../../theme/theme';
import { SigningInScreen } from '../screens/SigningInScreen';
import { WelcomeScreen, welcomeStateFor, type WelcomeState } from '../screens/WelcomeScreen';

// SigningInScreen draws the boot feature's splash through its barrel, which reaches AsyncStorage (the account
// cache and the session store): its own Jest stand-in, as the storage suites use.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const BUTTON = 'Sign in with your USJ account';

async function draw(state: WelcomeState, onHelp: () => void = jest.fn()) {
  const onSignIn = jest.fn();
  await renderWithI18n(<WelcomeScreen state={state} onSignIn={onSignIn} onHelp={onHelp} />);
  return onSignIn;
}

const button = () => screen.getByRole('button', { name: BUTTON });

/** The words on screen: the icons' glyphs (private-use characters of the icon font) are left out. */
const words = (): string[] => visibleTexts().filter((text) => !/^[-󰀀-󿿽]+$/u.test(text));

/**
 * The box a logo is drawn in: React Native's Image puts the picture's own size (1024 by 408) under the style, and
 * Yoga then lets an aspectRatio derive the width from that height, so the style must pin both sides itself.
 */
const drawn = (logo: { props: { style?: unknown } }) =>
  StyleSheet.flatten([{ width: 1024, height: 408 }, logo.props.style as ImageStyle]);

describe('WelcomeScreen (M02)', () => {
  // Android 11 run 52243235896: at font 2.0 on the small profile the sign-in button started under the
  // three-button bar, where a tap on its lower half is the Home button. The scroll area ends above the bar.
  it('keeps the scroll area above the system bar, not only its content', async () => {
    const safe = safeArea.initialWindowMetrics;
    const i18n = await createI18n(en);
    await render(
      <SafeAreaProvider initialMetrics={{ ...safe, insets: { ...safe.insets, bottom: 48 } }}>
        <AppThemeProvider>
          <I18nextProvider i18n={i18n}>
            <WelcomeScreen state={{ kind: 'ready' }} onSignIn={jest.fn()} onHelp={jest.fn()} />
          </I18nextProvider>
        </AppThemeProvider>
      </SafeAreaProvider>,
    );
    const page = screen.getByTestId('welcome.page');
    const { paddingBottom } = StyleSheet.flatten(page.props['contentContainerStyle'] as ViewStyle);
    expect(paddingBottom ?? 0).toBe(0);
    let around = page.parent;
    while (around !== null && around.type !== 'View') around = around.parent;
    expect(around).toHaveStyle({ paddingBottom: 48 });
  });

  it('draws the logo 200 wide on the device, not at the picture’s own size', async () => {
    await draw({ kind: 'ready' });
    const box = drawn(screen.getByRole('image', { name: 'Université Saint-Joseph de Beyrouth' }));
    expect(box.aspectRatio).toBeUndefined();
    expect(box).toMatchObject({ width: 200, height: (200 * 408) / 1024 });
  });

  it('ready: the logo, the headline, the button that opens the browser and the members line, in that order', async () => {
    const onSignIn = await draw({ kind: 'ready' });
    expect(
      screen.getByRole('image', { name: 'Université Saint-Joseph de Beyrouth' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('header', { name: 'Carpool with the USJ community' }),
    ).toBeOnTheScreen();
    expect(button()).toBeEnabled();
    expect(button().props.accessibilityHint).toBe('Opens your browser');
    expectTouchTarget(button());
    expect(words()).toEqual([
      'Carpool with the USJ community',
      BUTTON,
      'Only USJ members can see and offer rides.',
      'Help',
    ]);
    await fireEvent.press(button());
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });

  it('busy: the button is busy and ignores a second tap', async () => {
    const onSignIn = await draw({ kind: 'busy' });
    expect(button()).toBeBusy();
    expect(button()).toBeDisabled();
    await fireEvent.press(button());
    expect(onSignIn).not.toHaveBeenCalled();
  });

  it.each([
    ['cancelled', 'Sign-in was cancelled. You can try again.'],
    ['sessionExpired', 'Your session ended. Please sign in again.'],
  ] as const)(
    '%s: a grey line takes the members line’s place, with no error box',
    async (notice, line) => {
      await draw({ kind: 'ready', notice });
      expect(words()).toEqual(['Carpool with the USJ community', BUTTON, line, 'Help']);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(button()).toBeEnabled();
    },
  );

  it('refused: the red box between the headline and the button says only the one generic line', async () => {
    const onSignIn = await draw({ kind: 'refused' });
    expect(words()).toEqual([
      'Carpool with the USJ community',
      "This account can't use CoUSJ.",
      BUTTON,
      'Only USJ members can see and offer rides.',
      'Help',
    ]);
    // The error strip (S0-74): the error container's red, without its bottom line.
    expect(screen.getByTestId('welcome.message')).toHaveStyle({
      backgroundColor: cousjTheme.colors.errorContainer,
      borderBottomWidth: 0,
    });
    await fireEvent.press(button());
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });

  it('offline: the neutral strip, the button greyed, and the reason under it', async () => {
    const onSignIn = await draw({ kind: 'offline' });
    expect(words()).toEqual([
      'Carpool with the USJ community',
      "You're offline.",
      BUTTON,
      'Sign-in needs an internet connection.',
      'Help',
    ]);
    // The neutral strip (S0-70), not the error one.
    expect(screen.getByTestId('welcome.message')).toHaveStyle({
      backgroundColor: cousjTheme.colors.surfaceVariant,
    });
    expect(button()).toBeDisabled();
    await fireEvent.press(button());
    expect(onSignIn).not.toHaveBeenCalled();
  });

  it('error: the error state with its mapped message, and Try again starts the sign-in again', async () => {
    const onSignIn = await draw({
      kind: 'error',
      message: { key: 'errors.unknown', params: { ref: 'R-1' } },
    });
    expect(
      screen.getByText('Something went wrong. Try again, or contact help with code R-1.'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: BUTTON })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });

  it('error: Get help calls onHelp (B26)', async () => {
    const onHelp = jest.fn();
    await draw(
      { kind: 'error', message: { key: 'errors.unknown', params: { ref: 'R-1' } } },
      onHelp,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(onHelp).toHaveBeenCalledTimes(1);
  });

  it('ready: a Help link at the bottom opens the help screen (S0-76)', async () => {
    const onHelp = jest.fn();
    await draw({ kind: 'ready' }, onHelp);
    const help = screen.getByRole('link', { name: 'Help' });
    expectTouchTarget(help);
    await fireEvent.press(help);
    expect(onHelp).toHaveBeenCalledTimes(1);
  });

  it('cancelled: the line is said to a screen reader (07 4.1.3)', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    said.mockClear();
    await draw({ kind: 'ready', notice: 'cancelled' });
    expect(said).toHaveBeenCalledTimes(1);
    expect(said).toHaveBeenCalledWith('Sign-in was cancelled. You can try again.', { queue: true });
  });

  it('ready: nothing is announced on arrival', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    said.mockClear();
    await draw({ kind: 'ready' });
    expect(said).not.toHaveBeenCalled();
  });

  it('never shows a badge, a role, a field or the word "students"', async () => {
    for (const state of [{ kind: 'ready' }, { kind: 'refused' }, { kind: 'offline' }] as const) {
      await draw(state);
      expect(screen.queryByRole('text', { name: /verified/i })).toBeNull();
      expect(JSON.stringify(screen.toJSON())).not.toContain('"type":"TextInput"');
      expect(words().join(' ')).not.toMatch(/student/i);
      await screen.unmount();
    }
  });
});

describe('welcomeStateFor (what a failed sign-in shows on M02)', () => {
  it.each([
    ['auth.cancelled', { kind: 'ready', notice: 'cancelled' }],
    ['auth.session_expired', { kind: 'ready', notice: 'sessionExpired' }],
    ['not_eligible', { kind: 'refused' }],
    // 05 M02: `network` → S-OFF, the offline strip with the button greyed (review round 1).
    ['network', { kind: 'offline' }],
    ['timeout', { kind: 'offline' }],
    ['unknown', { kind: 'error', message: { key: 'errors.unknown', params: { ref: 'R-1' } } }],
  ] as const)('%s', (code, state) => {
    expect(welcomeStateFor({ code }, 'R-1')).toEqual(state);
  });
});

describe('SigningInScreen (M03, S0-73)', () => {
  it("shows USJ's logo, the small spinner and the one line, with no button", async () => {
    await renderWithI18n(<SigningInScreen />);
    // On the splash the logo is decorative (S0-82, as M10 draws it): the line carries the meaning.
    expect(
      screen.getByTestId('auth.signingIn.logo', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(words()).toEqual(['Signing you in…']);
    const box = drawn(screen.getByTestId('auth.signingIn.logo', { includeHiddenElements: true }));
    expect(box.aspectRatio).toBeUndefined();
    expect(box).toMatchObject({ width: 160, height: (160 * 408) / 1024 });
    expect(screen.getByTestId('app-progress', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
