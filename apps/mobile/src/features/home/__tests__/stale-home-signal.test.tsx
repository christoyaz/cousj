// Home stays open while the server moves on. 05 §8: a
// notification.created refetches the keys mapped from its type, and §7.2 reads ['home'] again; today only the bell does.
// Fictitious personas only.
import { act, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { signalNotification } from '../../../lib/notification-signal';
import { renderWithI18n } from '../../../test/render';
import { HomeScreen } from '../screens/HomeScreen';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useIsFocused: () => true,
  useFocusEffect: (effect: () => void | (() => void)) => {
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      const cleanup = effect();
      if (typeof cleanup !== 'function') return undefined;
      mockCleanups.add(cleanup);
      mockBlur = () => {
        for (const each of [...mockCleanups]) each();
      };
      return () => {
        mockCleanups.delete(cleanup);
        cleanup();
      };
    }, [effect]);
  },
}));
// The live pickup time of the next ride has its own test (useNextPickupAt.test.tsx).
jest.mock('../useNextPickupAt', () => ({ useNextPickupAt: () => undefined }));
jest.mock('../../profile', () => ({
  useMyProfile: () => ({ state: { kind: 'loading' }, retry: jest.fn() }),
  useFaculties: () => ({ query: { status: 'loading' }, retry: jest.fn() }),
}));
// The boot gate (about-you-required.test.ts, AboutYouRoute.test.tsx): the member is in the app.
jest.mock('../../boot', () => ({
  useBoot: () => ({ state: { kind: 'active', offline: false }, retry: jest.fn() }),
}));
jest.mock('../../campuses', () => ({ useCampusPoints: () => ({ status: 'loading' }) }));
jest.mock('../home-focus', () => ({
  useHomeFocus: () => ({ status: 'ready', focus: null, position: false }),
}));
jest.mock('../../../map', () => ({ CampusesMap: () => null }));

// The focus effects' cleanups, all of which expo-router runs when another tab comes on top.
const mockCleanups = new Set<() => void>();
let mockBlur: (() => void) | null = null;
const mockCalls: string[] = [];
let mockHome: unknown;
let mockUnread = 0;
jest.mock('../../../lib/supabase', () => {
  const client = {
    rpc: (name: string) => ({
      abortSignal: () => {
        mockCalls.push(name);
        const data =
          name === 'get_home' ? mockHome : { notifications: mockUnread, conversations: 0 };
        if (data instanceof Error)
          return Promise.resolve({ data: null, error: { message: data.message }, status: 500 });
        return Promise.resolve({ data, error: null, status: 200 });
      },
    }),
  };
  return { getSupabase: () => client };
});

const MIN = 60_000;
const at = (ms: number) => new Date(Date.now() + ms).toISOString();
const ride = (startedAt: string | null) => ({
  side: 'riding',
  trip_id: '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e',
  booking_id: '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c',
  departs_at: at(5 * MIN),
  latest_arrival_at: at(45 * MIN),
  direction: 'to_campus',
  campus: { id: '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e', code: 'CST', short_name: 'CST Mar Roukoz' },
  trip_status: startedAt === null ? 'boarding' : 'in_progress',
  driver_started_at: startedAt,
  status: 'confirmed',
  passengers: null,
  seats_left: null,
  changed: false,
  driver: {
    id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
    first_name: 'Karim',
    last_name: 'Haddad',
    verified: true,
  },
  pickup_eta_at: at(10 * MIN),
  promised_pickup_at: at(12 * MIN),
});
const home = (next: unknown, requests = 0) => ({
  first_name: 'Maya',
  next_occurrence: next,
  attention: { requests_to_answer: requests, invites: 0, trip_changes: 0 },
});
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 20))));

beforeEach(() => {
  mockCalls.length = 0;
  mockUnread = 0;
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
});
afterEach(() => jest.restoreAllMocks());

it('DS-07: Maya keeps Home open; Karim taps Start trip (trip.started): the card says the ride is on its way', async () => {
  mockHome = home(ride(null));
  await renderWithI18n(<HomeScreen />);
  expect(await screen.findByText("Ride hasn't started yet")).toBeOnTheScreen();
  mockHome = home(ride(at(0)));
  mockUnread = 1;
  await act(() => signalNotification());
  await settle();
  // Control: the signal was heard, the bell counts it.
  expect(screen.getByRole('button', { name: 'Notifications, 1 unread' })).toBeOnTheScreen();
  expect(screen.queryByText("Ride hasn't started yet")).toBeNull();
});

it('DS-04: Maya keeps Home open; Karim accepts (request.accepted): the next ride shows', async () => {
  mockHome = home(null);
  await renderWithI18n(<HomeScreen />);
  await settle();
  mockHome = home(ride(null));
  await act(() => signalNotification());
  await settle();
  expect(screen.getAllByText(/Karim Haddad/).length).toBeGreaterThan(0);
});

it('DS-03: Karim keeps Home open; Maya asks for a seat (request.created): "1 request to answer" shows', async () => {
  mockHome = home(null);
  await renderWithI18n(<HomeScreen />);
  await settle();
  mockHome = home(null, 1);
  await act(() => signalNotification());
  await settle();
  expect(screen.getByRole('button', { name: /1 request to answer/ })).toBeOnTheScreen();
});

it('a failed read after a signal leaves the card Home already shows (S-ERR: with data loaded, the data stays)', async () => {
  mockHome = home(ride(null));
  await renderWithI18n(<HomeScreen />);
  expect(await screen.findByText("Ride hasn't started yet")).toBeOnTheScreen();
  mockHome = new Error('offline');
  await act(() => signalNotification());
  await settle();
  expect(screen.getByText("Ride hasn't started yet")).toBeOnTheScreen();
});

it('a signal raised before Home opened reads nothing more (one read on opening)', async () => {
  signalNotification();
  mockHome = home(null);
  await renderWithI18n(<HomeScreen />);
  await settle();
  expect(mockCalls.filter((name) => name === 'get_home')).toHaveLength(1);
});

it('a signal while another tab is on top reads nothing; focus again reads once', async () => {
  mockHome = home(null);
  await renderWithI18n(<HomeScreen />);
  await settle();
  const before = mockCalls.filter((name) => name === 'get_home').length;
  await act(() => void mockBlur?.());
  await act(() => signalNotification());
  await settle();
  expect(mockCalls.filter((name) => name === 'get_home')).toHaveLength(before);
});
