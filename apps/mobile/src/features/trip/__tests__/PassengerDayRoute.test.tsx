// M36 Trip day, the booked passenger's view (B38 JC1; 05 M36 "Passenger actions"): the route keeps a booked passenger
// on the trip day, the peek shows the pickup and the promise, the ride status and the driver; I'm on board, Driver
// didn't come and I've arrived each send one fresh event id; the quick replies go to the trip's conversation.
// get_trip is read through useTrip (a fake here; its page goes through the real parsePassengerTrip); every other
// call goes to a fake Supabase client.
import { AccessibilityInfo, Linking, Platform } from 'react-native';
import { parsePassengerTrip } from '@cousj/schemas';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { TestInstance } from 'test-renderer';
import { formatTime } from '../../../lib/time';
import { renderWithI18n } from '../../../test/render';
import type { LiveCarView } from '../../live/live-car';
import { resetConnection, setConnection } from '../../../lib/connection';
import { TripDayRoute } from '../screens/TripDayRoute';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown> };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
const mockPush = jest.fn<undefined, [unknown]>();
const mockRefetch = jest.fn();
let mockKeys = 0;
let mockFocused = true;
let mockNow = new Date('2026-12-18T07:00:00+02:00');
let mockTrip: unknown;

jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));
jest.mock('../useNow', () => ({ useNow: () => mockNow }));
let mockTrafficFlag: 'on' | 'off' = 'on';
jest.mock('../../../lib/feature-flags', () => ({
  useFeatureFlag: (name: string) => ({
    state: name === 'live_traffic' ? mockTrafficFlag : 'off',
    retry: () => undefined,
  }),
}));
// The live refresh joins trip:<id> (useTripTopic.test.tsx); here the test fires its callback.
let mockTopicChanged: (() => void) | undefined;
jest.mock('../useTripTopic', () => ({
  useTripTopic: (_tripId: string, onChanged: () => void) => {
    mockTopicChanged = onChanged;
  },
}));
// A read again re-renders the route, which then takes the trip as the test has set it by then.
jest.mock('../useTrip', () => {
  const { useCallback, useState } = jest.requireActual<typeof import('react')>('react');
  return {
    useTrip: () => {
      const [, setReads] = useState(0);
      const refetch = useCallback(() => {
        mockRefetch();
        setReads((n) => n + 1);
      }, []);
      return { query: { status: 'ready', trip: mockTrip }, refetch };
    },
  };
});
// The live car is the hook's (useLiveCar.test.tsx); here the test hands the screen what the hook would.
let mockCar: LiveCarView | null = null;
const mockCarCalls: { tripId: string; enabled: boolean; readKey: unknown }[] = [];
jest.mock('../../live/useLiveCar', () => ({
  useLiveCar: (tripId: string, enabled: boolean, readKey: unknown) => {
    mockCarCalls.push({ tripId, enabled, readKey });
    return enabled ? mockCar : null;
  },
}));
let mockMapProps: Record<string, unknown> = {};
jest.mock('../../../map', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    RouteMap: (props: Record<string, unknown>) => {
      mockMapProps = props;
      return <View testID="route-map" />;
    },
  };
});
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: () => {
        const call = { name, args };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
  }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useIsFocused: () => mockFocused,
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ tripId: TRIP }),
}));

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const CAMPUS = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const DRIVER = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const CONVERSATION = '7a7a7a7a-1111-4222-8333-444444444444';
const T = (hhmm: string) => `2026-12-18T${hhmm}:00+02:00`;
const at = (hhmm: string) => new Date(T(hhmm));

/** get_trip's passenger page as the server sends it, through the real parser (the route test fakes only the read). */
function page(
  over: {
    status?: string;
    direction?: 'to_campus' | 'from_campus';
    /** `null`: the clock started the trip, the driver has not tapped Start trip (default: tapped at 07:26 once in progress). */
    driverStartedAt?: string | null;
  } = {},
  seat: { status?: string; boardedAt?: string } = {},
) {
  const parsed = parsePassengerTrip({
    relation: 'passenger',
    id: TRIP,
    status: over.status ?? 'boarding',
    is_full: false,
    direction: over.direction ?? 'to_campus',
    campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
    departure_at: T('07:25'),
    latest_arrival_at: over.direction === 'from_campus' ? null : T('08:30'),
    seats_left: 1,
    edit_seq: 0,
    route_version: 1,
    notes: null,
    driver_started_at:
      over.driverStartedAt !== undefined
        ? over.driverStartedAt
        : over.status === 'in_progress'
          ? T('07:26')
          : null,
    route: '_p~iF~ps|U_ulLnnqC',
    driver: { id: DRIVER, first_name: 'Maya', last_name: 'Khoury', verified: true },
    stops: [
      {
        seq: 0,
        kind: 'origin',
        label: 'Kaslik',
        point: { lat: 33.9, lng: 35.5 },
        eta_at: null,
        promised_at: null,
        status: 'pending',
        rider: null,
      },
      {
        seq: 1,
        kind: 'pickup',
        label: 'Jdeideh bridge',
        point: { lat: 33.91, lng: 35.56 },
        eta_at: T('07:41'),
        promised_at: T('07:41'),
        status: 'pending',
        rider: null,
      },
      {
        seq: 2,
        kind: 'destination',
        label: 'CST Mar Roukoz',
        point: { lat: 33.95, lng: 35.6 },
        eta_at: null,
        promised_at: null,
        status: 'pending',
        rider: null,
      },
    ],
    co_riders: [],
    my_booking: {
      id: BOOKING,
      status: seat.status ?? 'confirmed',
      pickup_label: 'Jdeideh bridge',
      planned_eta_at: T('07:41'),
      promised_at: T('07:41'),
      changed: false,
      at_pickup_at: null,
      boarded_at: seat.boardedAt ?? null,
      driver_report_opens_at: T('07:56'),
    },
  });
  if (parsed === null) throw new Error('the passenger page fixture no longer parses');
  return parsed;
}

const conversation = {
  id: CONVERSATION,
  role: 'passenger',
  other_member: { id: DRIVER, first_name: 'Maya', last_name: 'Khoury', verified: true },
  trip: {
    id: TRIP,
    status: 'boarding',
    direction: 'to_campus',
    campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
    departure_at: T('07:25'),
  },
  last_message: null,
  unread_count: 0,
  state: 'open',
  opened_at: T('06:00'),
  read_only_at: T('09:00'),
  purge_after: '2027-01-16T08:00:00+00:00',
  other_read_at: null,
};

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const calls = (name: string) => mockCalls.filter((c) => c.name === name);

