import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { EmergencyButton } from '../components/EmergencyButton';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual<Record<string, unknown>>('expo-router'),
  useRouter: () => ({ push: mockPush }),
}));
const mockSettings = jest.fn();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<Record<string, unknown>>('@cousj/api-client'),
  getEmergencySettings: () => mockSettings() as unknown,
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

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

  it('opens the screen for the trip', async () => {
    mockSettings.mockResolvedValue({ enabled: true, numbers: null });
    await renderWithI18n(<EmergencyButton tripId="t1" />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Emergency' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/emergency', params: { tripId: 't1' } });
  });
});
