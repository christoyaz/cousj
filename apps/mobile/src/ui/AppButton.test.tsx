// AppButton (07 §5.1, §11.3, S0-60): our own composite of Paper's Surface and TouchableRipple, six
// variants, md 48 and lg 56 as minimum heights, a label that wraps and is never cut, a loading state that
// keeps the label, and a 2 dp focus ring. Queried by role and name; 48 dp checked on the styles.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { renderWithI18n } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { AppButton, type ButtonVariant } from './AppButton';
import { hiddenFromAccessibility } from './state';

const LABEL = 'Publish trip';
const LONG = 'Sign in with your USJ account and come back to the trip you were looking at';
const ACCEPT = 'Accept';
const NOT_NOW = 'Not now';
const UNBLOCK = 'Unblock';
const UNBLOCK_NAMED = 'Unblock Karim Haddad';
const HINT = 'Shows it to passengers';
const PSEUDO = `[${LONG}~~~~~~~~~~]`;
const { sys, ext } = tokens.color;

/** The Surface that paints the button: the parent of its pressable. */
const fill = (name = LABEL) => screen.getByRole('button', { name }).parent;
const label = (name = LABEL) => screen.getByText(name);

describe('AppButton: the six variants (07 §5.1)', () => {
  const COLOURS: [ButtonVariant, string, string][] = [
    ['primary', sys.primary, sys.onPrimary],
    ['secondary', sys.secondaryContainer, sys.onSecondaryContainer],
    ['tertiary', sys.surface, sys.primary],
    ['text', 'transparent', ext.link],
    ['destructive', sys.error, sys.onError],
    // The red text of a card's Withdraw and Remove my request (05 M13, S0-99, S0-107).
    ['destructiveText', 'transparent', sys.error],
  ];

  it('draws destructiveText in the buttonText role, as the text variant (14 on Android)', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(<AppButton variant="destructiveText" label={LABEL} onPress={jest.fn()} />);
    expect(label()).toHaveStyle({ fontSize: 14, lineHeight: 20 });
    jest.restoreAllMocks();
  });

  it.each(COLOURS)('draws %s on %s with a %s label', async (variant, background, ink) => {
    await renderWithI18n(<AppButton variant={variant} label={LABEL} onPress={jest.fn()} />);
    expect(screen.getByRole('button', { name: LABEL })).toBeEnabled();
    expect(fill()).toHaveStyle({ backgroundColor: background, borderRadius: tokens.radius.full });
    expect(label()).toHaveStyle({ color: ink });
  });

  it('outlines the tertiary button in 1 dp of outline, and no other', async () => {
    await renderWithI18n(
      <>
        <AppButton variant="tertiary" label={LABEL} onPress={jest.fn()} />
        <AppButton variant="primary" label={ACCEPT} onPress={jest.fn()} />
      </>,
    );
    expect(fill()).toHaveStyle({ borderWidth: 1, borderColor: sys.outline });
    expect(fill(ACCEPT)).toHaveStyle({ borderWidth: 0 });
  });

  it('is primary and md by default', async () => {
    await renderWithI18n(<AppButton label={LABEL} onPress={jest.fn()} />);
    expect(fill()).toHaveStyle({ backgroundColor: sys.primary });
    expect(screen.getByRole('button', { name: LABEL })).toHaveStyle({
      minHeight: tokens.size.buttonMd,
    });
  });

  it('has no emergency variant: Emergency is an icon button (S0-113b)', () => {
    // @ts-expect-error -- the variants are primary, secondary, tertiary, text, destructive and destructiveText
    const emergency: ButtonVariant = 'emergency';
    expect(emergency).toBe('emergency');
  });
});

describe('AppButton: sizes and the label (07 §5.1, S0-60)', () => {
  it('is at least 48 dp each way at md and 56 dp high at lg, full width', async () => {
    await renderWithI18n(
      <>
        <AppButton label={ACCEPT} onPress={jest.fn()} />
        <AppButton size="lg" label={LABEL} onPress={jest.fn()} testID="publish" />
      </>,
    );
    expectTouchTarget(screen.getByRole('button', { name: ACCEPT }));
    expectTouchTarget(screen.getByRole('button', { name: LABEL }));
    expect(screen.getByRole('button', { name: LABEL })).toHaveStyle({
      minHeight: tokens.size.buttonLg,
    });
    expect(screen.getByTestId('publish-box')).toHaveStyle({ alignSelf: 'stretch' });
  });

  it('never cuts a long label: no numberOfLines, the whole text on screen', async () => {
    await renderWithI18n(<AppButton label={LONG} onPress={jest.fn()} />);
    expect(label(LONG).props.numberOfLines).toBeUndefined();
    expect(label(LONG)).toHaveStyle({ flexShrink: 1 });
    expect(screen.getByRole('button', { name: LONG })).toBeOnTheScreen();
  });

  it('keeps OS font scaling on the label (no maxFontSizeMultiplier, 07 §3.3)', async () => {
    await renderWithI18n(<AppButton label={LABEL} onPress={jest.fn()} />);
    expect(label().props.maxFontSizeMultiplier).toBeUndefined();
    expect(label().props.allowFontScaling).not.toBe(false);
  });

  it('takes the text role of its size on Android: button 16, buttonLarge 18, buttonText 14', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(
      <>
        <AppButton label={ACCEPT} onPress={jest.fn()} />
        <AppButton size="lg" label={LABEL} onPress={jest.fn()} />
        <AppButton variant="text" label={NOT_NOW} onPress={jest.fn()} />
      </>,
    );
    expect(label(ACCEPT)).toHaveStyle({ fontSize: 16, lineHeight: 24 });
    expect(label(LABEL)).toHaveStyle({ fontSize: 18, lineHeight: 24 });
    expect(label(NOT_NOW)).toHaveStyle({ fontSize: 14, lineHeight: 20 });
    jest.restoreAllMocks();
  });

  it('draws an 18 dp icon beside the label, hidden from the screen reader', async () => {
    await renderWithI18n(<AppButton icon="signIn" label={LABEL} onPress={jest.fn()} />);
    expect(screen.getByRole('button', { name: LABEL })).toBeOnTheScreen();
    expect(screen.getByTestId('app-button-icon', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByRole('image')).toBeNull();
  });

  it('shows the label in the pseudo-locale in full', async () => {
    await renderWithI18n(<AppButton label={PSEUDO} onPress={jest.fn()} />, {
      pseudo: true,
    });
    expect(label(PSEUDO).props.numberOfLines).toBeUndefined();
  });
});

