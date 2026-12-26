// M37 in an e2e build (05 §19.2 day-02; B38): the Navigate hand-off opens nothing there and records the link it
// would have opened, so the phone flow reads it from the ribbon's line. Everything else is as in the other
// builds: the app is saved once the link was "taken", and the route goes back to the trip.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking, Platform } from 'react-native';
import { lastOpenedUrl, resetOpenedUrl } from '../../../lib/open-link';
import { renderWithI18n } from '../../../test/render';
import { NAV_APP_KEY } from '../nav-preference';
import { NavigateRoute } from '../screens/NavigateRoute';

const mockBack = jest.fn();
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', e2eBuild: true } } },
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: () => ({
      abortSignal: () =>
        Promise.resolve({
          data: {
            trip_id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
            direction: 'to_campus',
            stops: [
              { seq: 1, kind: 'pickup', label: 'Maya Khoury, Jounieh', lat: 33.98, lng: 35.62 },
              { seq: null, kind: 'campus', label: 'CST Mar Roukoz', lat: 33.86554, lng: 35.56346 },
            ],
          },
          error: null,
          status: 200,
        }),
    }),
  }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: jest.fn(), back: mockBack, canGoBack: () => true }),
  useLocalSearchParams: () => ({ tripId: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f' }),
}));

let openURL: jest.SpiedFunction<typeof Linking.openURL>;

beforeEach(async () => {
  mockBack.mockClear();
  resetOpenedUrl();
  await AsyncStorage.clear();
  openURL = jest.spyOn(Linking, 'openURL');
  openURL.mockReset();
  openURL.mockResolvedValue(true);
  jest.replaceProperty(Platform, 'OS', 'android');
});
afterEach(() => jest.restoreAllMocks());

describe('NavigateRoute in an e2e build', () => {
  it('records the Google Maps link with every stop and opens nothing', async () => {
    await renderWithI18n(<NavigateRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Google Maps, All 2 stops' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(openURL).not.toHaveBeenCalled();
    const url = new URL(String(lastOpenedUrl()));
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/dir/');
    expect(url.searchParams.get('destination')).toBe('33.86554,35.56346');
    expect(url.searchParams.get('waypoints')).toBe('33.98000,35.62000');
    expect(await AsyncStorage.getItem(NAV_APP_KEY)).toBe('google_maps');
  });

  it('records the Waze link at the next stop, with no stop label in it', async () => {
    await renderWithI18n(<NavigateRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Waze, Next stop only' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(lastOpenedUrl()).toBe(
      'https://waze.com/ul?ll=33.98000%2C35.62000&navigate=yes&utm_source=cousj',
    );
    expect(decodeURIComponent(String(lastOpenedUrl()))).not.toMatch(/Maya|Khoury|Jounieh/);
  });
});
