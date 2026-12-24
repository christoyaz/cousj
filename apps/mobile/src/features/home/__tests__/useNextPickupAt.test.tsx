// Home's Next ride reads the trip only while it needs the stop for a live pickup time (B38b; 05 M11, §4.3): the
// reads and the topic are the trip page's own (useTrip.test.tsx, useTripTopic.test.tsx); useLivePickupAt picks the time.
import type { Home } from '@cousj/api-client';
import { renderHook } from '@testing-library/react-native';
import { useNextPickupAt } from '../useNextPickupAt';

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const PAGE = { relation: 'passenger', id: TRIP };
const mockAt = new Date('2026-12-16T05:52:00Z');

let mockQuery: unknown;
let mockStale = false;
const mockRead: string[] = [];
const mockRefetch = jest.fn();
jest.mock('../../trip/useTrip', () => ({
  useTrip: (tripId: string) => {
    mockRead.push(tripId);
    return { query: mockQuery, refetch: mockRefetch, stale: mockStale };
  },
}));
const mockTopic: [string, unknown, boolean][] = [];
jest.mock('../../trip/useTripTopic', () => ({
  useTripTopic: (tripId: string, onChanged: unknown, join: boolean) => {
    mockTopic.push([tripId, onChanged, join]);
  },
}));
jest.mock('../../trip/useLivePickupAt', () => ({
  useLivePickupAt: (page: unknown) => (page === null ? undefined : mockAt),
}));

const next = (over: object = {}) =>
  ({
    side: 'riding',
    tripId: TRIP,
    direction: 'to_campus',
    status: 'confirmed',
    tripStatus: 'in_progress',
    departsAt: '2026-12-16T05:20:00+00:00',
    driverStartedAt: '2026-12-16T05:19:00+00:00',
    ...over,
  }) as NonNullable<Home['next']>;

const NOW = new Date('2026-12-16T05:30:00Z');
const given = async (ride: Home['next']) =>
  (await renderHook(() => useNextPickupAt(ride, NOW))).result.current;

beforeEach(() => {
  mockQuery = { status: 'ready', trip: PAGE };
  mockStale = false;
  mockRead.length = 0;
  mockTopic.length = 0;
});

describe('useNextPickupAt', () => {
  it('reads the trip, follows its topic and gives the live time', async () => {
    await expect(given(next())).resolves.toBe(mockAt);
    expect(mockRead).toContain(TRIP);
    expect(mockTopic).toContainEqual([TRIP, mockRefetch, true]);
  });

  it.each([
    ['there is no next ride', null],
    ['I am the driver', next({ side: 'driving' })],
    ['the ride goes from the campus', next({ direction: 'from_campus' })],
    ['the driver has not started', next({ driverStartedAt: null })],
    ['my seat may not watch', next({ status: 'no_show' })],
    ['I am on board', next({ status: 'boarded' })],
  ])('reads and joins nothing when %s', async (_when, ride) => {
    await expect(given(ride)).resolves.toBeUndefined();
    expect(mockRead.every((id) => id === '')).toBe(true);
    expect(mockTopic.every(([, , join]) => !join)).toBe(true);
  });

  // a kept older page may number the stops as they were: a time of it could be another rider's
  it('gives no time from a trip whose last re-read got no answer', async () => {
    mockStale = true;
    await expect(given(next())).resolves.toBeUndefined();
  });

  it('gives no time while the trip is not read', async () => {
    mockQuery = { status: 'loading' };
    await expect(given(next())).resolves.toBeUndefined();
  });
});
