import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet, type ViewStyle } from 'react-native';
import { renderWithI18n } from '../test/render';
import { StarPicker, type StarPickerProps } from './StarPicker';

const LABEL = 'Stars';
const mockDrawn: string[] = [];
jest.mock('./AppIcon', () => ({
  AppIcon: ({ name, color }: { name: string; color: string }) => {
    mockDrawn.push(`${name}:${color}`);
    return null;
  },
}));

const render = (props: Partial<StarPickerProps> = {}) =>
  renderWithI18n(
    <StarPicker
      value={3}
      onChange={jest.fn()}
      label={LABEL}
      starLabel={(n) => `${n} stars`}
      {...props}
    />,
  );

beforeEach(() => {
  mockDrawn.length = 0;
});

describe('StarPicker', () => {
  it('is five radios; the chosen one is checked and a press picks', async () => {
    const onChange = jest.fn();
    await render({ onChange });
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    expect(screen.getByRole('radio', { name: '3 stars' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '4 stars' })).not.toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: '5 stars' }));
    expect(onChange).toHaveBeenCalledWith(5);
  });

  it('fills the stars up to the chosen one and outlines the rest', async () => {
    await render();
    const filled = 'rating.on:primary';
    const empty = 'rating.off:outline';
    expect(mockDrawn.slice(-5)).toEqual([filled, filled, filled, empty, empty]);
  });

  it('checks none before a choice', async () => {
    await render({ value: 0 });
    for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
  });

  it('gives each star a 48 dp target', async () => {
    await render();
    for (const radio of screen.getAllByRole('radio')) {
      const style = StyleSheet.flatten(radio.props['style'] as ViewStyle);
      expect(style.width).toBeGreaterThanOrEqual(tokens.size.touchMin);
      expect(style.height).toBeGreaterThanOrEqual(tokens.size.touchMin);
    }
    expect(tokens.size.touchMin).toBeGreaterThanOrEqual(48);
  });

  it('takes no press while disabled', async () => {
    const onChange = jest.fn();
    await render({ onChange, disabled: true });
    const star = screen.getByRole('radio', { name: '5 stars' });
    expect(star).toBeDisabled();
    await fireEvent.press(star);
    expect(onChange).not.toHaveBeenCalled();
  });
});
