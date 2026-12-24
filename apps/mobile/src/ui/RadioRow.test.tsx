// RadioRow: one answer of a single choice, the whole row one radio named by its label.
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { RadioRow } from './RadioRow';

it('is one radio named by its label, checked or not, at least 48 dp', async () => {
  await renderWithI18n(<RadioRow label="I drive alone" checked onPress={jest.fn()} />);
  const radio = screen.getByRole('radio', { name: 'I drive alone' });
  expect(radio).toBeChecked();
  expectTouchTarget(radio);
});

it('a press chooses it; disabled it does nothing', async () => {
  const onPress = jest.fn();
  const view = await renderWithI18n(<RadioRow label="A" checked={false} onPress={onPress} />);
  await fireEvent.press(screen.getByRole('radio', { name: 'A' }));
  expect(onPress).toHaveBeenCalledTimes(1);
  await view.unmount();
  await renderWithI18n(<RadioRow label="A" checked={false} disabled onPress={onPress} />);
  await fireEvent.press(screen.getByRole('radio', { name: 'A' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});
