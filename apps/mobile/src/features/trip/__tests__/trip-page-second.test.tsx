// M26 for a passenger, wired (05 M26, M27, M35; S0-95, S0-110; B31): the trip page of a member who is not its
// driver. With get_trip's requester page it shows "Request pending" and Withdraw request; with none (get_trip
// answers not_found to a prospect) it shows the trip M23 showed (the find session) and Request a seat, which opens
// M27 in a sheet and sends create_ride_request with the searched point. After a send or a withdrawal the page asks
// its route to read get_trip again (onChanged). The driver row opens M35 in a sheet. A trip neither read knows is
// "no longer available". The writes are faked; the find session is the real one.
import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable } from 'react-native';
import type { PassengerTrip as BookedTrip, RequesterTrip, SearchTrip } from '@cousj/api-client';
import { renderWithI18n } from '../../../test/render';
import { forgetFind, rememberResults, startSearch, currentSearch } from '../../find';
import { PassengerTrip } from '../screens/PassengerTrip';
import { useBlockMember } from '../../safety/useBlockMember';
import { useReportMember } from '../../safety/useReportMember';
import { resetConnection, setConnection } from '../../../lib/connection';

jest.mock('expo-crypto', () => ({ randomUUID: () => '00000001-0000-4000-8000-000000000000' }));
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  blockUser: () => Promise.resolve({ data: {}, error: null }),
  createReport: () => Promise.resolve({ data: { reportId: 'report' }, error: null }),
}));

jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }) },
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
  ...jest.requireActual<object>('../request-mutations'),
  useRequestSeat: () => ({ submitting: false, request: mockRequest }),
  useWithdrawRequest: () => ({ submitting: false, withdraw: mockWithdraw }),
}));

const mockCancel = jest.fn<Promise<unknown>, [{ bookingId: string; ackLate: boolean }]>();
const mockTerms: unknown = { status: 'ready', terms: {} };
const mockRefetch = jest.fn();
jest.mock('../trip-writes', () => ({
  useBookingCancelTerms: () => ({ query: mockTerms, refetch: mockRefetch }),
  useWeeklySeat: () => ({ query: { status: 'none' }, refetch: mockRefetch }),
  useCancelBooking: () => ({ submitting: false, cancel: mockCancel }),
}));

const mockKeep = jest.fn<Promise<unknown>, [{ bookingId: string; editSeq: number }]>();
const mockChange: unknown = { status: 'loading' };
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
const mockDismissTo = jest.fn<undefined, [string]>();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({
    push: mockPush,
    back: jest.fn(),
    replace: jest.fn(),
    dismissTo: mockDismissTo,
  }),
}));

// M35 in the trip page reads the driver's card for the faculty (get_person_card).
const mockCard = jest.fn<unknown, [string]>(() => ({ status: 'notFound' }));
jest.mock('../../profile/profile-reads-queries', () => ({
  usePersonCard: (userId: string) => ({ query: mockCard(userId), retry: jest.fn() }),
}));

// The member's chats (useChats): the booked seat's chat is found by the trip, as the trip day finds it.
const mockChatsRetry = jest.fn();
const mockChatsFailed = false;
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

