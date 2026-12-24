// M12's empty Upcoming (05 M12 States, 07 §5.11; S0-59; B28 with B30): "No trips in the next 7 days." with
// Find a ride, which opens M22 "Where to?", and Offer a ride, which opens M16; both screens exist now, so
// no dead link (05 M12, amended Sat 28 Nov 2026). Rendered in a router whose find and publish pages are stubs.
// B36 part 4b wires the list: list_my_trips for Upcoming (the next 31 days) and Past (the last 30), the chips
// asking the server for their side, a row opening its trip (M26), and Try again after a failed read. The
// Supabase client is a fake that answers as postgrest-js does; queried by role and name.
import { router } from 'expo-router';
import {
  act,
  cleanup,
  fireEvent,
  renderRouter,
  screen,
  waitFor,
} from 'expo-router/testing-library';
import { View } from 'react-native';
import { TestRootLayout } from '../../../test/TestRootLayout';
import { TabStack } from '../../shell';
import { TripsScreen } from '../screens/TripsScreen';

type Answer = { data: unknown; error: unknown; status: number };
type Call = {
  name: string;
  args: { p_from: string; p_to: string; p_role: string };
  signal: AbortSignal;
};

afterEach(() => resetConnection());

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;

import { resetConnection, setConnection } from '../../../lib/connection';
import { signalNotification } from '../../../lib/notification-signal';
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Call['args']) => ({
      abortSignal: (signal: AbortSignal) => {
        const call = { name, args, signal };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
  }),
}));

const NOW = new Date('2026-12-15T10:00:00Z');
const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const CAMPUS = {
  id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a',
  code: 'CST',
  short_name: 'CST Mar Roukoz',
};
const drive = {
  side: 'driving',
  trip_id: TRIP,
  booking_id: null,
  departs_at: '2026-12-16T15:30:00+00:00',
  latest_arrival_at: null,
  direction: 'from_campus',
  campus: CAMPUS,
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
const ok = (data: unknown) => Promise.resolve({ data, error: null, status: 200 });
/** Upcoming answers `upcoming`, Past answers []. */
const answerUpcoming = (upcoming: unknown[]) => (call: Call) =>
  ok(Date.parse(call.args.p_from) >= NOW.getTime() - 1000 ? upcoming : []);

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  mockCalls.length = 0;
  mockRespond = answerUpcoming([]);
});

/** The router's render promise, with expo-router's helpers attached: keep it, and await it (SDK 57). */
function renderTrips() {
  return renderRouter(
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
}

afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
});

const goAndReturn = async () => {
  await act(async () => {
    router.push('/help');
    await Promise.resolve();
  });
  await act(async () => {
    router.back();
    await Promise.resolve();
  });
};
const boom = () =>
  Promise.resolve({
    data: null,
    error: { code: 'PGRST301', message: 'x', details: null, hint: null },
    status: 500,
  });

describe('M12 states', () => {
  it('keeps the loaded trips when the re-read on return fails (05 §4.1 S-ERR, S0-70)', async () => {
    mockRespond = answerUpcoming([drive]);
    await Promise.resolve(renderTrips());
    await screen.findByRole('button', { name: /From CST Mar Roukoz/ });
    mockRespond = boom;
    await goAndReturn();
    await waitFor(() =>
      expect(screen.queryByText(/didn't load|went wrong|refresh/i)).not.toBeNull(),
    );
    expect(screen.queryByRole('button', { name: /From CST Mar Roukoz/ })).not.toBeNull();
  });

  it('says there is nothing upcoming, with Find a ride, when only past trips exist (05 M12 S-EMPTY)', async () => {
    const past = {
      ...drive,
      departs_at: '2026-12-10T15:30:00+00:00',
      status: 'completed',
      trip_status: 'completed',
    };
    mockRespond = (call) => ok(Date.parse(call.args.p_from) < NOW.getTime() - 1000 ? [past] : []);
    await Promise.resolve(renderTrips());
    await screen.findByRole('button', { name: /From CST Mar Roukoz/ });
    expect(screen.queryByText('No trips in the next 7 days.')).not.toBeNull();
  });

  it('shows some line when a chip has no trip (05 §4.1 S-EMPTY)', async () => {
    mockRespond = (call) =>
      call.args?.p_role === 'riding' ? ok([]) : answerUpcoming([drive])(call);
    await Promise.resolve(renderTrips());
    await screen.findByRole('button', { name: /From CST Mar Roukoz/ });
    await fireEvent.press(screen.getByRole('radio', { name: 'Riding' }));
    await waitFor(() =>
      expect(mockCalls.filter((c) => c.args?.p_role === 'riding')).toHaveLength(2),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole('button', { name: /From CST/ })).toBeNull();
    // Not the loading form: that draws an "Upcoming" heading.
    expect(screen.queryByText('Upcoming')).toBeNull();
    expect(screen.queryByText(/No trips/)).not.toBeNull();
  });

  it('says a failed re-read over an empty list too, and Try again clears it (05 §4.1 S-ERR)', async () => {
    mockRespond = answerUpcoming([]);
    await Promise.resolve(renderTrips());
    await screen.findByText('No trips in the next 7 days.');
    mockRespond = boom;
    await goAndReturn();
    const again = await screen.findByRole('button', { name: /Couldn't refresh/ });
    mockRespond = answerUpcoming([drive]);
    await fireEvent.press(again);
    await screen.findByRole('button', { name: /From CST Mar Roukoz/ });
    expect(screen.queryByRole('button', { name: /Couldn't refresh/ })).toBeNull();
  });

  it('shows only the offline strip when a re-read fails offline (05 §4.1 S-OFF)', async () => {
    mockRespond = answerUpcoming([drive]);
    await Promise.resolve(renderTrips());
    await screen.findByRole('button', { name: /From CST Mar Roukoz/ });
    mockRespond = boom;
    setConnection({ offline: true });
    await goAndReturn();
    await screen.findByText(/You're offline/);
    expect(screen.queryByText(/Couldn't refresh/)).toBeNull();
  });
});

// 05 §8: as Requests and Chats, My trips reads again by itself. The shell raises the signal on each notification
// and on each join of the topic, which a reconnect brings.
describe('My trips reading again by itself', () => {
  it('clears the failed refresh when the topic is joined again, with no tap', async () => {
    mockRespond = answerUpcoming([drive]);
    await renderTrips();
    mockRespond = () => Promise.resolve({ data: null, error: { code: 'x' }, status: 500 });
    await goAndReturn();
    expect(screen.getByRole('button', { name: /Try again/ })).toBeOnTheScreen();

    mockRespond = answerUpcoming([drive]);
    await act(async () => {
      signalNotification();
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.queryByRole('button', { name: /Try again/ })).toBeNull());
  });
});
