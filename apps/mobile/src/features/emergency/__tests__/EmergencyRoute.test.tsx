import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert, Linking, Share } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { EmergencyRoute } from '../screens/EmergencyRoute';

const mockReplace = jest.fn();
let mockParams: { tripId?: string } = {};
jest.mock('expo-router', () => ({
  ...jest.requireActual<Record<string, unknown>>('expo-router'),
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true, replace: mockReplace }),
}));

const mockSettings = jest.fn();
const mockCard = jest.fn();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<Record<string, unknown>>('@cousj/api-client'),
  getEmergencySettings: (...args: unknown[]) => mockSettings(...args) as unknown,
  getTripShareCard: (...args: unknown[]) => mockCard(...args) as unknown,
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

const on = { enabled: true, numbers: [{ number: '112', label: 'Police' }] };
const card = {
  relation: 'driver',
  ref: 'A280',
  direction: 'to_campus',
  campusShortName: 'CST',
  areaLabel: 'Kaslik',
  departureAt: new Date('2026-12-25T05:30:00Z'),
  latestArrivalAt: new Date('2026-12-25T05:55:00Z'),
  passengerNames: [],
};

describe('EmergencyRoute (05 M50)', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockParams = {};
    await AsyncStorage.clear();
    mockSettings.mockResolvedValue(on);
  });
  afterEach(() => jest.restoreAllMocks());

  it('goes to the start while the flag is off', async () => {
    mockSettings.mockResolvedValue({ enabled: false, numbers: null });
    await renderWithI18n(<EmergencyRoute />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(screen.queryByRole('button', { name: /^Call/ })).not.toBeOnTheScreen();
  });

  it('works with no network once the flag was seen, from the saved copy', async () => {
    await AsyncStorage.setItem('emergency', JSON.stringify(on));
    mockSettings.mockRejectedValue(new Error('network'));
    await renderWithI18n(<EmergencyRoute />);
    expect(await screen.findByRole('button', { name: 'Call Police, 112' })).toBeOnTheScreen();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('opens the dialler, and says the number when the phone cannot', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no dialler'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderWithI18n(<EmergencyRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Call Police, 112' }));
    expect(open).toHaveBeenCalledWith('tel:112');
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Call 112 from your phone.'));
  });

  it('shares the trip through the share sheet', async () => {
    mockParams = { tripId: 't1' };
    mockCard.mockResolvedValue({ data: card, error: null });
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    await renderWithI18n(<EmergencyRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Share trip details' }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(mockCard).toHaveBeenCalledWith(expect.anything(), 't1', expect.anything());
    expect(JSON.stringify(share.mock.calls[0]?.[0])).toContain('A280');
  });

  it('says so when the card cannot be read', async () => {
    mockParams = { tripId: 't1' };
    mockCard.mockResolvedValue({ data: null, error: { code: 'unknown' } });
    await renderWithI18n(<EmergencyRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Share trip details' }));
    expect(
      await screen.findByText("We couldn't get the trip details. You can still call."),
    ).toBeOnTheScreen();
    await act(async () => {});
  });

  it('has a way back while it is still reading', async () => {
    mockSettings.mockReturnValue(new Promise(() => undefined));
    await renderWithI18n(<EmergencyRoute />);
    expect(screen.getByRole('button', { name: 'Back' })).toBeOnTheScreen();
  });

  it('opens no share sheet after the screen was left', async () => {
    mockParams = { tripId: 't1' };
    let answer: (value: unknown) => void = () => undefined;
    mockCard.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    const view = await renderWithI18n(<EmergencyRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Share trip details' }));
    await view.unmount();
    await act(() => {
      answer({ data: card, error: null });
      return Promise.resolve();
    });
    expect(share).not.toHaveBeenCalled();
  });
});
