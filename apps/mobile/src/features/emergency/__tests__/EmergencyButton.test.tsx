import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { EmergencyButton } from '../components/EmergencyButton';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual<Record<string, unknown>>('expo-router'),
  useRouter: () => ({ push: mockPush }),
}));
const mockSettings = jest.fn();
const mockCard = jest.fn().mockResolvedValue({ data: null, error: { code: 'network' } });
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<Record<string, unknown>>('@cousj/api-client'),
  getEmergencySettings: () => mockSettings() as unknown,
  getTripShareCard: (...args: unknown[]) => mockCard(...args) as unknown,
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({ auth: { onAuthStateChange: jest.fn() } }),
}));

describe('EmergencyButton (05 M26, M36)', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
  });

  it('is absent while the flag is off', async () => {
    mockSettings.mockResolvedValue({ enabled: false, numbers: null });
    await renderWithI18n(<EmergencyButton tripId="t1" />);
    await waitFor(() => expect(mockSettings).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Emergency' })).not.toBeOnTheScreen();
  });

  // A trip page is open while there is network; the screen may be opened when there is none (05 §3.2).
  it('reads the share card ahead, for the trip it offers', async () => {
    mockSettings.mockResolvedValue({ enabled: true, numbers: null });
    await renderWithI18n(<EmergencyButton tripId="t1" />);
    await waitFor(() =>
      expect(mockCard).toHaveBeenCalledWith(expect.anything(), 't1', expect.anything()),
    );
  });

  it.each([
    ['the flag is off', false, 'trip' as const],
    ['the page offers the calls only', true, 'plain' as const],
  ])('reads no card while %s', async (_, enabled, entry) => {
    mockSettings.mockResolvedValue({ enabled, numbers: null });
    await renderWithI18n(<EmergencyButton tripId="t1" entry={entry} />);
    await waitFor(() => expect(mockSettings).toHaveBeenCalled());
    await act(async () => {});
    expect(mockCard).not.toHaveBeenCalled();
  });

  it('opens the screen for the trip', async () => {
    mockSettings.mockResolvedValue({ enabled: true, numbers: null });
    await renderWithI18n(<EmergencyButton tripId="t1" />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Emergency' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/emergency', params: { tripId: 't1' } });
  });
});
