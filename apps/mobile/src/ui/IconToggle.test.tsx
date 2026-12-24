import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../test/render';
import { IconToggle } from './IconToggle';

const LABEL = 'Friendly';

describe('IconToggle', () => {
  it('is a checkbox with its label, checked when on', async () => {
    const onPress = jest.fn();
    await renderWithI18n(
      <IconToggle icon="tag.friendly" label={LABEL} checked onPress={onPress} />,
    );
    const toggle = screen.getByRole('checkbox', { name: 'Friendly' });
    expect(toggle).toBeChecked();
    await fireEvent.press(toggle);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
