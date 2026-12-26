// M26 left open: what reaches only the member's user: topic (a new request,
// a decided contest) and the return to the foreground. The mocks and fixtures are TripRoute.test.tsx's. Fictitious personas only.
import { act, screen } from '@testing-library/react-native';
import { createElement, Fragment, useImperativeHandle, type ReactNode, type Ref } from 'react';
import { AppState } from 'react-native';
import { signalNotification } from '../../../lib/notification-signal';
import { renderWithI18n } from '../../../test/render';
import { TripRoute } from '../screens/TripRoute';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: unknown; signal: AbortSignal };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
const mockPush = jest.fn<undefined, [unknown]>();
let mockParams: Record<string, string> = {};
const mockPassenger = jest.fn<null, [Record<string, unknown>]>(() => null);
let mockFocus: (() => void) | undefined;
let mockKeys = 0;

// The library's modal draws its children in place and, once dismissed, says so as the library does at the end
// of its closing animation (the ConfirmSheet tests cover the sheet itself).
function MockBottomSheetModal({
  ref,
  children,
  onDismiss,
}: {
  ref?: Ref<unknown>;
  children?: ReactNode;
  onDismiss?: () => void;
}) {
  useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: () => onDismiss?.() }));
  return createElement(Fragment, null, children);
}
jest.mock('@gorhom/bottom-sheet', () => ({
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));

// The live refresh joins trip:<id> (subscribeTrip is tested in @cousj/api-client, useTripTopic in its own test):
// here the test drives the handlers the page hands over.
type TopicHandlers = { onUpdated: (u: unknown) => void; onStatus: (s: 'joined' | 'lost') => void };
const mockSubscribe = jest.fn<{ unsubscribe: () => void } | null, [string, TopicHandlers]>();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  subscribeTrip: (_client: unknown, id: string, handlers: TopicHandlers) =>
    mockSubscribe(id, handlers),
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        const call = { name, args, signal };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
  }),
}));
jest.mock('../screens/PassengerTrip', () => ({
  PassengerTrip: (props: Record<string, unknown>) => mockPassenger(props),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useIsFocused: () => true,
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
  // The page reads the trip again when it comes back into view: the tests focus it by hand.
  useFocusEffect: (effect: () => void) => {
    mockFocus = effect;
  },
}));

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const CAMPUS = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
const DRIVER = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const REQUEST = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';

/** get_trip's driver page as the B28 migration builds it. */
const driverPage = {
  relation: 'driver',
  id: TRIP,
  status: 'scheduled',
  is_full: false,
  direction: 'to_campus',
  campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
  departure_at: '2026-12-16T05:30:00+00:00',
  latest_arrival_at: '2026-12-16T06:10:00+00:00',
  planned_arrival_at: '2026-12-16T05:52:00+00:00',
  seats_total: 3,
  seats_left: 2,
  edit_seq: 1,
  route_version: 0,
  route_status: 'ready',
  notes: null,
  route: null,
  driver: { id: DRIVER, first_name: 'Maya', last_name: 'Khoury', verified: false },
  stops: [],
  co_riders: [],
  pending_requests_count: 1,
};
/** get_trip's requester page as the B31 migration builds it. */
const requesterPage = {
  relation: 'requester',
  id: TRIP,
  status: 'scheduled',
  is_full: false,
  direction: 'to_campus',
  campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
  departure_at: '2026-12-16T05:20:00+00:00',
  latest_arrival_at: '2026-12-16T05:55:00+00:00',
  seats_left: 2,
  edit_seq: 0,
  route_version: 1,
  notes: null,
  route: null,
  driver: { id: DRIVER, first_name: 'Maya', last_name: 'Khoury', verified: true },
  ends: [
    { kind: 'origin', label: 'Jounieh, Kaslik', point: { lat: 33.98, lng: 35.62 } },
    { kind: 'destination', label: 'CST Mar Roukoz', point: { lat: 33.87, lng: 35.56 } },
  ],
  stops: [],
  my_request: {
    id: REQUEST,
    status: 'pending',
    pickup_label: 'Dbayeh, highway exit',
    pickup: { lat: 33.94, lng: 35.59 },
    note: null,
    expires_at: '2026-12-16T05:05:00+00:00',
  },
  est_pickup_eta_at: '2026-12-16T05:31:00+00:00',
};

/** get_trip's page for a booked passenger (B38): the requester page's trip keys, the seat in place of the request. */
const passengerPage = {
  ...requesterPage,
  relation: 'passenger',
  route: null,
  stops: [],
  co_riders: [],
  my_booking: {
    id: REQUEST,
    status: 'confirmed',
    pickup_label: 'Dbayeh, highway exit',
    planned_eta_at: '2026-12-16T05:31:00+00:00',
    promised_at: '2026-12-16T05:36:00+00:00',
    changed: false,
  },
};

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });

beforeEach(() => {
  mockCalls.length = 0;
  mockRespond = () => Promise.resolve(ok(driverPage));
  mockPush.mockClear();
  mockPassenger.mockClear();
  mockParams = { tripId: TRIP };
  mockFocus = undefined;
  mockKeys = 0;
  mockSubscribe.mockReset();
  mockSubscribe.mockReturnValue({ unsubscribe: jest.fn() });
});
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 20))));

