import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { DEFAULT_NUMBERS } from '../numbers';
import { EmergencyScreen } from '../screens/EmergencyScreen';

const props = () => ({
  numbers: DEFAULT_NUMBERS,
  share: null,
  shareFailed: false,
  onCall: jest.fn(),
  onBack: jest.fn(),
});

describe('EmergencyScreen (05 M50)', () => {
  it('shows 112, 140 and 125 as buttons named with their numbers, and the footer', async () => {
    const p = props();
    await renderWithI18n(<EmergencyScreen {...p} />);
    for (const name of ['Call Police, 112', 'Call Red Cross, 140', 'Call Civil Defence, 125']) {
      expect(screen.getByRole('button', { name })).toBeOnTheScreen();
    }
    expect(
      screen.getByText('CoUSJ does not monitor trips. In danger, call 112.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/SOS/)).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Call Red Cross, 140' }));
    expect(p.onCall).toHaveBeenCalledWith('140');
  });

  it('offers Share trip details only for a trip, and says when it could not be read', async () => {
    const first = await renderWithI18n(<EmergencyScreen {...props()} />);
    expect(screen.queryByRole('button', { name: 'Share trip details' })).not.toBeOnTheScreen();
    const onPress = jest.fn();
    await first.unmount();
    await renderWithI18n(
      <EmergencyScreen {...props()} share={{ onPress, busy: false }} shareFailed />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Share trip details' }));
    expect(onPress).toHaveBeenCalled();
    expect(
      screen.getByText("We couldn't get the trip details. You can still call."),
    ).toBeOnTheScreen();
  });
});
