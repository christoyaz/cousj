// M26 for a passenger, wired (05 M26, M27, M35; S0-95, S0-110; B31): the trip page of a member who is not its
// driver. With get_trip's requester page it shows "Request pending" and Withdraw request; with none (get_trip
// answers not_found to a prospect) it shows the trip M23 showed (the find session) and Request a seat, which opens
// M27 in a sheet and sends create_ride_request with the searched point. After a send or a withdrawal the page asks
// its route to read get_trip again (onChanged). The driver row opens M35 in a sheet. A trip neither read knows is
// "no longer available". The writes are faked; the find session is the real one.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import type { PassengerTrip as BookedTrip, RequesterTrip, SearchTrip } from '@cousj/api-client';
import { renderWithI18n } from '../../../test/render';
import { forgetFind, rememberResults, startSearch, currentSearch } from '../../find';
import { PassengerTrip } from '../screens/PassengerTrip';

const styleOf = (el: { props: { style?: unknown } }) =>
  StyleSheet.flatten(el.props.style as object) as { bottom: number };

// list_my_trips answers the member's own Trips rows (the cancelled seat's page reads them); no rows by default.
let mockMyTrips: unknown[] | 'fail' = [];
const mockMyTripsCalls: string[] = [];
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }) },
    rpc: (name: string, args: { p_from: string; p_to: string }) => ({
      abortSignal: () => {
        mockMyTripsCalls.push(name);
        if (mockMyTrips === 'fail') return Promise.reject(new Error('offline'));
        const from = Date.parse(args.p_from);
        const to = Date.parse(args.p_to);
        const data = mockMyTrips.filter((r) => {
          const at = Date.parse((r as { departs_at: string }).departs_at);
          return at >= from && at < to;
        });
        return Promise.resolve({ data, error: null, status: 200 });
      },
    }),
  }),
}));

// The notifications sheet is the push lane's (its own suites prove when it opens); here only when this page asks.
const mockPrompt = jest.fn<undefined, [{ show: boolean; context: string; name?: string }]>();
jest.mock('../../notifications/NotificationsPromptHost', () => ({
  NotificationsPromptHost: (props: { show: boolean; context: string; name?: string }) => {
    mockPrompt(props);
    return null;
  },
}));

const mockRequest = jest.fn<Promise<unknown>, [unknown]>();
const mockWithdraw = jest.fn<Promise<unknown>, [string]>();
jest.mock('../request-mutations', () => ({
  useRequestSeat: () => ({ submitting: false, request: mockRequest }),
  useWithdrawRequest: () => ({ submitting: false, withdraw: mockWithdraw }),
}));

const mockCancel = jest.fn<
  Promise<unknown>,
  [{ bookingId: string; ackLate: boolean; weekly?: boolean }]
>();
let mockWeekly: unknown = { status: 'none' };
const mockWeeklyRefetch = jest.fn();
let mockTerms: unknown = { status: 'ready', terms: {} };
const mockRefetch = jest.fn();
jest.mock('../trip-writes', () => ({
  useBookingCancelTerms: () => ({ query: mockTerms, refetch: mockRefetch }),
  useWeeklySeat: () => ({ query: mockWeekly, refetch: mockWeeklyRefetch }),
  useCancelBooking: () => ({ submitting: false, cancel: mockCancel }),
}));

const mockKeep = jest.fn<Promise<unknown>, [{ bookingId: string; editSeq: number }]>();
let mockChange: unknown = { status: 'loading' };
const mockChangeRefetch = jest.fn();
const mockChangeRead = jest.fn<void, [string, number, boolean]>();
jest.mock('../useTripChange', () => ({
  useTripChange: (bookingId: string, editSeq: number, enabled: boolean) => {
    mockChangeRead(bookingId, editSeq, enabled);
    return { query: mockChange, refetch: mockChangeRefetch };
  },
  useKeepSeat: () => ({ submitting: false, keep: mockKeep }),
}));

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn() }),
}));

// M35 in the trip page reads the driver's card for the faculty (get_person_card).
const mockCard = jest.fn<unknown, [string]>(() => ({ status: 'notFound' }));
jest.mock('../../profile/profile-reads-queries', () => ({
  usePersonCard: (userId: string) => ({ query: mockCard(userId), retry: jest.fn() }),
}));

// The member's chats (useChats): the booked seat's chat is found by the trip, as the trip day finds it.
const mockChatsRetry = jest.fn();
let mockChatsFailed = false;
jest.mock('../../chat', () => ({
  ...jest.requireActual<object>('../../chat'),
  useChats: () => ({
    query: mockChatsFailed
      ? { status: 'error', error: { code: 'network' }, retrying: false }
      : {
          status: 'ready',
          conversations: [
            {
              id: 'chat-1',
              role: 'passenger',
              trip: { id: '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e' },
            },
          ],
        },
    retry: mockChatsRetry,
    refresh: jest.fn(),
  }),
}));

// The cost share's own read (get_trip_prices): nothing unless a test sets it; the line's rules are its own test.
const mockPriceRead = jest.fn(() => Promise.resolve({ data: [] as unknown[], error: null }));

// The car line's own read (get_trip_vehicle): no car here; what it shows is TripCar's own test.
const mockCarRead = jest.fn(() => Promise.resolve({ data: { car: null }, error: null }));
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  getFeatureFlag: () => Promise.resolve({ data: true, error: null }),
  getWalletSummary: () => mockWalletRead(),
  getTripVehicle: () => mockCarRead(),
  getTripPrices: () => mockPriceRead(),
}));

// The test wallet's lines under the price: no wallet unless a test gives one.
const noWallet = { eligible: false, paidRides: false, availableMinor: 0, heldMinor: 0 };
const mockWalletRead = jest.fn(() => Promise.resolve({ data: noWallet, error: null }));

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const CAMPUS = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const REQUEST = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const DRIVER = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const NOW = new Date('2026-12-15T16:00:00Z');
const PLACE = { label: 'Zouk Mosbeh, main road', lat: 33.96512, lng: 35.61234 };

const row: SearchTrip = {
  tripId: TRIP,
  routeVersion: 1,
  direction: 'to_campus',
  campusId: CAMPUS,
  departureAt: '2026-12-16T05:20:00+00:00',
  latestArrivalAt: '2026-12-16T05:55:00+00:00',
  seatsLeft: 2,
  homeLabel: 'Jounieh',
  seriesWeekdays: null,
  routeParts: ['wyzmEssnyE_@?'],
  driver: { firstName: 'Maya', lastName: 'Khoury', verified: true },
  estDetourS: 240,
  timeDeltaS: 0,
  routeFraction: 0.4,
  estPickupEtaAt: '2026-12-16T05:41:00+00:00',
  stops: [],
};