function searched(found: SearchTrip = row) {
  startSearch({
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

const requestButton = () => screen.queryByTestId('trip.action-primary');

describe('second check of 24 Dec: M26 for a passenger', () => {
  beforeEach(() => {
    forgetFind();
    mockRequest.mockReset();
  });
  afterEach(() => resetConnection());

  it('control: a searched trip offers Request a seat', async () => {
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
    expect(requestButton()).not.toBeNull();
    expect(screen.getByText('Request a seat')).toBeOnTheScreen();
    expect(screen.queryByTestId('trip.unavailable')).toBeNull();
  });

  it("P8: a blocked driver's cached search row no longer opens", async () => {
    searched();
    const { result } = await renderHook(() => useBlockMember());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.block(DRIVER);
    });
    expect(outcome).toBe('blocked');
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.queryByText('Request a seat')).toBeNull();
  });

  it("Report with Also block: the driver's cached search row no longer opens", async () => {
    searched();
    const { result } = await renderHook(() => useReportMember('profile'));
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.submit(DRIVER, {
        category: 'asked_for_cash_or_fare',
        note: null,
        alsoBlock: true,
        includeConversation: false,
      });
    });
    expect(outcome).toBe('sent_blocked');
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.queryByText('Request a seat')).toBeNull();
  });

  it('a pending request seen, then left: a later notice does not offer Request a seat again', async () => {
    searched();
    const first = await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={page}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await first.unmount();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.queryByText('Request a seat')).toBeNull();
  });

  it('a page pushed over a pending request offers no seat', async () => {
    searched();
    function Host() {
      const [gone, setGone] = useState(false);
      return (
        <>
          <Pressable testID="driver-cancels" onPress={() => setGone(true)} />
          <PassengerTrip
            tripId={TRIP}
            page={gone ? null : page}
            onChanged={jest.fn()}
            onClosed={jest.fn()}
            now={NOW}
          />
        </>
      );
    }
    await renderWithI18n(<Host />);
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.queryByText('Request a seat')).toBeNull();
  });

  it('a request seen, left, reopened and withdrawn can be asked for again', async () => {
    searched();
    mockWithdraw.mockResolvedValue({ ok: true, status: 'withdrawn' });
    const first = await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={page}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await first.unmount();
    const second = await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={page}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Withdraw request' }));
    await second.unmount();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.queryByText('Request a seat')).not.toBeNull();
  });

  it('sent, the read failed, Try again answers not_found: unavailable, no seat offered', async () => {
    searched();
    mockRequest.mockResolvedValue({ ok: true, requestId: REQUEST });
    function Route() {
      const [read, setRead] = useState<'none' | 'failed' | 'answered'>('none');
      return (
        <>
          <Pressable testID="try-again" onPress={() => setRead('answered')} />
          <PassengerTrip
            tripId={TRIP}
            page={null}
            onChanged={() => setRead('failed')}
            onClosed={jest.fn()}
            now={NOW}
            unreadWrite={read === 'failed'}
            readSinceWrite={read === 'answered'}
          />
        </>
      );
    }
    await renderWithI18n(<Route />);
    await fireEvent.press(screen.getByTestId('trip.action-primary'));
    await fireEvent.press(screen.getByTestId('trip.request.submit'));
    expect(screen.getByText('Request pending')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('try-again'));
    expect(screen.queryByText('Request a seat')).toBeNull();
    expect(screen.getByTestId('trip.unavailable')).toBeOnTheScreen();
  });

  it('a request withdrawn on the page can be asked for again', async () => {
    searched();
    mockWithdraw.mockResolvedValue({ ok: true, status: 'withdrawn' });
    const first = await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={page}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Withdraw request' }));
    await first.unmount();
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.queryByText('Request a seat')).not.toBeNull();
  });

  it('a booked trip the driver cancelled (get_trip: not_found) does not offer Request a seat', async () => {
    searched();
    function Host() {
      const [gone, setGone] = useState(false);
      return (
        <>
          <Pressable testID="driver-cancels" onPress={() => setGone(true)} />
          <PassengerTrip
            tripId={TRIP}
            page={gone ? null : booked}
            onChanged={jest.fn()}
            onClosed={jest.fn()}
            now={NOW}
          />
        </>
      );
    }
    await renderWithI18n(<Host />);
    expect(screen.getByText("You're booked")).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('driver-cancels'));
    expect(screen.queryByText('Request a seat')).toBeNull();
  });

  it('a request refused with not_found leaves the trip page unavailable (05 §4.4: M68)', async () => {
    searched();
    mockRequest.mockResolvedValue({ ok: false, error: { code: 'not_found', params: {} } });
    const onChanged = jest.fn();
    const onClosed = jest.fn();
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
    expect(requestButton()).toBeNull();
    expect(onClosed).toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('offline: the strip shows over a pending request', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={page}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await act(() => setConnection({ offline: true }));
    expect(screen.queryByText(/^You're offline\./)).not.toBeNull();
  });

  it('offline: Withdraw request is disabled', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={page}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await act(() => setConnection({ offline: true }));
    expect(screen.getByRole('button', { name: 'Withdraw request' })).toBeDisabled();
  });

  it('control: with no search in memory, the same trip opens as unavailable', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.queryByText('Request a seat')).toBeNull();
  });

  it('a trip that is gone shows M68 with its way out (Go to Home)', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.getByTestId('trip.unavailable')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Go to Home' }));
    expect(mockDismissTo).toHaveBeenCalledWith('/');
  });

  it('offline: the strip shows over a trip that is gone', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    await act(() => setConnection({ offline: true }));
    expect(screen.queryByText(/^You're offline\./)).not.toBeNull();
  });
});
