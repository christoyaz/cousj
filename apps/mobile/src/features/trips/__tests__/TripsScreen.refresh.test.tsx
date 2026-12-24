// M12 keeps what it shows (05 M12 States, §4.1 S-ERR and S-EMPTY, §7.2; S0-59, S0-70, S0-71): a failed refresh
// keeps the loaded rows under "Couldn't refresh.", the list is read again when the app returns to the foreground
// with the tab focused; offline, S-OFF's strip stands alone and the list is read again on reconnect (§4.1); an
// empty Upcoming keeps its line and actions under the chips. The Supabase client is a
// fake that answers as postgrest-js does; queried by role and name.
import {
  act,
  cleanup,
  fireEvent,
  renderRouter,
  screen,
  waitFor,
} from 'expo-router/testing-library';
import { router } from 'expo-router';
import { AppState, View, type AppStateStatus } from 'react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { TestRootLayout } from '../../../test/TestRootLayout';
import { TabStack } from '../../shell';
import { TripsScreen } from '../screens/TripsScreen';

type Answer = { data: unknown; error: unknown; status: number };
type Args = { p_from: string; p_to: string; p_role: string };
const mockCalls: Args[] = [];
let mockRespond: (args: Args) => Promise<Answer>;
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Args) => ({
      abortSignal: () => {
        // The bell's own read, beside the list's.
        if (name === 'get_unread_counts') {
          return Promise.resolve({ data: { notifications: 0 }, error: null, status: 200 });
        }
        mockCalls.push(args);
        return mockRespond(args);
      },
    }),
  }),
}));

const NOW = new Date('2026-12-15T10:00:00Z');
const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const drive = {
  side: 'driving',
  trip_id: TRIP,
  booking_id: null,
  departs_at: '2026-12-16T15:30:00+00:00',
  latest_arrival_at: null,
  direction: 'from_campus',
  campus: {
    id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a',
    code: 'CST',
    short_name: 'CST Mar Roukoz',
  },
  status: 'scheduled',
  trip_status: 'scheduled',
  passengers: 2,
  seats_left: 1,
  seats_total: 3,
  pending_requests: 0,
  weekly: false,
  changed: false,
  driver: null,
  pickup_eta_at: null,
  promised_pickup_at: null,
};
const pastDrive = {
  ...drive,
  departs_at: '2026-12-14T15:30:00+00:00',
  status: 'completed',
  trip_status: 'completed',
};
const ok = (data: unknown): Promise<Answer> => Promise.resolve({ data, error: null, status: 200 });
const fail = (): Promise<Answer> =>
  Promise.resolve({
    data: null,
    error: { code: 'PGRST301', message: 'x', details: null, hint: null },
    status: 500,
  });
/** The rows inside the asked range and side, as the server filters. */
const server = (rows: (typeof drive | typeof pastDrive)[]) => (args: Args) =>
  ok(
    rows.filter(
      (r) =>
        Date.parse(r.departs_at) >= Date.parse(args.p_from) &&
        Date.parse(r.departs_at) < Date.parse(args.p_to) &&
        (args.p_role === 'all' || args.p_role === r.side),
    ),
  );