it('DS-03: Karim keeps his trip open; Maya asks for a seat: the requests row shows (request.created; the trip topic says nothing)', async () => {
  mockRespond = () => Promise.resolve(ok({ ...driverPage, pending_requests_count: 0 }));
  await renderWithI18n(<TripRoute />);
  // The page is in view, as expo-router says on mount.
  await act(() => mockFocus?.());
  await screen.findByRole('button', { name: 'Edit trip' });
  expect(screen.queryByRole('button', { name: /request waiting/ })).toBeNull();
  mockRespond = () => Promise.resolve(ok({ ...driverPage, pending_requests_count: 1 }));
  await act(() => signalNotification());
  await settle();
  expect(screen.getByRole('button', { name: /1 request waiting/ })).toBeOnTheScreen();
});

it('DS-09: the trip moved while the app was in the background: back in front, the page reads it again', async () => {
  const listeners: ((state: string) => void)[] = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _type: string,
    listener: (state: string) => void,
  ) => {
    listeners.push(listener);
    return { remove: jest.fn() };
  }) as never);
  mockRespond = () => Promise.resolve(ok(driverPage));
  await renderWithI18n(<TripRoute />);
  await screen.findByText('Leaves 07:30 · at CST by 08:10');
  await act(() => mockFocus?.());
  mockRespond = () =>
    Promise.resolve(ok({ ...driverPage, departure_at: '2026-12-16T05:40:00+00:00', edit_seq: 2 }));
  await act(() => {
    for (const listener of listeners) listener('background');
    for (const listener of listeners) listener('active');
  });
  await settle();
  expect(screen.getByText('Leaves 07:40 · at CST by 08:10')).toBeOnTheScreen();
});

const result = (status: string) => ({
  trip_id: TRIP,
  trip_status: 'arrived',
  arrived_at: '2030-01-01T05:00:00Z',
  bookings: [
    {
      booking_id: REQUEST,
      status,
      arrival: null,
      late: null,
      no_show: {
        by: 'passenger',
        at: '2030-01-01T05:00:00Z',
        contest_until: '2030-01-02T05:00:00Z',
        status: status === 'disputed' ? 'disputed' : 'confirmed',
      },
    },
  ],
});
const over = (status: string) => (call: Call) =>
  Promise.resolve(
    ok(
      call.name === 'get_trip'
        ? {
            ...passengerPage,
            status: 'arrived',
            my_booking: { ...passengerPage.my_booking, status },
          }
        : call.name === 'get_trip_wrap_up'
          ? result(status)
          : [],
    ),
  );

it('DS-10: the moderator decides while the result is open (contest.resolved, user topic): "Under review" goes', async () => {
  mockParams = { tripId: TRIP, sheet: 'wrapUp' };
  mockRespond = over('disputed');
  await renderWithI18n(<TripRoute />);
  expect(await screen.findByText('Under review')).toBeOnTheScreen();
  await act(() => mockFocus?.());
  mockRespond = over('no_show');
  await act(() => signalNotification());
  await settle();
  expect(screen.queryByText('Under review')).toBeNull();
  expect(screen.getByText('You were marked absent')).toBeOnTheScreen();
});

it('DS-04: the booked passenger keeps the page open; a notice comes (trip changed): the page reads again', async () => {
  mockRespond = () => Promise.resolve(ok(passengerPage));
  await renderWithI18n(<TripRoute />);
  // The page is in view, as expo-router says on mount.
  await act(() => mockFocus?.());
  await settle();
  const before = mockCalls.filter((call) => call.name === 'get_trip').length;
  await act(() => signalNotification());
  await settle();
  expect(mockCalls.filter((call) => call.name === 'get_trip')).toHaveLength(before + 1);
});

const lost: Answer = {
  data: null,
  error: { message: 'TypeError: Network request failed' },
  status: 0,
};

it.each(['signal', 'return to the front'])(
  'a read that gets no answer (%s) keeps the open page, and the next trigger reads again',
  async (trigger) => {
    const listeners: ((state: string) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _type: string,
      listener: (state: string) => void,
    ) => {
      listeners.push(listener);
      return { remove: jest.fn() };
    }) as never);
    const fire = () =>
      act(() => {
        if (trigger === 'signal') return signalNotification();
        for (const listener of listeners) listener('background');
        for (const listener of listeners) listener('active');
        return undefined;
      });
    await renderWithI18n(<TripRoute />);
    await screen.findByRole('button', { name: 'Edit trip' });
    // The page is in view, as expo-router says on mount.
    await act(() => mockFocus?.());
    mockRespond = () => Promise.resolve(lost);
    await fire();
    await settle();
    expect(screen.getByRole('button', { name: 'Edit trip' })).toBeOnTheScreen();
    const before = mockCalls.filter((call) => call.name === 'get_trip').length;
    mockRespond = () => Promise.resolve(ok({ ...driverPage, pending_requests_count: 2 }));
    await fire();
    await settle();
    expect(mockCalls.filter((call) => call.name === 'get_trip')).toHaveLength(before + 1);
    expect(screen.getByRole('button', { name: /2 requests waiting/ })).toBeOnTheScreen();
  },
);

it('control: the same answers opened after the decision show the decided mark', async () => {
  mockParams = { tripId: TRIP, sheet: 'wrapUp' };
  mockRespond = over('no_show');
  await renderWithI18n(<TripRoute />);
  expect(await screen.findByText('You were marked absent')).toBeOnTheScreen();
  expect(screen.queryByText('Under review')).toBeNull();
});
