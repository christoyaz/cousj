// M26 (05 §4.9, S0-66): the page has no stack header (the root layout hides it), so the route itself holds the 48 dp round
// Back: over the driver's page, over a failed first read (a way out, §4.1 S-ERR) and over the first read still running.
// The Supabase client is a fake that answers as postgrest-js does. Queried by role and name.
import { fireEvent, screen } from '@testing-library/react-native';
import { createElement, Fragment, useImperativeHandle, type ReactNode, type Ref } from 'react';
import { renderWithI18n } from '../../../test/render';
import { TripRoute } from '../screens/TripRoute';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: unknown; signal: AbortSignal };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
const mockPush = jest.fn<undefined, [unknown]>();
const mockBack = jest.fn<undefined, []>();
const mockReplace = jest.fn<undefined, [unknown]>();
let mockCanGoBack = true;
let mockParams: Record<string, string> = {};
const mockPassenger = jest.fn<null, [Record<string, unknown>]>(() => null);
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
  useIsFocused: () => true,
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    replace: mockReplace,
    canGoBack: () => mockCanGoBack,
  }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => undefined,
}));

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const CAMPUS = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
const DRIVER = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';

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

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const noAnswer: Answer = {
  data: null,
  error: { message: 'TypeError: Network request failed' },
  status: 0,
};

beforeEach(() => {
  mockCalls.length = 0;
  mockRespond = () => Promise.resolve(ok(driverPage));
  mockPush.mockClear();
  mockBack.mockClear();
  mockReplace.mockClear();
  mockCanGoBack = true;
  mockPassenger.mockClear();
  mockParams = { tripId: TRIP };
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

// Back goes to the previous screen, or opens Home when there is none (a link from a notice), on every state.
describe('M26 Back goes back, or home when there is nothing to go back to', () => {
  const states: [string, () => Promise<void>][] = [
    [
      'driver',
      async () => {
        await renderWithI18n(<TripRoute />);
        await screen.findByText(/^Leaves \d\d:\d\d/);
      },
    ],
    [
      'failed first read',
      async () => {
        mockRespond = () => Promise.resolve(noAnswer);
        await renderWithI18n(<TripRoute />);
        await screen.findByRole('button', { name: 'Try again' });
      },
    ],
    [
      'first read still running',
      async () => {
        mockRespond = () => new Promise(() => undefined);
        await renderWithI18n(<TripRoute />);
      },
    ],
  ];

  it.each(states)('%s: with history it goes back once and opens nothing else', async (_n, open) => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it.each(states)('%s: with no history it opens Home', async (_n, open) => {
    mockCanGoBack = false;
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockReplace).toHaveBeenCalledWith('/');
    expect(mockBack).not.toHaveBeenCalled();
  });
});
