// M36 and its Navigate page while the first read runs (05 §4.1 S-LOAD: the placeholder after 300 ms) and after it
// failed (a way out: Back). From the states check of 24 Dec 2026 (audits/states-other-24dec.md rows 5 and 6).
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { NavigateRoute } from '../screens/NavigateRoute';
import { TripDayRoute } from '../screens/TripDayRoute';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('../../../map', () => ({ RouteMap: () => null }));
jest.mock('../../live/live-start', () => ({
  beginLiveSharing: () => Promise.resolve(null),
  endLiveSharing: () => Promise.resolve(),
  liveSharingTripId: () => undefined,
  liveStopReason: () => undefined,
  liveEarlyArrival: () => false,
  clearLiveStop: () => undefined,
  subscribeLiveSharing: () => () => undefined,
}));
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useLocalSearchParams: () => ({ tripId: '7a000000-0000-4000-8000-000000000001' }),
  useRouter: () => ({ push: () => undefined, back: () => void mockBack() }),
  useIsFocused: () => true,
}));
jest.mock('../useTripDayActions', () => ({ useTripDayActions: () => ({ consent: null }) }));
jest.mock('../useTripTopic', () => ({ useTripTopic: () => undefined }));
jest.mock('../useNow', () => ({ useNow: () => new Date('2026-12-24T07:00:00+02:00') }));
let mockQuery: object;
jest.mock('../useTrip', () => ({
  useTrip: () => ({ query: mockQuery, refetch: () => undefined, stale: false }),
}));
jest.mock('../useNavigationStops', () => ({
  useNavigationStops: () => ({ query: mockQuery, refetch: () => undefined }),
}));

const failed = { status: 'error', error: { code: 'network', params: {} }, retrying: false };
beforeEach(() => {
  jest.useFakeTimers();
  mockBack.mockClear();
});
afterEach(() => jest.useRealTimers());

describe.each([
  ['M36 trip day', TripDayRoute],
  ['M37 Navigate', NavigateRoute],
])('%s', (_name, Route) => {
  it('shows a loading placeholder once 300 ms have passed', async () => {
    mockQuery = { status: 'loading' };
    await renderWithI18n(<Route />);
    await act(async () => {
      jest.advanceTimersByTime(2000);
      await Promise.resolve();
    });
    expect(screen.queryByLabelText(/^Loading/)).not.toBeNull();
  });
  it('has a Back on the failed page', async () => {
    mockQuery = failed;
    await renderWithI18n(<Route />);
    const back = screen.getByRole('button', { name: 'Back' });
    await fireEvent.press(back);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
