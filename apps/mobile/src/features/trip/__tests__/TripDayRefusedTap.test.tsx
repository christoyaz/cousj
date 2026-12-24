// M36 Trip day, the driver's view (B38 part 1c): the route reads get_trip and shows the next stop at the peek,
// the other stops at half and the ActionBar below; every tap sends one fresh event id. The Supabase client is a fake.
import { createElement, Fragment, useImperativeHandle, type ReactNode, type Ref } from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { TripDayRoute } from '../screens/TripDayRoute';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown> };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
const mockPush = jest.fn<undefined, [unknown]>();
const mockBack = jest.fn();
let mockKeys = 0;
let mockNow = new Date('2026-12-18T07:00:00+02:00');
// A modal sheet that says it is closed only when the test lets its closing animation end.
let mockHoldDismiss = false;
function MockBottomSheetModal({
  ref,
  children,
  onDismiss,
}: {
  ref?: Ref<unknown>;
  children?: ReactNode;
  onDismiss?: () => void;
}) {
  useImperativeHandle(ref, () => ({
    present: jest.fn(),
    dismiss: () => {
      if (!mockHoldDismiss) onDismiss?.();
    },
  }));
  return createElement(Fragment, null, children);
}
jest.mock('@gorhom/bottom-sheet', () => ({
  __esModule: true,
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
}));

jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));
// Live sharing (live-start.test.ts) is mocked: its ports reach expo-location and the realtime client.
const mockBegin = jest.fn<Promise<unknown>, [string]>();
const mockEnd = jest.fn<Promise<void>, [string]>();
// What a screen reads of it (useLiveSharing): the trip shared now, and why sharing last stopped by itself.
let mockSharingTrip: string | undefined;
let mockStop: 'expired' | 'restart_failed' | 'ended' | undefined;
jest.mock('../../live/live-start', () => ({
  beginLiveSharing: (tripId: string) => mockBegin(tripId),
  endLiveSharing: (tripId: string) => mockEnd(tripId),
  liveSharingTripId: () => mockSharingTrip,
  liveStopReason: () => mockStop,
  liveEarlyArrival: () => false,
  clearLiveStop: () => {
    mockStop = undefined;
  },
  subscribeLiveSharing: () => () => undefined,
}));
// M38 over the day (the consent asked again at Start trip): the notice is a fake; the sheet is the global mock.
const NOTICE = {
  kind: 'live_location_notice',
  version: 'live_location@v2',
  title: 'Live location',
  bodyMd: 'To offer rides, you share your live location while you drive.',
  publishedAt: '2026-12-01T08:00:00Z',
};
jest.mock('../../legal', () => ({
  ...jest.requireActual<object>('../../legal'),
  useLegalDocument: () => ({ query: { status: 'ready', document: NOTICE }, retry: jest.fn() }),
}));
jest.mock('../useNow', () => ({ useNow: () => mockNow }));
// The live refresh joins trip:<id> (useTripTopic.test.tsx); here the test fires its callback.
const mockTopicTrip = jest.fn<undefined, [string]>();
jest.mock('../useTripTopic', () => ({
  useTripTopic: (tripId: string) => {
    mockTopicTrip(tripId);
  },
}));
const mockMapStops = jest.fn<undefined, [number]>();
jest.mock('../../../map', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    RouteMap: ({ stops }: { stops: unknown[] }) => {
      mockMapStops(stops.length);
      return <View testID="route-map" />;
    },
  };
});
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: () => {
        const call = { name, args };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
  }),
}));
const mockFocused = true;
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useIsFocused: () => mockFocused,
  useRouter: () => ({ push: mockPush, back: mockBack, canGoBack: () => true }),
  useLocalSearchParams: () => ({ tripId: TRIP }),
  Redirect: ({ href }: { href: unknown }) => {
    mockPush(href);
    return null;
  },
}));

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const CAMPUS = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const T = (hhmm: string) => `2026-12-18T${hhmm}:00+02:00`;

const OTHER = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const stop = (seq: number, kind: string, label: string, eta: string) => ({
  seq,
  kind,
  label,
  point: { lat: 33.9 + seq / 100, lng: 35.56 },
  eta_at: T(eta),
  promised_at: null,
  status: 'pending',
});
const person = (first: string, last: string, verified: boolean) => ({
  id: '5b000000-0000-4000-8000-000000000003',
  first_name: first,
  last_name: last,
  verified,
});
const seat = (
  id: string,
  pickupSeq: number,
  here: string,
  absent: string,
  rider: ReturnType<typeof person> | null = null,
) => ({
  booking_id: id,
  status: 'confirmed',
  pickup_seq: pickupSeq,
  at_pickup_at: null,
  boarded_at: null,
  here_opens_at: T(here),
  absent_opens_at: T(absent),
  rider,
});

