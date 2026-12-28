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
import { expectTouchTarget } from '../../../test/touch-target';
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
let mockUnread = 0;
let mockRatings: unknown[] = [];
let mockPrices: unknown[] = [];

import { resetConnection, setConnection } from '../../../lib/connection';
const mockKeep = jest.fn<Promise<void>, [readonly { tripId: string }[], string, Date]>();
jest.mock('../../offline-card', () => ({
  saveOfflineCards: (rows: readonly { tripId: string }[], sides: string, now: Date) =>
    mockKeep(rows, sides, now),
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Call['args']) => ({
      abortSignal: (signal: AbortSignal) => {
        // The bell's own read, beside the list's.
        if (name === 'get_unread_counts') return ok({ notifications: mockUnread });
        if (name === 'list_pending_ratings') return ok(mockRatings);
        if (name === 'get_trip_prices') return ok(mockPrices);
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
  mockUnread = 0;
  mockKeep.mockReset().mockResolvedValue(undefined);
  mockRatings = [];
  mockPrices = [];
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
      notifications: () => <View testID="inbox-stub" />,
      help: () => <View testID="help-stub" />,
      'trip/[tripId]/index': () => <View testID="trip-stub" />,
      'rate/[bookingId]': () => <View testID="rate-stub" />,
    },
    { initialUrl: '/trips' },
  );
}

afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
});

describe('TripsScreen (M12) with no trip', () => {
  it('opens "Where to?" with Find a ride', async () => {
    const rendered = renderTrips();
    await Promise.resolve(rendered);
    expect(await screen.findByText('No trips in the next 7 days.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Find a ride' }));
    expect(rendered.getPathname()).toBe('/find');
    expect(screen.getByTestId('find-stub')).toBeOnTheScreen();
  });

  it('opens the publish flow with Offer a ride', async () => {
    const rendered = renderTrips();
    await Promise.resolve(rendered);
    await fireEvent.press(await screen.findByRole('button', { name: 'Offer a ride' }));
    expect(rendered.getPathname()).toBe('/publish');
    expect(screen.getByTestId('publish-stub')).toBeOnTheScreen();
  });
});

describe("TripsScreen's bell (05 §3.3)", () => {
  it.each([
    ['with no trip', []],
    ['with trips', [drive]],
  ])(
    '%s, the header has the bell with its unread count, which opens the inbox',
    async (_, rows) => {
      mockUnread = 3;
      mockRespond = answerUpcoming(rows);
      const rendered = renderTrips();
      await Promise.resolve(rendered);
      const bell = await screen.findByRole('button', { name: 'Notifications, 3 unread' });
      expectTouchTarget(bell);
      expect(screen.getAllByTestId('home.bell')).toHaveLength(1);
      await fireEvent.press(bell);
      expect(rendered.getPathname()).toBe('/notifications');
    },
  );

  it('is there when the trips cannot be read', async () => {
    mockRespond = () => Promise.resolve({ data: null, error: { message: 'x' }, status: 500 });
    await Promise.resolve(renderTrips());
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeOnTheScreen();
    // And it fills the page, so "Get help" stays at the bottom.
    expect(screen.getByTestId('trips.error-room')).toHaveStyle({ flex: 1, paddingTop: 60 });
  });
});

