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
import { AppState, View, type AppStateStatus } from 'react-native';
import { signalNotification } from '../../../lib/notification-signal';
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
const toAnswer = {
  ...base,
  id: REQUEST_ID,
  status: 'pending',
  role: 'driver',
  decided_at: null,
};
const sent = { ...base, id: SENT_ID, status: 'pending', role: 'passenger', decided_at: null };
const accepted = {
  ...base,
  id: '99999999-aaaa-4bbb-8ccc-dddddddddddd',
  status: 'accepted',
  role: 'passenger',
  decided_at: '2026-12-17T04:00:00+00:00',
};

const ok = (data: unknown) => Promise.resolve({ data, error: null, status: 200 });
const failed = () =>
  Promise.resolve({
    data: null,
    error: { code: 'PGRST301', message: 'x', details: null, hint: null },
    status: 500,
  });
/** Each box answers its own rows. */
const boxes =
  (rows: { to_answer?: unknown[]; sent?: unknown[]; history?: unknown[] }) => (call: Call) =>
    call.name === 'list_ride_requests'
      ? ok(rows[(call.args as { p_box: 'to_answer' | 'sent' | 'history' }).p_box] ?? [])
      : ok({ request_id: REQUEST_ID, status: 'withdrawn' });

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

describe('RequestsTab (M13) wired to list_ride_requests', () => {
  it('reads the three boxes, each under 10 s, and shows the empty state with no row', async () => {
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    expect(await screen.findByTestId('requests.empty')).toBeOnTheScreen();
    expect(mockCalls.map((c) => c.args)).toEqual(
      expect.arrayContaining([{ p_box: 'to_answer' }, { p_box: 'sent' }, { p_box: 'history' }]),
    );
  });

  it('shows each box under its section; a To answer card opens its request (M29)', async () => {
    mockRespond = boxes({ to_answer: [toAnswer], sent: [sent], history: [accepted] });
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    const card = await screen.findByRole('button', { name: /Maya Khoury/ });
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeOnTheScreen();
    expect(screen.getByTestId(`history-${accepted.id}`)).toBeOnTheScreen();
    await fireEvent.press(card);
    expect(rendered.getPathname()).toBe(`/request/${REQUEST_ID}`);
    expect(await screen.findByTestId('request-stub')).toBeOnTheScreen();
  });

  it('shows a failed read with Try again, then the rows', async () => {
    mockRespond = failed;
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    mockRespond = boxes({ to_answer: [toAnswer] });
    await fireEvent.press(retry);
    expect(await screen.findByRole('button', { name: /Maya Khoury/ })).toBeOnTheScreen();
  });

  it('a failed read has Get help, which opens M67', async () => {
    mockRespond = failed;
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    await fireEvent.press(await screen.findByRole('button', { name: 'Get help' }));
    expect(rendered.getPathname()).toBe('/help');
  });

  it('reads again when the tab comes back into view, keeping the rows until the answer', async () => {
    mockRespond = boxes({ to_answer: [toAnswer] });
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    const card = await screen.findByRole('button', { name: /Maya Khoury/ });
    await act(async () => {
      router.push('/other');
      await Promise.resolve();
    });
    const callsBefore = mockCalls.length;
    // The new answer is slow: the card stays until it comes.
    let release: (a: Answer) => void = () => undefined;
    mockRespond = () => new Promise<Answer>((resolve) => (release = resolve));
    await act(async () => {
      router.back();
      await Promise.resolve();
    });
    await waitFor(() => expect(mockCalls.length).toBeGreaterThan(callsBefore));
    expect(card).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /Maya Khoury/ })).toBeOnTheScreen();
    await act(async () => {
      release({ data: [], error: null, status: 200 });
      await Promise.resolve();
    });
  });

  it('withdraws a request I sent with a fresh key, then reads again', async () => {
    mockRespond = boxes({ sent: [sent] });
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    const withdraw = await screen.findByRole('button', { name: 'Withdraw' });
    const readsBefore = mockCalls.filter((c) => c.name === 'list_ride_requests').length;
    mockRespond = boxes({});
    await fireEvent.press(withdraw);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Withdraw' })).toBeNull());
    const call = mockCalls.find((c) => c.name === 'withdraw_ride_request');
    expect(call?.args).toEqual({
      p_request_id: SENT_ID,
      p_client_request_id: '00000001-0000-4000-8000-000000000000',
    });
    expect(mockCalls.filter((c) => c.name === 'list_ride_requests').length).toBeGreaterThan(
      readsBefore,
    );
  });

  it('reads again when a new notification comes in while the tab is open (05 §8)', async () => {
    await Promise.resolve(renderRequests());
    expect(await screen.findByTestId('requests.empty')).toBeOnTheScreen();
    mockRespond = boxes({ to_answer: [toAnswer] });
    await act(async () => {
      signalNotification();
      await Promise.resolve();
    });
    expect(await screen.findByRole('button', { name: /Maya Khoury/ })).toBeOnTheScreen();
  });

  it('reads again when the app comes back to the foreground (05 §8)', async () => {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    // Not restored: the preset's own mock would come back answering nothing.
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove: jest.fn() };
    });
    await Promise.resolve(renderRequests());
    expect(await screen.findByTestId('requests.empty')).toBeOnTheScreen();
    mockRespond = boxes({ to_answer: [toAnswer] });
    await act(async () => {
      for (const listener of listeners) listener('background');
      for (const listener of listeners) listener('active');
      await Promise.resolve();
    });
    expect(await screen.findByRole('button', { name: /Maya Khoury/ })).toBeOnTheScreen();
  });

  it('keeps the rows shown when a later read fails (05 §4.1)', async () => {
    mockRespond = boxes({ to_answer: [toAnswer] });
    await Promise.resolve(renderRequests());
    await screen.findByRole('button', { name: /Maya Khoury/ });
    const callsBefore = mockCalls.length;
    mockRespond = failed;
    await act(async () => {
      signalNotification();
      await Promise.resolve();
    });
    await waitFor(() => expect(mockCalls.length).toBeGreaterThan(callsBefore));
    await act(() => Promise.resolve());
    expect(screen.getByRole('button', { name: /Maya Khoury/ })).toBeOnTheScreen();
    // The acting strip of 05 §4.1 sits above the data.
    expect(screen.getByRole('button', { name: /Couldn't refresh/ })).toBeOnTheScreen();
  });

  it('drops a request at its expiry time without a reload (05 M13 Accept)', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-18T02:59:00Z') });
    try {
      mockRespond = boxes({ to_answer: [toAnswer] }); // expires 03:00Z
      await Promise.resolve(renderRequests());
      await screen.findByRole('button', { name: /Maya Khoury/ });
      mockRespond = boxes({});
      await act(async () => {
        await jest.advanceTimersByTimeAsync(62_000);
      });
      expect(screen.queryByRole('button', { name: /Maya Khoury/ })).toBeNull();
    } finally {
      await cleanup();
      jest.useRealTimers();
    }
  });

  async function expiring(now: string, run: () => Promise<void>) {
    jest.useFakeTimers({ now: new Date(now) });
    try {
      mockRespond = boxes({ to_answer: [toAnswer] }); // expires 2026-12-18T03:00:00Z
      await Promise.resolve(renderRequests());
      await screen.findByRole('button', { name: /Maya Khoury/ });
      await run();
    } finally {
      await cleanup();
      jest.useRealTimers();
    }
  }
  const pass = (ms: number) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  const card = () => screen.queryByRole('button', { name: /Maya Khoury/ });

  it('still drops an expired request after a read that failed', async () => {
    await expiring('2026-12-18T02:59:00Z', async () => {
      mockRespond = failed;
      await act(async () => {
        signalNotification();
        await Promise.resolve();
      });
      await pass(70_000);
      mockRespond = boxes({});
      await pass(60_000);
      expect(card()).toBeNull();
    });
  });

  it('asks again when the server still has a request the phone counts as expired', async () => {
    // The phone is ahead: the server keeps the row at first.
    await expiring('2026-12-18T02:59:59Z', async () => {
      await pass(3_000);
      mockRespond = boxes({});
      await pass(60_000);
      expect(card()).toBeNull();
    });
  });
});
