import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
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
    // The page is white, so each call card keeps an outline.
    for (const card of screen.getAllByTestId('card-container')) {
      expect(card).toHaveStyle({ borderColor: tokens.color.sys.outlineVariant });
    }
    expect(
      screen.getByText('CoUSJ does not monitor trips. In danger, call 112.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/SOS/)).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Call Red Cross, 140' }));
    expect(p.onCall).toHaveBeenCalledWith('140');
  });

  it("names the three known numbers by the app's own words, and another by the server's", async () => {
    const numbers = [
      { number: '112', label: 'ISF' },
      { number: '175', label: 'Fire brigade' },
    ];
    await renderWithI18n(<EmergencyScreen {...props()} numbers={numbers} />);
    expect(screen.getByRole('button', { name: 'Call Police, 112' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Call Fire brigade, 175' })).toBeOnTheScreen();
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

  it('gives the call rows and Share a 48 dp touch target', async () => {
    await renderWithI18n(
      <EmergencyScreen {...props()} share={{ onPress: jest.fn(), busy: false }} />,
    );
    for (const name of ['Call Police, 112', 'Call Red Cross, 140', 'Call Civil Defence, 125']) {
      expectTouchTarget(screen.getByRole('button', { name }));
    }
    expectTouchTarget(screen.getByRole('button', { name: 'Share trip details' }));
  });
});
