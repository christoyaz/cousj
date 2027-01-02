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
import { AppState, View, type AppStateStatus, Platform } from 'react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { signalNotification } from '../../../lib/notification-signal';
import { TestRootLayout } from '../../../test/TestRootLayout';
import { TabStack } from '../../shell';
import { RequestsTab } from '../screens/RequestsTab';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown>; signal: AbortSignal };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
// trip-quote mode `insert`, asked for each request on my trip to a campus.
const mockQuotes: unknown[] = [];
let mockQuote: () => Promise<{ data: unknown; error: unknown; response?: unknown }>;

jest.mock('../../home/home-queries', () => ({ useHomeBell: () => 2 }));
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
      invoke: (_name: string, options: { body: unknown }) => {
        mockQuotes.push(options.body);
        return mockQuote();
      },
    },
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

const PIN_ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const PIN = {
  id: PIN_ID,
  status: 'open',
  direction: 'to_campus',
  time_kind: 'arrive_by',
  campus: TRIP.campus,
  pin_label: 'Jal el Dib',
  local_date: '2026-12-18',
  local_time: '07:55',
  needed_at: '2026-12-18T05:55:00+00:00',
  note: null,
  expires_at: '2026-12-18T05:40:00+00:00',
  created_at: '2026-12-17T05:00:00+00:00',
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
  (rows: { to_answer?: unknown[]; sent?: unknown[]; history?: unknown[]; pins?: unknown[] }) =>
  (call: Call) => {
    if (call.name === 'list_ride_requests') {
      return ok(rows[(call.args as { p_box: 'to_answer' | 'sent' | 'history' }).p_box] ?? []);
    }
    if (call.name === 'list_my_passenger_requests') return ok(rows.pins ?? []);
    if (call.name === 'cancel_passenger_request') {
      return ok({ passenger_request_id: PIN_ID, status: 'cancelled' });
    }
    return ok({ request_id: REQUEST_ID, status: 'withdrawn' });
  };

beforeEach(() => {
  mockCalls.length = 0;
  mockRespond = boxes({});
  mockQuotes.length = 0;
  mockQuote = () => Promise.resolve({ data: null, error: new Error('down') });
});

function renderRequests() {
  return renderRouter(
    {
      _layout: TestRootLayout,
      'requests/_layout': TabStack,
      'requests/index': RequestsTab,
      'request/[requestId]': () => <View testID="request-stub" />,
      help: () => <View testID="help-stub" />,
      notifications: () => <View testID="notifications-stub" />,
      other: () => <View testID="other-stub" />,
    },
    { initialUrl: '/requests' },
  );
}

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});