function serve(answers: Record<string, () => Answer> = {}) {
  mockRespond = (call) =>
    Promise.resolve(
      (
        answers[call.name] ??
        (call.name === 'list_conversations' ? () => ok([conversation]) : () => ok(null))
      )(),
    );
}

beforeEach(() => {
  mockCalls.length = 0;
  mockPush.mockClear();
  mockRefetch.mockClear();
  mockTopicChanged = undefined;
  mockKeys = 0;
  mockNow = at('07:00');
  mockTrip = page();
  mockCar = null;
  mockCarCalls.length = 0;
  mockMapProps = {};
  mockFocused = true;
  serve();
});

describe('TripDayRoute for a booked passenger', () => {
  it('stays on the trip day: the pickup and the promise, the driver, the ride status, Message the driver', async () => {
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('Pickup')).toBeOnTheScreen();
    expect(screen.getByText('07:39\u2009\u2060–\u2009\u206007:43')).toBeOnTheScreen();
    expect(screen.getByText('08:30')).toBeOnTheScreen();
    expect(screen.getByText("Ride hasn't started yet")).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Maya Khoury/ })).toBeOnTheScreen();
    const message = await screen.findByRole('button', { name: 'Message Maya Khoury' });
    await waitFor(() => expect(message).toBeEnabled());
    await fireEvent.press(message);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/chat/[conversationId]',
      params: { conversationId: CONVERSATION },
    });
  });

  it('reads the car again once the driver has edited the trip', async () => {
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('Pickup');
    await waitFor(() => expect(calls('get_trip_vehicle')).toHaveLength(1));
    mockTrip = { ...page(), editSeq: 1 };
    await act(() => mockTopicChanged?.());
    await waitFor(() => expect(calls('get_trip_vehicle')).toHaveLength(2));
  });

  it('shows "On the way · live" once the trip is under way, and no pickup range after my pickup', async () => {
    mockNow = at('07:50');
    mockTrip = page({ status: 'in_progress' }, { status: 'boarded', boardedAt: T('07:44') });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('On the way · live')).toBeOnTheScreen();
    expect(screen.getByText('by 08:30')).toBeOnTheScreen();
    expect(screen.queryByText('Pickup')).not.toBeOnTheScreen();
  });

  describe('the map chips (07 §5.3; S0-34: the passenger reads "You", never another rider)', () => {
    const chipTexts = () => (mockMapProps['chips'] as { text: string }[]).map((chip) => chip.text);
    const hhmm = (iso: string) => formatTime(new Date(iso));

    it("writes You on my own stop and the campus's time at the campus", async () => {
      await renderWithI18n(<TripDayRoute />);
      await screen.findByText('Pickup');
      expect(mockMapProps['chips']).toEqual([
        { at: { lat: 33.91, lng: 35.56 }, text: `You · ${hhmm(T('07:41'))}` },
        { at: { lat: 33.95, lng: 35.6 }, text: `CST by ${hhmm(T('08:30'))}` },
      ]);
    });

    it('frames the map above the sheet (publish-pin-7)', async () => {
      await renderWithI18n(<TripDayRoute />);
      await screen.findByText('Pickup');
      // 48 dp around the route, the floating Back above it and the sheet below it.
      const padding = mockMapProps['padding'] as { top: number; bottom: number };
      expect(padding.top).toBe(104);
      expect(padding.bottom).toBeGreaterThan(48);
    });

    it('has zoom and whole-route buttons on the map (05 M36, S0-66)', async () => {
      await renderWithI18n(<TripDayRoute />);
      await screen.findByText('Pickup');
      for (const name of ['Zoom in', 'Zoom out', 'Show the whole route']) {
        expect(screen.getByRole('button', { name })).toBeOnTheScreen();
      }
    });

    it('writes no campus chip on the way home', async () => {
      mockTrip = page({ direction: 'from_campus' });
      await renderWithI18n(<TripDayRoute />);
      await screen.findByRole('button', { name: /^Maya Khoury/ });
      expect(chipTexts()).toEqual([`You · ${hhmm(T('07:41'))}`]);
    });

    const live = (seconds: string) => {
      mockNow = at('07:30');
      mockTrip = page({ status: 'in_progress' });
      mockCar = {
        marker: null,
        line: { kind: 'live' },
        eta: { stops: [{ seq: 1, at: new Date(seconds).getTime() }], campusAt: null },
      };
    };

    it.each([
      ['an early car: never before the promise', T('07:34'), '07:41'],
      ['the minute rounded as the card rounds it', '2026-12-18T07:46:40+02:00', '07:47'],
    ])('reads the same time as the pickup range (%s)', async (_case, eta, shown) => {
      live(eta);
      await renderWithI18n(<TripDayRoute />);
      await screen.findByText('On the way · live');
      expect(chipTexts()[0]).toBe(`You · ${hhmm(T(shown))}`);
    });

    it('drops You once I am on board to the campus, and keeps the promise', async () => {
      mockNow = at('07:50');
      mockTrip = page({ status: 'in_progress' }, { status: 'boarded', boardedAt: T('07:44') });
      await renderWithI18n(<TripDayRoute />);
      await screen.findByText('by 08:30');
      expect(chipTexts()).toEqual([`CST by ${hhmm(T('08:30'))}`]);
    });

    it('keeps You on my drop-off while I ride home', async () => {
      mockNow = at('07:50');
      mockTrip = page(
        { status: 'in_progress', direction: 'from_campus' },
        { status: 'boarded', boardedAt: T('07:26') },
      );
      await renderWithI18n(<TripDayRoute />);
      await screen.findByRole('button', { name: /^Maya Khoury/ });
      expect(chipTexts()).toEqual([`You · ${hhmm(T('07:41'))}`]);
    });

    it('writes no chip once the trip is over', async () => {
      mockTrip = page({ status: 'cancelled' });
      await renderWithI18n(<TripDayRoute />);
      await screen.findByTestId('route-map', { includeHiddenElements: true });
      expect(chipTexts()).toEqual([]);
    });

    it('places no You when two stops could be mine', async () => {
      const trip = page();
      const mine = trip.stops.find((s) => s.kind === 'pickup');
      if (mine === undefined) throw new Error('no pickup stop');
      mockTrip = {
        ...trip,
        stops: [
          ...trip.stops,
          { ...mine, seq: 3, etaAt: T('07:35'), point: { lat: 33.92, lng: 35.57 } },
        ],
      };
      await renderWithI18n(<TripDayRoute />);
      await screen.findByText('Pickup');
      expect(chipTexts()).toEqual([`CST by ${hhmm(T('08:30'))}`]);
    });

    it('labels the campus once: the chip on the way there, the name on the way home', async () => {
      await renderWithI18n(<TripDayRoute />);
      await screen.findByText('Pickup');
      expect(mockMapProps['campus']).not.toHaveProperty('shortName');
      mockTrip = page({ direction: 'from_campus' });
      await act(() => mockTopicChanged?.());
      await waitFor(() =>
        expect(mockMapProps['campus']).toHaveProperty('shortName', 'CST Mar Roukoz'),
      );
    });

    it('takes the live time of my stop once the driver shares it', async () => {
      mockNow = at('07:30');
      mockTrip = page({ status: 'in_progress' });
      mockCar = {
        marker: null,
        line: { kind: 'live' },
        eta: { stops: [{ seq: 1, at: at('07:47').getTime() }], campusAt: null },
      };
      await renderWithI18n(<TripDayRoute />);
      await screen.findByText('On the way · live');
      expect(chipTexts()[0]).toBe(`You · ${hhmm(T('07:47'))}`);
    });
  });

  describe('the live car (B38a; 05 M36 ride status and live states)', () => {
    const underWay = () => {
      mockNow = at('07:50');
      mockTrip = page({ status: 'in_progress' }, { status: 'boarded', boardedAt: T('07:44') });
    };

    const liveTimes = (stop: string, campus: string): LiveCarView => ({
      marker: null,
      line: { kind: 'live' },
      eta: { stops: [{ seq: 1, at: at(stop).getTime() }], campusAt: at(campus).getTime() },
    });

    it('moves the pickup range with the live time of my stop', async () => {
      mockNow = at('07:30');
      mockTrip = page({ status: 'in_progress' });
      mockCar = liveTimes('07:47', '08:20');
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByText('07:45\u2009\u2060–\u2009\u206007:49')).toBeOnTheScreen();
      expect(screen.getByText('On the way · live')).toBeOnTheScreen();
    });

    const ESTIMATE = 'Estimate without live traffic';

    it.each([
      ['the planned times', null],
      ['live times without traffic', liveTimes('07:47', '08:20')],
    ])('says where %s come from (05 M36)', async (_case, value) => {
      mockNow = at('07:30');
      mockTrip = page({ status: 'in_progress' });
      mockCar = value;
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByText(ESTIMATE)).toBeOnTheScreen();
      expect(screen.queryByText('Includes traffic')).not.toBeOnTheScreen();
    });

    it('says the live times include traffic only when the server used it', async () => {
      mockNow = at('07:30');
      mockTrip = page({ status: 'in_progress' });
      mockCar = {
        marker: null,
        line: { kind: 'live' },
        eta: { stops: [{ seq: 1, at: at('07:47').getTime() }], campusAt: null, traffic: true },
      };
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByText('Includes traffic')).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'See live traffic' })).not.toBeOnTheScreen();
      expect(screen.queryByText(ESTIMATE)).not.toBeOnTheScreen();
    });

    it('shows no source where no estimate shows', async () => {
      underWay();
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByText('by 08:30')).toBeOnTheScreen();
      expect(screen.queryByText(ESTIMATE)).not.toBeOnTheScreen();
    });

    it('keeps the last live range and its source in airplane mode (B38b)', async () => {
      mockNow = at('07:30');
      mockTrip = page({ status: 'in_progress' });
      mockCar = { ...liveTimes('07:47', '08:20'), line: { kind: 'stale', elapsedMs: 180_000 } };
      setConnection({ offline: true });
      try {
        await renderWithI18n(<TripDayRoute />);
        expect(await screen.findByText(/You're offline/)).toBeOnTheScreen();
        expect(screen.getByText('07:45\u2009\u2060–\u2009\u206007:49')).toBeOnTheScreen();
        expect(screen.getByText('Last position 3 min ago')).toBeOnTheScreen();
        expect(screen.getByText(ESTIMATE)).toBeOnTheScreen();
      } finally {
        resetConnection();
      }
    });

    const NOTICE =
      "The driver's position is shown to you only for this trip. Don't record or share it.";
    const car = (kind: 'live' | 'stale', marker: boolean) => ({
      line: kind === 'live' ? { kind } : { kind, elapsedMs: 90_000 },
      marker: marker ? { lat: 33.9, lng: 35.5, stale: kind === 'stale' } : null,
    });

    it.each(['live', 'stale'] as const)(
      'shows the passenger what a %s position is for, while it is on the map (08 L-10)',
      async (kind) => {
        mockNow = at('07:30');
        mockTrip = page({ status: 'in_progress' });
        mockCar = car(kind, true);
        await renderWithI18n(<TripDayRoute />);
        expect(await screen.findByText(NOTICE)).toBeOnTheScreen();
      },
    );

    it.each([
      ['before the first position', car('live', false)],
      ['once sharing ended', { line: { kind: 'ended' as const }, marker: null }],
      ['when not shared', { line: { kind: 'notShared' as const }, marker: null }],
    ])('shows no notice %s (08 L-10)', async (_when, value) => {
      mockNow = at('07:30');
      mockTrip = page({ status: 'in_progress' });
      mockCar = value;
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByTestId('tripday.sheet')).toBeOnTheScreen();
      expect(screen.queryByText(NOTICE)).not.toBeOnTheScreen();
    });

    /** My trip with a second rider picked up at a place of the same name, earlier on the route. */
    const twins = (theirs: string) => {
      const trip = page({ status: 'in_progress' });
      const [origin, mine, campus] = trip.stops;
      if (origin === undefined || mine === undefined || campus === undefined)
        throw new Error('stops');
      return {
        ...trip,
        stops: [origin, { ...mine, seq: 1, promisedAt: theirs }, { ...mine, seq: 2 }, campus],
      };
    };
    const twinTimes: LiveCarView = {
      marker: null,
      line: { kind: 'live' },
      eta: {
        stops: [
          { seq: 1, at: at('07:33').getTime() },
          { seq: 2, at: at('07:55').getTime() },
        ],
        campusAt: at('08:20').getTime(),
      },
    };

    it('takes the live time of my own stop when two stops share a name', async () => {
      mockNow = at('07:30');
      mockTrip = twins(T('07:35'));
      mockCar = twinTimes;
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByText('07:53\u2009\u2060–\u2009\u206007:57')).toBeOnTheScreen();
    });

    it('never says a planned range includes traffic', async () => {
      mockNow = at('07:30');
      mockTrip = twins(T('07:41'));
      mockCar = {
        ...twinTimes,
        eta: { stops: [], campusAt: at('08:20').getTime(), traffic: true },
      };
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByText('Estimate without live traffic')).toBeOnTheScreen();
      expect(screen.queryByText('Includes traffic')).not.toBeOnTheScreen();
    });

    it('keeps the planned range when it cannot tell which stop is mine', async () => {
      mockNow = at('07:30');
      mockTrip = twins(T('07:41'));
      mockCar = twinTimes;
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByText('07:39\u2009\u2060–\u2009\u206007:43')).toBeOnTheScreen();
    });

    it('says "Running late" once the live campus time passes the promise, also after my pickup', async () => {
      underWay();
      mockCar = liveTimes('07:41', '08:36');
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByText('Running late · at CST about 08:36')).toBeOnTheScreen();
      expect(screen.queryByText('On the way · live')).not.toBeOnTheScreen();
    });

    it('shows "Running late" and how old the signal is', async () => {
      underWay();
      mockCar = { ...liveTimes('07:41', '08:36'), line: { kind: 'stale', elapsedMs: 50_000 } };
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByText('Running late · at CST about 08:36')).toBeOnTheScreen();
      // and the old signal still shows: the time may be long out of date
      expect(screen.getByText('Last position 50 s ago')).toBeOnTheScreen();
    });

    it('is not late at the promised minute, and no time shows before Start trip', async () => {
      underWay();
      mockCar = liveTimes('07:41', '08:30');
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByText('On the way · live')).toBeOnTheScreen();
      expect(screen.queryByText(/Running late/)).not.toBeOnTheScreen();
    });

    it('asks for the car only while the trip is under way', async () => {
      await renderWithI18n(<TripDayRoute />);
      await screen.findByText("Ride hasn't started yet");
      expect(mockCarCalls.every((call) => !call.enabled)).toBe(true);
      mockCarCalls.length = 0;
      underWay();
      await renderWithI18n(<TripDayRoute />);
      await screen.findByText('On the way · live');
      // the trip itself is the key: each read of the trip reads the session row again
      expect(mockCarCalls.at(-1)?.tripId).toBe(TRIP);
      expect(mockCarCalls.at(-1)?.enabled).toBe(true);
      expect(mockCarCalls.at(-1)?.readKey).toBe(mockTrip);
    });

    it.each(['confirmed', 'boarded'])(
      'watches for a seat that is %s, the passenger who needs the car most among them',
      async (status) => {
        mockNow = at('07:50');
        mockTrip = page({ status: 'in_progress' }, { status });
        await renderWithI18n(<TripDayRoute />);
        await waitFor(() => expect(mockCarCalls.at(-1)?.enabled).toBe(true));
      },
    );

    it.each(['no_show', 'driver_no_show', 'disputed'])(
      'does not watch for a seat that is %s (the server shows it no session)',
      async (status) => {
        mockNow = at('07:50');
        mockTrip = page({ status: 'in_progress' }, { status });
        await renderWithI18n(<TripDayRoute />);
        await waitFor(() => expect(mockCarCalls.length).toBeGreaterThan(0));
        expect(mockCarCalls.every((call) => !call.enabled)).toBe(true);
      },
    );

    it('puts the car on the map, fresh or stale, and none when there is none', async () => {
      underWay();
      mockCar = {
        marker: { lat: 33.9, lng: 35.4, stale: false },
        line: { kind: 'live' },
      };
      await renderWithI18n(<TripDayRoute />);
      await screen.findByText('On the way · live');
      expect(mockMapProps['car']).toEqual({ at: { lat: 33.9, lng: 35.4 }, stale: false });
    });

    it('draws no car while the driver is still starting (no marker)', async () => {
      underWay();
      mockCar = { marker: null, line: { kind: 'live' } };
      await renderWithI18n(<TripDayRoute />);
      await screen.findByText('On the way · live');
      expect(mockMapProps).not.toHaveProperty('car');
    });

    it.each([
      [50_000, 'Last position 50 s ago'],
      [60_000, 'Last position 1 min ago'],
      [200_000, 'Last position 3 min ago'],
    ])('counts the silence up (%s ms): "%s"', async (elapsedMs, text) => {
      underWay();
      mockCar = {
        marker: { lat: 33.9, lng: 35.4, stale: true },
        line: { kind: 'stale', elapsedMs },
      };
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByText(text)).toBeOnTheScreen();
      expect(screen.queryByText('On the way · live')).not.toBeOnTheScreen();
      expect(mockMapProps['car']).toEqual({ at: { lat: 33.9, lng: 35.4 }, stale: true });
    });

    it.each([
      ['ended', 'Sharing ended'],
      ['endedLimit', 'Sharing ended (time limit)'],
      ['notShared', 'Live location not shared for this trip'],
    ] as const)('says "%s" in words, with no car', async (kind, text) => {
      underWay();
      mockCar = { marker: null, line: { kind } };
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByText(text)).toBeOnTheScreen();
      expect(mockMapProps).not.toHaveProperty('car');
    });
  });

  it('names my stop a drop-off and shows when the trip leaves, on a trip from the campus', async () => {
    mockTrip = page({ direction: 'from_campus' });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('Leaves CST 07:25')).toBeOnTheScreen();
    expect(screen.getByText('Your drop-off')).toBeOnTheScreen();
    expect(screen.queryByText('Your pickup')).not.toBeOnTheScreen();
  });

  it('reads the trip again when the trip topic says it changed', async () => {
    await renderWithI18n(<TripDayRoute />);
    expect(mockRefetch).not.toHaveBeenCalled();
    await act(() => mockTopicChanged?.());
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it("« I'm on board » sends one fresh event id and reads the trip again", async () => {
    mockNow = at('07:30');
    serve({
      mark_boarded: () => ok({ booking_id: BOOKING, status: 'boarded', boarded_at: T('07:30') }),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: "I'm on board" }));
    await waitFor(() => expect(calls('mark_boarded')).toHaveLength(1));
    expect(calls('mark_boarded')[0]?.args).toEqual({
      p_booking_id: BOOKING,
      p_client_event_id: '00000001-0000-4000-8000-000000000000',
    });
    await waitFor(() => expect(mockRefetch).toHaveBeenCalledTimes(1));
  });

  it('says the ride has not started while only the clock has started the trip (no Start trip tap yet)', async () => {
    mockNow = at('07:30');
    mockTrip = page({ status: 'in_progress', driverStartedAt: null });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText("Ride hasn't started yet")).toBeOnTheScreen();
    expect(screen.queryByText('On the way · live')).not.toBeOnTheScreen();
  });

  it("« Driver didn't come » is greyed with the server's time until it opens", async () => {
    mockNow = at('07:50');
    mockTrip = page({ status: 'in_progress' });
    await renderWithI18n(<TripDayRoute />);
    expect(
      await screen.findByRole('button', { name: "Driver didn't come · 07:56" }),
    ).toBeDisabled();
  });

  it("« Driver didn't come » sends one fresh event id once it is open", async () => {
    mockNow = at('07:57');
    mockTrip = page({ status: 'in_progress' });
    serve({
      report_driver_no_show: () =>
        ok({ booking_id: BOOKING, status: 'driver_no_show', outcome: 'driver_no_show' }),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: "Driver didn't come" }));
    await waitFor(() => expect(calls('report_driver_no_show')).toHaveLength(1));
    expect(calls('report_driver_no_show')[0]?.args).toEqual({
      p_booking_id: BOOKING,
      p_client_event_id: '00000001-0000-4000-8000-000000000000',
    });
  });

  it("shows the server's time when « Driver didn't come » is refused as too early", async () => {
    mockNow = at('07:57');
    mockTrip = page({ status: 'in_progress' });
    serve({
      report_driver_no_show: () => ({
        data: null,
        error: {
          code: 'PT409',
          message: 'too_early',
          details: JSON.stringify({ opens_at: T('08:00') }),
        },
        status: 409,
      }),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: "Driver didn't come" }));
    expect(await screen.findByText('This opens at 08:00.')).toBeOnTheScreen();
  });

  it("« I've arrived » opens from the departure and sends the booking, an event id and the device time", async () => {
    mockNow = at('07:40');
    mockTrip = page({ status: 'in_progress' }, { status: 'boarded', boardedAt: T('07:38') });
    serve({
      confirm_arrival: () =>
        ok({ booking_id: BOOKING, status: 'completed', trip_status: 'arrived', release_at: null }),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: "I've arrived" }));
    await waitFor(() => expect(calls('confirm_arrival')).toHaveLength(1));
    expect(calls('confirm_arrival')[0]?.args).toMatchObject({
      p_booking_id: BOOKING,
      p_client_event_id: '00000001-0000-4000-8000-000000000000',
    });
    expect(typeof calls('confirm_arrival')[0]?.args['p_client_ts']).toBe('string');
  });

  it('shows no quick reply before T−60', async () => {
    mockNow = at('06:00');
    await renderWithI18n(<TripDayRoute />);
    await screen.findByRole('button', { name: 'Message Maya Khoury' });
    expect(screen.queryByRole('button', { name: '5 min late' })).not.toBeOnTheScreen();
  });

  it('sends a quick reply to the trip conversation from T−60', async () => {
    mockNow = at('07:00');
    serve({ send_message: () => ok({ message_id: 1, created_at: T('07:00') }) });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: '5 min late' }));
    await waitFor(() => expect(calls('send_message')).toHaveLength(1));
    expect(calls('send_message')[0]?.args).toMatchObject({
      p_conversation_id: CONVERSATION,
      p_quick_reply: 'running_5_late',
    });
  });

  it("says the driver's car under the driver (05 M36 peek, X1)", async () => {
    serve({
      get_trip_vehicle: () =>
        ok({
          make: 'Zephyrine',
          model: 'Moulin',
          category: 'family_sedan',
          colour: 'grey',
          plate: 'X424242',
        }),
    });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('Grey Zephyrine Moulin · X 424242')).toBeOnTheScreen();
  });

  it('opens the driver person card from the driver row', async () => {
    mockNow = at('07:50');
    mockTrip = page({ status: 'in_progress' }, { status: 'boarded', boardedAt: T('07:44') });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: /^Maya Khoury/ }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/person/[userId]',
      params: { userId: DRIVER, context: `trip:${TRIP}` },
    });
  });
});

