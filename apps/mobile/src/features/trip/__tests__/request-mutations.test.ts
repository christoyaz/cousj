// The request writes as hooks (B31; 05 M26, M27): useRequestSeat sends create_ride_request, useWithdrawRequest
// withdraw_ride_request, each under 05 §4.4's 10 s. Each keeps one idempotency key (a UUID) per action: a retry
// after an error sends the same key, so a request that did reach the server is not made twice (03 §4.5); a success
// starts a new key. A page left while a write runs aborts it and drops its answer.
import { act, renderHook } from '@testing-library/react-native';
import { useRequestSeat, useWithdrawRequest } from '../request-mutations';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown>; signal: AbortSignal };
const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer> = () => Promise.reject(new Error('unset'));
let mockKeys = 0;

jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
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
  }),
}));

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const REQUEST = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const PICKUP = { label: 'Dbayeh, highway exit', lat: 33.94123, lng: 35.59456 };
const created: Answer = {
  data: { request_id: REQUEST, expires_at: '2026-12-16T05:05:00+00:00', price_seen_minor: null },
  error: null,
  status: 200,
};
const refused = (code: string, status: number): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: '{}' },
  status,
});

beforeEach(() => {
  mockCalls.length = 0;
  mockKeys = 0;
});

describe('useRequestSeat', () => {
  it('asks for the weekly seat with scope weekly, under its own key', async () => {
    mockCalls.length = 0;
    mockRespond = () => Promise.resolve({ ...created, data: null, error: { code: 'PT400' } });
    const { result } = await renderHook(() => useRequestSeat());
    const ask = { tripId: TRIP, pickup: PICKUP, note: '' };
    await act(async () => {
      await result.current.request(ask);
    });
    await act(async () => {
      await result.current.request({ ...ask, weekly: true });
    });
    expect(mockCalls.map((call) => call.args.p_scope)).toEqual([undefined, 'weekly']);
    expect(mockCalls[0]?.args.p_client_request_id).not.toBe(mockCalls[1]?.args.p_client_request_id);
  });

  it('sends the trip, the pin, its label, the note and a key, and answers the request', async () => {
    mockRespond = () => Promise.resolve(created);
    const { result } = await renderHook(() => useRequestSeat());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.request({
        tripId: TRIP,
        pickup: PICKUP,
        note: 'By the pharmacy.',
      });
    });
    expect(mockCalls.map((c) => [c.name, c.args])).toEqual([
      [
        'create_ride_request',
        {
          p_trip_id: TRIP,
          p_pickup_lat: PICKUP.lat,
          p_pickup_lng: PICKUP.lng,
          p_pickup_label: PICKUP.label,
          p_note: 'By the pharmacy.',
          p_client_request_id: '00000001-0000-4000-8000-000000000000',
        },
      ],
    ]);
    expect(outcome).toEqual({ ok: true, requestId: REQUEST });
    expect(result.current.submitting).toBe(false);
  });

  it('retries with the same key after an error, and starts a new key after a success', async () => {
    const answers = [refused('rate_limited', 429), created, created];
    mockRespond = () => Promise.resolve(answers.shift() as Answer);
    const { result } = await renderHook(() => useRequestSeat());
    const send = () => result.current.request({ tripId: TRIP, pickup: PICKUP, note: '' });
    let first: unknown;
    await act(async () => {
      first = await send();
    });
    expect(first).toEqual({ ok: false, error: { code: 'rate_limited', params: {} } });
    await act(async () => {
      await send();
    });
    await act(async () => {
      await send();
    });
    expect(mockCalls.map((c) => c.args['p_client_request_id'])).toEqual([
      '00000001-0000-4000-8000-000000000000',
      '00000001-0000-4000-8000-000000000000',
      '00000002-0000-4000-8000-000000000000',
    ]);
  });

  it('starts a new key when the retry asks something else (an edited note), so the server does not refuse it', async () => {
    const answers = [refused('rate_limited', 429), created];
    mockRespond = () => Promise.resolve(answers.shift() as Answer);
    const { result } = await renderHook(() => useRequestSeat());
    await act(async () => {
      await result.current.request({ tripId: TRIP, pickup: PICKUP, note: 'A' });
    });
    await act(async () => {
      await result.current.request({ tripId: TRIP, pickup: PICKUP, note: 'B' });
    });
    expect(mockCalls.map((c) => c.args['p_client_request_id'])).toEqual([
      '00000001-0000-4000-8000-000000000000',
      '00000002-0000-4000-8000-000000000000',
    ]);
  });

  it('sends the amount shown, and a new amount is asked under a new key', async () => {
    const answers = [refused('rate_limited', 429), created];
    mockRespond = () => Promise.resolve(answers.shift() as Answer);
    const { result } = await renderHook(() => useRequestSeat());
    const ask = { tripId: TRIP, pickup: PICKUP, note: '' };
    await act(async () => {
      await result.current.request({ ...ask, expectedPriceMinor: 165 });
    });
    await act(async () => {
      await result.current.request({ ...ask, expectedPriceMinor: 190 });
    });
    expect(mockCalls.map((c) => c.args['p_expected_price_minor'])).toEqual([165, 190]);
    expect(new Set(mockCalls.map((c) => c.args['p_client_request_id'])).size).toBe(2);
  });

  it('sends once for two taps while the first is running', async () => {
    let finish: (answer: Answer) => void = () => undefined;
    mockRespond = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    const { result } = await renderHook(() => useRequestSeat());
    let second: unknown = 'not yet';
    let first: Promise<unknown> = Promise.resolve();
    await act(async () => {
      first = result.current.request({ tripId: TRIP, pickup: PICKUP, note: '' });
      second = await result.current.request({ tripId: TRIP, pickup: PICKUP, note: '' });
    });
    expect(second).toBeNull();
    await act(async () => {
      finish(created);
      await first;
    });
    expect(mockCalls).toHaveLength(1);
  });

  it('drops the answer of a page left while it runs, and aborts the call', async () => {
    mockRespond = (call) =>
      new Promise((resolve) => call.signal.addEventListener('abort', () => resolve(created)));
    const { result, unmount } = await renderHook(() => useRequestSeat());
    let pending: Promise<unknown> = Promise.resolve();
    await act(() => {
      pending = result.current.request({ tripId: TRIP, pickup: PICKUP, note: '' });
      return Promise.resolve();
    });
    await unmount();
    expect(mockCalls[0]?.signal.aborted).toBe(true);
    expect(await pending).toBeNull();
  });
});

describe('useWithdrawRequest', () => {
  it('sends the request and a key, and answers withdrawn or expired', async () => {
    for (const status of ['withdrawn', 'expired']) {
      mockRespond = () =>
        Promise.resolve({ data: { request_id: REQUEST, status }, error: null, status: 200 });
      const { result } = await renderHook(() => useWithdrawRequest());
      let outcome: unknown;
      await act(async () => {
        outcome = await result.current.withdraw(REQUEST);
      });
      expect(outcome).toEqual({ ok: true, status });
    }
    expect(mockCalls.map((c) => c.name)).toEqual([
      'withdraw_ride_request',
      'withdraw_ride_request',
    ]);
    expect(mockCalls[0]?.args).toEqual({
      p_request_id: REQUEST,
      p_client_request_id: '00000001-0000-4000-8000-000000000000',
    });
  });

  it("keeps the server's refusal", async () => {
    mockRespond = () => Promise.resolve(refused('invalid_state', 409));
    const { result } = await renderHook(() => useWithdrawRequest());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.withdraw(REQUEST);
    });
    expect(outcome).toEqual({ ok: false, error: { code: 'invalid_state', params: {} } });
  });
});
