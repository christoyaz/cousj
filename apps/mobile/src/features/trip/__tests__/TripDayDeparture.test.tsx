// DS-07 (phone run, 24 Dec 2026): the clock starts a trip at its departure and says so on the trip topic. A message
// that is late or lost must not leave the open day on « Start trip » with no « Arrived »: past the departure, a day
// that still reads the trip as not started reads it again at every tick of the clock (05 M36).
import type { DriverTrip, TripStop } from '@cousj/api-client';
import { act } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { TripDayRoute } from '../screens/TripDayRoute';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('../../../map', () => ({ RouteMap: () => null }));
// The screen asks for the contest window with the day (useContestWindow's own tests cover the read).
jest.mock('../useContestWindow', () => ({ useContestWindow: () => 1440 }));
jest.mock('../../live/live-start', () => ({
  beginLiveSharing: () => Promise.resolve(null),
  endLiveSharing: () => Promise.resolve(),
  liveSharingTripId: () => undefined,
  liveStopReason: () => undefined,
  liveEarlyArrival: () => false,
  clearLiveStop: () => undefined,
  subscribeLiveSharing: () => () => undefined,
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useLocalSearchParams: () => ({ tripId: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f' }),
  useRouter: () => ({ push: () => undefined, back: () => undefined }),
  useIsFocused: () => true,
}));
jest.mock('../useTripDayActions', () => ({
  useTripDayActions: () => ({
    busy: false,
    notice: null,
    consent: null,
    codeMisses: 0,
    codeLocked: new Set<string>(),
    canResume: false,
    sharing: false,
    clearCodeNotice: () => undefined,
  }),
}));
jest.mock('../useTripTopic', () => ({ useTripTopic: () => undefined }));
jest.mock('../screens/PassengerDayScreen', () => ({ PassengerDayScreen: () => null }));
jest.mock('../screens/WrapUpHost', () => ({
  hasWrapUp: () => false,
  opensWrapUp: () => false,
  WrapUpHost: () => null,
}));
jest.mock('../usePassengerDayActions', () => ({ usePassengerDayActions: () => ({ busy: false }) }));
jest.mock('../usePickupCode', () => ({ usePickupCode: () => null }));
jest.mock('../trip-day-passenger', () => ({
  passengerDay: () => ({ code: null, status: 'waiting' }),
}));
jest.mock('../../live/useLiveCar', () => ({ useLiveCar: () => null }));
let mockRelation: 'driver' | 'passenger' = 'driver';
const mockRefetch = jest.fn();
let mockStatus: DriverTrip['status'] = 'boarding';
jest.mock('../useTrip', () => {
  // one stable function, as the real hook's
  const refetch = () => void mockRefetch();
  return {
    useTrip: () => ({
      query: { status: 'ready', trip: mockTrip() },
      refetch,
      stale: false,
    }),
  };
});

const START = new Date('2026-12-18T17:00:00+02:00');
const at = (secondsFromStart: number) =>
  new Date(START.getTime() + secondsFromStart * 1000).toISOString();
const stop = (seq: number, kind: TripStop['kind'], label: string, etaAt: string): TripStop => ({
  seq,
  kind,
  label,
  point: null,
  etaAt,
  promisedAt: null,
  status: 'pending',
});
function mockTrip(): DriverTrip {
  return Object.assign(driverTrip(), {
    myBooking: { id: '00000000-0000-4000-8000-000000000001', status: 'confirmed' },
  });
}
function driverTrip(): DriverTrip {
  // the passenger's day reads the same fields
  const relation = mockRelation as 'driver';
  return {
    relation,
    id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
    status: mockStatus,
    isFull: false,
    direction: 'to_campus',
    campus: { id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a', code: 'CST', shortName: 'CST' },
    departureAt: at(45),
    latestArrivalAt: at(2400),
    plannedArrivalAt: at(2100),
    seatsTotal: 3,
    seatsLeft: 2,
    editSeq: 1,
    routeVersion: 1,
    routeStatus: 'ready',
    notes: null,
    route: null,
    driver: { id: 'd', firstName: 'Rami', lastName: 'K', verified: true },
    stops: [
      stop(0, 'origin', 'Home', at(45)),
      stop(1, 'pickup', 'Dbayeh', at(300)),
      stop(2, 'destination', 'CST', at(2100)),
    ],
    pendingRequestsCount: 0,
    boardingAt: at(-600),
    startedAt: null,
    driverStartedAt: null,
    arrivedAt: null,
    seats: [
      {
        bookingId: '00000000-0000-4000-8000-000000000001',
        status: 'confirmed',
        pickupSeq: 1,
        atPickupAt: null,
        boardedAt: null,
        hereOpensAt: at(-900),
        absentOpensAt: at(300),
        codeState: 'open',
        rider: {
          id: '5b000000-0000-4000-8000-000000000003',
          firstName: 'Jad',
          lastName: 'Tannous',
          verified: false,
        },
      },
    ],
  };
}

describe('the open trip day around the departure', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: START });
    mockRefetch.mockClear();
    mockStatus = 'boarding';
    mockRelation = 'driver';
  });
  afterEach(() => jest.useRealTimers());

  it('reads the trip again at each tick once the departure has passed and the trip still reads not started', async () => {
    await renderWithI18n(<TripDayRoute />);
    expect(mockRefetch).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(30_000);
      await Promise.resolve();
    });
    expect(mockRefetch).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(30_000);
      await Promise.resolve();
    });
    expect(mockRefetch).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(30_000);
      await Promise.resolve();
    });
    expect(mockRefetch).toHaveBeenCalledTimes(2);
  });

  it('does not read again for a trip that is already running', async () => {
    mockStatus = 'in_progress';
    await renderWithI18n(<TripDayRoute />);
    await act(async () => {
      jest.advanceTimersByTime(120_000);
      await Promise.resolve();
    });
    expect(mockRefetch).not.toHaveBeenCalled();
  });

  it("reads again for the passenger's day too", async () => {
    mockRelation = 'passenger';
    await renderWithI18n(<TripDayRoute />);
    await act(async () => {
      jest.advanceTimersByTime(60_000);
      await Promise.resolve();
    });
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('reads again when the app comes back from the background', async () => {
    let change: ((status: AppStateStatus) => void) | undefined;
    const subscription = { remove: jest.fn() };
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      change = listener;
      return subscription;
    });
    await renderWithI18n(<TripDayRoute />);
    expect(mockRefetch).not.toHaveBeenCalled();
    await act(() => change?.('background'));
    expect(mockRefetch).not.toHaveBeenCalled();
    await act(() => change?.('active'));
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });
});