describe('TripDayRoute for a booked passenger: the pickup code (03 BK-5; DS-07)', () => {
  const code =
    (state: 'open' | 'used' | 'locked', tries = 5) =>
    () =>
      ok({
        booking_id: BOOKING,
        code: state === 'open' ? '4271' : null,
        code_state: state,
        tries_left: tries,
      });

  it('shows my four digits, read aloud one by one, and asks nothing else of the server', async () => {
    mockNow = at('07:30');
    serve({ get_pickup_code: code('open') });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('4271')).toBeOnTheScreen();
    expect(screen.getByText('Your pickup code')).toBeOnTheScreen();
    expect(screen.getByLabelText('Your pickup code: 4 2 7 1')).toBeOnTheScreen();
    expect(screen.getByText('Show it to Maya Khoury when they reach you.')).toBeOnTheScreen();
    expect(calls('get_pickup_code')).toHaveLength(1);
    expect(calls('get_pickup_code')[0]?.args).toEqual({ p_booking_id: BOOKING });
    // « I'm on board » stays beside it (03 BK-5: the passenger's tap is optional, the code is the proof)
    expect(screen.getByRole('button', { name: "I'm on board" })).toBeOnTheScreen();
  });

  it('says so once the driver boarded me by code, with no digits left to show', async () => {
    mockNow = at('07:50');
    mockTrip = page({ status: 'in_progress' }, { status: 'boarded', boardedAt: T('07:44') });
    serve({ get_pickup_code: code('used') });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('Boarded with your code')).toBeOnTheScreen();
    expect(screen.queryByText('4271')).not.toBeOnTheScreen();
  });

  it('tells me a locked code does not stop the ride', async () => {
    serve({ get_pickup_code: code('locked', 0) });
    await renderWithI18n(<TripDayRoute />);
    expect(
      await screen.findByText(
        'The code is locked after too many wrong tries. Maya Khoury can still pick you up without it.',
      ),
    ).toBeOnTheScreen();
  });

  it("keeps the digits after my own « I'm on board » tap, which does not use the code", async () => {
    mockNow = at('07:30');
    serve({
      get_pickup_code: code('open'),
      mark_boarded: () => ok({ booking_id: BOOKING, status: 'boarded', boarded_at: T('07:31') }),
    });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('4271')).toBeOnTheScreen();
    mockTrip = page({ status: 'in_progress' }, { status: 'boarded', boardedAt: T('07:31') });
    await fireEvent.press(screen.getByRole('button', { name: "I'm on board" }));
    await waitFor(() => expect(calls('get_pickup_code')).toHaveLength(2));
    expect(await screen.findByText('4271')).toBeOnTheScreen();
  });

  it('reads the code again when the driver boarded me by code, so the digits leave the screen', async () => {
    mockNow = at('07:30');
    serve({ get_pickup_code: code('open') });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('4271')).toBeOnTheScreen();
    serve({ get_pickup_code: code('used') });
    mockTrip = page({ status: 'in_progress' }, { status: 'boarded', boardedAt: T('07:31') });
    await act(() => mockTopicChanged?.());
    expect(await screen.findByText('Boarded with your code')).toBeOnTheScreen();
    expect(screen.queryByText('4271')).not.toBeOnTheScreen();
  });

  it('reads the code again with every read of the trip, so a code locked by wrong tries shows as locked', async () => {
    mockNow = at('07:30');
    serve({ get_pickup_code: code('open') });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('4271')).toBeOnTheScreen();
    serve({ get_pickup_code: code('locked', 0) });
    mockTrip = page(); // a fresh page, as a read of the trip brings
    await act(() => mockTopicChanged?.());
    expect(
      await screen.findByText(/The code is locked after too many wrong tries/),
    ).toBeOnTheScreen();
    expect(screen.queryByText('4271')).not.toBeOnTheScreen();
  });

  it('says nothing about a locked code once I am in the car', async () => {
    mockNow = at('07:50');
    mockTrip = page({ status: 'in_progress' }, { status: 'boarded', boardedAt: T('07:44') });
    serve({ get_pickup_code: code('locked', 0) });
    await renderWithI18n(<TripDayRoute />);
    await waitFor(() => expect(calls('get_pickup_code')).toHaveLength(1));
    expect(screen.queryByText(/The code is locked/)).not.toBeOnTheScreen();
  });

  it('tries again when the first read fails, and shows the code once one answers', async () => {
    jest.useFakeTimers();
    try {
      mockNow = at('07:30');
      let reads = 0;
      serve({
        get_pickup_code: () => {
          reads += 1;
          return reads === 1
            ? { data: null, error: { message: 'TypeError: Network request failed' }, status: 0 }
            : code('open')();
        },
      });
      await renderWithI18n(<TripDayRoute />);
      await waitFor(() => expect(reads).toBe(1));
      expect(screen.queryByText('4271')).not.toBeOnTheScreen();
      await act(() => jest.advanceTimersByTimeAsync(4_500));
      expect(await screen.findByText('4271')).toBeOnTheScreen();
      expect(reads).toBe(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('asks for no code once the ride is over or my seat is closed', async () => {
    mockNow = at('08:40');
    mockTrip = page({ status: 'completed' }, { status: 'completed' });
    serve({ get_pickup_code: code('used') });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('Completed', { includeHiddenElements: true });
    expect(calls('get_pickup_code')).toHaveLength(0);
  });

  it('shows nothing, and no error box, when the code cannot be read', async () => {
    serve({
      get_pickup_code: () => ({
        data: null,
        error: { message: 'TypeError: Network request failed' },
        status: 0,
      }),
    });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('Pickup')).toBeOnTheScreen();
    await waitFor(() => expect(calls('get_pickup_code')).toHaveLength(1));
    expect(screen.queryByText('Your pickup code')).not.toBeOnTheScreen();
  });
});

describe('TripDayRoute for a passenger: the wrap-up sheet (M40, S0-116)', () => {
  const wrapUp = (late: unknown) => ({
    trip_id: TRIP,
    trip_status: 'arrived',
    arrived_at: T('08:21'),
    bookings: [
      {
        booking_id: BOOKING,
        status: 'completed',
        arrival: { at: T('08:21'), source: 'driver_tap' },
        late,
        no_show: null,
      },
    ],
  });
  const arrived = () => {
    mockNow = at('08:25');
    mockTrip = page({ status: 'arrived' }, { status: 'completed' });
  };

  it('opens over an arrived trip with my own seat: the arrival and the minutes after the promise', async () => {
    arrived();
    serve({
      get_trip_wrap_up: () => ok(wrapUp({ minutes: 8, mark: true, contest_until: T('09:00') })),
    });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('Arrived at CST 08:21')).toBeOnTheScreen();
    expect(screen.getByText('8 min after the promise')).toBeOnTheScreen();
    // a passenger's own seat has no name line, and no word about the driver's mark
    expect(screen.queryByText(/late-arrival mark/)).not.toBeOnTheScreen();
    expect(calls('get_trip_wrap_up')[0]?.args).toEqual({ p_trip_id: TRIP });
  });

  it('says on time when the seat was measured with no minutes over', async () => {
    arrived();
    serve({ get_trip_wrap_up: () => ok(wrapUp({ minutes: 0, mark: false, contest_until: null })) });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('On time')).toBeOnTheScreen();
  });

  it('is not read before the trip has arrived', async () => {
    serve({ get_trip_wrap_up: () => ok(wrapUp(null)) });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('Pickup');
    expect(calls('get_trip_wrap_up')).toHaveLength(0);
  });

  it('Done closes the sheet', async () => {
    arrived();
    serve({ get_trip_wrap_up: () => ok(wrapUp(null)) });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByText('Dropped off')).not.toBeOnTheScreen());
  });

  it('hides the trip day from the screen reader while the sheet is open, and shows it after Done', async () => {
    arrived();
    serve({ get_trip_wrap_up: () => ok(wrapUp(null)) });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByTestId('wrapup.seat');
    expect(screen.queryByRole('button', { name: /^Maya Khoury/ })).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByRole('button', { name: /^Maya Khoury/ })).toBeOnTheScreen();
  });
});

