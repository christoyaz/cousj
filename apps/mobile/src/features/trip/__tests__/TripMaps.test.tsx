// The route map behind M26 (05 §4.9, M26; 08 V-9; JD1): the driver's page draws the route, the start, the numbered
// stops and the campus; a passenger's page only their own pin, never another rider's stop. The map is a probe.
import type { DriverTrip, RequesterTrip, SearchTrip } from '@cousj/api-client';
import { renderWithI18n } from '../../../test/render';
import { forgetFind, rememberResults, startSearch, currentSearch } from '../../find';
import { DriverTripPage } from '../screens/DriverTripPage';
import { PassengerTrip } from '../screens/PassengerTrip';

const mockMap = jest.fn<undefined, [{ data: Record<string, unknown>; sheetHeight?: number }]>();
jest.mock('../../../map', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ...jest.requireActual<object>('../../../map'),
    TripRouteMap: (props: { data: Record<string, unknown>; sheetHeight?: number }) => {
      mockMap(props);
      return <View testID="trip-route-map" />;
    },
  };
});
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('../trip-writes', () => ({
  useTripSeries: () => null,
  useEndSeries: () => ({ submitting: false, end: jest.fn() }),
  useCancelTerms: () => ({ query: { status: 'loading' }, refetch: jest.fn() }),
  useCancelTrip: () => ({ submitting: false, cancel: jest.fn() }),
  useBookingCancelTerms: () => ({ query: { status: 'loading' }, refetch: jest.fn() }),
  useWeeklySeat: () => ({ query: { status: 'none' }, refetch: jest.fn() }),
  useCancelBooking: () => ({ submitting: false, cancel: jest.fn() }),
  useRemovePassenger: () => ({ submitting: false, remove: jest.fn() }),
}));
jest.mock('../useTripChange', () => ({
  useTripChange: () => ({ query: { status: 'loading' }, refetch: jest.fn() }),
  useKeepSeat: () => ({ submitting: false, keep: jest.fn() }),
}));
jest.mock('../request-mutations', () => ({
  useRequestSeat: () => ({ submitting: false, request: jest.fn() }),
  useWithdrawRequest: () => ({ submitting: false, withdraw: jest.fn() }),
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }) },
  }),
}));

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const CAMPUS = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const NOW = new Date('2026-12-15T16:00:00Z');
const KASLIK = { lat: 33.9822, lng: 35.6178 };
const CST = { lat: 33.8653, lng: 35.5632 };
const MINE = { lat: 33.96512, lng: 35.61234 };
const OTHER = { lat: 33.91, lng: 35.59 };
const PLACE = { label: 'Zouk Mosbeh, main road', ...MINE };
const campus = { id: CAMPUS, code: 'CST', shortName: 'CST Mar Roukoz' };

const stop = (seq: number, kind: string, point: object | null) => ({
  seq,
  kind,
  label: kind,
  point,
});
const driver = {
  relation: 'driver',
  id: TRIP,
  status: 'scheduled',
  direction: 'to_campus',
  campus,
  departureAt: '2026-12-16T05:20:00Z',
  latestArrivalAt: '2026-12-16T05:55:00Z',
  seatsLeft: 2,
  route: 'wyzmEssnyE_@?',
  stops: [stop(0, 'origin', KASLIK), stop(1, 'pickup', OTHER), stop(2, 'destination', CST)],
  pendingRequestsCount: 0,
  seats: [],
} as unknown as DriverTrip;

const requester = {
  relation: 'requester',
  seriesWeekdays: null,
  id: TRIP,
  status: 'scheduled',
  direction: 'to_campus',
  campus,
  departureAt: '2026-12-16T05:20:00+00:00',
  latestArrivalAt: '2026-12-16T05:55:00+00:00',
  seatsLeft: 2,
  routeParts: ['wyzmEssnyE_@?'],
  driver: { id: 'd', firstName: 'Maya', lastName: 'Khoury', verified: true },
  ends: [stop(0, 'origin', KASLIK), stop(1, 'destination', CST)],
  stops: [{ type: 'point', kind: 'pickup', point: OTHER, locality: null }],
  myRequest: { id: 'r', pickupLabel: PLACE.label, pickup: MINE, note: null, expiresAt: 'x' },
  estPickupEtaAt: '2026-12-16T05:41:00+00:00',
} as unknown as RequesterTrip;

const row = {
  seriesWeekdays: null,
  tripId: TRIP,
  direction: 'to_campus',
  departureAt: '2026-12-16T05:20:00+00:00',
  latestArrivalAt: '2026-12-16T05:55:00+00:00',
  seatsLeft: 2,
  routeParts: ['wyzmEssnyE_@?'],
  driver: { firstName: 'Maya', lastName: 'Khoury', verified: true },
  estDetourS: 240,
  estPickupEtaAt: '2026-12-16T05:41:00+00:00',
  stops: [
    { type: 'end', seq: 0, kind: 'origin', label: 'Home', point: KASLIK },
    { type: 'point', kind: 'pickup', point: OTHER, locality: null },
    { type: 'end', seq: 9, kind: 'destination', label: 'CST', point: CST },
  ],
} as unknown as SearchTrip;

const lastData = () => mockMap.mock.lastCall?.[0].data;

describe('the fixed route map behind M26', () => {
  beforeEach(() => {
    mockMap.mockClear();
    forgetFind();
  });

  it("the driver's page draws the route, the start, the numbered stops and the campus", async () => {
    await renderWithI18n(
      <DriverTripPage trip={driver} now={NOW} onChanged={jest.fn()} onClosed={jest.fn()} />,
    );
    expect(lastData()).toMatchObject({
      departure: KASLIK,
      stops: [{ at: OTHER, n: 1 }],
      campus: { at: CST, code: 'CST' },
    });
  });

  it('keeps the markers in the open part: the map is told the height the sheet rests at', async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={requester}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(mockMap.mock.lastCall?.[0].sheetHeight).toBeGreaterThan(0);
  });

  it("a pending request's page draws my own pin and no other rider", async () => {
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={requester}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(lastData()).toMatchObject({ myStop: MINE, stops: [], campus: { at: CST, code: 'CST' } });
    expect(JSON.stringify(lastData())).not.toContain(String(OTHER.lat));
  });

  it("a prospect's page draws the route M23 showed with the searched point, and no other rider", async () => {
    startSearch({
      query: {
        direction: 'to_campus',
        campusId: CAMPUS,
        pin: MINE,
        localDate: '2026-12-16',
        localTime: '07:55',
      },
      campus: { shortName: 'CST Mar Roukoz', code: 'CST' },
      place: PLACE,
    });
    const search = currentSearch();
    if (search === null) throw new Error('no search');
    rememberResults(search, [row]);
    await renderWithI18n(
      <PassengerTrip
        tripId={TRIP}
        page={null}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
        now={NOW}
      />,
    );
    expect(lastData()).toMatchObject({ myStop: MINE, stops: [], campus: { at: CST, code: 'CST' } });
    expect(JSON.stringify(lastData())).not.toContain(String(OTHER.lat));
  });
});
