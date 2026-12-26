// B96: the real ports behind saveOfflineCards: the member is the session's, the flag is read from the server, and
// a trip that is not found has no card.
import type { MyTrip } from '@cousj/api-client';
import { saveOfflineCards } from '../save';

const mockHeld = new Map<string, string>();
jest.mock('../../../lib/large-secure-store', () => ({
  LargeSecureStore: class {
    getItem(key: string) {
      return Promise.resolve(mockHeld.get(key) ?? null);
    }
    setItem(key: string, value: string) {
      return Promise.resolve(void mockHeld.set(key, value));
    }
    removeItem(key: string) {
      return Promise.resolve(void mockHeld.delete(key));
    }
  },
}));
const mockGetTrip = jest.fn();
jest.mock('@cousj/api-client', () => ({
  getFeatureFlag: () => Promise.resolve({ data: true, error: null }),
  getTrip: () => mockGetTrip() as unknown,
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: 'u1' } } } }) },
  }),
}));

it('saves a driver card for the signed-in member, and drops it once the trip is not found', async () => {
  const now = new Date('2026-12-21T04:00:00Z');
  const row = {
    side: 'driving',
    tripId: 't',
    status: 'scheduled',
    tripStatus: 'scheduled',
    passengers: 1,
    departsAt: '2026-12-21T05:20:00+00:00',
    latestArrivalAt: null,
    direction: 'from_campus',
    campus: { id: 'c', code: 'CXA', shortName: 'CXA' },
  } as unknown as MyTrip;
  mockGetTrip.mockResolvedValue({
    data: { relation: 'driver', seats: [], stops: [] },
    error: null,
  });
  await saveOfflineCards([row], 'all', now);
  expect(JSON.parse(mockHeld.get('offline.v1') ?? '{}')).toMatchObject({
    owner: 'u1',
    cards: [{ tripId: 't', side: 'driving' }],
  });
  mockGetTrip.mockResolvedValue({ data: null, error: { code: 'not_found', params: {} } });
  await saveOfflineCards([row], 'all', now);
  expect(mockHeld.size).toBe(0);
});
