// AppIconButton (07 §5.1, §4): Paper's IconButton, a 24 dp glyph in a 48 dp container, with an accessible
// name the type requires. Queried by role and name; 48 dp checked on the styles.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../test/render';
import { glyphOf } from '../test/glyph';
import { expectTouchTarget } from '../test/touch-target';
import { Platform } from 'react-native';
import { AppIconButton } from './AppIconButton';

const NAME = 'Swap the direction: from CST Mar Roukoz';
const { sys } = tokens.color;
const button = () => screen.getByRole('button', { name: NAME });

describe('AppIconButton (07 §5.1)', () => {
  it('is a button named by its label, 48 × 48 dp', async () => {
    await renderWithI18n(
      <AppIconButton icon="route.swap" accessibilityLabel={NAME} onPress={jest.fn()} />,
    );
    expectTouchTarget(button());
    expect(button()).toHaveStyle({ width: tokens.size.touchMin, height: tokens.size.touchMin });
  });

  it.each([
    ['android', sys.primary],
    ['ios', sys.onSurface],
  ] as const)('draws the back arrow by the platform: %s (07 §5.12)', async (os, colour) => {
    const back = await glyphOf('back');
    jest.replaceProperty(Platform, 'OS', os);
    await renderWithI18n(
      <AppIconButton icon="back" accessibilityLabel={NAME} onPress={jest.fn()} />,
    );
    expect(screen.getByText(back, { includeHiddenElements: true })).toHaveStyle({
      color: colour,
    });
    jest.restoreAllMocks();
  });

  it('floats over a map with a shadow and no edge (issue 1418, system-7)', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(
      <AppIconButton icon="back" accessibilityLabel={NAME} onPress={jest.fn()} floating />,
    );
    expect(screen.getByTestId('app-icon-button-float')).toBeOnTheScreen();
    // Android draws by elevation: unless the button keeps its own view, the circle covers a badge beside it.
    expect(screen.getByTestId('app-icon-button-box').props.collapsable).toBe(false);
    expect(screen.getByTestId('app-icon-button-container')).toHaveStyle({
      borderWidth: 0,
      backgroundColor: sys.surface,
    });
    expectTouchTarget(button());
    jest.restoreAllMocks();
  });

  it('cannot be written without an accessible name', async () => {
    await renderWithI18n(
      // @ts-expect-error -- accessibilityLabel is required (07 §5.1)
      <AppIconButton icon="route.swap" onPress={jest.fn()} />,
    );
    expect(screen.getByRole('button')).toBeOnTheScreen();
  });

  it('calls onPress once per press, and not while disabled', async () => {
    const onPress = jest.fn();
    await renderWithI18n(
      <AppIconButton icon="route.swap" accessibilityLabel={NAME} onPress={onPress} />,
    );
    await fireEvent.press(button());
    expect(onPress).toHaveBeenCalledTimes(1);
    await renderWithI18n(
      <AppIconButton icon="route.swap" accessibilityLabel={NAME} onPress={onPress} disabled />,
    );
    expect(button()).toBeDisabled();
    await fireEvent.press(button());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('draws the outlined form white with a 1 dp outlineVariant edge (the route card swap, S0-68)', async () => {
    await renderWithI18n(
      <AppIconButton icon="route.swap" accessibilityLabel={NAME} onPress={jest.fn()} outlined />,
    );
    expect(screen.getByTestId('app-icon-button-container')).toHaveStyle({
      backgroundColor: sys.surface,
      borderWidth: 1,
      borderColor: sys.outlineVariant,
      borderRadius: tokens.radius.full,
    });
  });

  it('draws the filled form navy with a white glyph, greyed while disabled (the chat send, S0-120)', async () => {
    await renderWithI18n(
      <AppIconButton icon="send" accessibilityLabel={NAME} onPress={jest.fn()} filled />,
    );
    expect(screen.getByTestId('app-icon-button-container')).toHaveStyle({
      backgroundColor: sys.primary,
      borderRadius: tokens.radius.full,
    });
    expect(screen.getByText(/./u, { includeHiddenElements: true })).toHaveStyle({
      color: sys.onPrimary,
    });
    await renderWithI18n(
      <AppIconButton icon="send" accessibilityLabel={NAME} onPress={jest.fn()} filled disabled />,
    );
    expect(screen.getByTestId('app-icon-button-container')).toHaveStyle({
      backgroundColor: sys.surfaceDisabled,
    });
  });

  it('keeps a long name in full for the screen reader', async () => {
    const long = `${NAME}, and the time field follows the new direction`;
    await renderWithI18n(
      <AppIconButton icon="route.swap" accessibilityLabel={long} onPress={jest.fn()} />,
    );
    expect(screen.getByRole('button', { name: long })).toBeOnTheScreen();
  });

  it('shows a 2 dp primary focus ring while focused, hidden from readers (§5.1 States)', async () => {
    await renderWithI18n(
      <AppIconButton icon="route.swap" accessibilityLabel={NAME} onPress={jest.fn()} />,
    );
    const ring = () =>
      screen.queryByTestId('app-icon-button-focus', { includeHiddenElements: true });
    expect(ring()).not.toBeOnTheScreen();
    await fireEvent(button(), 'focus');
    expect(ring()).toHaveStyle({ borderWidth: tokens.size.focusRing, borderColor: sys.primary });
    expect(screen.queryByTestId('app-icon-button-focus')).not.toBeOnTheScreen();
    await fireEvent(button(), 'blur');
    expect(ring()).not.toBeOnTheScreen();
  });
});
