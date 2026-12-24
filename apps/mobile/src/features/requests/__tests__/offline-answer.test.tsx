import { resetConnection, setConnection } from '../../../lib/connection';
// M29's route wired (05 M29, §3.2 `(app)/request/[requestId].tsx`; B33 Z3): it reads get_ride_request under
// 05 §4.4's 10 s, asks the insert quote, and sends accept_ride_request or decline_ride_request. After an answer the
// route leaves (an accept to the trip page, a decline to the Requests tab) and Accept can never be sent a second
// time from the same screen. A request no longer open shows the closed state. The Supabase client is a fake that
// answers as postgrest-js and the Edge Function client do; queried by role and name. Fictitious personas only.
import { cleanup, renderRouter, screen } from 'expo-router/testing-library';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { TestRootLayout } from '../../../test/TestRootLayout';
import { RequestRoute } from '../screens/RequestRoute';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown>; signal: AbortSignal };

const mockCalls: Call[] = [];
const mockQuotes: { body: unknown; signal: AbortSignal }[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
let mockQuote: () => Promise<{ data: unknown; error: unknown }>;

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual<object>('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 44, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: (signal: AbortSignal) => {
        const call = { name, args, signal };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
    functions: {
      invoke: (_name: string, options: { body: unknown; signal: AbortSignal }) => {
        mockQuotes.push(options);
        return mockQuote();
      },
    },
  }),
}));

// The key of each write: a fixed uuid, since the native module is absent under Jest.
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000001-0000-4000-8000-000000000000' }));

// The map is a stand-in that records what it was asked to draw (the library is native).
const mockMap = jest.fn<undefined, [Record<string, unknown>]>();
jest.mock('../../../map', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    RouteMap: (props: Record<string, unknown>) => {
      mockMap(props);
      return <View testID="request.map" />;
    },
  };
});

const REQUEST_ID = '11111111-2222-4333-8444-555555555555';
const TRIP_ID = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const QUOTE_ID = '4f0c1c52-8a57-4d0e-9a52-0d5d3a1f7b66';

const STOP_A = '7b0c1c52-8a57-4d0e-9a52-0d5d3a1f7b44';
const STOP_B = '8b0c1c52-8a57-4d0e-9a52-0d5d3a1f7b55';
const FUTURE = '2999-01-01T00:00:00.000Z';

const MAYA = {
  id: 'f0e1d2c3-b4a5-4968-8776-655443322110',
  first_name: 'Maya',
  last_name: 'Khoury',
};
const CAMPUS = {
  id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a',
  code: 'CST',
  short_name: 'CST Mar Roukoz',
};
const DETAIL = {
  id: REQUEST_ID,
  kind: 'request',
  status: 'pending',
  scope: 'occurrence',
  decided_at: null,
  created_at: '2026-12-17T03:00:00+00:00',
  expires_at: '2026-12-18T03:00:00+00:00',
  closed_reason: null,
  note: null,
  other_member: { ...MAYA, verified: true },
  pickup: { label: 'Jal el Dib, by the bus stop', point: { lat: 33.9, lng: 35.58 } },
  trip: {
    id: TRIP_ID,
    status: 'scheduled',
    direction: 'to_campus',
    campus: CAMPUS,
    seats_left: 2,
    departure_at: '2026-12-18T05:20:00+00:00',
    latest_arrival_at: '2026-12-18T06:30:00+00:00',
    route_version: 1,
    edit_seq: 0,
  },
};

/** An invite to me (the passenger), as get_ride_request answers it: the pin's point stays hidden until I accept. */

/** The driver's own trip as get_trip answers it: the current route and the stops that anchor the map. */

const quoteAnswer = (quoteId = QUOTE_ID, breaks = false) => {
  const campusEta = breaks ? '2026-12-18T06:37:00.000Z' : '2026-12-18T06:20:00.000Z';
  return {
    quote_id: quoteId,
    expires_at: FUTURE,
    route_version: 1,
    detour_s: 240,
    detour_m: 900,
    new_stop_eta_at: '2026-12-18T05:31:00.000Z',
    campus_eta_at: campusEta,
    breaks_promise: breaks,
    late_by_s: breaks ? 420 : 0,
    shifts: [],
    estimated: false,
    route: '_p~iF~ps|U',
    stops: [
      { seq: 0, kind: 'origin', stop_id: STOP_A, eta_at: '2026-12-18T05:20:00.000Z' },
      { seq: 1, kind: 'pickup', stop_id: null, eta_at: '2026-12-18T05:31:00.000Z' },
      { seq: 2, kind: 'destination', stop_id: STOP_B, eta_at: campusEta },
    ],
  };
};

const ok = (data: unknown) => Promise.resolve({ data, error: null, status: 200 });

const reads =
  (detail: unknown, write: (call: Call) => Promise<Answer> = () => ok({})) =>
  (call: Call) =>
    call.name === 'get_ride_request' ? ok(detail) : write(call);
/** Accept, once the quote is in and it can be pressed. */

beforeEach(() => {
  mockCalls.length = 0;
  mockMap.mockClear();
  mockQuotes.length = 0;
  mockRespond = reads(DETAIL);
  mockQuote = () => Promise.resolve({ data: quoteAnswer(), error: null });
});

afterEach(async () => {
  await cleanup();
});

function renderRequest() {
  return renderRouter(
    {
      _layout: TestRootLayout,
      'requests/index': () => <View testID="requests-stub" />,
      'request/[requestId]': RequestRoute,
      'trip/[tripId]/index': () => <View testID="trip-stub" />,
      help: () => <View testID="help-stub" />,
      'person/[userId]': () => <View testID="person-stub" />,
    },
    { initialUrl: `/request/${REQUEST_ID}` },
  );
}

/** Whether something above the strip leaves room for the status bar. */
function belowStatusBar() {
  let node: { props: { style?: unknown }; parent: unknown } | null =
    screen.getByText(/^You're offline\./);
  for (; node !== null; node = node.parent as typeof node) {
    const style = StyleSheet.flatten(node.props.style as ViewStyle) as ViewStyle | undefined;
    if (style?.paddingTop === 44) return true;
  }
  return false;
}

afterEach(() => resetConnection());

describe('offline: M29 states', () => {
  it('shows the offline strip and disables Decline while offline (05 §4.1 S-OFF)', async () => {
    setConnection({ offline: true });
    await Promise.resolve(renderRequest());
    const decline = await screen.findByRole('button', { name: 'Decline' });
    expect(screen.getByText(/You're offline/)).toBeOnTheScreen();
    expect(decline).toBeDisabled();
  });

  it('says it is offline, below the status bar, when the request cannot be read', async () => {
    mockRespond = () =>
      Promise.resolve({ data: null, error: { message: 'Network request failed' }, status: 0 });
    setConnection({ offline: true });
    await Promise.resolve(renderRequest());
    await screen.findByRole('button', { name: 'Try again' });
    expect(belowStatusBar()).toBe(true);
  });
});