let appStateListeners: ((state: AppStateStatus) => void)[] = [];
beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  mockCalls.length = 0;
  appStateListeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((type, listener) => {
    if (type === 'change') appStateListeners.push(listener);
    return {
      remove: () => {
        appStateListeners = appStateListeners.filter((other) => other !== listener);
      },
    };
  });
});
afterEach(async () => {
  await cleanup();
  resetConnection();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

/** Lets every pending answer settle. */
async function flush() {
  for (let i = 0; i < 50; i += 1) await Promise.resolve();
}

async function renderTrips() {
  const rendered = renderRouter(
    {
      _layout: TestRootLayout,
      'trips/_layout': TabStack,
      'trips/index': TripsScreen,
      'find/index': () => <View testID="find-stub" />,
      'publish/index': () => <View testID="publish-stub" />,
      help: () => <View testID="help-stub" />,
      'trip/[tripId]/index': () => <View testID="trip-stub" />,
    },
    { initialUrl: '/trips' },
  );
  await Promise.resolve(rendered);
}
const ROW = { name: /From CST Mar Roukoz/ };
const foreground = () =>
  act(async () => {
    for (const listener of appStateListeners) listener('active');
    await flush();
  });

it('S-ERR: a failed refresh keeps the trips already loaded', async () => {
  mockRespond = server([drive]);
  await renderTrips();
  await fireEvent.press(await screen.findByRole('button', ROW));
  expect(screen.getByTestId('trip-stub')).toBeOnTheScreen();
  mockRespond = fail;
  const before = mockCalls.length;
  await act(async () => {
    router.back();
    await flush();
  });
  await waitFor(() => expect(mockCalls.length).toBeGreaterThan(before));
  await act(async () => {
    await flush();
  });
  expect(screen.getByRole('button', ROW)).toBeOnTheScreen();
  expect(screen.getByText("Couldn't refresh.")).toBeOnTheScreen();

  // The strip is the retry: a good answer takes it away.
  mockRespond = server([drive]);
  await fireEvent.press(screen.getByRole('button', { name: /Couldn't refresh/ }));
  await waitFor(() => expect(screen.queryByText("Couldn't refresh.")).toBeNull());
  expect(screen.getByRole('button', ROW)).toBeOnTheScreen();
});

it('§7.2: the list is read again when the app returns to the foreground', async () => {
  mockRespond = server([drive]);
  await renderTrips();
  await screen.findByRole('button', ROW);
  const before = mockCalls.length;
  mockRespond = server([{ ...drive, status: 'cancelled', trip_status: 'cancelled' }]);
  jest.setSystemTime(NOW.getTime() + 3_600_000);
  await foreground();
  expect(mockCalls.length).toBeGreaterThan(before);
  expect(await screen.findByRole('button', { name: /Cancelled/ })).toBeOnTheScreen();
});

it('a list left open overnight says Today, not Tomorrow, on return', async () => {
  mockRespond = server([drive]);
  await renderTrips();
  await screen.findByRole('button', ROW);
  expect(screen.getByText('Tomorrow')).toBeOnTheScreen();
  jest.setSystemTime(new Date('2026-12-16T05:00:00Z'));
  await foreground();
  expect(screen.getByText('Today')).toBeOnTheScreen();
});

it('S-EMPTY: a chip with no trip shows a line, not a blank page', async () => {
  mockRespond = server([drive]);
  await renderTrips();
  await screen.findByRole('button', ROW);
  await fireEvent.press(screen.getByRole('radio', { name: 'Riding' }));
  await waitFor(() => expect(mockCalls.some((c) => c.p_role === 'riding')).toBe(true));
  await waitFor(() => expect(screen.queryByTestId('trips.skeleton')).toBeNull());
  await act(async () => {
    await flush();
  });
  expect(screen.queryByRole('button', ROW)).toBeNull();
  expect(screen.getByText('No trips in the next 7 days.')).toBeOnTheScreen();
  expect(screen.getByRole('radio', { name: 'Riding' })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Offer a ride' })).toBeOnTheScreen();
});

it('S-EMPTY Upcoming: with only past trips, the Upcoming line and its actions still show', async () => {
  mockRespond = server([pastDrive]);
  await renderTrips();
  await screen.findByRole('button', ROW);
  expect(screen.getByText('No trips in the next 7 days.')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Find a ride' }));
  expect(screen.getByTestId('find-stub')).toBeOnTheScreen();
});

const noNetwork = (): Promise<Answer> =>
  Promise.resolve({
    data: null,
    error: { message: 'TypeError: Network request failed' },
    status: 0,
  });

async function refreshOffline() {
  mockRespond = server([drive]);
  await renderTrips();
  await screen.findByRole('button', ROW);
  mockRespond = noNetwork;
  await act(async () => {
    setConnection({ offline: true });
    await flush();
  });
  await foreground();
}

it('S-OFF: offline shows the offline strip alone, over the loaded rows', async () => {
  await refreshOffline();
  expect(screen.getByText(/You're offline/)).toBeOnTheScreen();
  expect(screen.queryByText("Couldn't refresh.")).toBeNull();
  expect(screen.getByRole('button', ROW)).toBeOnTheScreen();
});

it('S-OFF: back online, the list is read again by itself', async () => {
  await refreshOffline();
  const before = mockCalls.length;
  mockRespond = server([{ ...drive, status: 'cancelled', trip_status: 'cancelled' }]);
  await act(async () => {
    setConnection({ offline: false });
    await flush();
  });
  expect(mockCalls.length).toBeGreaterThan(before);
  expect(await screen.findByRole('button', { name: /Cancelled/ })).toBeOnTheScreen();
  expect(screen.queryByText("Couldn't refresh.")).toBeNull();
});