describe('TripDayRoute for a passenger: the wrap-up of a seat completed on an interrupted trip (TR-7)', () => {
  const answer = {
    trip_id: TRIP,
    trip_status: 'cancelled',
    arrived_at: null,
    bookings: [
      {
        booking_id: BOOKING,
        status: 'completed',
        arrival: { at: T('08:19'), source: 'passenger_tap' },
        late: null,
        no_show: null,
      },
    ],
  };
  const interrupted = (seat: string) => {
    mockNow = at('08:30');
    mockTrip = page({ status: 'cancelled' }, { status: seat });
  };

  it('opens with my result, titled without an arrival', async () => {
    interrupted('completed');
    serve({ get_trip_wrap_up: () => ok(answer) });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('Dropped off')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Trip finished' })).toBeOnTheScreen();
  });

  it('reads nothing for a seat that did not complete', async () => {
    interrupted('confirmed');
    serve({ get_trip_wrap_up: () => ok(answer) });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByTestId('tripday.sheet');
    expect(calls('get_trip_wrap_up')).toHaveLength(0);
  });

  it('closes by itself when the server has no result for this cancellation', async () => {
    interrupted('completed');
    serve({
      get_trip_wrap_up: () => ({
        data: null,
        error: { code: 'PT409', message: 'invalid_state', details: '{}' },
        status: 409,
      }),
    });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByRole('button', { name: /^Maya Khoury/ })).toBeOnTheScreen();
    expect(calls('get_trip_wrap_up')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeOnTheScreen();
  });
});