describe('TripsScreen (M12) wired to list_my_trips', () => {
  it('has the offline strip above the list while offline (S-OFF)', async () => {
    mockRespond = answerUpcoming([drive]);
    setConnection({ offline: true });
    await Promise.resolve(renderTrips());
    expect(await screen.findByText("You're offline.")).toBeOnTheScreen();
  });

  it("reads Upcoming and Past for all sides, and opens a row's trip", async () => {
    mockRespond = answerUpcoming([drive]);
    const rendered = renderTrips();
    await Promise.resolve(rendered);
    const row = await screen.findByRole('button', { name: /From CST Mar Roukoz/ });
    expect(mockCalls.map((c) => c.args)).toEqual(
      expect.arrayContaining([
        { p_from: '2026-12-15T10:00:00.000Z', p_to: '2027-01-15T10:00:00.000Z', p_role: 'all' },
        { p_from: '2026-11-15T10:00:00.000Z', p_to: '2026-12-15T10:00:00.000Z', p_role: 'all' },
      ]),
    );
    // The chips sit under the title, with no band over them (issue 1418).
    expect(screen.getByTestId('trips').props.style).not.toHaveProperty('paddingTop');
    expect(screen.queryByTestId('trips.error-room')).toBeNull();
    await fireEvent.press(row);
    expect(rendered.getPathname()).toBe(`/trip/${TRIP}`);
  });

  it("says the locked amount on a ride's row, and nothing on a drive's (x3 §4.2)", async () => {
    mockRespond = answerUpcoming([
      {
        ...drive,
        side: 'riding',
        booking_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
        status: 'confirmed',
        driver: {
          id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
          first_name: 'Maya',
          last_name: 'Khoury',
          verified: false,
        },
      },
    ]);
    mockPrices = [
      {
        trip_id: TRIP,
        state: 'priced',
        per_seat_minor: 165,
        per_seat_lbp: 147000,
        my_locked_minor: 180,
        my_final_minor: null,
      },
    ];
    await Promise.resolve(renderTrips());
    expect(await screen.findByText('at most US$1.80')).toBeOnTheScreen();
    expect(screen.getByText('Indicative amount: no payment in the app yet')).toBeOnTheScreen();
    // The row is a button with one name, so the amount and the note are in it.
    expect(
      screen.getByRole('button', { name: /at most US\$1\.80, Indicative amount/u }),
    ).toBeOnTheScreen();
  });

  const ride = (status: string) => ({
    ...drive,
    side: 'riding',
    booking_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
    status,
    driver: {
      id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
      first_name: 'Maya',
      last_name: 'Khoury',
      verified: false,
    },
  });
  const cost = (over: Record<string, unknown>) => ({
    trip_id: TRIP,
    state: 'priced',
    per_seat_minor: 165,
    per_seat_lbp: null,
    my_locked_minor: null,
    my_final_minor: null,
    ...over,
  });

  it.each([
    ['a free seat with no lock', 'confirmed', { state: 'free', per_seat_minor: 0 }, 'Free'],
    [
      'a seat that could not be worked out',
      'confirmed',
      { state: 'unavailable', per_seat_minor: 0, my_locked_minor: 0 },
      'Free (cost share not available)',
    ],
    ['a missed seat, settled', 'no_show', { my_final_minor: 165 }, 'US$1.65'],
  ])('says the amount of %s', async (_name, status, over, line) => {
    mockRespond = answerUpcoming([ride(status)]);
    mockPrices = [cost(over)];
    await Promise.resolve(renderTrips());
    expect(await screen.findByText(line)).toBeOnTheScreen();
  });

  it('reads the amounts again when the list is read again', async () => {
    mockRespond = answerUpcoming([ride('confirmed')]);
    mockPrices = [cost({ my_locked_minor: 180 })];
    await Promise.resolve(renderTrips());
    await screen.findByText('at most US$1.80');
    mockPrices = [cost({ my_locked_minor: 120 })];
    await act(() => {
      setConnection({ offline: true });
      return Promise.resolve();
    });
    await act(() => {
      setConnection({ offline: false });
      return Promise.resolve();
    });
    expect(await screen.findByText('at most US$1.20')).toBeOnTheScreen();
  });

  it('hands what it read to the offline cards, and nothing when a read failed (B96)', async () => {
    mockRespond = answerUpcoming([drive]);
    await Promise.resolve(renderTrips());
    await screen.findByRole('button', { name: /From CST Mar Roukoz/ });
    expect(mockKeep).toHaveBeenCalledTimes(1);
    expect(mockKeep.mock.calls[0]?.[0].map((row) => row.tripId)).toEqual([TRIP]);
    expect(mockKeep.mock.calls[0]?.[1]).toBe('all');
    await cleanup();
    mockKeep.mockClear();
    mockRespond = (call) =>
      Date.parse(call.args.p_from) >= NOW.getTime() - 1000
        ? ok([drive])
        : Promise.resolve({ data: null, error: { message: 'x' }, status: 500 });
    await Promise.resolve(renderTrips());
    await screen.findByRole('button', { name: 'Try again' });
    expect(mockKeep).not.toHaveBeenCalled();
  });

  it('asks the server again for the chosen side', async () => {
    mockRespond = answerUpcoming([drive]);
    const rendered = renderTrips();
    await Promise.resolve(rendered);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Riding' }));
    await waitFor(() => expect(mockCalls.some((c) => c.args.p_role === 'riding')).toBe(true));
  });

  it('reads again when the tab comes back into view, as after publishing a trip (review round 1)', async () => {
    const rendered = renderTrips();
    await Promise.resolve(rendered);
    await fireEvent.press(await screen.findByRole('button', { name: 'Offer a ride' }));
    expect(rendered.getPathname()).toBe('/publish');
    mockRespond = answerUpcoming([drive]);
    await act(async () => {
      router.back();
      await Promise.resolve();
    });
    expect(await screen.findByRole('button', { name: /From CST Mar Roukoz/ })).toBeOnTheScreen();
  });

  it('shows the failure with Try again, then the rows', async () => {
    mockRespond = () =>
      Promise.resolve({
        data: null,
        error: { code: 'PGRST301', message: 'x', details: null, hint: null },
        status: 500,
      });
    const rendered = renderTrips();
    await Promise.resolve(rendered);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    mockRespond = answerUpcoming([drive]);
    await fireEvent.press(retry);
    expect(await screen.findByRole('button', { name: /From CST Mar Roukoz/ })).toBeOnTheScreen();
  });

  it('a failed read has Get help, which opens M67 (B26)', async () => {
    mockRespond = () =>
      Promise.resolve({
        data: null,
        error: { code: 'PGRST301', message: 'x', details: null, hint: null },
        status: 500,
      });
    const rendered = renderTrips();
    await Promise.resolve(rendered);
    await fireEvent.press(await screen.findByRole('button', { name: 'Get help' }));
    expect(rendered.getPathname()).toBe('/help');
  });
});

