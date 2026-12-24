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

// Proof (states-main 24 Dec): 05 §4.9 (S0-66) "the 48 dp round back button floats over the map"; no stack header
// is drawn (app/_layout.tsx: headerShown false), so the page itself must hold it.
describe('M26 has a Back control', () => {
  const back = () => screen.queryByRole('button', { name: 'Back' });

  it('driver', async () => {
    await renderWithI18n(<TripRoute />);
    await screen.findByText(/^Leaves \d\d:\d\d/);
    expect(back()).not.toBeNull();
  });

  it('failed first read', async () => {
    mockRespond = () => Promise.resolve(noAnswer);
    await renderWithI18n(<TripRoute />);
    await screen.findByRole('button', { name: 'Try again' });
    expect(back()).not.toBeNull();
  });

  it('first read still running', async () => {
    mockRespond = () => new Promise(() => undefined);
    await renderWithI18n(<TripRoute />);
    expect(back()).not.toBeNull();
  });
});
