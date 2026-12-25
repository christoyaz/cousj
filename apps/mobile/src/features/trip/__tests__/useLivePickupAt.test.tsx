// The driver's live time for this seat's own pickup (B38b; 05 §4.3 Pickup range: planned from the route before Start
// trip, live after it). The live car is useLiveCar's (useLiveCar.test.tsx): here the test hands the hook what it would.
import type { PassengerTrip } from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import type { LiveCarView } from '../../live/live-car';
import { useLivePickupAt } from '../useLivePickupAt';

let mockFocused = true;
let mockBlur: (() => void) | void;
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => () => void) => {
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      if (mockFocused) mockBlur = effect();
    }, [effect]);
  },
}));
let mockCar: LiveCarView | null = null;
const mockWatched: boolean[] = [];
jest.mock('../../live/useLiveCar', () => ({
  useLiveCar: (_tripId: string, enabled: boolean) => {
    mockWatched.push(enabled);
    return enabled ? mockCar : null;
  },
}));

const NOW = new Date('2026-12-16T05:30:00Z');
const MINE = Date.parse('2026-12-16T05:52:00Z');
const OTHER = Date.parse('2026-12-16T05:35:00Z');

const stop = (seq: number, label: string, promisedAt: string | null) => ({
  seq,
  kind: 'pickup' as const,
  label,
  point: null,
  etaAt: null,
  promisedAt,
  status: 'pending' as const,
  rider: null,
});

function trip(over: Partial<PassengerTrip> = {}, seat: Partial<PassengerTrip['myBooking']> = {}) {
  return {
    relation: 'passenger',
    id: '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e',
    status: 'in_progress',
    direction: 'to_campus',
    departureAt: '2026-12-16T05:20:00+00:00',
    latestArrivalAt: '2026-12-16T05:55:00+00:00',
    driverStartedAt: '2026-12-16T05:19:00+00:00',
    stops: [
      stop(1, 'Kaslik, church square', '2026-12-16T05:35:00+00:00'),
      stop(2, 'Zouk Mosbeh, main road', '2026-12-16T05:45:00+00:00'),
    ],
    myBooking: {
      id: '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c',
      status: 'confirmed',
      pickupLabel: 'Zouk Mosbeh, main road',
      plannedEtaAt: '2026-12-16T05:40:00+00:00',
      promisedAt: '2026-12-16T05:45:00+00:00',
      driverReportOpensAt: null,
      boardedAt: null,
      atPickupAt: null,
      changed: false,
      ...seat,
    },
    ...over,
  } as PassengerTrip;
}

const live = async (page: PassengerTrip | null) =>
  (await renderHook(() => useLivePickupAt(page, NOW))).result.current?.getTime();

beforeEach(() => {
  mockFocused = true;
  mockWatched.length = 0;
  mockCar = {
    marker: null,
    line: { kind: 'live' },
    eta: {
      stops: [
        { seq: 1, at: OTHER },
        { seq: 2, at: MINE },
      ],
      campusAt: null,
    },
  };
});

describe('useLivePickupAt', () => {
  it("gives the live time of the seat's own stop, never another rider's", async () => {
    await expect(live(trip())).resolves.toBe(MINE);
  });

  it('tells two stops of one name apart by the promised time', async () => {
    const stops = [
      stop(1, 'Zouk Mosbeh, main road', '2026-12-16T05:35:00+00:00'),
      stop(2, 'Zouk Mosbeh, main road', '2026-12-16T05:45:00+00:00'),
    ];
    await expect(live(trip({ stops }))).resolves.toBe(MINE);
    // neither promise is mine: no time is better than another rider's
    await expect(live(trip({ stops }, { promisedAt: null }))).resolves.toBeUndefined();
  });

  it('gives none once my stop is no longer among the live stops', async () => {
    mockCar = {
      marker: null,
      line: { kind: 'live' },
      eta: { stops: [{ seq: 1, at: OTHER }], campusAt: null },
    };
    await expect(live(trip())).resolves.toBeUndefined();
  });

  it.each([
    ['there is no booked page', null],
    ['the trip goes from the campus', trip({ direction: 'from_campus', latestArrivalAt: null })],
    ['the driver has not started the trip', trip({ driverStartedAt: null })],
    ['the trip is over', trip({ status: 'arrived' })],
    ['the seat is marked absent', trip({}, { status: 'no_show' })],
    // the pickup is behind a boarded passenger: the trip day draws no pickup range either
    ['the passenger is on board', trip({}, { status: 'boarded' })],
  ])('watches nothing when %s', async (_when, page) => {
    await expect(live(page)).resolves.toBeUndefined();
    expect(mockWatched).not.toContain(true);
  });

  it('lets the live car go once the screen leaves view', async () => {
    const page = trip();
    const { result } = await renderHook(() => useLivePickupAt(page, NOW));
    expect(result.current?.getTime()).toBe(MINE);
    await act(() => {
      mockBlur?.();
    });
    expect(result.current).toBeUndefined();
    expect(mockWatched.at(-1)).toBe(false);
  });

  it('watches nothing while the screen is not in view', async () => {
    mockFocused = false;
    await expect(live(trip())).resolves.toBeUndefined();
    expect(mockWatched).not.toContain(true);
  });
});
