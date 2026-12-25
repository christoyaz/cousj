import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { UpdateRequiredScreen } from '../../boot/screens/UpdateRequiredScreen';

describe('Emergency on M10 (S0-82)', () => {
  it('is a button at the bottom only when the caller offers it', async () => {
    const off = await renderWithI18n(<UpdateRequiredScreen kind="update" onUpdate={jest.fn()} />);
    expect(screen.queryByRole('button', { name: 'Emergency' })).not.toBeOnTheScreen();
    await off.unmount();
    const onEmergency = jest.fn();
    await renderWithI18n(
      <UpdateRequiredScreen kind="update" onUpdate={jest.fn()} onEmergency={onEmergency} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Emergency' }));
    expect(onEmergency).toHaveBeenCalled();
  });
});