const page: RequesterTrip = {
  relation: 'requester',
  id: TRIP,
  status: 'scheduled',
  isFull: false,
  direction: 'to_campus',
  campus: { id: CAMPUS, code: 'CXA', shortName: 'CXA North Hill' },
  departureAt: '2026-12-16T05:20:00+00:00',
  latestArrivalAt: '2026-12-16T05:55:00+00:00',
  seatsLeft: 2,
  editSeq: 0,
  routeVersion: 1,
  notes: null,
  seriesWeekdays: null,
  routeParts: ['wyzmEssnyE_@?'],
  driver: { id: DRIVER, firstName: 'Maya', lastName: 'Khoury', verified: false },
  ends: [
    { kind: 'origin', label: 'Jounieh', point: null },
    { kind: 'destination', label: 'CXA North Hill', point: null },
  ],
  stops: [],
  myRequest: {
    id: REQUEST,
    pickupLabel: PLACE.label,
    pickup: { lat: PLACE.lat, lng: PLACE.lng },
    note: null,
    expiresAt: '2026-12-16T05:05:00+00:00',
  },
  estPickupEtaAt: '2026-12-16T05:41:00+00:00',
};

/** get_trip's page for a booked passenger (B38): Maya's seat, picked up at 07:40 in Beirut. */
const booked: BookedTrip = {
  relation: 'passenger',
  id: TRIP,
  status: 'scheduled',
  isFull: false,
  direction: 'to_campus',
  campus: { id: CAMPUS, code: 'CXA', shortName: 'CXA North Hill' },
  departureAt: '2026-12-16T05:20:00+00:00',
  latestArrivalAt: '2026-12-16T05:55:00+00:00',
  seatsLeft: 1,
  editSeq: 0,
  routeVersion: 1,
  notes: null,
  seriesWeekdays: null,
  boardingAt: null,
  startedAt: null,
  arrivedAt: null,
  driverStartedAt: null,
  route: null,
  stops: [],
  coRiders: [],
  driver: { id: DRIVER, firstName: 'Karim', lastName: 'Haddad', verified: true },
  myBooking: {
    id: REQUEST,
    status: 'confirmed',
    pickupLabel: PLACE.label,
    plannedEtaAt: '2026-12-16T05:40:00+00:00',
    promisedAt: '2026-12-16T05:45:00+00:00',
    changed: false,
    atPickupAt: null,
    boardedAt: null,
    driverReportOpensAt: '2026-12-16T06:00:00+00:00',
  },
};

function searched(found: SearchTrip = row, weekly = false) {
  startSearch({
    weekly,
    query: {
      direction: 'to_campus',
      campusId: CAMPUS,
      pin: { lat: PLACE.lat, lng: PLACE.lng },
      localDate: '2026-12-16',
      localTime: '07:55',
    },
    campus: { shortName: 'CXA North Hill', code: 'CXA' },
    place: PLACE,
  });
  const search = currentSearch();
  if (search === null) throw new Error('no search');
  rememberResults(search, [found]);
}

const NOTICE = 'the notice';

