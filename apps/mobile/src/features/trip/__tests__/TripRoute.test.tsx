// M26's route wired (05 M26, §3.2 `(app)/trip/[tripId]/index.tsx`; B28 part 4, B31): it reads get_trip under
// 05 §4.4's 10 s and shows the driver's sheet for the driver relation; any other answer is the passenger's page
// (B31's PassengerTrip): the requester's page for a member with a request, null for not_found (a prospect, or a
// trip the member may not see) and for an id that is not a UUID (no call). Another failure is an ErrorState
// with Try again. The requests row opens the Requests tab; PassengerTrip's onChanged reads the trip again; the
// link's `show=driver` reaches it. The Supabase client is a fake that answers as postgrest-js does;
// PassengerTrip is a probe (B31's own tests cover it). Queried by role and name. B36 part 4c: the driver's
// Edit trip row opens M30; Cancel trip opens M31's sheet with the server's terms and sends cancel_trip, then the
// trip is read again; the page reads the trip again when it comes back into view (after M30).
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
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
let mockFocus: (() => void | (() => void)) | undefined;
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
// The series read (B29): the rows the trips table answers with; a one-off by default.
const TEMPLATE = {
  local_departure_time: '07:30:00',
  local_latest_arrival_time: '08:10:00',
  seats_total: 3,
  notes: null,
};
let mockSeriesRows: unknown[] = [{ series: null }];
// The next series read never answers.
let mockSeriesHangs = false;
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          limit: () => ({
            abortSignal: () =>
              mockSeriesHangs
                ? new Promise(() => undefined)
                : Promise.resolve({ data: mockSeriesRows, error: null, status: 200 }),
          }),
        }),
      }),
    }),
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        const call = { name, args, signal };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
  }),
}));
// The live time is useLivePickupAt's (its own test): here the test sets it and reads what it was asked about.
let mockLiveAt: Date | undefined;
let mockLiveAsked: unknown;
jest.mock('../useLivePickupAt', () => ({
  useLivePickupAt: (page: unknown) => {
    mockLiveAsked = page;
    return page === null ? undefined : mockLiveAt;
  },
}));
// features.urgence (B79) is useEmergency's (its own test): here the test sets it.
let mockUrgence: 'on' | 'off' = 'off';
jest.mock('../../emergency/useEmergency', () => ({
  useEmergency: () => ({ status: mockUrgence, numbers: [] }),
}));
jest.mock('../screens/PassengerTrip', () => ({
  PassengerTrip: (props: Record<string, unknown>) => mockPassenger(props),
}));
let mockFocused = true;
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useIsFocused: () => mockFocused,
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
  // The page reads the trip again when it comes back into view: the tests focus it by hand.
  useFocusEffect: (effect: () => void | (() => void)) => {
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
const raised = (code: string, status: number, detail: object = {}): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: JSON.stringify(detail) },
  status,
});
const noAnswer: Answer = {
  data: null,
  error: { message: 'TypeError: Network request failed' },
  status: 0,
};
const lastPassenger = () => mockPassenger.mock.lastCall?.[0];

beforeEach(() => {
  // jest's AppState has no subscription to hand back.
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
  mockCalls.length = 0;
  mockRespond = () => Promise.resolve(ok(driverPage));
  mockPush.mockClear();
  mockPassenger.mockClear();
  mockParams = { tripId: TRIP };
  mockFocus = undefined;
  mockFocused = true;
  mockKeys = 0;
  mockLiveAt = undefined;
  mockUrgence = 'off';
  mockSubscribe.mockReset();
  mockSubscribe.mockReturnValue({ unsubscribe: jest.fn() });
});

