import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../test/render';
import { StarPicker } from './StarPicker';

const LABEL = 'Stars';

describe('StarPicker', () => {
  it('is five radios; the chosen one is checked and a press picks', async () => {
    const onChange = jest.fn();
    await renderWithI18n(
      <StarPicker value={3} onChange={onChange} label={LABEL} starLabel={(n) => `${n} stars`} />,
    );
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    expect(screen.getByRole('radio', { name: '3 stars' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '4 stars' })).not.toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: '5 stars' }));
    expect(onChange).toHaveBeenCalledWith(5);
  });
});
