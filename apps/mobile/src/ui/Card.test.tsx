// Card (05 §4.6, 07 §5.5, §11.3): Paper's Card, white at radius 16 with a padding of 16; with onPress the
// whole card is one button whose name holds the visible text (WCAG 2.5.3). Queried by role and name; the
// 48 dp target checked on the styles.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { renderWithI18n, visibleTexts } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { AppText } from './AppText';
import { Card } from './Card';

const TITLE = 'To CST Mar Roukoz';
const LINE = 'Leaves 17:30';
const NAME = `${TITLE}, ${LINE}`;
const HINT = 'Opens the trip';
const { sys } = tokens.color;

const body = (
  <>
    <AppText role="cardTitle">{TITLE}</AppText>
    <AppText role="secondary">{LINE}</AppText>
  </>
);

describe('Card (05 §4.6)', () => {
  it('is one button whose name holds every visible text, at least 48 dp', async () => {
    const onPress = jest.fn();
    await renderWithI18n(
      <Card accessibilityLabel={NAME} onPress={onPress}>
        {body}
      </Card>,
    );
    const button = screen.getByRole('button', { name: NAME });
    expect(screen.getAllByRole('button')).toHaveLength(1);
    for (const text of visibleTexts()) expect(NAME).toContain(text);
    expectTouchTarget(button);
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('outlined: a 1 dp outlineVariant border, white, at radius 16', async () => {
    await renderWithI18n(
      <Card outlined accessibilityLabel={NAME} onPress={jest.fn()}>
        {body}
      </Card>,
    );
    expect(screen.getByTestId('card-container')).toHaveStyle({
      backgroundColor: sys.surface,
      borderColor: sys.outlineVariant,
      borderRadius: tokens.radius.md,
    });
  });

  it('is white (not the tonal level 1) at radius 16, its content padded 16', async () => {
    await renderWithI18n(
      <Card accessibilityLabel={NAME} onPress={jest.fn()}>
        {body}
      </Card>,
    );
    expect(screen.getByTestId('card-container')).toHaveStyle({
      backgroundColor: sys.surface,
      borderRadius: tokens.radius.md,
    });
    expect(screen.getByRole('button', { name: NAME })).toHaveStyle({
      borderRadius: tokens.radius.md,
    });
    expect(screen.getByTestId('card-content')).toHaveStyle({ padding: tokens.space['4'] });
  });

  it('casts no shadow (issue 1418, system-4)', async () => {
    await renderWithI18n(<Card>{body}</Card>);
    const style = StyleSheet.flatten(
      screen.getByTestId('card-container').props.style as StyleProp<ViewStyle>,
    );
    expect(style.shadowOpacity ?? 0).toBe(0);
    expect(style.elevation ?? 0).toBe(0);
  });

  it('carries a hint when given', async () => {
    await renderWithI18n(
      <Card accessibilityLabel={NAME} accessibilityHint={HINT} onPress={jest.fn()}>
        {body}
      </Card>,
    );
    expect(screen.getByRole('button', { name: NAME }).props.accessibilityHint).toBe(HINT);
  });

  it('disabled: says so, ignores a press and draws its content at 38 %', async () => {
    const onPress = jest.fn();
    await renderWithI18n(
      <Card accessibilityLabel={NAME} onPress={onPress} disabled>
        {body}
      </Card>,
    );
    const button = screen.getByRole('button', { name: NAME });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByTestId('card-content')).toHaveStyle({ opacity: 0.38 });
  });

  it('without onPress is no button, and its texts are read one by one', async () => {
    await renderWithI18n(<Card>{body}</Card>);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(TITLE)).toBeOnTheScreen();
    expect(screen.getByTestId('card-content')).toHaveStyle({ padding: tokens.space['4'] });
  });

  it('cannot be pressable without a name', async () => {
    await renderWithI18n(
      // @ts-expect-error -- a pressable card needs its accessible name (05 §4.6)
      <Card onPress={jest.fn()}>{body}</Card>,
    );
    expect(screen.getByRole('button')).toBeOnTheScreen();
  });
});