function page(over: Record<string, unknown> = {}) {
  return {
    relation: 'driver',
    id: TRIP,
    status: 'boarding',
    is_full: false,
    direction: 'to_campus',
    campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
    departure_at: T('07:25'),
    latest_arrival_at: T('08:30'),
    planned_arrival_at: T('08:20'),
    seats_total: 3,
    seats_left: 1,
    edit_seq: 1,
    route_version: 1,
    route_status: 'ready',
    notes: null,
    route: '_p~iF~ps|U_ulLnnqC',
    driver: {
      id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
      first_name: 'Maya',
      last_name: 'Khoury',
      verified: true,
    },
    stops: [
      stop(0, 'origin', 'Kaslik', '07:25'),
      stop(1, 'pickup', 'Jdeideh bridge', '07:46'),
      stop(2, 'pickup', 'Antelias church', '07:58'),
      stop(3, 'destination', 'CST Mar Roukoz', '08:20'),
    ],
    co_riders: [],
    pending_requests_count: 0,
    boarding_at: T('07:10'),
    started_at: null,
    arrived_at: null,
    driver_started_at: over.started_at ?? null,
    seats: [
      seat(BOOKING, 1, '07:31', '07:51', person('Jad', 'Tannous', true)),
      seat(OTHER, 2, '07:43', '08:03'),
    ],
    ...over,
  };
}

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const raised = (code: string, status: number, detail: object = {}): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: JSON.stringify(detail) },
  status,
});
const calls = (name: string) => mockCalls.filter((c) => c.name === name);

let current = page();
function serve(answers: Record<string, () => Answer> = {}) {
  mockRespond = (call) => Promise.resolve((answers[call.name] ?? (() => ok(current)))());
}

beforeEach(() => {
  mockCalls.length = 0;
  mockTopicTrip.mockClear();
  mockPush.mockClear();
  mockBack.mockClear();
  mockKeys = 0;
  mockBegin.mockReset().mockResolvedValue({ kind: 'sharing' });
  mockEnd.mockReset().mockResolvedValue(undefined);
  mockSharingTrip = undefined;
  mockStop = undefined;
  mockNow = new Date('2026-12-18T07:00:00+02:00');
  mockHoldDismiss = false;
  current = page();
  serve();
});

// DS-07 break test (24 Dec 2026): 05 §4.4's error table, `invalid_state` on absent / arrival: "This was already
// recorded." and a refetch. Maya's « I've arrived » closed the trip first; the trip topic's message is late or lost.
describe('DS-07: a refused tap on a trip that changed meanwhile', () => {
  const run = async (press: () => Promise<void>, rpc: string) => {
    await renderWithI18n(<TripDayRoute />);
    await screen.findByRole('button', { name: 'Navigate' });
    const reads = calls('get_trip').length;
    current = page({
      status: 'arrived',
      started_at: T('07:25'),
      arrived_at: T('08:05'),
      seats: [],
    });
    await press();
    await waitFor(() => expect(calls(rpc)).toHaveLength(1));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    return reads;
  };
  beforeEach(() => {
    mockNow = new Date('2026-12-18T08:05:00+02:00');
    current = page({ status: 'in_progress', started_at: T('07:25') });
    serve({
      report_arrival: () =>
        raised('invalid_state', 409, { field: 'trip', state: 'arrived', allowed: ['in_progress'] }),
      signal_at_pickup: () =>
        raised('invalid_state', 409, { state: 'completed', allowed: ['confirmed'] }),
    });
  });
  it('Arrived refused as invalid_state reads the trip again', async () => {
    const reads = await run(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Arrived' }));
    }, 'report_arrival');
    expect(calls('get_trip').length).toBeGreaterThan(reads);
  });
  it('Arrived refused as invalid_state says it was already recorded', async () => {
    await run(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Arrived' }));
    }, 'report_arrival');
    expect(screen.queryByText("This can't be done any more. Refresh and try again.")).toBeNull();
    // the re-read opens the wrap-up over the day, which hides it from the screen reader: look past that
    expect(
      screen.getByText('This was already recorded.', { includeHiddenElements: true }),
    ).toBeTruthy();
  });
  it("I'm here refused as invalid_state reads the trip again", async () => {
    const reads = await run(async () => {
      await fireEvent.press(screen.getByRole('button', { name: "I'm here" }));
    }, 'signal_at_pickup');
    expect(calls('get_trip').length).toBeGreaterThan(reads);
    // the seat may have been cancelled: « already recorded » is only for Absent and the arrival taps (05 §4.4)
    expect(
      screen.queryByText('This was already recorded.', { includeHiddenElements: true }),
    ).toBeNull();
  });
});