describe('PassengerTrip (M26, a passenger)', () => {
  beforeEach(() => {
    forgetFind();
    mockRequest.mockReset();
    mockWithdraw.mockReset();
    mockMyTrips = [];
    mockMyTripsCalls.length = 0;
  });

  it('a prospect: the trip M23 showed, then M27 sends the request with the searched point', async () => {
    searched();
    const onChanged = jest.fn();
    mockRequest.mockResolvedValue({ ok: true, requestId: REQUEST });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={onChanged}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.getByRole('header', { name: 'Tomorrow · To CXA North Hill' })).toBeOnTheScreen();
    expect(screen.queryByText('Request pending')).toBeNull();
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    // M27: the pickup, the range and the minutes the stop adds (240 s: 4 min), then the note.
    expect(screen.getByText(PLACE.label)).toBeOnTheScreen();
    expect(screen.getByLabelText(/adds 4 min for the driver/)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId('trip.request.note'), '  By the pharmacy.  ');
    await fireEvent.press(screen.getByTestId('trip.request.submit'));
    expect(mockRequest.mock.calls).toEqual([
      [{ tripId: TRIP, pickup: PLACE, note: 'By the pharmacy.' }],
    ]);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('a prospect reads the cost share under the driver (x3 §4.2)', async () => {
    mockPriceRead.mockResolvedValueOnce({
      data: [{ tripId: TRIP, state: 'free', perSeatMinor: 0, perSeatLbp: 0 }],
      error: null,
    });
    searched();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(await screen.findByTestId('trip.cost_share')).toBeOnTheScreen();
  });

  it('M27 says the most the asker would pay (x3 §4.2)', async () => {
    const priced = {
      tripId: TRIP,
      state: 'priced',
      perSeatMinor: 165,
      perSeatLbp: null,
      lockedMinor: null,
      finalMinor: null,
    };
    mockPriceRead.mockResolvedValue({ data: [priced], error: null });
    searched();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    expect(await screen.findByText('at most US$1.65 (locked when accepted)')).toBeOnTheScreen();
    mockPriceRead.mockResolvedValue({ data: [], error: null });
  });

  it("M27 says test mode and the wallet's balance under the price (X6)", async () => {
    const priced = {
      tripId: TRIP,
      state: 'priced',
      perSeatMinor: 165,
      perSeatLbp: null,
      lockedMinor: null,
      finalMinor: null,
    };
    mockPriceRead.mockResolvedValue({ data: [priced], error: null });
    mockWalletRead.mockResolvedValueOnce({
      data: { eligible: true, paidRides: true, availableMinor: 2000, heldMinor: 0 },
      error: null,
    });
    searched();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    expect(await screen.findByText(/\$20\.00 \(test\) available/u)).toBeOnTheScreen();
    expect(screen.getByText(/TEST MODE/u)).toBeOnTheScreen();
    mockPriceRead.mockResolvedValue({ data: [], error: null });
  });

  it('M27 sends the amount shown, and a dearer one needs a second tap (x3 §3.3)', async () => {
    const priced = {
      tripId: TRIP,
      state: 'priced',
      perSeatMinor: 165,
      perSeatLbp: null,
      lockedMinor: null,
      finalMinor: null,
    };
    mockPriceRead.mockResolvedValue({ data: [priced], error: null });
    mockRequest.mockResolvedValueOnce({
      ok: false,
      error: { code: 'price_changed', params: { price_minor: 190 } },
    });
    mockRequest.mockResolvedValueOnce({ ok: true, requestId: REQUEST });
    searched();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    await screen.findByText('at most US$1.65 (locked when accepted)');
    mockPriceRead.mockResolvedValue({ data: [{ ...priced, perSeatMinor: 190 }], error: null });
    await fireEvent.press(screen.getByTestId('trip.request.submit'));
    expect(await screen.findByText('at most US$1.90 (locked when accepted)')).toBeOnTheScreen();
    expect(
      screen.getByText(
        'The cost share went up since you looked. Check the new amount, then send again.',
      ),
    ).toBeOnTheScreen();
    expect(mockRequest).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId('trip.request.submit'));
    expect(mockRequest.mock.calls.map(([ask]) => ask as Record<string, unknown>)).toEqual([
      expect.objectContaining({ expectedPriceMinor: 165 }),
      expect.objectContaining({ expectedPriceMinor: 190 }),
    ]);
    mockPriceRead.mockResolvedValue({ data: [], error: null });
  });

  it('reads the cost share again when a seat is taken (x3 §4.2)', async () => {
    let take = () => {};
    function Live() {
      const [shown, setShown] = useState(booked);
      take = () => setShown({ ...booked, routeVersion: 2, seatsLeft: 0, isFull: true });
      return (
        <PassengerTrip
          tripId={TRIP}
          page={shown}
          onChanged={jest.fn()}
          onClosed={jest.fn()}
          now={NOW}
        />
      );
    }
    mockPriceRead.mockClear();
    await renderWithI18n(<Live />);
    expect(mockPriceRead).toHaveBeenCalledTimes(1);
    await act(() => {
      take();
      return Promise.resolve();
    });
    expect(mockPriceRead).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['an asker', 1, false],
    ['an asker', 2, true],
    ['a booked rider', 0, false],
    ['a booked rider', 1, true],
  ])('says to %s with %i seats left that it may drop: %s', async (who, seatsLeft, drops) => {
    const priced = {
      tripId: TRIP,
      state: 'priced',
      perSeatMinor: 165,
      perSeatLbp: null,
      lockedMinor: null,
      finalMinor: null,
    };
    mockPriceRead.mockResolvedValueOnce({ data: [priced], error: null });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={who === 'an asker' ? { ...page, seatsLeft } : { ...booked, seatsLeft }}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    const line = drops ? 'US$1.65 · drops if others join' : 'US$1.65';
    expect(await screen.findByText(line)).toBeOnTheScreen();
  });

  it("a prospect's driver card shows the average and counts of the searched row (B76)", async () => {
    searched({
      ...row,
      driver: {
        ...row.driver,
        rating: { average: 4.5, count: 6 },
        reliability: { lateCancellations: 0, noShows: 1, lateArrivals: 0 },
      },
    });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
        showDriver
      />,
    );
    expect(screen.getByText('4.5 (6)')).toBeOnTheScreen();
    expect(screen.getByText('1 no-show')).toBeOnTheScreen();
  });

  it('offers no weekly seat on a trip moved to a day its weekly trip does not run (B37)', async () => {
    searched({ ...row, seriesWeekdays: [1] });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    expect(screen.getByTestId('trip.request.submit')).toBeOnTheScreen();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it("a weekly trip: M27 offers the trip's weekday and asks for the weekly seat (B37)", async () => {
    searched({ ...row, seriesWeekdays: [1, 3] });
    mockRequest.mockResolvedValue({ ok: true, requestId: REQUEST });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    // The seat is for this trip's day (Wednesday 16 December), not every day the driver makes.
    await fireEvent.press(screen.getByRole('switch', { name: 'Every Wednesday' }));
    await fireEvent.press(screen.getByTestId('trip.request.submit'));
    expect(mockRequest.mock.calls).toEqual([
      [{ tripId: TRIP, pickup: PLACE, note: '', weekly: true }],
    ]);
  });

  it('a search for every week opens M27 with the switch already on (B37)', async () => {
    searched({ ...row, seriesWeekdays: [1, 3] }, true);
    mockRequest.mockResolvedValue({ ok: true, requestId: REQUEST });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    expect(screen.getByRole('switch', { name: 'Every Wednesday' })).toBeChecked();
    await fireEvent.press(screen.getByTestId('trip.request.submit'));
    expect(mockRequest.mock.calls).toEqual([
      [{ tripId: TRIP, pickup: PLACE, note: '', weekly: true }],
    ]);
  });

  it('a sent request asks the notifications question, naming the driver; a refused one does not', async () => {
    searched();
    mockPrompt.mockClear();
    mockRequest.mockResolvedValueOnce({ ok: false, error: { code: 'trip_full', params: {} } });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(mockPrompt).toHaveBeenLastCalledWith(expect.objectContaining({ show: false }));
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    await fireEvent.press(screen.getByTestId('trip.request.submit'));
    await screen.findByText('No seats left on this trip.');
    expect(mockPrompt).toHaveBeenLastCalledWith(expect.objectContaining({ show: false }));
    mockRequest.mockResolvedValueOnce({ ok: true, requestId: REQUEST });
    await fireEvent.press(screen.getByTestId('trip.request.submit'));
    expect(mockPrompt).toHaveBeenLastCalledWith({
      show: true,
      context: 'request',
      name: 'Maya Khoury',
    });
  });

  it("a prospect: a refused request shows the server's sentence in the sheet and nothing is read again", async () => {
    searched();
    const onChanged = jest.fn();
    mockRequest.mockResolvedValue({ ok: false, error: { code: 'trip_full', params: {} } });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={onChanged}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    await fireEvent.press(screen.getByTestId('trip.request.submit'));
    expect(await screen.findByText('No seats left on this trip.')).toBeOnTheScreen();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('draws the route’s notice on a trip no read knows', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
        notice={<Text>{NOTICE}</Text>}
      />,
    );
    expect(screen.getByText(NOTICE)).toBeOnTheScreen();
  });

  it('a sent request whose page could not be read again reads as pending, and can be withdrawn', async () => {
    searched();
    mockRequest.mockResolvedValue({ ok: true, requestId: REQUEST });
    mockWithdraw.mockResolvedValue({ ok: true, status: 'withdrawn' });
    // The route's read fails after the send: the notice arrives and the page stays as it was.
    function Route() {
      const [unread, setUnread] = useState(false);
      return (
        <PassengerTrip
          tripId={TRIP}
          page={null}
          onChanged={() => setUnread(true)}
          onClosed={jest.fn()}
          now={NOW}
          unreadWrite={unread}
        />
      );
    }
    await renderWithI18n(<Route />);
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    await fireEvent.press(screen.getByTestId('trip.request.submit'));
    expect(screen.getByText('Request pending')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Withdraw request' }));
    expect(mockWithdraw.mock.calls).toEqual([[REQUEST]]);
    expect(screen.queryByText('Request pending')).toBeNull();
  });

  // A read answered after the send: a later failure must not bring the request back (it may be declined by then).
  it('a sent request is not brought back once a read has answered', async () => {
    searched();
    mockRequest.mockResolvedValue({ ok: true, requestId: REQUEST });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
        notice={<Text>{NOTICE}</Text>}
        unreadWrite={false}
      />,
    );
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    await fireEvent.press(screen.getByTestId('trip.request.submit'));
    expect(screen.queryByText('Request pending')).toBeNull();
  });

  it('a requester: Request pending, and Withdraw request takes it back, then reads again', async () => {
    const onChanged = jest.fn();
    mockWithdraw.mockResolvedValue({ ok: true, status: 'withdrawn' });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={page}
        onChanged={onChanged}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.getByText('Request pending')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Withdraw request' }));
    expect(mockWithdraw.mock.calls).toEqual([[REQUEST]]);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('a requester whose request had expired (#202): reads again too', async () => {
    const onChanged = jest.fn();
    mockWithdraw.mockResolvedValue({ ok: true, status: 'expired' });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={page}
        onChanged={onChanged}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Withdraw request' }));
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it.each(['invalid_state', 'too_late'] as const)(
    'a refused withdrawal of a request answered meanwhile says so and reads again (05 §4.4)' +
      ' (%s)',
    async (code) => {
      const onChanged = jest.fn();
      const onClosed = jest.fn();
      mockWithdraw.mockResolvedValue({
        ok: false,
        error: { code, params: { state: 'accepted' } },
      });
      await renderWithI18n(
        <PassengerTrip
          tripId={TRIP}
          page={page}
          onChanged={onChanged}
          onClosed={onClosed}
          now={NOW}
        />,
      );
      await fireEvent.press(screen.getByRole('button', { name: 'Withdraw request' }));
      expect(await screen.findByText('This request is no longer open.')).toBeOnTheScreen();
      // Nothing was saved: the route only reads again.
      expect(onClosed).toHaveBeenCalledTimes(1);
      expect(onChanged).not.toHaveBeenCalled();
    },
  );

  it('a withdrawal that got no answer reads nothing again', async () => {
    const onChanged = jest.fn();
    mockWithdraw.mockResolvedValue({ ok: false, error: { code: 'network', params: {} } });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={page}
        onChanged={onChanged}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Withdraw request' }));
    expect(await screen.findByText(/^No connection/)).toBeOnTheScreen();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('a request already asked for (its first answer was lost) closes M27, says so and reads again (05 §4.4)', async () => {
    searched();
    const onChanged = jest.fn();
    const onClosed = jest.fn();
    mockRequest.mockResolvedValue({ ok: false, error: { code: 'duplicate_request', params: {} } });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={onChanged}
        onClosed={onClosed}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    await fireEvent.press(screen.getByTestId('trip.request.submit'));
    expect(await screen.findByText('You already asked for this trip.')).toBeOnTheScreen();
    expect(screen.queryByTestId('trip.request.submit')).toBeNull();
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('M27 left open when the page turns to a pending request does not open again after a withdrawal', async () => {
    searched();
    mockRequest.mockResolvedValue({ ok: false, error: { code: 'network', params: {} } });
    let setPage: (page: RequesterTrip | null) => void = () => undefined;
    function Harness() {
      const [shown, set] = useState<RequesterTrip | null>(null);
      setPage = set;
      return (
        <PassengerTrip
          tripId={TRIP}
          page={shown}
          onChanged={jest.fn()}
          onClosed={jest.fn()}
          now={NOW}
        />
      );
    }
    await renderWithI18n(<Harness />);
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    await fireEvent.press(screen.getByTestId('trip.request.submit'));
    expect(await screen.findByText(/^No connection/)).toBeOnTheScreen();
    for (const next of [page, null]) {
      await act(async () => {
        setPage(next);
        await Promise.resolve();
      });
    }
    expect(screen.getByTestId('trip.action-primary')).toBeOnTheScreen();
    expect(screen.queryByTestId('trip.request.submit')).toBeNull();
  });

  it('the driver card left open when the trip goes does not open again when the trip comes back', async () => {
    let setPage: (page: RequesterTrip | null) => void = () => undefined;
    function Harness() {
      const [shown, set] = useState<RequesterTrip | null>(page);
      setPage = set;
      return (
        <PassengerTrip
          tripId={TRIP}
          page={shown}
          onChanged={jest.fn()}
          onClosed={jest.fn()}
          now={NOW}
          showDriver
        />
      );
    }
    await renderWithI18n(<Harness />);
    expect(screen.getByText('Signed in with a USJ account')).toBeOnTheScreen();
    // get_trip says not_found, then answers with the trip again.
    for (const next of [null, page]) {
      await act(async () => {
        setPage(next);
        await Promise.resolve();
      });
    }
    expect(screen.queryByText('Signed in with a USJ account')).toBeNull();
  });

  it('M27 left open when the trip goes does not open again when the trip comes back', async () => {
    searched();
    let renderAgain: () => void = () => undefined;
    function Harness() {
      const [, set] = useState(0);
      renderAgain = () => set((n) => n + 1);
      return (
        <PassengerTrip
          tripId={TRIP}
          page={null}
          onChanged={jest.fn()}
          onClosed={jest.fn()}
          now={NOW}
        />
      );
    }
    await renderWithI18n(<Harness />);
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    expect(screen.getByTestId('trip.request.submit')).toBeOnTheScreen();
    // The search that held the row is forgotten, then made again.
    for (const change of [forgetFind, () => searched()]) {
      await act(async () => {
        change();
        renderAgain();
        await Promise.resolve();
      });
    }
    expect(screen.getByTestId('trip.action-primary')).toBeOnTheScreen();
    expect(screen.queryByTestId('trip.request.submit')).toBeNull();
  });

  it('a requester sees the other riders only as "Near … (approximate)" areas, with no name or time (DS-11)', async () => {
    const withAreas: RequesterTrip = {
      ...page,
      stops: [
        {
          type: 'area',
          kind: 'pickup',
          centre: { lat: 33.97, lng: 35.62 },
          radiusM: 500,
          count: 1,
          locality: 'Dekwaneh',
        },
      ],
    };
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={withAreas}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.getByText('Near Dekwaneh (approximate)')).toBeOnTheScreen();
    expect(screen.getByText('Jounieh')).toBeOnTheScreen();
  });

  it('a prospect sees them too, from the row M23 showed', async () => {
    searched();
    const current = currentSearch();
    if (current === null) throw new Error('no search');
    rememberResults(current, [
      {
        ...row,
        stops: [
          { type: 'end', seq: 0, kind: 'origin', label: 'Jounieh', point: null },
          {
            type: 'area',
            kind: 'pickup',
            centre: { lat: 33.97, lng: 35.62 },
            radiusM: 500,
            count: 1,
            locality: 'Dekwaneh',
          },
          { type: 'end', seq: 2, kind: 'destination', label: 'CXA North Hill', point: null },
        ],
      },
    ]);
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.getByText('Near Dekwaneh (approximate)')).toBeOnTheScreen();
  });

  it('a booked passenger has no such list here (the riders are named for them)', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.queryByTestId('trip.stops')).toBeNull();
    expect(screen.queryByText(/approximate/)).toBeNull();
  });

  it('opens the driver card from the driver row: the name, the mark, no role, no Report for a prospect', async () => {
    searched();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Maya Khoury, Verified, 2 seats left' }),
    );
    expect(screen.getByText('Signed in with a USJ account')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Report' })).toBeNull();
  });

  it("shows the driver's car on the driver card too (05 M35, X1)", async () => {
    searched();
    const answer = {
      make: 'Zephyrine',
      model: 'Moulin',
      category: 'family_sedan',
      colour: 'grey',
      plate: null,
    };
    mockCarRead.mockResolvedValue({ data: { car: answer }, error: null } as never);
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(await screen.findAllByText('Grey Zephyrine Moulin')).toHaveLength(1);
    await fireEvent.press(
      screen.getByRole('button', { name: 'Maya Khoury, Verified, 2 seats left' }),
    );
    expect(await screen.findAllByText('Grey Zephyrine Moulin')).toHaveLength(2);
    mockCarRead.mockResolvedValue({ data: { car: null }, error: null });
  });

  it('opens the driver card at once when asked (from M23)', async () => {
    searched();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
        showDriver
      />,
    );
    expect(screen.getByText('Signed in with a USJ account')).toBeOnTheScreen();
  });

  it('the driver card says which weekdays the driver makes this trip, from the search row, the requester page and the booked page (B29, DS-03)', async () => {
    searched({ ...row, seriesWeekdays: [1] });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
        showDriver
      />,
    );
    expect(screen.getByText('Drives this trip every Monday')).toBeOnTheScreen();
    await screen.unmount();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={{ ...page, seriesWeekdays: [5, 1, 3] }}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
        showDriver
      />,
    );
    expect(screen.getByText('Drives this trip every Mon · Wed · Fri')).toBeOnTheScreen();
    await screen.unmount();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={{ ...booked, seriesWeekdays: [2] }}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
        showDriver
      />,
    );
    expect(screen.getByText('Drives this trip every Tuesday')).toBeOnTheScreen();
  });

  it('the driver card says the weekdays on a search row from a campus too', async () => {
    searched({
      ...row,
      direction: 'from_campus',
      latestArrivalAt: null,
      estPickupEtaAt: null,
      seriesWeekdays: [1, 4],
    });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
        showDriver
      />,
    );
    expect(screen.getByText('Drives this trip every Mon · Thu')).toBeOnTheScreen();
  });

  it('a one-off trip draws no weekly line', async () => {
    searched();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
        showDriver
      />,
    );
    expect(screen.getByText('Signed in with a USJ account')).toBeOnTheScreen();
    expect(screen.queryByText(/Drives this trip/)).toBeNull();
  });

  it('a trip neither read knows, or whose driver the server hides: no longer available', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.getByText('This trip is no longer available.')).toBeOnTheScreen();
    await screen.unmount();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={{ ...page, driver: null }}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.getByText('This trip is no longer available.')).toBeOnTheScreen();
  });

  it("draws a booked passenger's range around the live pickup time once there is one (B38b)", async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        livePickupAt={new Date('2026-12-16T05:52:00Z')}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    // 07:52 in Beirut, give or take 2 min, in place of the planned 07:43 to 07:47.
    expect(screen.getByText('07:50\u2009\u2060\u2013\u2009\u206007:54')).toBeOnTheScreen();
  });

  it('a booked passenger: the trip, "You\'re booked" and the driver row, with no request or withdraw action (B38)', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.getByRole('header', { name: 'Tomorrow · To CXA North Hill' })).toBeOnTheScreen();
    expect(screen.getByText("You're booked")).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Karim Haddad, Verified, 1 seat left' }),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Request pending')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Withdraw request' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Request a seat' })).toBeNull();
    // The pickup is the seat's planned 07:40 (Beirut) with its promise 07:45, not the trip's 07:20 departure.
    // The range centres on the later of the two (03 §3.7): 07:43 to 07:47.
    expect(screen.getByText('07:43\u2009\u2060\u2013\u2009\u206007:47')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /^Karim Haddad/ }));
    expect(screen.getByText('Signed in with a USJ account')).toBeOnTheScreen();
  });

  it('a booked passenger who has boarded sees that, on a trip from the campus', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={{
          ...booked,
          direction: 'from_campus',
          latestArrivalAt: null,
          myBooking: { ...booked.myBooking, status: 'boarded' },
        }}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(
      screen.getByRole('header', { name: 'Tomorrow · From CXA North Hill' }),
    ).toBeOnTheScreen();
    expect(screen.getByText("You're on board")).toBeOnTheScreen();
    expect(screen.queryByText("You're booked")).toBeNull();
  });

  it('a booked passenger whose driver the server hides: no longer available', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={{ ...booked, driver: null }}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.getByText('This trip is no longer available.')).toBeOnTheScreen();
  });
});

