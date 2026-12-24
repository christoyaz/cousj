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
jest.mock('../screens/PassengerTrip', () => ({
  PassengerTrip: (props: Record<string, unknown>) => mockPassenger(props),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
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

describe('TripRoute (M26 wired)', () => {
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
    mockRespond = () => Promise.resolve(ok(driverPage));
    await fireEvent.press(retry);
    expect(await screen.findByText(/^Leaves \d\d:\d\d · at CST by \d\d:\d\d$/)).toBeOnTheScreen();
    expect(mockCalls).toHaveLength(2);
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
});