describe('RequestsTab (M13) wired to list_ride_requests', () => {
  it('holds the bell in its header, which opens the notifications (M13 board)', async () => {
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    await fireEvent.press(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    expect(rendered.getPathname()).toBe('/notifications');
  });

  it('reads the three boxes, each under 10 s, and shows the empty state with no row', async () => {
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    expect(await screen.findByTestId('requests.empty')).toBeOnTheScreen();
    expect(mockCalls.map((c) => c.args)).toEqual(
      expect.arrayContaining([{ p_box: 'to_answer' }, { p_box: 'sent' }, { p_box: 'history' }]),
    );
  });

  it('says on a request card what the stop adds, and when it breaks the promise (05 M13)', async () => {
    mockRespond = boxes({ to_answer: [toAnswer], sent: [sent] });
    mockQuote = () =>
      Promise.resolve({
        data: {
          quote_id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
          expires_at: '2026-12-17T05:00:00+00:00',
          route_version: 1,
          detour_s: 180,
          detour_m: 900,
          new_stop_eta_at: '2026-12-18T05:40:00+00:00',
          campus_eta_at: '2026-12-18T06:35:00+00:00',
          breaks_promise: true,
          late_by_s: 290,
          estimated: false,
          route: '_p~iF~ps|U',
          stops: [
            {
              seq: 0,
              kind: 'origin',
              stop_id: 'bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee',
              eta_at: '2026-12-18T05:20:00+00:00',
            },
            { seq: 1, kind: 'pickup', stop_id: null, eta_at: '2026-12-18T05:40:00+00:00' },
            {
              seq: 2,
              kind: 'destination',
              stop_id: 'cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee',
              eta_at: '2026-12-18T06:35:00+00:00',
            },
          ],
        },
        error: null,
      });
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    const card = await screen.findByRole('button', {
      name: /Adds 3 minutes, at CST about 08:35, .*5 minutes/,
    });
    expect(card).toBeOnTheScreen();
    // Only the request on my trip is quoted, once.
    expect(mockQuotes).toEqual([{ mode: 'insert', request_id: REQUEST_ID }]);
  });

  /** An insert quote with this detour, on time. */
  const quoted = (detourS: number) => () =>
    Promise.resolve({
      data: {
        quote_id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
        expires_at: '2026-12-17T05:00:00+00:00',
        route_version: 1,
        detour_s: detourS,
        detour_m: 900,
        new_stop_eta_at: '2026-12-18T05:40:00+00:00',
        campus_eta_at: '2026-12-18T06:25:00+00:00',
        breaks_promise: false,
        late_by_s: 0,
        estimated: false,
        route: '_p~iF~ps|U',
        stops: [
          {
            seq: 0,
            kind: 'origin',
            stop_id: 'bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee',
            eta_at: '2026-12-18T05:20:00+00:00',
          },
          { seq: 1, kind: 'pickup', stop_id: null, eta_at: '2026-12-18T05:40:00+00:00' },
          {
            seq: 2,
            kind: 'destination',
            stop_id: 'cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee',
            eta_at: '2026-12-18T06:25:00+00:00',
          },
        ],
      },
      error: null,
    });
  const rateLimited = () =>
    Promise.resolve({
      data: null,
      error: new Error('429'),
      response: {
        status: 429,
        text: () =>
          Promise.resolve(
            JSON.stringify({
              code: 'PT429',
              message: 'rate_limited',
              details: null,
              hint: 'errors.rate_limited',
            }),
          ),
      },
    });
  /** Leaves the tab and comes back, which reads the lists again. */
  async function comeBack() {
    const reads = mockCalls.length;
    await act(async () => {
      router.push('/other');
      await Promise.resolve();
    });
    await act(async () => {
      router.back();
      await Promise.resolve();
    });
    await waitFor(() => expect(mockCalls.length).toBeGreaterThan(reads));
  }

  it('asks again when the trip changed, and drops the old effect meanwhile (05 M13)', async () => {
    mockRespond = boxes({ to_answer: [toAnswer] });
    mockQuote = quoted(180);
    await Promise.resolve(renderRequests());
    await screen.findByRole('button', { name: /Adds 3 minutes/ });
    mockRespond = boxes({ to_answer: [{ ...toAnswer, trip: { ...TRIP, route_version: 2 } }] });
    mockQuote = () => Promise.resolve({ data: null, error: new Error('down') });
    await comeBack();
    await waitFor(() => expect(mockQuotes).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole('button', { name: /Adds 3/ })).toBeNull());
    mockQuote = quoted(420);
    await comeBack();
    expect(await screen.findByRole('button', { name: /Adds 7 minutes/ })).toBeOnTheScreen();
  });

  it('asks nothing again for a request whose trip has not changed', async () => {
    mockRespond = boxes({ to_answer: [toAnswer] });
    mockQuote = quoted(180);
    await Promise.resolve(renderRequests());
    await screen.findByRole('button', { name: /Adds 3 minutes/ });
    await comeBack();
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockQuotes).toHaveLength(1);
  });

  const seven = Array.from({ length: 7 }, (_, i) => ({
    ...toAnswer,
    id: `11111111-2222-4333-8444-00000000000${String(i)}`,
  }));

  it('asks at most 5 quotes a read, the rest on the next one (the quote limit is shared)', async () => {
    mockRespond = boxes({ to_answer: seven });
    mockQuote = quoted(180);
    await Promise.resolve(renderRequests());
    await waitFor(() => expect(mockQuotes).toHaveLength(5));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockQuotes).toHaveLength(5);
    await comeBack();
    await waitFor(() => expect(mockQuotes).toHaveLength(7));
  });

  it('stops asking once the server says rate_limited', async () => {
    mockRespond = boxes({ to_answer: seven });
    mockQuote = rateLimited;
    await Promise.resolve(renderRequests());
    await waitFor(() => expect(mockQuotes).toHaveLength(1));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockQuotes).toHaveLength(1);
  });

  it('asks the rows not yet tried before the ones that failed, so none starves', async () => {
    mockRespond = boxes({ to_answer: seven });
    mockQuote = () => Promise.resolve({ data: null, error: new Error('down') });
    await Promise.resolve(renderRequests());
    await waitFor(() => expect(mockQuotes).toHaveLength(5));
    await comeBack();
    await waitFor(() => expect(mockQuotes).toHaveLength(10));
    const asked = new Set(mockQuotes.map((q) => (q as { request_id: string }).request_id));
    expect(asked.size).toBe(7);
  });

  it('retries the failed rows in turn, the longest waiting first', async () => {
    mockRespond = boxes({ to_answer: seven });
    mockQuote = () => Promise.resolve({ data: null, error: new Error('down') });
    await Promise.resolve(renderRequests());
    await waitFor(() => expect(mockQuotes).toHaveLength(5));
    for (const total of [10, 15]) {
      await comeBack();
      await waitFor(() => expect(mockQuotes).toHaveLength(total));
    }
    const asked = mockQuotes.map((q) => (q as { request_id: string }).request_id.slice(-1));
    expect(asked.join('')).toBe('012345601234560');
  });

  it('a row that met the limit keeps its turn', async () => {
    mockRespond = boxes({ to_answer: seven });
    mockQuote = rateLimited;
    await Promise.resolve(renderRequests());
    await waitFor(() => expect(mockQuotes).toHaveLength(1));
    mockQuote = quoted(180);
    await comeBack();
    await waitFor(() => expect(mockQuotes).toHaveLength(6));
    expect((mockQuotes[1] as { request_id: string }).request_id.slice(-1)).toBe('0');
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

  it('still drops an expired request when only the history box failed at its expiry', async () => {
    await expiring('2026-12-18T02:59:00Z', async () => {
      mockRespond = (call) =>
        (call.args as { p_box?: string }).p_box === 'history' ? failed() : boxes({})(call);
      await pass(62_000);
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

  it('on Android: the bell in our header opens the notifications', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    await fireEvent.press(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    expect(rendered.getPathname()).toBe('/notifications');
  });

  it('on Android: hides the header bell from the reader while the remove sheet is open', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockRespond = boxes({ pins: [PIN] });
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove my request' }));
    await screen.findByTestId('requests.remove');
    expect(screen.queryByRole('button', { name: 'Notifications, 2 unread' })).toBeNull();
  });

  it('shows my ride request under Sent and removes it only after I confirm (S0-99)', async () => {
    mockRespond = boxes({ pins: [PIN] });
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove my request' }));
    expect(screen.getByText('Remove your ride request?')).toBeOnTheScreen();
    expect(mockCalls.some((c) => c.name === 'cancel_passenger_request')).toBe(false);
    mockRespond = boxes({});
    await fireEvent.press(screen.getByRole('button', { name: 'Remove request' }));
    expect(await screen.findByText('Request removed')).toBeOnTheScreen();
    const call = mockCalls.find((c) => c.name === 'cancel_passenger_request');
    expect(call?.args).toEqual({ p_passenger_request_id: PIN_ID });
    expect(screen.queryByTestId(`sent-${PIN_ID}`)).toBeNull();
  });

  it('takes the removal notice down when Withdraw is pressed, so a refusal shows alone', async () => {
    mockRespond = boxes({ sent: [sent], pins: [PIN] });
    await Promise.resolve(renderRequests());
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove my request' }));
    const answer = boxes({ sent: [sent] });
    mockRespond = (call) => (call.name === 'withdraw_ride_request' ? failed() : answer(call));
    await fireEvent.press(screen.getByRole('button', { name: 'Remove request' }));
    await screen.findByTestId('requests.remove.notice');
    await fireEvent.press(screen.getByRole('button', { name: 'Withdraw' }));
    expect(await screen.findByTestId('requests.refusal')).toBeOnTheScreen();
    // Long enough for the fade out, well short of the 4 s the notice stays by itself.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(500);
    });
    expect(screen.queryByTestId('requests.remove.notice')).toBeNull();
  });

  it('drops my ride request at its expiry time without a reload', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-18T05:39:00Z') });
    try {
      mockRespond = boxes({ pins: [PIN] }); // expires 05:40Z
      await Promise.resolve(renderRequests());
      await screen.findByTestId(`sent-${PIN_ID}`);
      mockRespond = boxes({});
      await act(async () => {
        await jest.advanceTimersByTimeAsync(62_000);
      });
      expect(screen.queryByTestId(`sent-${PIN_ID}`)).toBeNull();
    } finally {
      await cleanup();
      jest.useRealTimers();
    }
  });

  it('keeps the card and says why when the removal fails', async () => {
    mockRespond = boxes({ pins: [PIN] });
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove my request' }));
    const answer = boxes({ pins: [PIN] });
    mockRespond = (c) => (c.name === 'cancel_passenger_request' ? failed() : answer(c));
    await fireEvent.press(screen.getByRole('button', { name: 'Remove request' }));
    expect(await screen.findByText("Couldn't remove your request. Try again.")).toBeOnTheScreen();
    expect(screen.getByTestId(`sent-${PIN_ID}`)).toBeOnTheScreen();
  });

  it('disables the sheet action while offline, with the reason (05 §4.1 S-OFF)', async () => {
    mockRespond = boxes({ pins: [PIN] });
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove my request' }));
    await act(() => Promise.resolve(setConnection({ offline: true })));
    expect(screen.getByRole('button', { name: 'Remove request' })).toBeDisabled();
    await act(() => Promise.resolve(resetConnection()));
  });

  it('never turns the failure notice into a success while it closes', async () => {
    jest.useFakeTimers();
    mockRespond = boxes({ pins: [PIN] });
    const rendered = renderRequests();
    await Promise.resolve(rendered);
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove my request' }));
    const answer = boxes({ pins: [PIN] });
    mockRespond = (c) => (c.name === 'cancel_passenger_request' ? failed() : answer(c));
    await fireEvent.press(screen.getByRole('button', { name: 'Remove request' }));
    await screen.findByText("Couldn't remove your request. Try again.");
    let success = 0;
    for (let i = 0; i < 200; i += 1) {
      await act(() => Promise.resolve(jest.advanceTimersByTime(50)));
      if (screen.queryByText('Request removed') !== null) success += 1;
    }
    expect(success).toBe(0);
    jest.useRealTimers();
  });
});
