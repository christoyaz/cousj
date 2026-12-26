// M26 for the requester and the booked passenger (05 §4.9, S0-66): the real passenger page sits under the route's
// Back, so a member who came by a link can leave the page. The Supabase client is a fake. Queried by role and name.
import { screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { TripRoute } from '../screens/TripRoute';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: unknown; signal: AbortSignal };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
const mockPush = jest.fn<undefined, [unknown]>();
let mockParams: Record<string, string> = {};
const mockPassenger = jest.fn<null, [Record<string, unknown>]>(() => null);
let mockKeys = 0;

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
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useIsFocused: () => true,
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => undefined,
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
  mockKeys = 0;
  mockSubscribe.mockReset();
  mockSubscribe.mockReturnValue({ unsubscribe: jest.fn() });
});

// The real passenger page (not the probe): the requester's and the booked passenger's.
jest.mock('../../notifications/NotificationsPromptHost', () => ({
  NotificationsPromptHost: () => null,
}));
jest.mock('../../../map', () => ({
  bookedTripMap: () => null,
  requesterTripMap: () => null,
  searchTripMap: () => null,
  driverTripMap: () => null,
  TripRouteMap: () => null,
}));
describe('M26 has a Back control (passenger)', () => {
  it.each([
    ['requester', requesterPage, /Request pending/],
    ['booked', passengerPage, /You're booked/],
  ])('%s', async (_n, page, strip) => {
    mockRespond = () => Promise.resolve(ok(page));
    await renderWithI18n(<TripRoute />);
    await screen.findByText(strip);
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeNull();
  });
});