describe('TripDayRoute for a passenger: contesting the absent mark (M41, S0-116)', () => {
  const MARK = { by: 'passenger', at: T('07:52'), contest_until: T('23:00'), status: 'pending' };
  const wrapUp = (seat: Record<string, unknown>) => ({
    trip_id: TRIP,
    trip_status: 'arrived',
    arrived_at: T('08:21'),
    bookings: [{ booking_id: BOOKING, arrival: null, late: null, no_show: MARK, ...seat }],
  });
  const arrived = () => {
    mockNow = at('08:25');
    mockTrip = page({ status: 'arrived' }, { status: 'no_show' });
  };

  it("offers Something's wrong? on my absent mark and sends open_contest for it", async () => {
    arrived();
    let opened = false;
    serve({
      get_trip_wrap_up: () =>
        ok(
          wrapUp(
            opened
              ? { status: 'disputed', no_show: { ...MARK, status: 'disputed' } }
              : { status: 'no_show' },
          ),
        ),
      open_contest: () => {
        opened = true;
        return ok({ dispute_id: BOOKING, booking_id: BOOKING, status: 'disputed' });
      },
    });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('You were marked absent')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: "Something's wrong?" }));
    await fireEvent.press(await screen.findByRole('radio', { name: 'I was there' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Under review')).toBeOnTheScreen();
    expect(calls('open_contest')[0]?.args).toMatchObject({
      p_booking_id: BOOKING,
      p_subject: 'passenger_no_show',
      p_reason_code: 'i_was_there',
      p_note: null,
    });
  });

  it('offers nothing on a seat that was not marked', async () => {
    arrived();
    mockTrip = page({ status: 'arrived' }, { status: 'completed' });
    serve({ get_trip_wrap_up: () => ok(wrapUp({ status: 'completed', no_show: null })) });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByTestId('wrapup.seat');
    expect(screen.queryByRole('button', { name: "Something's wrong?" })).not.toBeOnTheScreen();
  });
});