// 05 M12: a past ride still open to rating (list_pending_ratings, empty while features.ratings is off) has Rate.
describe('Rate on past trips (B75)', () => {
  const BOOKING = '7a1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
  const driven = {
    ...drive,
    departs_at: '2026-12-14T15:30:00+00:00',
    status: 'completed',
    trip_status: 'completed',
  };
  const pending = {
    booking_id: BOOKING,
    trip_id: TRIP,
    ratee_role: 'passenger',
    other: {
      user_id: '8b1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
      first_name: 'Maya',
      last_name: 'Khoury',
      verified: true,
    },
    direction: 'from_campus',
    campus_code: 'CST',
    departure_at: '2026-12-14T15:30:00+00:00',
  };
  const answerPast = (rows: unknown[]) => (call: Call) =>
    ok(Date.parse(call.args.p_from) >= NOW.getTime() - 1000 ? [] : rows);

  it('offers to rate each rider of a past trip, and opens M48 for that ride', async () => {
    mockRespond = answerPast([driven]);
    mockRatings = [pending];
    const rendered = renderTrips();
    await Promise.resolve(rendered);
    const rate = await screen.findByRole('button', { name: 'Rate Maya Khoury' });
    expectTouchTarget(rate);
    await fireEvent.press(rate);
    expect(rendered.getPathname()).toBe(`/rate/${BOOKING}`);
  });

  it('offers nothing when no ride is open to rating', async () => {
    mockRespond = answerPast([driven]);
    await Promise.resolve(renderTrips());
    await screen.findByRole('button', { name: /From CST Mar Roukoz/ });
    expect(screen.queryByRole('button', { name: /^Rate/ })).not.toBeOnTheScreen();
  });

  it('offers nothing under an upcoming trip', async () => {
    mockRespond = answerUpcoming([drive]);
    mockRatings = [pending];
    await Promise.resolve(renderTrips());
    await screen.findByRole('button', { name: /From CST Mar Roukoz/ });
    await act(async () => {});
    expect(screen.queryByRole('button', { name: /^Rate/ })).not.toBeOnTheScreen();
  });
});