describe('TripRoute (M26 wired)', () => {
  const emergency = () => screen.queryByRole('button', { name: 'Emergency' });
  const openWith = { pathname: '/emergency', params: { tripId: TRIP } };

  it('offers Emergency to the driver and the booked passenger of a running trip, while X5 is on', async () => {
    mockUrgence = 'on';
    mockRespond = () => Promise.resolve(ok({ ...driverPage, status: 'boarding' }));
    const driver = await renderWithI18n(<TripRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Emergency' }));
    expect(mockPush).toHaveBeenLastCalledWith(openWith);
    await driver.unmount();
    mockPush.mockClear();
    mockRespond = () => Promise.resolve(ok({ ...passengerPage, status: 'boarding' }));
    await renderWithI18n(<TripRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Emergency' }));
    expect(mockPush).toHaveBeenLastCalledWith(openWith);
  });

  it('offers no Emergency to a requester, or while X5 is off', async () => {
    mockUrgence = 'on';
    mockRespond = () => Promise.resolve(ok({ ...requesterPage, status: 'boarding' }));
    const requester = await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(lastPassenger()?.['page']).toBeTruthy());
    expect(emergency()).not.toBeOnTheScreen();
    await requester.unmount();
    mockUrgence = 'off';
    mockRespond = () => Promise.resolve(ok({ ...driverPage, status: 'boarding' }));
    await renderWithI18n(<TripRoute />);
    await screen.findByRole('button', { name: /1 request waiting/ });
    expect(emergency()).not.toBeOnTheScreen();
  });

  it("reads get_trip and shows the driver's sheet", async () => {
    await renderWithI18n(<TripRoute />);
    expect(await screen.findByText(/^Leaves \d\d:\d\d · at CST by \d\d:\d\d$/)).toBeOnTheScreen();
    expect(mockCalls.map(({ name, args }) => ({ name, args }))).toEqual([
      { name: 'get_trip', args: { p_trip_id: TRIP } },
    ]);
    expect(mockPassenger).not.toHaveBeenCalled();
  });

  it('opens the Requests tab from the requests row', async () => {
    await renderWithI18n(<TripRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: /1 request waiting/ }));
    expect(mockPush).toHaveBeenCalledWith('/requests');
  });

  it("hands a requester's page to the passenger's view, with show=driver", async () => {
    mockRespond = () => Promise.resolve(ok(requesterPage));
    mockParams = { tripId: TRIP, show: 'driver' };
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(lastPassenger()).toMatchObject({ tripId: TRIP, showDriver: true }));
    expect(lastPassenger()?.['page']).toMatchObject({ relation: 'requester', id: TRIP });
  });

  it('asks the passenger view to open the changes sheet only when the route says sheet=changes (M32)', async () => {
    mockRespond = () => Promise.resolve(ok(passengerPage));
    mockParams = { tripId: TRIP, sheet: 'changes' };
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(lastPassenger()).toMatchObject({ openChanges: true }));
  });

  it('does not ask for it with no sheet, or any other word', async () => {
    mockRespond = () => Promise.resolve(ok(passengerPage));
    mockParams = { tripId: TRIP, sheet: 'wrapUp' };
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(lastPassenger()).toMatchObject({ openChanges: false }));
  });

  it('opens the wrap-up over the trip page for a notice with sheet=wrapUp, once the trip is over (M40)', async () => {
    mockRespond = (call) =>
      Promise.resolve(
        ok(call.name === 'get_trip' ? { ...passengerPage, status: 'completed' } : null),
      );
    mockParams = { tripId: TRIP, sheet: 'wrapUp' };
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(mockCalls.map(({ name }) => name)).toContain('get_trip_wrap_up'));
  });

  it("offers Rate on a notice's wrap-up, and steps back while another screen is over it (M48)", async () => {
    mockRespond = (call) =>
      Promise.resolve(
        ok(
          call.name === 'get_trip'
            ? {
                ...passengerPage,
                status: 'completed',
                my_booking: { ...passengerPage.my_booking, status: 'completed' },
              }
            : call.name === 'get_trip_wrap_up'
              ? { trip_id: TRIP, trip_status: 'completed', arrived_at: null, bookings: [] }
              : [
                  {
                    booking_id: REQUEST,
                    trip_id: TRIP,
                    ratee_role: 'driver',
                    other: {
                      user_id: DRIVER,
                      first_name: 'Maya',
                      last_name: 'Khoury',
                      verified: true,
                    },
                    direction: 'to_campus',
                    campus_code: 'CST',
                    departure_at: '2026-12-16T05:20:00+00:00',
                  },
                ],
        ),
      );
    mockParams = { tripId: TRIP, sheet: 'wrapUp' };
    const view = await renderWithI18n(<TripRoute />);
    const rate = { name: 'Rate Maya Khoury' };
    await fireEvent.press(await screen.findByRole('button', rate));
    expect(mockPush).toHaveBeenLastCalledWith(`/rate/${REQUEST}`);
    await view.unmount();
    mockCalls.length = 0;
    mockFocused = false;
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(mockCalls.map(({ name }) => name)).toContain('get_trip_wrap_up'));
    expect(screen.queryByRole('button', rate)).not.toBeOnTheScreen();
    expect(mockCalls.map(({ name }) => name)).not.toContain('list_pending_ratings');
  });

  it('opens no wrap-up without that sheet, or before the trip is over', async () => {
    mockRespond = () => Promise.resolve(ok({ ...passengerPage, status: 'completed' }));
    mockParams = { tripId: TRIP };
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(lastPassenger()).toBeDefined());
    mockRespond = () => Promise.resolve(ok(passengerPage));
    mockParams = { tripId: TRIP, sheet: 'wrapUp' };
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(lastPassenger()).toBeDefined());
    expect(mockCalls.map(({ name }) => name)).not.toContain('get_trip_wrap_up');
  });

  it('opens it for a seat completed on an interrupted trip (TR-7)', async () => {
    mockRespond = (call) =>
      Promise.resolve(
        ok(
          call.name === 'get_trip'
            ? {
                ...passengerPage,
                status: 'cancelled',
                my_booking: { ...passengerPage.my_booking, status: 'completed' },
              }
            : call.name === 'get_trip_wrap_up'
              ? { trip_id: TRIP, trip_status: 'cancelled', arrived_at: null, bookings: [] }
              : null,
        ),
      );
    mockParams = { tripId: TRIP, sheet: 'wrapUp' };
    await renderWithI18n(<TripRoute />);
    expect(await screen.findByRole('header', { name: 'Trip finished' })).toBeOnTheScreen();
  });

  it('opens it mid-trip for a passenger marked absent, titled so, with the contest (M41)', async () => {
    mockRespond = (call) =>
      Promise.resolve(
        ok(
          call.name === 'get_trip'
            ? {
                ...passengerPage,
                status: 'in_progress',
                my_booking: { ...passengerPage.my_booking, status: 'no_show' },
              }
            : call.name === 'get_trip_wrap_up'
              ? {
                  trip_id: TRIP,
                  trip_status: 'in_progress',
                  arrived_at: null,
                  bookings: [
                    {
                      booking_id: passengerPage.my_booking.id,
                      status: 'no_show',
                      arrival: null,
                      late: null,
                      no_show: {
                        by: 'passenger',
                        at: '2030-01-01T05:00:00Z',
                        contest_until: '2030-01-02T05:00:00Z',
                        status: 'pending',
                      },
                    },
                  ],
                }
              : null,
        ),
      );
    mockParams = { tripId: TRIP, sheet: 'wrapUp' };
    await renderWithI18n(<TripRoute />);
    expect(await screen.findByRole('header', { name: 'Marked as absent' })).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: "Something's wrong?" })).toBeOnTheScreen();
  });

  it("opens it mid-trip for the driver whose « Driver didn't come » is waiting for a contest (M39)", async () => {
    const driverNoShow = {
      booking_id: REQUEST,
      status: 'driver_no_show',
      pickup_seq: 1,
      at_pickup_at: null,
      boarded_at: null,
      here_opens_at: '2026-12-16T05:20:00+00:00',
      absent_opens_at: '2026-12-16T05:36:00+00:00',
      rider: { id: DRIVER, first_name: 'Jad', last_name: 'Tannous', verified: true },
    };
    mockRespond = (call) =>
      Promise.resolve(
        ok(
          call.name === 'get_trip'
            ? { ...driverPage, status: 'in_progress', seats: [driverNoShow] }
            : call.name === 'get_trip_wrap_up'
              ? {
                  trip_id: TRIP,
                  trip_status: 'in_progress',
                  arrived_at: null,
                  bookings: [
                    {
                      booking_id: REQUEST,
                      status: 'driver_no_show',
                      arrival: null,
                      late: null,
                      no_show: {
                        by: 'driver',
                        at: '2030-01-01T05:00:00Z',
                        contest_until: '2030-01-02T05:00:00Z',
                        status: 'pending',
                      },
                      rider: driverNoShow.rider,
                    },
                  ],
                }
              : null,
        ),
      );
    mockParams = { tripId: TRIP, sheet: 'wrapUp' };
    await renderWithI18n(<TripRoute />);
    expect(await screen.findByRole('button', { name: /^Contest the mark/ })).toBeOnTheScreen();
  });

  it('opens nothing mid-trip for a driver with no mark to contest', async () => {
    mockRespond = (call) =>
      Promise.resolve(
        ok(call.name === 'get_trip' ? { ...driverPage, status: 'in_progress' } : null),
      );
    mockParams = { tripId: TRIP, sheet: 'wrapUp' };
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(mockCalls.map(({ name }) => name)).toContain('get_trip'));
    expect(mockCalls.map(({ name }) => name)).not.toContain('get_trip_wrap_up');
  });

  // An interrupted trip (status cancelled) still gives a seat that carries a no-show mark its contest (03 §4.7, B38
  // fault 10): the server answers that wrap-up only for such seats, so the page asks only for those it can tell.
  const interruptedWrapUp = (seat: Record<string, unknown>) => ({
    trip_id: TRIP,
    trip_status: 'cancelled',
    arrived_at: null,
    bookings: [seat],
  });
  const noShowMark = (by: 'passenger' | 'driver') => ({
    by,
    at: '2030-01-01T05:00:00Z',
    contest_until: '2030-01-02T05:00:00Z',
    status: 'pending',
  });

  it('opens it for a passenger marked absent after the driver interrupted the trip, with the contest', async () => {
    mockRespond = (call) =>
      Promise.resolve(
        ok(
          call.name === 'get_trip'
            ? {
                ...passengerPage,
                status: 'cancelled',
                my_booking: { ...passengerPage.my_booking, status: 'no_show' },
              }
            : call.name === 'get_trip_wrap_up'
              ? interruptedWrapUp({
                  booking_id: passengerPage.my_booking.id,
                  status: 'no_show',
                  arrival: null,
                  late: null,
                  no_show: noShowMark('passenger'),
                })
              : null,
        ),
      );
    mockParams = { tripId: TRIP, sheet: 'wrapUp' };
    await renderWithI18n(<TripRoute />);
    expect(await screen.findByRole('header', { name: 'Marked as absent' })).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: "Something's wrong?" })).toBeOnTheScreen();
  });

  it("opens it for the driver whose « Driver didn't come » waits for a contest, on an interrupted trip", async () => {
    const driverNoShow = {
      booking_id: REQUEST,
      status: 'driver_no_show',
      pickup_seq: 1,
      at_pickup_at: null,
      boarded_at: null,
      here_opens_at: '2026-12-16T05:20:00+00:00',
      absent_opens_at: '2026-12-16T05:36:00+00:00',
      rider: { id: DRIVER, first_name: 'Jad', last_name: 'Tannous', verified: true },
    };
    mockRespond = (call) =>
      Promise.resolve(
        ok(
          call.name === 'get_trip'
            ? { ...driverPage, status: 'cancelled', seats: [driverNoShow] }
            : call.name === 'get_trip_wrap_up'
              ? interruptedWrapUp({
                  booking_id: REQUEST,
                  status: 'driver_no_show',
                  arrival: null,
                  late: null,
                  no_show: noShowMark('driver'),
                  rider: driverNoShow.rider,
                })
              : null,
        ),
      );
    mockParams = { tripId: TRIP, sheet: 'wrapUp' };
    await renderWithI18n(<TripRoute />);
    expect(await screen.findByRole('button', { name: /^Contest the mark/ })).toBeOnTheScreen();
  });

  it.each(['cancelled_by_driver', 'disputed', 'confirmed'])(
    'opens no wrap-up on an interrupted trip for a seat that reads %s (no mark the page can be sure of)',
    async (seat) => {
      mockRespond = (call) =>
        Promise.resolve(
          ok(
            call.name === 'get_trip'
              ? {
                  ...passengerPage,
                  status: 'cancelled',
                  my_booking: { ...passengerPage.my_booking, status: seat },
                }
              : null,
          ),
        );
      mockParams = { tripId: TRIP, sheet: 'wrapUp' };
      await renderWithI18n(<TripRoute />);
      await waitFor(() => expect(mockCalls.map(({ name }) => name)).toContain('get_trip'));
      expect(mockCalls.map(({ name }) => name)).not.toContain('get_trip_wrap_up');
    },
  );

  it.each(['no_show', 'disputed'])(
    "opens no wrap-up for the driver of an interrupted trip whose seat reads %s (the driver has no « didn't come » mark against them)",
    async (seat) => {
      mockRespond = (call) =>
        Promise.resolve(
          ok(
            call.name === 'get_trip'
              ? {
                  ...driverPage,
                  status: 'cancelled',
                  seats: [
                    {
                      booking_id: REQUEST,
                      status: seat,
                      pickup_seq: 1,
                      at_pickup_at: null,
                      boarded_at: null,
                      here_opens_at: '2026-12-16T05:20:00+00:00',
                      absent_opens_at: '2026-12-16T05:36:00+00:00',
                      rider: {
                        id: DRIVER,
                        first_name: 'Jad',
                        last_name: 'Tannous',
                        verified: true,
                      },
                    },
                  ],
                }
              : null,
          ),
        );
      mockParams = { tripId: TRIP, sheet: 'wrapUp' };
      await renderWithI18n(<TripRoute />);
      await waitFor(() => expect(mockCalls.map(({ name }) => name)).toContain('get_trip'));
      expect(mockCalls.map(({ name }) => name)).not.toContain('get_trip_wrap_up');
    },
  );

  it('keeps it mid-trip once contested: the seat reads disputed', async () => {
    mockRespond = (call) =>
      Promise.resolve(
        ok(
          call.name === 'get_trip'
            ? {
                ...passengerPage,
                status: 'in_progress',
                my_booking: { ...passengerPage.my_booking, status: 'disputed' },
              }
            : null,
        ),
      );
    mockParams = { tripId: TRIP, sheet: 'wrapUp' };
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(mockCalls.map(({ name }) => name)).toContain('get_trip_wrap_up'));
  });

  it('does not say « Marked as absent » while the result loads for a seat under review: who was marked is not known yet', async () => {
    mockRespond = (call) =>
      call.name === 'get_trip_wrap_up'
        ? Promise.resolve(raised('internal', 500))
        : Promise.resolve(
            ok({
              ...passengerPage,
              status: 'in_progress',
              my_booking: { ...passengerPage.my_booking, status: 'disputed' },
            }),
          );
    mockParams = { tripId: TRIP, sheet: 'wrapUp' };
    await renderWithI18n(<TripRoute />);
    expect(
      await screen.findByRole('header', { name: 'The trip is still under way' }),
    ).toBeOnTheScreen();
  });

  it('opens it for the driver too, and Done closes it', async () => {
    mockRespond = (call) =>
      Promise.resolve(
        ok(
          call.name === 'get_trip'
            ? { ...driverPage, status: 'completed' }
            : call.name === 'get_trip_wrap_up'
              ? {
                  trip_id: TRIP,
                  trip_status: 'completed',
                  arrived_at: '2030-01-01T05:00:00Z',
                  bookings: [],
                }
              : [],
        ),
      );
    mockParams = { tripId: TRIP, sheet: 'wrapUp' };
    await renderWithI18n(<TripRoute />);
    const done = await screen.findByRole('button', { name: 'Done' });
    await fireEvent.press(done);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Done' })).toBeNull());
  });

  it("hands a booked passenger's page to the passenger's view (B38), not no page", async () => {
    mockRespond = () => Promise.resolve(ok(passengerPage));
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(lastPassenger()).toBeDefined());
    expect(lastPassenger()?.['page']).toMatchObject({
      relation: 'passenger',
      id: TRIP,
      myBooking: { status: 'confirmed' },
    });
  });

  it('hands not_found to the passenger view as no page', async () => {
    mockRespond = () => Promise.resolve(raised('not_found', 404, { field: 'trip_id' }));
    await renderWithI18n(<TripRoute />);
    await waitFor(() =>
      expect(lastPassenger()).toMatchObject({ tripId: TRIP, page: null, showDriver: false }),
    );
  });

  it('reads the trip again when the passenger view says it changed', async () => {
    mockRespond = () => Promise.resolve(ok(requesterPage));
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(lastPassenger()).toBeDefined());
    const onChanged = lastPassenger()?.['onChanged'] as () => void;
    await act(() => {
      onChanged();
    });
    await waitFor(() => expect(mockCalls).toHaveLength(2));
  });

  it('tells the passenger view once a read has answered since its write, not while reads fail', async () => {
    let answer = (): Promise<Answer> =>
      Promise.resolve({
        data: null,
        error: { code: 'PT404', message: 'not_found' },
        status: 404,
      });
    mockRespond = () => answer();
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(lastPassenger()).toMatchObject({ page: null }));
    const call = (name: 'onChanged') => (lastPassenger()?.[name] as () => void)();
    const missing = answer;
    answer = () =>
      Promise.resolve({
        data: null,
        error: { message: 'TypeError: Network request failed' },
        status: 0,
      });
    await act(() => call('onChanged'));
    await waitFor(() => expect(lastPassenger()).toMatchObject({ unreadWrite: true }));
    expect(lastPassenger()).toMatchObject({ readSinceWrite: false });
    answer = missing;
    await act(() => call('onChanged'));
    await waitFor(() => expect(lastPassenger()).toMatchObject({ readSinceWrite: true }));
  });

  describe("a requester's page while it stays open (05 §8: no trip topic, so the member's own)", () => {
    it('reads again on a new notification: an accepted request shows the booked page', async () => {
      mockRespond = () => Promise.resolve(ok(requesterPage));
      await renderWithI18n(<TripRoute />);
      await waitFor(() =>
        expect(lastPassenger()).toMatchObject({ page: { relation: 'requester' } }),
      );
      await act(() => {
        mockFocus?.();
      });
      mockRespond = () => Promise.resolve(ok(passengerPage));
      await act(() => signalNotification());
      await waitFor(() =>
        expect(lastPassenger()).toMatchObject({ page: { relation: 'passenger' } }),
      );
      expect(mockCalls).toHaveLength(2);
    });

    it('reads again when the app comes back to the front', async () => {
      const listeners = new Set<(state: string) => void>();
      jest.spyOn(AppState, 'addEventListener').mockImplementation(((
        _type: string,
        listener: (state: string) => void,
      ) => {
        listeners.add(listener);
        return { remove: () => listeners.delete(listener) };
      }) as never);
      mockRespond = () => Promise.resolve(ok(requesterPage));
      await renderWithI18n(<TripRoute />);
      await waitFor(() =>
        expect(lastPassenger()).toMatchObject({ page: { relation: 'requester' } }),
      );
      await act(() => {
        mockFocus?.();
      });
      await act(() => listeners.forEach((listener) => listener('background')));
      expect(mockCalls).toHaveLength(1);
      await act(() => listeners.forEach((listener) => listener('active')));
      await waitFor(() => expect(mockCalls).toHaveLength(2));
    });

    it("a driver's page does too: a new request reaches the user: topic alone, the trip topic says nothing of it", async () => {
      await renderWithI18n(<TripRoute />);
      await screen.findByRole('button', { name: 'Edit trip' });
      await act(() => mockFocus?.());
      await act(() => signalNotification());
      await waitFor(() => expect(mockCalls).toHaveLength(2));
    });

    /** A get_trip whose answer the test gives. */
    function held() {
      let answer: (value: Answer) => void = () => undefined;
      mockRespond = () => new Promise<Answer>((resolve) => (answer = resolve));
      return (value: Answer) => act(() => answer(value));
    }
    const inView = () =>
      act(() => {
        mockFocus?.();
      });

    it('reads again for a notification that came while the first read was out', async () => {
      const answer = held();
      await renderWithI18n(<TripRoute />);
      await inView();
      await act(() => signalNotification());
      expect(mockCalls).toHaveLength(1);
      await answer(ok(requesterPage));
      await waitFor(() => expect(mockCalls).toHaveLength(2));
    });

    it('reads again for a notification that came during the read after a send', async () => {
      mockRespond = () => Promise.resolve(raised('not_found', 404, { field: 'trip_id' }));
      await renderWithI18n(<TripRoute />);
      await waitFor(() => expect(mockPassenger).toHaveBeenCalled());
      await inView();
      const answer = held();
      await act(() => (lastPassenger()?.['onChanged'] as () => void)());
      await act(() => signalNotification());
      expect(mockCalls).toHaveLength(2);
      await answer(ok(requesterPage));
      await waitFor(() => expect(mockCalls).toHaveLength(3));
    });

    it('reads again when the read after a send got no answer and the page still shows it pending', async () => {
      mockRespond = () => Promise.resolve(raised('not_found', 404, { field: 'trip_id' }));
      await renderWithI18n(<TripRoute />);
      await waitFor(() => expect(mockPassenger).toHaveBeenCalled());
      await inView();
      mockRespond = () => Promise.resolve(noAnswer);
      await act(() => (lastPassenger()?.['onChanged'] as () => void)());
      await waitFor(() => expect(lastPassenger()?.['unreadWrite']).toBe(true));
      mockRespond = () => Promise.resolve(ok(passengerPage));
      await act(() => signalNotification());
      await waitFor(() =>
        expect(lastPassenger()).toMatchObject({ page: { relation: 'passenger' } }),
      );
    });

    it('reads nothing while another screen covers the page', async () => {
      mockRespond = () => Promise.resolve(ok(requesterPage));
      await renderWithI18n(<TripRoute />);
      await waitFor(() =>
        expect(lastPassenger()).toMatchObject({ page: { relation: 'requester' } }),
      );
      let leave: void | (() => void);
      await act(() => {
        leave = mockFocus?.();
      });
      await act(() => {
        leave?.();
      });
      await act(() => signalNotification());
      expect(mockCalls).toHaveLength(1);
      // Back in view it reads again.
      await inView();
      await waitFor(() => expect(mockCalls.length).toBeGreaterThan(1));
    });
  });

  it('makes no call for an id that is not a UUID, and shows no page', async () => {
    mockParams = { tripId: 'not-a-trip' };
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(lastPassenger()).toMatchObject({ page: null }));
    expect(mockCalls).toEqual([]);
  });

  it('shows an error with Try again, which reads again', async () => {
    mockRespond = () => Promise.resolve(noAnswer);
    await renderWithI18n(<TripRoute />);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    // The first read, and its one silent retry (useTrip).
    expect(mockCalls).toHaveLength(2);
    mockRespond = () => Promise.resolve(ok(driverPage));
    await fireEvent.press(retry);
    expect(await screen.findByText(/^Leaves \d\d:\d\d · at CST by \d\d:\d\d$/)).toBeOnTheScreen();
    expect(mockCalls).toHaveLength(3);
  });

  it('an error has Get help, which opens M67 (B26)', async () => {
    mockRespond = () => Promise.resolve(noAnswer);
    await renderWithI18n(<TripRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Get help' }));
    expect(mockPush).toHaveBeenLastCalledWith('/help');
  });

  describe("the trip's topic (B38; 05 §8, D7)", () => {
    it("joins the driver's trip topic and reads the trip again when it says the trip changed", async () => {
      await renderWithI18n(<TripRoute />);
      await screen.findByRole('button', { name: 'Edit trip' });
      await act(() => mockFocus?.());
      expect(mockSubscribe).toHaveBeenCalledTimes(1);
      expect(mockSubscribe.mock.calls[0]?.[0]).toBe(TRIP);
      expect(mockCalls).toHaveLength(1);
      const topic = mockSubscribe.mock.calls[0]?.[1];
      await act(() => topic?.onUpdated({ tripId: TRIP, editSeq: 2, routeVersion: 0 }));
      await waitFor(() => expect(mockCalls).toHaveLength(2));
      await act(() => topic?.onStatus('joined'));
      await waitFor(() => expect(mockCalls).toHaveLength(3));
      expect(mockCalls.map(({ name }) => name)).toEqual(['get_trip', 'get_trip', 'get_trip']);
    });

    it("joins a booked passenger's trip topic too", async () => {
      mockRespond = () => Promise.resolve(ok(passengerPage));
      await renderWithI18n(<TripRoute />);
      await waitFor(() =>
        expect(lastPassenger()).toMatchObject({ page: { relation: 'passenger' } }),
      );
      await act(() => mockFocus?.());
      expect(mockSubscribe).toHaveBeenCalledTimes(1);
      expect(mockSubscribe.mock.calls[0]?.[0]).toBe(TRIP);
    });

    it("joins no topic for a requester: the server lets in only the trip's driver and passengers", async () => {
      mockRespond = () => Promise.resolve(ok(requesterPage));
      await renderWithI18n(<TripRoute />);
      await waitFor(() =>
        expect(lastPassenger()).toMatchObject({ page: { relation: 'requester' } }),
      );
      await act(() => mockFocus?.());
      expect(mockSubscribe).not.toHaveBeenCalled();
      // The page still reads again when it comes back into view.
      await act(() => mockFocus?.());
      await waitFor(() => expect(mockCalls).toHaveLength(2));
      expect(mockSubscribe).not.toHaveBeenCalled();
    });

    it('joins no topic while the first read is out', async () => {
      mockRespond = () => new Promise(() => undefined);
      await renderWithI18n(<TripRoute />);
      await act(() => mockFocus?.());
      expect(mockSubscribe).not.toHaveBeenCalled();
    });

    it('joins no topic for not_found', async () => {
      mockRespond = () => Promise.resolve(raised('not_found', 404, { field: 'trip_id' }));
      await renderWithI18n(<TripRoute />);
      await waitFor(() => expect(mockPassenger).toHaveBeenCalled());
      await act(() => mockFocus?.());
      expect(mockSubscribe).not.toHaveBeenCalled();
    });
  });

  it('opens Find passengers (M28) from its row', async () => {
    await renderWithI18n(<TripRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Find passengers' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/trip/[tripId]/passengers',
      params: { tripId: TRIP },
    });
  });

  describe("the driver's Edit trip and Cancel trip (B36 part 4c)", () => {
    const lateTerms = {
      free: false,
      reason: 'late',
      counts_as_late: true,
      fee_minor: null,
      reason_required: true,
      passengers_affected: 1,
    };
    const byName =
      (answers: Record<string, () => Answer>) =>
      (call: Call): Promise<Answer> =>
        Promise.resolve((answers[call.name] ?? (() => raised('unexpected', 500)))());

    it('opens Edit trip (M30) from its row', async () => {
      await renderWithI18n(<TripRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Edit trip' }));
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/trip/[tripId]/edit',
        params: { tripId: TRIP },
      });
    });

    it('reads the trip again when the page comes back into view, not on its first focus', async () => {
      await renderWithI18n(<TripRoute />);
      await screen.findByRole('button', { name: 'Edit trip' });
      await act(() => mockFocus?.());
      expect(mockCalls).toHaveLength(1);
      await act(() => mockFocus?.());
      await waitFor(() => expect(mockCalls).toHaveLength(2));
    });

    it("cancels with the server's terms: the reason and the late acknowledgement, then reads the trip again", async () => {
      mockRespond = byName({
        get_trip: () => ok(driverPage),
        get_cancel_terms: () => ok(lateTerms),
        cancel_trip: () => ok({ cancelled_trip_ids: [TRIP], late: true, refunded_bookings: 1 }),
      });
      await renderWithI18n(<TripRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Cancel trip' }));
      expect(await screen.findByRole('header', { name: 'Cancel your trip?' })).toBeOnTheScreen();
      expect(mockCalls[1]).toMatchObject({
        name: 'get_cancel_terms',
        args: { p_trip_id: TRIP, p_scope: 'occurrence' },
      });
      await fireEvent.press(await screen.findByRole('radio', { name: 'Car problem' }));
      mockRespond = byName({
        get_trip: () => ok({ ...driverPage, status: 'cancelled', edit_seq: 2 }),
        cancel_trip: () => ok({ cancelled_trip_ids: [TRIP], late: true, refunded_bookings: 1 }),
      });
      await fireEvent.press(screen.getByRole('button', { name: /^Cancel trip: / }));
      expect(mockCalls[2]).toMatchObject({
        name: 'cancel_trip',
        args: {
          p_trip_id: TRIP,
          p_scope: 'occurrence',
          p_reason_code: 'car_problem',
          p_ack_late: true,
          p_client_request_id: '00000001-0000-4000-8000-000000000000',
        },
      });
      expect(await screen.findByText('Cancelled')).toBeOnTheScreen();
      expect(mockCalls[3]).toMatchObject({ name: 'get_trip' });
      expect(screen.queryByRole('header', { name: 'Cancel your trip?' })).toBeNull();
    });

    it('keeps the trip with Keep my trip, sending nothing', async () => {
      mockRespond = byName({
        get_trip: () => ok(driverPage),
        get_cancel_terms: () =>
          ok({
            ...lateTerms,
            reason: 'window',
            free: true,
            counts_as_late: false,
            reason_required: false,
          }),
      });
      await renderWithI18n(<TripRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Cancel trip' }));
      await fireEvent.press(await screen.findByRole('button', { name: 'Keep my trip' }));
      expect(mockCalls.map((c) => c.name)).toEqual(['get_trip', 'get_cancel_terms']);
      expect(screen.queryByRole('header', { name: 'Cancel your trip?' })).toBeNull();
    });

    it('reads the trip again when the cancel is refused with invalid_state (05 §4.4)', async () => {
      mockRespond = byName({
        get_trip: () => ok(driverPage),
        get_cancel_terms: () =>
          ok({
            ...lateTerms,
            reason: 'window',
            free: true,
            counts_as_late: false,
            reason_required: false,
          }),
        cancel_trip: () => raised('invalid_state', 409, { state: 'in_progress' }),
      });
      await renderWithI18n(<TripRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Cancel trip' }));
      await fireEvent.press(await screen.findByRole('button', { name: /^Cancel trip: / }));
      await waitFor(() =>
        expect(mockCalls.map((c) => c.name)).toEqual([
          'get_trip',
          'get_cancel_terms',
          'cancel_trip',
          'get_trip',
        ]),
      );
    });

    it('shows a refused cancel in the sheet, and reads the terms again when they changed', async () => {
      mockRespond = byName({
        get_trip: () => ok(driverPage),
        get_cancel_terms: () =>
          ok({
            ...lateTerms,
            reason: 'window',
            free: true,
            counts_as_late: false,
            reason_required: false,
          }),
        cancel_trip: () => raised('late_fee_not_acknowledged', 409),
      });
      await renderWithI18n(<TripRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Cancel trip' }));
      await fireEvent.press(await screen.findByRole('button', { name: /^Cancel trip: / }));
      expect(
        await screen.findByText('This counts as a late cancellation. Confirm to cancel anyway.'),
      ).toBeOnTheScreen();
      await waitFor(() =>
        expect(mockCalls.map((c) => c.name)).toEqual([
          'get_trip',
          'get_cancel_terms',
          'cancel_trip',
          'get_cancel_terms',
        ]),
      );
      expect(screen.getByRole('header', { name: 'Cancel your trip?' })).toBeOnTheScreen();
    });

    describe('a weekly trip (S0-111)', () => {
      const SERIES = '5e6f7a8b-9c0d-4e1f-8a3b-4c5d6e7f8a9b';
      // Still to leave on any day the tests run: a Monday years ahead.
      const nextPage = {
        ...driverPage,
        departure_at: '2099-01-05T05:30:00+00:00',
        latest_arrival_at: '2099-01-05T06:10:00+00:00',
        planned_arrival_at: '2099-01-05T05:52:00+00:00',
      };
      const freeTerms = {
        ...lateTerms,
        reason: 'window',
        free: true,
        counts_as_late: false,
        reason_required: false,
      };
      const ended = {
        series_id: SERIES,
        status: 'ended',
        cancelled_trip_ids: [TRIP],
        late: false,
        refunded_bookings: 1,
      };
      const open = async () => {
        await renderWithI18n(<TripRoute />);
        await fireEvent.press(await screen.findByRole('button', { name: 'Cancel trip' }));
        return screen.findByRole('radio', { name: 'Every Monday from now on' });
      };
      beforeEach(() => {
        mockSeriesRows = [
          { series: { id: SERIES, weekdays: [1], status: 'active', edit_seq: 1, ...TEMPLATE } },
        ];
      });
      afterEach(() => {
        mockSeriesRows = [{ series: null }];
        mockSeriesHangs = false;
      });

      it('cancels only this day unless the driver chooses every week', async () => {
        mockRespond = byName({
          get_trip: () => ok(nextPage),
          get_cancel_terms: () => ok(freeTerms),
          cancel_trip: () => ok({ cancelled_trip_ids: [TRIP], late: false, refunded_bookings: 0 }),
        });
        await open();
        expect(screen.getByRole('radio', { name: 'Only Mon 5 Jan' })).toBeChecked();
        await fireEvent.press(await screen.findByRole('button', { name: /^Cancel trip: / }));
        await waitFor(() => expect(mockCalls.map((c) => c.name)).toContain('cancel_trip'));
        expect(mockCalls.map((c) => c.name)).not.toContain('end_trip_series');
      });

      it('stops the weekly trip with end_trip_series, saying what stops', async () => {
        mockRespond = byName({
          get_trip: () => ok(nextPage),
          get_cancel_terms: () => ok(freeTerms),
          end_trip_series: () => ok(ended),
        });
        await fireEvent.press(await open());
        expect(screen.getByText(/^Your weekly Monday trip stops\./)).toBeOnTheScreen();
        await fireEvent.press(screen.getByRole('button', { name: /^Cancel trip: Your weekly/ }));
        await waitFor(() =>
          expect(mockCalls.find((c) => c.name === 'end_trip_series')?.args).toMatchObject({
            p_series_id: SERIES,
            p_cancel_materialised: true,
            p_ack_late: false,
          }),
        );
        await waitFor(() =>
          expect(screen.queryByRole('header', { name: 'Cancel your trip?' })).toBeNull(),
        );
      });

      it('asks the reason when another of its trips is late, then sends the acknowledgement', async () => {
        mockRespond = byName({
          get_trip: () => ok(nextPage),
          get_cancel_terms: () => ok(freeTerms),
          end_trip_series: () => raised('late_fee_not_acknowledged', 409),
        });
        await fireEvent.press(await open());
        await fireEvent.press(screen.getByRole('button', { name: /^Cancel trip: / }));
        await fireEvent.press(await screen.findByRole('radio', { name: 'Illness' }));
        expect(
          screen.getByText('This counts as a late cancellation on your record.'),
        ).toBeOnTheScreen();
        mockRespond = byName({
          get_trip: () => ok(nextPage),
          get_cancel_terms: () => ok(freeTerms),
          end_trip_series: () => ok({ ...ended, late: true }),
        });
        await fireEvent.press(screen.getByRole('button', { name: /^Cancel trip: / }));
        await waitFor(() =>
          expect(mockCalls.filter((c) => c.name === 'end_trip_series')[1]?.args).toMatchObject({
            p_reason_code: 'illness',
            p_ack_late: true,
          }),
        );
      });

      it('keeps wrapped scope chips 48 dp apart', async () => {
        mockRespond = byName({
          get_trip: () => ok(nextPage),
          get_cancel_terms: () => ok(freeTerms),
        });
        await open();
        expect(screen.getByTestId('trip.cancel.scopes')).toHaveStyle({ rowGap: 16 });
      });

      it('starts on this day again each time the sheet opens', async () => {
        mockRespond = byName({
          get_trip: () => ok(nextPage),
          get_cancel_terms: () => ok(freeTerms),
        });
        await fireEvent.press(await open());
        await fireEvent.press(screen.getByRole('button', { name: 'Keep my trip' }));
        await fireEvent.press(screen.getByRole('button', { name: 'Cancel trip' }));
        expect(await screen.findByRole('radio', { name: 'Only Mon 5 Jan' })).toBeChecked();
        expect(screen.getByRole('radio', { name: 'Every Monday from now on' })).not.toBeChecked();
      });

      it("never shows the last opening's series while the new read runs", async () => {
        mockRespond = byName({
          get_trip: () => ok(nextPage),
          get_cancel_terms: () => ok(freeTerms),
        });
        await open();
        await fireEvent.press(screen.getByRole('button', { name: 'Keep my trip' }));
        mockSeriesHangs = true;
        await fireEvent.press(screen.getByRole('button', { name: 'Cancel trip' }));
        await screen.findByRole('button', { name: /^Cancel trip: / });
        expect(screen.queryByRole('radio', { name: /from now on/ })).toBeNull();
      });

      it('offers no scope on a trip whose departure has passed', async () => {
        mockRespond = byName({
          get_trip: () => ok(driverPage),
          get_cancel_terms: () => ok(freeTerms),
        });
        await renderWithI18n(<TripRoute />);
        await fireEvent.press(await screen.findByRole('button', { name: 'Cancel trip' }));
        await screen.findByRole('button', { name: /^Cancel trip: / });
        expect(screen.queryByRole('radio', { name: /from now on/ })).toBeNull();
      });

      it('offers no scope when the trip left while the page stayed open', async () => {
        mockRespond = byName({
          get_trip: () => ok(nextPage),
          get_cancel_terms: () => ok(freeTerms),
        });
        await renderWithI18n(<TripRoute />);
        const cancel = await screen.findByRole('button', { name: 'Cancel trip' });
        jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
        jest.setSystemTime(new Date('2099-01-05T05:30:05+00:00'));
        await fireEvent.press(cancel);
        await screen.findByRole('button', { name: /^Cancel trip: / });
        expect(screen.queryByRole('radio', { name: /from now on/ })).toBeNull();
        jest.useRealTimers();
      });

      it('does not stop the series when the trip left while the sheet stayed open', async () => {
        mockRespond = byName({
          get_trip: () => ok(nextPage),
          get_cancel_terms: () => ok(freeTerms),
        });
        await fireEvent.press(await open());
        await fireEvent.press(screen.getByRole('radio', { name: 'Every Monday from now on' }));
        jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
        jest.setSystemTime(new Date('2099-01-05T05:30:05+00:00'));
        await fireEvent.press(screen.getByRole('button', { name: /^Cancel trip: / }));
        expect(mockCalls.filter((c) => c.name === 'end_trip_series')).toHaveLength(0);
        jest.useRealTimers();
      });

      it('offers no scope once the weekly trip has ended', async () => {
        mockSeriesRows = [
          { series: { id: SERIES, weekdays: [1], status: 'ended', edit_seq: 1, ...TEMPLATE } },
        ];
        mockRespond = byName({
          get_trip: () => ok(nextPage),
          get_cancel_terms: () => ok(freeTerms),
        });
        await renderWithI18n(<TripRoute />);
        await fireEvent.press(await screen.findByRole('button', { name: 'Cancel trip' }));
        await screen.findByRole('button', { name: /^Cancel trip: / });
        expect(screen.queryByRole('radio', { name: /from now on/ })).toBeNull();
      });
    });
  });

  describe("the driver's Remove passenger (B36)", () => {
    const BOOKING = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
    const SEAT = {
      booking_id: BOOKING,
      status: 'confirmed',
      pickup_seq: 1,
      at_pickup_at: null,
      boarded_at: null,
      here_opens_at: '2026-12-16T05:00:00+00:00',
      absent_opens_at: '2026-12-16T05:40:00+00:00',
      rider: {
        id: '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a',
        first_name: 'Léa',
        last_name: 'Azar',
        verified: false,
      },
    };
    const withSeat = { ...driverPage, seats: [SEAT] };
    const terms = {
      free: true,
      reason: 'window',
      counts_as_late: false,
      fee_minor: null,
      reason_required: false,
      passengers_affected: null,
    };
    const lateTerms = {
      ...terms,
      free: false,
      reason: 'late',
      counts_as_late: true,
      reason_required: true,
    };
    const byName =
      (answers: Record<string, () => Answer>) =>
      (call: Call): Promise<Answer> =>
        Promise.resolve((answers[call.name] ?? (() => raised('unexpected', 500)))());

    it("removes a passenger with the server's terms, then reads the trip again", async () => {
      mockRespond = byName({
        get_trip: () => ok(withSeat),
        get_cancel_terms: () => ok(lateTerms),
        remove_passenger: () =>
          ok({ booking_id: BOOKING, status: 'cancelled_by_driver', late: true }),
      });
      await renderWithI18n(<TripRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Remove Léa Azar' }));
      expect(await screen.findByRole('header', { name: 'Remove Léa Azar?' })).toBeOnTheScreen();
      expect(mockCalls[1]).toMatchObject({
        name: 'get_cancel_terms',
        args: { p_booking_id: BOOKING, p_scope: 'occurrence' },
      });
      await fireEvent.press(await screen.findByRole('radio', { name: 'Illness' }));
      await fireEvent.press(screen.getByRole('button', { name: /^Remove passenger: / }));
      expect(mockCalls[2]).toMatchObject({
        name: 'remove_passenger',
        args: {
          p_booking_id: BOOKING,
          p_scope: 'occurrence',
          p_reason_code: 'illness',
          p_ack_late: true,
        },
      });
      await waitFor(() => expect(mockCalls[3]).toMatchObject({ name: 'get_trip' }));
      expect(screen.queryByRole('header', { name: 'Remove Léa Azar?' })).toBeNull();
    });

    it('keeps the passenger with Keep passenger, sending nothing', async () => {
      mockRespond = byName({ get_trip: () => ok(withSeat), get_cancel_terms: () => ok(terms) });
      await renderWithI18n(<TripRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Remove Léa Azar' }));
      await fireEvent.press(await screen.findByRole('button', { name: 'Keep passenger' }));
      expect(mockCalls.map((c) => c.name)).toEqual(['get_trip', 'get_cancel_terms']);
    });

    it('shows a refusal in the sheet and reads the terms again when they changed', async () => {
      mockRespond = byName({
        get_trip: () => ok(withSeat),
        get_cancel_terms: () => ok(terms),
        remove_passenger: () => raised('late_fee_not_acknowledged', 409),
      });
      await renderWithI18n(<TripRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Remove Léa Azar' }));
      await fireEvent.press(await screen.findByRole('button', { name: /^Remove passenger: / }));
      await waitFor(() =>
        expect(mockCalls.map((c) => c.name)).toEqual([
          'get_trip',
          'get_cancel_terms',
          'remove_passenger',
          'get_cancel_terms',
        ]),
      );
      expect(screen.getByRole('header', { name: 'Remove Léa Azar?' })).toBeOnTheScreen();
    });

    it('sends no late acknowledgement for a removal that is not late, and shows another refusal as its sentence without reading the terms again', async () => {
      mockRespond = byName({
        get_trip: () => ok(withSeat),
        get_cancel_terms: () => ok(terms),
        remove_passenger: () => raised('not_found', 404),
      });
      await renderWithI18n(<TripRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Remove Léa Azar' }));
      await fireEvent.press(await screen.findByRole('button', { name: /^Remove passenger: / }));
      expect(await screen.findByTestId('trip.cancel.refusal')).toBeOnTheScreen();
      expect(mockCalls[2]).toMatchObject({
        name: 'remove_passenger',
        args: { p_ack_late: false },
      });
      expect(mockCalls[2]?.args).not.toHaveProperty('p_reason_code');
      expect(mockCalls.map((c) => c.name)).toEqual([
        'get_trip',
        'get_cancel_terms',
        'remove_passenger',
      ]);
    });

    it('reads the trip again when the removal is refused with invalid_state (05 §4.4)', async () => {
      mockRespond = byName({
        get_trip: () => ok(withSeat),
        get_cancel_terms: () => ok(terms),
        remove_passenger: () => raised('invalid_state', 409, { state: 'cancelled' }),
      });
      await renderWithI18n(<TripRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Remove Léa Azar' }));
      await fireEvent.press(await screen.findByRole('button', { name: /^Remove passenger: / }));
      await waitFor(() =>
        expect(mockCalls.map((c) => c.name)).toEqual([
          'get_trip',
          'get_cancel_terms',
          'remove_passenger',
          'get_trip',
        ]),
      );
    });

    it('says what it is checking while the terms come', async () => {
      mockRespond = (call) =>
        call.name === 'get_cancel_terms'
          ? new Promise<Answer>(() => undefined)
          : byName({ get_trip: () => ok(withSeat) })(call);
      await renderWithI18n(<TripRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Remove Léa Azar' }));
      expect(
        await screen.findByText('Checking what removing this passenger means…'),
      ).toBeOnTheScreen();
    });

    it('offers the removal while the trip is boarding too', async () => {
      mockRespond = byName({
        get_trip: () => ok({ ...withSeat, status: 'boarding' }),
        get_cancel_terms: () => ok(terms),
      });
      await renderWithI18n(<TripRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Remove Léa Azar' }));
      expect(await screen.findByRole('header', { name: 'Remove Léa Azar?' })).toBeOnTheScreen();
    });

    it('shows the passenger wording of the reason text while a removal asks for one', async () => {
      mockRespond = byName({ get_trip: () => ok(withSeat), get_cancel_terms: () => ok(lateTerms) });
      await renderWithI18n(<TripRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Remove Léa Azar' }));
      expect(await screen.findByText('Shown to Léa Azar.')).toBeOnTheScreen();
      expect(screen.queryByText('Shown to your passengers.')).toBeNull();
    });
  });
});

// 05 §4.1 S-ERR: "with data loaded earlier, the data stays" under an acting error strip with Try again.
describe('TripRoute when a later read gets no answer', () => {
  const cancelTerms = {
    free: true,
    reason: 'window',
    counts_as_late: false,
    fee_minor: null,
    reason_required: false,
    passengers_affected: 1,
  };
  async function readAgain() {
    await act(() => mockFocus?.());
    await act(() => mockFocus?.());
  }

  it("keeps the driver's sheet and says it could not refresh; Try again reads and clears it", async () => {
    await renderWithI18n(<TripRoute />);
    await screen.findByRole('button', { name: 'Edit trip' });
    mockRespond = () => Promise.resolve(noAnswer);
    await readAgain();
    const retry = await screen.findByRole('button', { name: /Couldn't refresh\..*Try again/ });
    expect(screen.getByText('This may not show your latest change.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Edit trip' })).toBeOnTheScreen();
    mockRespond = () => Promise.resolve(ok(driverPage));
    await fireEvent.press(retry);
    await waitFor(() => expect(screen.queryByText("Couldn't refresh.")).toBeNull());
  });

  it('says nothing of a refresh while the reads are answered', async () => {
    await renderWithI18n(<TripRoute />);
    await screen.findByRole('button', { name: 'Edit trip' });
    await readAgain();
    expect(screen.queryByText("Couldn't refresh.")).toBeNull();
  });

  it("still shows the server's refusal of a later read", async () => {
    await renderWithI18n(<TripRoute />);
    await screen.findByRole('button', { name: 'Edit trip' });
    mockRespond = () => Promise.resolve(raised('account_inactive', 403));
    await readAgain();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Edit trip' })).toBeNull());
  });

  it("hands the passenger's view the same strip", async () => {
    mockRespond = () => Promise.resolve(ok(passengerPage));
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(lastPassenger()).toMatchObject({ page: { id: TRIP } }));
    expect(lastPassenger()?.['notice']).toBeUndefined();
    mockRespond = () => Promise.resolve(noAnswer);
    await readAgain();
    await waitFor(() => expect(lastPassenger()?.['notice']).toBeDefined());
    expect(lastPassenger()).toMatchObject({ page: { id: TRIP } });
  });

  it('a cancel that worked, then a read with no answer, says it is saved', async () => {
    mockRespond = (call) =>
      Promise.resolve(ok(call.name === 'get_trip' ? driverPage : cancelTerms));
    await renderWithI18n(<TripRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Cancel trip' }));
    const confirm = await screen.findByRole('button', { name: /^Cancel trip: / });
    mockRespond = (call) =>
      Promise.resolve(
        call.name === 'cancel_trip'
          ? ok({ cancelled_trip_ids: [TRIP], late: false, refunded_bookings: 0 })
          : noAnswer,
      );
    await fireEvent.press(confirm);
    expect(
      await screen.findByRole('button', { name: /Your change is saved\..*Try again/ }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Cancel your trip?' })).toBeNull();
    // The trip read again is the server's own, so nothing is left to say.
    mockRespond = () => Promise.resolve(ok({ ...driverPage, status: 'cancelled', edit_seq: 2 }));
    await fireEvent.press(screen.getByRole('button', { name: /Your change is saved/ }));
    expect(await screen.findByText('Cancelled')).toBeOnTheScreen();
    expect(screen.queryByText('Your change is saved.')).toBeNull();
    // A later failure is not about that change any more.
    mockRespond = () => Promise.resolve(noAnswer);
    await readAgain();
    expect(await screen.findByText("Couldn't refresh.")).toBeOnTheScreen();
    expect(screen.queryByText('Your change is saved.')).toBeNull();
  });

  it('a driver cancel refused as out of date, then no answer, claims nothing was saved', async () => {
    mockRespond = (call) =>
      Promise.resolve(ok(call.name === 'get_trip' ? driverPage : cancelTerms));
    await renderWithI18n(<TripRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Cancel trip' }));
    const confirm = await screen.findByRole('button', { name: /^Cancel trip: / });
    mockRespond = (call) =>
      Promise.resolve(
        call.name === 'cancel_trip'
          ? raised('invalid_state', 409, { state: 'in_progress' })
          : noAnswer,
      );
    await fireEvent.press(confirm);
    expect(await screen.findByText("Couldn't refresh.")).toBeOnTheScreen();
    expect(screen.queryByText('Your change is saved.')).toBeNull();
  });

  // A prospect's get_trip is not_found: the page shown is the find session's.
  const unknown = raised('not_found', 404, { field: 'trip_id' });
  const noticeText = () =>
    (lastPassenger()?.['notice'] as { props: { text: string } } | undefined)?.props.text;

  it('a refusal that reads the trip again, then no answer, claims nothing was saved', async () => {
    mockRespond = () => Promise.resolve(ok(requesterPage));
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(mockPassenger).toHaveBeenCalled());
    mockRespond = () => Promise.resolve(noAnswer);
    // Withdraw answered invalid_state (PassengerTrip's own test): the page asks for a read only.
    await act(() => (lastPassenger()?.['onClosed'] as () => void)());
    await waitFor(() => expect(noticeText()).toBe("Couldn't refresh."));
    expect(lastPassenger()?.['unreadWrite']).toBe(false);
  });

  it("keeps a prospect's page, and says a request that worked is saved", async () => {
    mockRespond = () => Promise.resolve(unknown);
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(mockPassenger).toHaveBeenCalled());
    mockRespond = () => Promise.resolve(noAnswer);
    await act(() => (lastPassenger()?.['onChanged'] as () => void)());
    await waitFor(() => expect(noticeText()).toBe('Your change is saved.'));
    expect(lastPassenger()?.['unreadWrite']).toBe(true);
    // Once a read answers, nothing is unread any more, also when a later one fails.
    mockRespond = () => Promise.resolve(unknown);
    await readAgain();
    await waitFor(() => expect(lastPassenger()?.['notice']).toBeUndefined());
    mockRespond = () => Promise.resolve(noAnswer);
    await readAgain();
    await waitFor(() => expect(noticeText()).toBe("Couldn't refresh."));
    expect(lastPassenger()?.['unreadWrite']).toBe(false);
    expect(screen.queryByTestId('trip.error')).toBeNull();
  });

  it("keeps a prospect's page when coming back into view gets no answer", async () => {
    mockRespond = () => Promise.resolve(unknown);
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(mockPassenger).toHaveBeenCalled());
    mockRespond = () => Promise.resolve(noAnswer);
    await readAgain();
    await waitFor(() => expect(noticeText()).toBe("Couldn't refresh."));
    expect(screen.queryByTestId('trip.error')).toBeNull();
  });
});

describe('TripRoute, the way to the trip day (05 M26 Actions, from T-60)', () => {
  const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
  const leaving = (minutes: number, status = 'scheduled') => {
    mockRespond = () =>
      Promise.resolve(
        ok({
          ...driverPage,
          status,
          departure_at: inMinutes(minutes),
          latest_arrival_at: inMinutes(minutes + 40),
          planned_arrival_at: inMinutes(minutes + 22),
        }),
      );
  };
  const openDay = () => screen.queryByRole('button', { name: 'Open trip day' });

  it.each(['scheduled', 'boarding', 'in_progress', 'arrived'])(
    "opens M36 from the driver's page of a %s trip within the hour",
    async (status) => {
      leaving(30, status);
      await renderWithI18n(<TripRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Open trip day' }));
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/trip/[tripId]/day',
        params: { tripId: TRIP },
      });
    },
  );

  it.each([
    ['more than an hour ahead', 90, 'scheduled'],
    ['cancelled', 30, 'cancelled'],
    ['completed', -90, 'completed'],
  ])('offers no trip day for a trip %s', async (_case, minutes, status) => {
    leaving(minutes, status);
    await renderWithI18n(<TripRoute />);
    await screen.findByRole('header', { name: /To CST Mar Roukoz$/ });
    expect(openDay()).toBeNull();
  });

  it('shows the action on a page left open as the hour begins', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    try {
      leaving(61);
      await renderWithI18n(<TripRoute />);
      await screen.findByRole('button', { name: 'Edit trip' });
      expect(openDay()).toBeNull();
      await act(() => jest.advanceTimersByTimeAsync(90_000));
      expect(openDay()).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });
});

// B38b (05 §4.3 Pickup range): on the booked passenger's page the live pickup time replaces the planned one.
describe('TripRoute, the live pickup time', () => {
  it("hands a booked passenger's page the live time of their pickup", async () => {
    mockRespond = () => Promise.resolve(ok(passengerPage));
    mockLiveAt = new Date('2026-12-16T05:52:00Z');
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(lastPassenger()?.['livePickupAt']).toEqual(mockLiveAt));
    expect(mockLiveAsked).toMatchObject({ relation: 'passenger', id: TRIP });
  });

  it('asks for none on a requester page', async () => {
    mockRespond = () => Promise.resolve(ok(requesterPage));
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(lastPassenger()?.['page']).not.toBeNull());
    expect(mockLiveAsked).toBeNull();
  });
  // a page kept after a failed re-read may number the stops as they were: a time of it could be another rider's
  it('asks for none on a page kept after a re-read got no answer', async () => {
    mockRespond = () => Promise.resolve(ok(passengerPage));
    await renderWithI18n(<TripRoute />);
    await waitFor(() => expect(mockLiveAsked).toMatchObject({ relation: 'passenger' }));
    await act(() => mockFocus?.());
    mockRespond = () => Promise.resolve(noAnswer);
    await act(() => mockFocus?.());
    await waitFor(() => expect(lastPassenger()?.['notice']).toBeDefined());
    expect(mockLiveAsked).toBeNull();
  });
});