describe('TripDayRoute for a passenger: my mark or my result while the trip still runs (05 M39, M40, §6.8)', () => {
  const MARK = { by: 'passenger', at: T('07:52'), contest_until: T('23:00'), status: 'pending' };
  const underWay = (seat: Record<string, unknown>) => ({
    trip_id: TRIP,
    trip_status: 'in_progress',
    arrived_at: null,
    bookings: [{ booking_id: BOOKING, arrival: null, late: null, no_show: null, ...seat }],
  });

  it('tells a passenger marked absent, with the contest, without a notice and while the trip runs', async () => {
    mockNow = at('07:55');
    mockTrip = page({ status: 'in_progress' }, { status: 'no_show' });
    serve({ get_trip_wrap_up: () => ok(underWay({ status: 'no_show', no_show: MARK })) });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByRole('header', { name: 'Marked as absent' })).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: "Something's wrong?" })).toBeOnTheScreen();
    expect(calls('get_trip_wrap_up')[0]?.args).toEqual({ p_trip_id: TRIP });
  });

  // The driver interrupted the trip (status cancelled): a seat marked absent keeps its contest (03 §4.7, B38 fault 10).
  const interrupted = (seat: Record<string, unknown>) => ({
    ...underWay(seat),
    trip_status: 'cancelled',
  });

  it('opens the wrap-up for a seat marked absent on an interrupted trip, hides the day behind it, Done shows the day', async () => {
    mockNow = at('07:55');
    mockTrip = page({ status: 'cancelled' }, { status: 'no_show' });
    serve({ get_trip_wrap_up: () => ok(interrupted({ status: 'no_show', no_show: MARK })) });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByRole('header', { name: 'Marked as absent' })).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: "Something's wrong?" })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Maya Khoury/ })).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByRole('button', { name: /^Maya Khoury/ })).toBeOnTheScreen();
  });

  it.each(['disputed'])(
    'opens no wrap-up on an interrupted trip for a seat that reads %s, and leaves the day readable',
    async (status) => {
      mockNow = at('07:55');
      mockTrip = page({ status: 'cancelled' }, { status });
      serve({ get_trip_wrap_up: () => ok(interrupted({ status })) });
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByRole('button', { name: /^Maya Khoury/ })).toBeOnTheScreen();
      expect(calls('get_trip_wrap_up')).toHaveLength(0);
    },
  );

  it('shows my result once my seat is done, while the trip goes on for the others', async () => {
    mockNow = at('08:20');
    mockTrip = page({ status: 'in_progress' }, { status: 'completed', boardedAt: T('07:42') });
    serve({
      get_trip_wrap_up: () =>
        ok(underWay({ status: 'completed', arrival: { at: T('08:19'), source: 'driver_tap' } })),
    });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('Dropped off')).toBeOnTheScreen();
    expect(calls('get_trip_wrap_up')).toHaveLength(1);
  });

  it('opens nothing for a seat that is waiting or on board while the trip runs', async () => {
    mockNow = at('07:55');
    mockTrip = page({ status: 'in_progress' }, { status: 'boarded', boardedAt: T('07:42') });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByTestId('tripday.sheet');
    expect(calls('get_trip_wrap_up')).toHaveLength(0);
  });
});

