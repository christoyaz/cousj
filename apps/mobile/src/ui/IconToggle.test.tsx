import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet, type ViewStyle } from 'react-native';
import { renderWithI18n } from '../test/render';
import { IconToggle, type IconToggleProps } from './IconToggle';

const LABEL = 'Friendly';
const render = (props: Partial<IconToggleProps> = {}) =>
  renderWithI18n(
    <IconToggle icon="tag.friendly" label={LABEL} checked onPress={jest.fn()} {...props} />,
  );
const toggle = () => screen.getByRole('checkbox', { name: LABEL });

describe('IconToggle', () => {
  it('is a checkbox with its label, checked when on', async () => {
    const onPress = jest.fn();
    await render({ onPress });
    expect(toggle()).toBeChecked();
    await fireEvent.press(toggle());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is unchecked when off', async () => {
    await render({ checked: false });
    expect(toggle()).not.toBeChecked();
  });

  it('is at least 48 dp wide', async () => {
    await render();
    const style = StyleSheet.flatten(toggle().props['style'] as ViewStyle);
    expect(style.minWidth).toBeGreaterThanOrEqual(tokens.size.touchMin);
  });

  it('takes no press while disabled', async () => {
    const onPress = jest.fn();
    await render({ onPress, disabled: true });
    expect(toggle()).toBeDisabled();
    await fireEvent.press(toggle());
    expect(onPress).not.toHaveBeenCalled();
  });
});