/** The sheet's own button: it comes after the page's action of the same name. */
function lastButton(name: string | RegExp) {
  const buttons = screen.getAllByRole('button', { name });
  const last = buttons[buttons.length - 1];
  if (last === undefined) throw new Error('no button');
  return last;
}

describe('PassengerTrip, the driver card (05 M35, S0-112)', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockCard.mockImplementation((userId) =>
      userId === DRIVER
        ? { status: 'ready', card: { id: DRIVER, faculty: { name: 'Engineering' } } }
        : { status: 'notFound' },
    );
  });

  it('shows the counts and the average the driver card read carries (B76)', async () => {
    mockCard.mockReturnValue({
      status: 'ready',
      card: {
        id: DRIVER,
        faculty: null,
        rating: { average: 4.5, count: 3 },
        reliability: { lateCancellations: 0, noShows: 0, lateArrivals: 1 },
      },
    });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
        showDriver
      />,
    );
    expect(screen.getByText('4.5 (3)')).toBeOnTheScreen();
    expect(screen.getByText('1 late arrival')).toBeOnTheScreen();
  });

  it.each([
    ['a booked passenger', booked],
    ['a requester', page],
  ])('gives %s the faculty, Report and Block', async (_who, read) => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={read}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
        showDriver
      />,
    );
    expect(screen.getByText('Engineering')).toBeOnTheScreen();
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Report' }));
    });
    expect(mockPush).toHaveBeenLastCalledWith(`/report/new?subject=user&id=${DRIVER}`);
    expect(screen.queryByText('Signed in with a USJ account')).toBeNull();
  });

  it('opens Block for the driver', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
        showDriver
      />,
    );
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Block' }));
    });
    expect(mockPush).toHaveBeenLastCalledWith(`/block/${DRIVER}`);
  });
});

