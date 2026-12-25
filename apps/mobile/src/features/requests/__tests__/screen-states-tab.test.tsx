import { resetConnection, setConnection } from '../../../lib/connection';
// M13 wired to list_ride_requests (05 M13, §4.4; B33 Z2): the three boxes read under 10 s, a card opening its
// request (M29), a failed read with Try again and Get help, a read again when the tab comes back into view, and
// Withdraw on a request I sent. The Supabase client is a fake that answers as postgrest-js does; queried by role
// and name. Fictitious personas only.
import { router } from 'expo-router';
import {
  act,
  cleanup,
  fireEvent,
  renderRouter,
  screen,
  waitFor,
} from 'expo-router/testing-library';
import { View } from 'react-native';
import { TestRootLayout } from '../../../test/TestRootLayout';
import { TabStack } from '../../shell';
import { RequestsTab } from '../screens/RequestsTab';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown>; signal: AbortSignal };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;

jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: (signal: AbortSignal) => {
        const call = { name, args, signal };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
  }),
}));

// The key of each write: a fixed uuid, since the native module is absent under Jest.
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000001-0000-4000-8000-000000000000' }));

const TRIP = {
  id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
  status: 'scheduled',
  direction: 'to_campus',
  campus: { id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a', code: 'CST', short_name: 'CST Mar Roukoz' },
  departure_at: '2026-12-18T05:20:00+00:00',
  latest_arrival_at: '2026-12-18T06:30:00+00:00',
  seats_left: 2,
  route_version: 1,
  edit_seq: 0,
};
const REQUEST_ID = '11111111-2222-4333-8444-555555555555';
const SENT_ID = '66666666-7777-4888-8999-000000000000';
const MAYA = {
  id: 'f0e1d2c3-b4a5-4968-8776-655443322110',
  first_name: 'Maya',
  last_name: 'Khoury',
  verified: true,
};
const base = {
  kind: 'request',
  created_at: '2026-12-17T03:00:00+00:00',
  expires_at: '2026-12-18T03:00:00+00:00',
  closed_reason: null,
  note: null,
  pickup_label: 'Jal el Dib',
  other_member: MAYA,
  trip: TRIP,
};
const sent = { ...base, id: SENT_ID, status: 'pending', role: 'passenger', decided_at: null };
const ok = (data: unknown) => Promise.resolve({ data, error: null, status: 200 });
/** Each box answers its own rows; I have no ride request of my own (S0-99). */
const boxes =
  (rows: { to_answer?: unknown[]; sent?: unknown[]; history?: unknown[] }) => (call: Call) => {
    if (call.name === 'list_ride_requests') {
      return ok(rows[(call.args as { p_box: 'to_answer' | 'sent' | 'history' }).p_box] ?? []);
    }
    if (call.name === 'list_my_passenger_requests') return ok([]);
    return ok({ request_id: REQUEST_ID, status: 'withdrawn' });
  };

beforeEach(() => {
  mockCalls.length = 0;
  mockRespond = boxes({});
});

function renderRequests() {
  return renderRouter(
    {
      _layout: TestRootLayout,
      'requests/_layout': TabStack,
      'requests/index': RequestsTab,
      'request/[requestId]': () => <View testID="request-stub" />,
      help: () => <View testID="help-stub" />,
      other: () => <View testID="other-stub" />,
    },
    { initialUrl: '/requests' },
  );
}

afterEach(async () => {
  await cleanup();
});

afterEach(() => resetConnection());

describe('M13 states', () => {
  it('says why a Withdraw was refused (05 §4.4)', async () => {
    const rows = boxes({ sent: [sent] });
    mockRespond = (call) =>
      call.name !== 'withdraw_ride_request'
        ? rows(call)
        : Promise.resolve({
            data: null,
            error: {
              code: 'PT429',
              message: 'rate_limited',
              details: null,
              hint: 'errors.rate_limited',
            },
            status: 429,
          });
    await Promise.resolve(renderRequests());
    await fireEvent.press(await screen.findByRole('button', { name: 'Withdraw' }));
    await waitFor(() =>
      expect(mockCalls.some((c) => c.name === 'withdraw_ride_request')).toBe(true),
    );
    await waitFor(() =>
      expect(mockCalls.filter((c) => c.name === 'list_ride_requests')).toHaveLength(6),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByText(/Too many/)).not.toBeNull();
  });

  it('shows only the offline strip when a re-read fails offline (05 §4.1 S-OFF)', async () => {
    mockRespond = boxes({ sent: [sent] });
    await Promise.resolve(renderRequests());
    await screen.findByRole('button', { name: 'Withdraw' });
    mockRespond = () =>
      Promise.resolve({
        data: null,
        error: { code: 'PGRST301', message: 'x', details: null, hint: null },
        status: 500,
      });
    setConnection({ offline: true });
    await act(async () => {
      router.push('/other');
      await Promise.resolve();
    });
    await act(async () => {
      router.back();
      await Promise.resolve();
    });
    await waitFor(() =>
      expect(mockCalls.filter((c) => c.name === 'list_ride_requests')).toHaveLength(6),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText(/You're offline/)).toBeOnTheScreen();
    expect(screen.queryByText(/Couldn't refresh/)).toBeNull();
  });
});