describe('AppButton: states (07 §5.1)', () => {
  it('calls onPress once per press', async () => {
    const onPress = jest.fn();
    await renderWithI18n(<AppButton label={LABEL} onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: LABEL }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is disabled in surfaceDisabled and onSurfaceDisabled, and ignores a press', async () => {
    const onPress = jest.fn();
    await renderWithI18n(<AppButton label={LABEL} onPress={onPress} disabled />);
    expect(screen.getByRole('button', { name: LABEL })).toBeDisabled();
    expect(fill()).toHaveStyle({ backgroundColor: sys.surfaceDisabled });
    expect(label()).toHaveStyle({ color: sys.onSurfaceDisabled });
    await fireEvent.press(screen.getByRole('button', { name: LABEL }));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('keeps the label while loading, is busy and disabled, and ignores a press', async () => {
    const onPress = jest.fn();
    await renderWithI18n(<AppButton label={LABEL} onPress={onPress} loading icon="signIn" />);
    const button = screen.getByRole('button', { name: LABEL });
    expect(button).toBeBusy();
    expect(button).toBeDisabled();
    expect(label()).toBeTruthy();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  // WCAG 2.5.3: the name keeps the visible words; a row of members says whose button it is (B39, M63b).
  it('is named by its label, or by the accessibilityLabel a caller gives it that contains the label', async () => {
    await renderWithI18n(
      <AppButton label={UNBLOCK} accessibilityLabel={UNBLOCK_NAMED} onPress={jest.fn()} />,
    );
    expect(screen.getByRole('button', { name: UNBLOCK_NAMED })).toBeOnTheScreen();
    expect(screen.getByText(UNBLOCK)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNBLOCK })).toBeNull();
  });

  it('draws a 16 dp spinner in place of the icon while loading', async () => {
    await renderWithI18n(<AppButton label={LABEL} onPress={jest.fn()} loading icon="signIn" />);
    expect(screen.queryByTestId('app-button-icon', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByTestId('app-button-spinner', { includeHiddenElements: true })).toHaveStyle({
      width: 16,
      height: 16,
    });
  });

  it('shows a 2 dp primary focus ring while focused, and none otherwise', async () => {
    await renderWithI18n(<AppButton label={LABEL} onPress={jest.fn()} />);
    const ring = () => screen.queryByTestId('app-button-focus', { includeHiddenElements: true });
    expect(ring()).toBeNull();
    await fireEvent(screen.getByRole('button', { name: LABEL }), 'focus');
    expect(ring()).toHaveStyle({
      borderWidth: tokens.size.focusRing,
      borderColor: sys.primary,
      borderRadius: tokens.radius.full,
    });
    await fireEvent(screen.getByRole('button', { name: LABEL }), 'blur');
    expect(ring()).toBeNull();
  });

  it('hides the focus ring from the screen reader on the iPhone too (B05b part 5a)', async () => {
    await renderWithI18n(<AppButton label={LABEL} onPress={jest.fn()} />);
    await fireEvent(screen.getByRole('button', { name: LABEL }), 'focus');
    // The three props of state.ts: Android reads importantForAccessibility, iOS accessibilityElementsHidden.
    expect(
      screen.getByTestId('app-button-focus', { includeHiddenElements: true }).props,
    ).toMatchObject(hiddenFromAccessibility);
  });

  it('passes the hint to the screen reader', async () => {
    await renderWithI18n(<AppButton label={LABEL} accessibilityHint={HINT} onPress={jest.fn()} />);
    expect(screen.getByRole('button', { name: LABEL })).toHaveProp('accessibilityHint', HINT);
  });
  it('takes a spoken name in place of its label, the label still drawn (05 M31 A11y; B36)', async () => {
    const spoken = 'Cancel trip: 2 passengers will be notified and fully refunded.';
    await renderWithI18n(
      <AppButton label={LABEL} accessibilityLabel={spoken} onPress={jest.fn()} />,
    );
    expect(screen.getByRole('button', { name: spoken })).toBeOnTheScreen();
    expect(screen.getByText(LABEL)).toBeOnTheScreen();
  });

  it('counts the outlined edge in its 56 dp (issue 1418, system-12)', async () => {
    await renderWithI18n(
      <AppButton size="lg" variant="tertiary" label={LABEL} onPress={jest.fn()} />,
    );
    expect(screen.getByRole('button', { name: LABEL })).toHaveStyle({
      minHeight: tokens.size.buttonLg,
      marginVertical: -1,
    });
  });
});