describe('PassengerTrip, Cancel my seat (05 M31; B36 part 5)', () => {
  const freeTerms = {
    free: true,
    reason: 'window',
    countsAsLate: false,
    feeMinor: null,
    reasonRequired: false,
    passengersAffected: null,
  };
  beforeEach(() => {
    mockCancel.mockReset();
    mockRefetch.mockReset();
    mockTerms = { status: 'ready', terms: freeTerms };
    forgetFind();
    mockMyTrips = [];
    mockMyTripsCalls.length = 0;
    mockWeekly = { status: 'none' };
    mockWeeklyRefetch.mockReset();
  });

  const openSheet = async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel my seat' }));
  };

  it('offers no choice on a seat that does not renew', async () => {
    await openSheet();
    expect(screen.queryByRole('radio', { name: 'Stop my weekly seat' })).toBeNull();
  });

  it('reads the weekly seat again when the driver ended it under the open sheet', async () => {
    mockWeekly = { status: 'ready', seat: { seriesBookingId: REQUEST, weekday: 3 } };
    mockCancel.mockResolvedValue({ ok: false, error: { code: 'invalid_input', params: {} } });
    await openSheet();
    await fireEvent.press(screen.getByRole('radio', { name: 'Stop my weekly seat' }));
    await fireEvent.press(lastButton('Cancel my seat'));
    expect(mockWeeklyRefetch).toHaveBeenCalledTimes(1);
  });

  it('cancels nothing before it knows whether the seat renews', async () => {
    mockWeekly = { status: 'loading' };
    await openSheet();
    expect(screen.getByText('Checking what this cancellation means…')).toBeOnTheScreen();
    await fireEvent.press(lastButton('Cancel my seat'));
    expect(mockCancel).not.toHaveBeenCalled();
  });

  it('a weekly read that failed says so, offers to read again and cancels nothing', async () => {
    mockWeekly = { status: 'error', error: { code: 'network', params: {} } };
    await openSheet();
    await fireEvent.press(screen.getByTestId('trip.cancel.weekly.error'));
    expect(mockWeeklyRefetch).toHaveBeenCalledTimes(1);
    await fireEvent.press(lastButton('Cancel my seat'));
    expect(mockCancel).not.toHaveBeenCalled();
  });

  it('a weekly seat starts on this day alone, and cancels only that', async () => {
    mockWeekly = { status: 'ready', seat: { seriesBookingId: REQUEST, weekday: 3 } };
    mockCancel.mockResolvedValue({ ok: true, late: false });
    await openSheet();
    expect(screen.getByRole('radio', { name: /^Only / })).toBeChecked();
    await fireEvent.press(lastButton('Cancel my seat'));
    expect(mockCancel).toHaveBeenCalledWith({ bookingId: REQUEST, ackLate: false });
  });

  it('"Stop my weekly seat" says what stays, sends the weekly scope and says it stopped', async () => {
    mockWeekly = { status: 'ready', seat: { seriesBookingId: REQUEST, weekday: 3 } };
    mockCancel.mockResolvedValue({ ok: true, late: false });
    await openSheet();
    await fireEvent.press(screen.getByRole('radio', { name: 'Stop my weekly seat' }));
    expect(screen.getByText(/Weeks already booked stay/)).toBeOnTheScreen();
    await fireEvent.press(lastButton('Cancel my seat'));
    expect(mockCancel).toHaveBeenCalledWith({ bookingId: REQUEST, ackLate: false, weekly: true });
    expect(screen.getByText(/Your weekly seat has stopped/)).toBeOnTheScreen();
  });

  it('a confirmed seat opens the sheet, and a free cancel sends the booking, tells the page and the driver was notified', async () => {
    mockCancel.mockResolvedValue({ ok: true, late: false });
    const onChanged = jest.fn();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        onChanged={onChanged}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.queryByText('Cancel your seat?')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel my seat' }));
    expect(screen.getByRole('header', { name: 'Cancel your seat?' })).toBeOnTheScreen();
    await fireEvent.press(lastButton('Cancel my seat'));
    expect(mockCancel).toHaveBeenCalledWith({ bookingId: REQUEST, ackLate: false });
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Seat cancelled. Karim Haddad was notified.')).toBeOnTheScreen();
  });

  // M31 goes with the seat, and the library's late report of its close is not listened to.
  it('does not open M31 by itself when the seat went while it was open and then came back', async () => {
    const seat: { set: (next: BookedTrip | RequesterTrip) => void } = { set: () => undefined };
    function Harness() {
      const [read, set] = useState<BookedTrip | RequesterTrip>(booked);
      seat.set = set;
      return (
        <PassengerTrip
          tripId={TRIP}
          page={read}
          onChanged={jest.fn()}
          onClosed={jest.fn()}
          now={NOW}
        />
      );
    }
    await renderWithI18n(<Harness />);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel my seat' }));
    await act(() => seat.set(page));
    await act(() => seat.set(booked));
    expect(screen.queryByText('Cancel your seat?')).toBeNull();
  });

  it('keeps "Seat cancelled" just above the sheet while the page still holds the seat', async () => {
    mockCancel.mockResolvedValue({ ok: true, late: false });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel my seat' }));
    await fireEvent.press(lastButton('Cancel my seat'));
    const slot = screen.getByTestId('trip.snackbar-slot');
    // The window has no inset, so any height above 0 is the sheet's.
    expect(styleOf(slot).bottom).toBeGreaterThan(0);
  });

  // The member's own row for the trip, as list_my_trips answers it, a few days after NOW's real clock is not needed:
  // the page reads the ranges around the `now` it is given.
  const cancelledRow = (over: Record<string, unknown> = {}) => ({
    trip_id: TRIP,
    departs_at: '2026-12-16T05:25:00Z',
    latest_arrival_at: '2026-12-16T05:55:00Z',
    direction: 'to_campus',
    campus: { id: CAMPUS, code: 'CXA', short_name: 'CXA North Hill' },
    trip_status: 'cancelled',
    weekly: false,
    side: 'riding',
    booking_id: '4d5e6f7a-8b9c-4dae-8f10-3b4c5d6e7f8a',
    status: 'cancelled_by_driver',
    changed: false,
    driver: { id: DRIVER, first_name: 'Karim', last_name: 'Haddad', verified: true },
    pickup_eta_at: null,
    promised_pickup_at: null,
    cancel_reason_code: 'car_problem',
    ...over,
  });
  const CANCELLED_TEXT =
    'Cancelled by driver: car problem\nKarim Haddad cancelled your seat on the trip to CXA North Hill on Wed 16 Dec at 07:25.';

  it('a trip no read knows, and no row of the member names: "no longer available"', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(await screen.findByTestId('trip.unavailable')).toBeOnTheScreen();
  });

  it('a seat the driver cancelled: the page says so and why, not "no longer available"', async () => {
    mockMyTrips = [cancelledRow()];
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(await screen.findByText(CANCELLED_TEXT)).toBeOnTheScreen();
    expect(screen.queryByTestId('trip.unavailable')).toBeNull();
  });

  it('a seat the driver cancelled wins over the trip the search still remembers', async () => {
    searched();
    mockMyTrips = [cancelledRow()];
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(await screen.findByText(CANCELLED_TEXT)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Request a seat' })).toBeNull();
  });

  it('a real prospect keeps the page of the search, with Request a seat', async () => {
    searched();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(await screen.findByRole('button', { name: 'Request a seat' })).toBeOnTheScreen();
    // The row is read behind the page; none says nothing, so the page stays.
    await waitFor(() => expect(mockMyTripsCalls.length).toBe(2));
    expect(screen.getByRole('button', { name: 'Request a seat' })).toBeOnTheScreen();
  });

  it('a read of the rows that gets no answer leaves the prospect page as it was', async () => {
    searched();
    mockMyTrips = 'fail';
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await waitFor(() => expect(mockMyTripsCalls.length).toBe(2));
    expect(screen.getByRole('button', { name: 'Request a seat' })).toBeOnTheScreen();
  });

  it('puts "Seat cancelled" at the bottom inset once the seat is gone and there is no sheet', async () => {
    mockCancel.mockResolvedValue({ ok: true, late: false });
    function Harness() {
      const [page, set] = useState<BookedTrip | null>(booked);
      return (
        <PassengerTrip
          tripId={TRIP}
          page={page}
          onChanged={() => set(null)}
          onClosed={jest.fn()}
          now={NOW}
        />
      );
    }
    await renderWithI18n(<Harness />);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel my seat' }));
    await fireEvent.press(lastButton('Cancel my seat'));
    expect(screen.getByTestId('trip.unavailable')).toBeOnTheScreen();
    // The seat the member cancelled here is known: no row is read for it.
    expect(mockMyTripsCalls).toHaveLength(0);
    expect(screen.getByText('Seat cancelled. Karim Haddad was notified.')).toBeOnTheScreen();
    expect(styleOf(screen.getByTestId('trip.snackbar-slot')).bottom).toBe(0);
  });

  it('a late cancel sends the acknowledgement of the notice shown', async () => {
    mockTerms = {
      status: 'ready',
      terms: { ...freeTerms, free: false, reason: 'late', countsAsLate: true },
    };
    mockCancel.mockResolvedValue({ ok: true, late: true });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel my seat' }));
    expect(screen.getByText(/counts as a late cancellation/)).toBeOnTheScreen();
    await fireEvent.press(lastButton(/^Cancel my seat/));
    expect(mockCancel).toHaveBeenCalledWith({ bookingId: REQUEST, ackLate: true });
  });

  it('a refusal stays in the sheet; when the terms changed under it they are read again', async () => {
    mockCancel.mockResolvedValue({
      ok: false,
      error: { code: 'late_fee_not_acknowledged', params: {} },
    });
    const onChanged = jest.fn();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        onChanged={onChanged}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel my seat' }));
    await fireEvent.press(lastButton('Cancel my seat'));
    expect(screen.getByTestId('trip.cancel.refusal')).toBeOnTheScreen();
    expect(mockRefetch).toHaveBeenCalledTimes(1);
    expect(onChanged).not.toHaveBeenCalled();
    expect(screen.queryByText(/Seat cancelled/)).toBeNull();
  });

  it('Keep my seat closes the sheet and sends nothing', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel my seat' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Keep my seat' }));
    expect(mockCancel).not.toHaveBeenCalled();
  });

  it('a seat that has boarded has no cancel action', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={{ ...booked, myBooking: { ...booked.myBooking, status: 'boarded' } }}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Cancel my seat' })).toBeNull();
  });
});