describe('TripDayRoute for a passenger: what the status line says (05 M36, 04 §5.1, §4.1)', () => {
  it.each(['no_show', 'driver_no_show', 'disputed'])(
    'a %s seat, which may not watch the car, does not read "On the way · live"',
    async (status) => {
      mockNow = at('08:00');
      mockTrip = page({ status: 'in_progress' }, { status });
      await renderWithI18n(<TripDayRoute />);
      await screen.findByTestId('tripday.sheet', { includeHiddenElements: true });
      expect(
        screen.queryByText('On the way · live', { includeHiddenElements: true }),
      ).not.toBeOnTheScreen();
    },
  );

  it('says offline on the trip day, with the loaded trip kept (S-OFF, S0-70)', async () => {
    mockNow = at('07:30');
    mockTrip = page({ status: 'in_progress' });
    setConnection({ offline: true });
    try {
      await renderWithI18n(<TripDayRoute />);
      await screen.findByTestId('tripday.sheet');
      expect(screen.getByText(/You're offline/)).toBeOnTheScreen();
      expect(screen.getByText('Jdeideh bridge')).toBeOnTheScreen();
    } finally {
      resetConnection();
    }
  });

  it('does not announce a change of the late line smaller than 2 min, and announces a bigger one (M36 A11y)', async () => {
    const late = (hhmm: string): LiveCarView => ({
      marker: null,
      line: { kind: 'live' },
      eta: { stops: [], campusAt: at(hhmm).getTime() },
    });
    const region = (node: TestInstance | null) => {
      let up = node;
      while (up !== null && up.props['accessibilityLiveRegion'] === undefined) up = up.parent;
      return up?.props['accessibilityLiveRegion'] as string | undefined;
    };
    mockNow = at('07:50');
    mockTrip = page({ status: 'in_progress' });
    mockCar = late('08:35');
    await renderWithI18n(<TripDayRoute />);
    expect(region(await screen.findByText('Running late · at CST about 08:35'))).toBe('polite');
    mockCar = late('08:36');
    await act(() => mockTopicChanged?.());
    expect(region(await screen.findByText('Running late · at CST about 08:36'))).toBe('none');
    mockCar = late('08:38');
    await act(() => mockTopicChanged?.());
    expect(region(await screen.findByText('Running late · at CST about 08:38'))).toBe('polite');
  });
});

// The status line is a live region, which only Android has.
describe('TripDayRoute for a passenger on iOS: the status line is said (05 M36 A11y)', () => {
  let said: string[];
  beforeEach(() => {
    said = [];
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation((words) => void said.push(words));
    mockNow = at('07:50');
    mockTrip = page({ status: 'in_progress' });
  });
  afterEach(() => jest.restoreAllMocks());

  const become = async (car: LiveCarView) => {
    mockCar = car;
    await act(() => mockTopicChanged?.());
  };
  const late = (hhmm: string): LiveCarView => ({
    marker: null,
    line: { kind: 'live' },
    eta: { stops: [], campusAt: at(hhmm).getTime() },
  });

  it.each([
    ['ended', 'Sharing ended'],
    ['notShared', 'Live location not shared for this trip'],
  ] as const)('when it becomes %s', async (kind, words) => {
    mockCar = { marker: null, line: { kind: 'live' } };
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('On the way · live');
    said.length = 0;
    await become({ marker: null, line: { kind } });
    await screen.findByText(words);
    expect(said).toEqual([words]);
  });

  it('when the late time moves by 2 min or more, not by less', async () => {
    mockCar = late('08:35');
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('Running late · at CST about 08:35');
    said.length = 0;
    await become(late('08:36'));
    expect(said).toEqual([]);
    await become(late('08:38'));
    expect(said).toEqual(['Running late · at CST about 08:38']);
  });

  it('not again when the same late time comes back after a gap in the positions', async () => {
    mockCar = late('08:35');
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('Running late · at CST about 08:35');
    said.length = 0;
    await become({ ...late('08:35'), line: { kind: 'stale', elapsedMs: 60_000 } });
    await become(late('08:35'));
    expect(said).toEqual([]);
  });

  it('not again on the way back to the screen, but a time that moved meanwhile is said', async () => {
    mockCar = late('08:35');
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('Running late · at CST about 08:35');
    said.length = 0;
    mockFocused = false;
    await become(late('08:35'));
    mockFocused = true;
    await become(late('08:35'));
    expect(said).toEqual([]);
    mockFocused = false;
    await become(late('08:40'));
    await become(late('08:41'));
    mockFocused = true;
    await become(late('08:41'));
    expect(said).toEqual(['Running late · at CST about 08:41']);
  });

  it('not while the line counts how old the position is', async () => {
    mockCar = { marker: null, line: { kind: 'stale', elapsedMs: 30_000 } };
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText(/30 s/);
    expect(said).toEqual([]);
  });

  it('not while another screen covers the trip day', async () => {
    mockFocused = false;
    mockCar = { marker: null, line: { kind: 'ended' } };
    await renderWithI18n(<TripDayRoute />);
    await screen.findByTestId('tripday.sheet', { includeHiddenElements: true });
    expect(said).toEqual([]);
  });
});

it('names its sheet as it says the new height (05 §14)', async () => {
  const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  said.mockClear();
  await renderWithI18n(<TripDayRoute />);
  expect(await screen.findByText('Pickup')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
  expect(said).toHaveBeenCalledWith(expect.stringMatching(/^Trip day, (half|full) height$/));
});

// 05 M36: the button opens Google Maps' traffic layer on the trip's own campus, never on a member's stop.
describe('See live traffic for a booked passenger', () => {
  afterEach(() => {
    mockTrafficFlag = 'on';
  });

  it('shows nothing while the switch is off', async () => {
    mockTrafficFlag = 'off';
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('Estimate without live traffic');
    expect(screen.queryByRole('button', { name: 'See live traffic' })).not.toBeOnTheScreen();
  });

  it.each([
    ['to_campus', '33.95000%2C35.60000'],
    ['from_campus', '33.90000%2C35.50000'],
  ] as const)('opens the map on the campus only (%s)', async (direction, center) => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    mockTrip = page({ direction });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'See live traffic' }));
    expect(open.mock.calls).toEqual([
      [`https://www.google.com/maps/@?api=1&map_action=map&center=${center}&zoom=12&layer=traffic`],
    ]);
    open.mockRestore();
  });

  it('is not offered once the trip is over', async () => {
    mockTrip = page({ status: 'cancelled' });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('Cancelled');
    expect(screen.queryByRole('button', { name: 'See live traffic' })).not.toBeOnTheScreen();
  });
});