describe("PassengerTrip, the driver's change (05 M32, S0-67, S0-111; B36)", () => {
  const changed: BookedTrip = {
    ...booked,
    editSeq: 2,
    myBooking: { ...booked.myBooking, changed: true },
  };
  const change = {
    status: 'ready',
    change: {
      changeId: 7,
      editSeq: 2,
      createdAt: '2026-12-15T10:00:00+00:00',
      acknowledged: false,
      fields: [
        {
          name: 'departure_at',
          old: '2026-12-16T05:20:00+00:00',
          new: '2026-12-16T05:30:00+00:00',
        },
      ],
      newPickupEtaAt: '2026-12-16T05:50:00+00:00',
    },
  };
  const freeTerms = {
    free: true,
    reason: 'window',
    countsAsLate: false,
    feeMinor: null,
    reasonRequired: false,
    passengersAffected: null,
  };
  beforeEach(() => {
    mockKeep.mockReset();
    mockCancel.mockReset();
    mockChangeRead.mockReset();
    mockChangeRefetch.mockReset();
    mockChange = change;
    mockTerms = { status: 'ready', terms: freeTerms };
  });

  it('shows no strip while the trip is unchanged, and reads nothing', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.queryByText(/Departure moved/)).toBeNull();
    expect(mockChangeRead).toHaveBeenCalledWith(REQUEST, 0, false);
  });

  it('shows "Departure moved: 07:20 → 07:30" over "Keep your seat or cancel for free", with Review', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={changed}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(mockChangeRead).toHaveBeenCalledWith(REQUEST, 2, true);
    const strip = screen.getByRole('button', { name: /^Departure moved: 07:20 → 07:30/ });
    expect(strip).toBeOnTheScreen();
    expect(screen.getByText('Keep your seat or cancel for free')).toBeOnTheScreen();
    expect(screen.getByText('Review')).toBeOnTheScreen();
  });

  it('words a change with no new departure, or one not read yet, as the driver changing the trip', async () => {
    mockChange = { status: 'loading' };
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={changed}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.getByRole('button', { name: /^The driver changed this trip/ })).toBeOnTheScreen();
  });

  it('Review opens M32 with the changes', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={changed}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.queryByText(/changed Wednesday's trip/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /^Departure moved/ }));
    expect(
      screen.getByRole('header', { name: "Karim Haddad changed Wednesday's trip" }),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Departure, was 07:20, now 07:30')).toBeOnTheScreen();
  });

  it('Keep my seat sends the edit_seq read, then reads the trip again and closes the sheet', async () => {
    mockKeep.mockResolvedValue({ ok: true });
    const onChanged = jest.fn();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={changed}
        onChanged={onChanged}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: /^Departure moved/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Keep my seat' }));
    expect(mockKeep).toHaveBeenCalledWith({ bookingId: REQUEST, editSeq: 2 });
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/changed Wednesday's trip/)).toBeNull();
  });

  it('a refused Keep my seat stays in the sheet and reads nothing again', async () => {
    mockKeep.mockResolvedValue({ ok: false, error: { code: 'invalid_state', params: {} } });
    const onChanged = jest.fn();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={changed}
        onChanged={onChanged}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: /^Departure moved/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Keep my seat' }));
    expect(screen.getByTestId('trip.changes.refusal')).toBeOnTheScreen();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("Cancel for free closes M32 and opens the seat's cancel sheet, on the server's terms", async () => {
    mockCancel.mockResolvedValue({ ok: true, late: false });
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={changed}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: /^Departure moved/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel for free' }));
    expect(screen.queryByText(/changed Wednesday's trip/)).toBeNull();
    expect(screen.getByRole('header', { name: 'Cancel your seat?' })).toBeOnTheScreen();
    expect(mockCancel).not.toHaveBeenCalled();
  });

  it('M32 closes when the trip is no longer changed, and a later edit does not open it unasked', async () => {
    mockKeep.mockResolvedValue({ ok: false, error: { code: 'invalid_state', params: {} } });
    let setPage: (page: BookedTrip) => void = () => undefined;
    function Harness() {
      const [page, set] = useState(changed);
      setPage = set;
      return (
        <PassengerTrip
          tripId={TRIP}
          page={page}
          onChanged={jest.fn()}
          onClosed={jest.fn()}
          now={NOW}
        />
      );
    }
    await renderWithI18n(<Harness />);
    await fireEvent.press(screen.getByRole('button', { name: /^Departure moved/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Keep my seat' }));
    expect(screen.getByTestId('trip.changes.refusal')).toBeOnTheScreen();
    await act(async () => {
      setPage(booked);
      await Promise.resolve();
    });
    await act(async () => {
      setPage(changed);
      await Promise.resolve();
    });
    expect(screen.queryByText(/changed Wednesday's trip/)).toBeNull();
    expect(screen.queryByTestId('trip.changes.refusal')).toBeNull();
  });

  it('openChanges opens M32 at once on a changed seat', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={changed}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
        openChanges
      />,
    );
    expect(
      screen.getByRole('header', { name: "Karim Haddad changed Wednesday's trip" }),
    ).toBeOnTheScreen();
  });

  it('openChanges on a trip that is not changed opens nothing, and a later edit does not open it unasked', async () => {
    let setPage: (page: BookedTrip) => void = () => undefined;
    function Harness() {
      const [page, set] = useState(booked);
      setPage = set;
      return (
        <PassengerTrip
          tripId={TRIP}
          page={page}
          onChanged={jest.fn()}
          onClosed={jest.fn()}
          now={NOW}
          openChanges
        />
      );
    }
    await renderWithI18n(<Harness />);
    expect(screen.queryByText(/changed Wednesday's trip/)).toBeNull();
    await act(async () => {
      setPage(changed);
      await Promise.resolve();
    });
    expect(screen.queryByText(/changed Wednesday's trip/)).toBeNull();
    expect(screen.getByRole('button', { name: /^Departure moved/ })).toBeOnTheScreen();
  });

  it('without openChanges the changed seat only shows the strip', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={changed}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.queryByText(/changed Wednesday's trip/)).toBeNull();
  });

  it('a seat that has boarded shows no strip', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={{ ...changed, myBooking: { ...changed.myBooking, status: 'boarded' } }}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.queryByRole('button', { name: /^Departure moved/ })).toBeNull();
    expect(mockChangeRead).toHaveBeenCalledWith(REQUEST, 2, false);
  });

  it('closes M27 and the driver card from their Close buttons', async () => {
    searched();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('trip.request.submit')).toBeNull();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Maya Khoury, Verified, 2 seats left' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('Signed in with a USJ account')).toBeNull();
  });
});

// Screen check, Thu 24 Dec 2026 (S0-110: the passenger's main action in the bar is Message {{driver}}).
describe('PassengerTrip, a booked seat messages the driver', () => {
  it('Message in the bar opens the chat of this trip', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Message Karim Haddad' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/chat/[conversationId]',
      params: { conversationId: 'chat-1' },
    });
  });
});

describe('PassengerTrip: the chats cannot be read', () => {
  afterEach(() => {
    mockChatsFailed = false;
  });

  // 05 §4.1 S-ERR: a failed read leaves a way to try again; the bar's only button must not stay grey.
  it('keeps "Message" on, and a press reads the chats again', async () => {
    mockChatsFailed = true;
    mockPush.mockClear();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    const button = screen.getByRole('button', { name: 'Message Karim Haddad' });
    expect(button).toBeEnabled();
    await fireEvent.press(button);
    expect(mockChatsRetry).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });
});

describe('PassengerTrip, the way to the trip day (05 M26 Actions, from T-60)', () => {
  // The seat's trip leaves at 05:20 UTC on the 16th.
  const WITHIN = new Date('2026-12-16T04:20:00Z');
  const openDay = () => screen.queryByRole('button', { name: 'Open trip day' });
  const show = (seat: Partial<BookedTrip['myBooking']>, now: Date) =>
    renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={{ ...booked, myBooking: { ...booked.myBooking, ...seat } }}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={now}
      />,
    );

  it.each(['confirmed', 'boarded'] as const)('a %s seat opens M36 from T-60', async (status) => {
    mockPush.mockClear();
    await show({ status }, WITHIN);
    await fireEvent.press(screen.getByRole('button', { name: 'Open trip day' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/trip/[tripId]/day',
      params: { tripId: TRIP },
    });
  });

  it('offers it neither before T-60, nor for a finished seat, nor to a requester', async () => {
    await show({}, new Date('2026-12-16T04:19:00Z'));
    expect(openDay()).toBeNull();
    await screen.unmount();
    await show({ status: 'completed' }, WITHIN);
    expect(openDay()).toBeNull();
    await screen.unmount();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={page}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={WITHIN}
      />,
    );
    expect(openDay()).toBeNull();
  });
});

describe('PassengerTrip, a seat cancel refused as out of date (05 §4.4)', () => {
  it('asks for a read, claiming no write, on invalid_state', async () => {
    mockTerms = { status: 'ready', terms: { countsAsLate: false, reasonRequired: false } };
    mockCancel.mockReset();
    mockCancel.mockResolvedValue({ ok: false, error: { code: 'invalid_state', params: {} } });
    const onClosed = jest.fn();
    const onChanged = jest.fn();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={booked}
        onChanged={onChanged}
        onClosed={onClosed}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel my seat' }));
    await fireEvent.press(lastButton('Cancel my seat'));
    expect(mockCancel).toHaveBeenCalled();
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe('PassengerTrip (M26): the car line follows the seat (B57; X1-2)', () => {
  it('reads the car again once the seat is confirmed, so its plate shows', async () => {
    let show: (next: BookedTrip | RequesterTrip) => void = () => undefined;
    function Harness() {
      const [shown, set] = useState<BookedTrip | RequesterTrip>(page);
      useEffect(() => {
        show = set;
      }, []);
      return (
        <PassengerTrip
          tripId={TRIP}
          page={shown}
          onChanged={jest.fn()}
          onClosed={jest.fn()}
          now={NOW}
        />
      );
    }
    mockCarRead.mockClear();
    await renderWithI18n(<Harness />);
    expect(mockCarRead).toHaveBeenCalledTimes(1);
    await act(() => show(booked));
    expect(mockCarRead).toHaveBeenCalledTimes(2);
    await act(() => show(page));
    expect(mockCarRead).toHaveBeenCalledTimes(3);
  });

  it('reads the car again once the driver has edited the trip', async () => {
    let show: (next: BookedTrip) => void = () => undefined;
    function Harness() {
      const [shown, set] = useState<BookedTrip>(booked);
      useEffect(() => {
        show = set;
      }, []);
      return (
        <PassengerTrip
          tripId={TRIP}
          page={shown}
          onChanged={jest.fn()}
          onClosed={jest.fn()}
          now={NOW}
        />
      );
    }
    mockCarRead.mockClear();
    await renderWithI18n(<Harness />);
    expect(mockCarRead).toHaveBeenCalledTimes(1);
    await act(() => show({ ...booked, editSeq: booked.editSeq + 1 }));
    expect(mockCarRead).toHaveBeenCalledTimes(2);
  });

  it('reads the car again for a pending request too, once the driver has edited the trip', async () => {
    let show: (next: RequesterTrip) => void = () => undefined;
    function Harness() {
      const [shown, set] = useState<RequesterTrip>(page);
      useEffect(() => {
        show = set;
      }, []);
      return (
        <PassengerTrip
          tripId={TRIP}
          page={shown}
          onChanged={jest.fn()}
          onClosed={jest.fn()}
          now={NOW}
        />
      );
    }
    mockCarRead.mockClear();
    await renderWithI18n(<Harness />);
    expect(mockCarRead).toHaveBeenCalledTimes(1);
    await act(() => show({ ...page, editSeq: page.editSeq + 1 }));
    expect(mockCarRead).toHaveBeenCalledTimes(2);
  });
});
