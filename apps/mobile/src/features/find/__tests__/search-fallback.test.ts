// The search through the search-trips function and its fall-back to the search_trips RPC, as the screen's hook
// runs them (B30 part 2, #784). The 24 Dec 2026 staging load run (04:57Z) had 3 of its 20 simultaneous first searches answered by
// the function with 500 {"message":"internal"} after 2.25 to 2.32 s (3 of the 20; the other 17 answered 200); these tests prove, with the real hook and the
// real api-client, what a member sees then: the rows come from the RPC, how long the wait is at most, and that a
// spent search limit and the function's own 504 upstream_timeout stop the fall-back (each is shown,
// never retried).
// lib/supabase is a fake client with both a `functions.invoke` and an `rpc`; the persona and ids are fixtures.
import type { SearchTripsClient, SearchTripsQuery } from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import { SEARCH_READ_TIMEOUT_MS, useSearchTrips, type SearchTripsState } from '../search-queries';

type Answer = { data: unknown; error: unknown; status: number };
type Invoked = { data: unknown; error: unknown; response?: Response };

interface Pending<T> {
  name: string;
  args: unknown;
  signal: AbortSignal;
  settle: (value: T) => void;
}

const invoked: Pending<Invoked>[] = [];
const rpcCalls: Pending<Answer>[] = [];

const mockClient: SearchTripsClient = {
  functions: {
    invoke: (name, options) =>
      new Promise<Invoked>((resolve, reject) => {
        invoked.push({ name, args: options.body, signal: options.signal, settle: resolve });
        options.signal.addEventListener('abort', () => {
          reject(new Error('aborted'));
        });
      }),
  },
  rpc: (name, args) => ({
    abortSignal: (signal: AbortSignal) =>
      new Promise<Answer>((resolve) => {
        rpcCalls.push({ name, args, signal, settle: resolve });
      }),
  }),
};

jest.mock('../../../lib/supabase', () => ({ getSupabase: () => mockClient }));

/** What the staging function answered at 04:57Z (handler.ts: `done(json(500, { message: 'internal' }))`). */
const INTERNAL_500 = (): Invoked => ({
  data: null,
  error: new Error('FunctionsHttpError'),
  response: new Response(JSON.stringify({ message: 'internal' }), { status: 500 }),
});

const cst = '0d000000-0000-4000-8000-000000000001';
const tripId = '30000000-0000-4000-8000-000000000001';

const search: SearchTripsQuery = {
  direction: 'to_campus',
  campusId: cst,
  pin: { lat: 33.9561, lng: 35.6044 },
  localDate: '2026-12-14',
  localTime: '08:00',
};

const row = {
  trip_id: tripId,
  route_version: 1,
  direction: 'to_campus',
  campus_id: cst,
  departure_at: '2026-12-14T07:20:00+02:00',
  latest_arrival_at: '2026-12-14T08:00:00+02:00',
  seats_left: 2,
  home_label: 'Jounieh – Kaslik',
  route: 'wyzmEssnyE_@?',
  driver: { first_name: 'Maya', last_name: 'Khoury', verified: true },
  est_detour_s: 214,
  time_delta_s: -600,
  route_fraction: 0.4213,
  est_pickup_eta_at: '2026-12-14T07:35:00+02:00',
  stops: [
    { seq: 0, kind: 'origin', label: 'Jounieh – Kaslik', point: { lat: 33.979, lng: 35.6195 } },
    { seq: 1, kind: 'destination', label: 'CST Mar Roukoz', point: { lat: 33.8712, lng: 35.5634 } },
  ],
};
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const RATE_LIMITED: Answer = {
  data: null,
  error: { code: 'PT429', message: 'rate_limited', details: null, hint: 'errors.rate_limited' },
  status: 429,
};

const advance = async (ms: number): Promise<void> => {
  await act(() => {
    jest.advanceTimersByTime(ms);
  });
};

beforeEach(() => {
  invoked.length = 0;
  rpcCalls.length = 0;
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useSearchTrips when the search-trips function answers 500 {"message":"internal"}', () => {
  it('reads search_trips the moment the 500 arrives, with no wait of its own, and shows its rows', async () => {
    const { result } = await renderHook(() => useSearchTrips(search));
    expect(invoked).toHaveLength(1);
    expect(rpcCalls).toHaveLength(0);
    // About the slowest 500 of the 04:57Z burst (server log: 2.25 to 2.32 s).
    await advance(2_320);
    expect(rpcCalls).toHaveLength(0);
    await act(() => {
      invoked[0]?.settle(INTERNAL_500());
    });
    // Same turn of the event loop: no timer, no retry delay between the 500 and the RPC.
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0]).toMatchObject({
      name: 'search_trips',
      args: {
        p_direction: 'to_campus',
        p_campus_id: cst,
        p_pin_lat: 33.9561,
        p_pin_lng: 35.6044,
        p_local_date: '2026-12-14',
        p_local_time: '08:00',
      },
    });
    expect(rpcCalls[0]?.signal.aborted).toBe(false);
    await act(() => {
      rpcCalls[0]?.settle(ok([row]));
    });
    const query = result.current.query as Extract<SearchTripsState, { status: 'ready' }>;
    expect(query.status).toBe('ready');
    expect(query.trips.map((t) => t.tripId)).toEqual([tripId]);
    // One call each, so a 500 costs the member one extra search_trips call and nothing else.
    expect(invoked).toHaveLength(1);
    expect(rpcCalls).toHaveLength(1);
  });

  it('waits at most 7 s for a stalled function, leaving the RPC 3 s of the 10 s limit, and shows its rows', async () => {
    const { result } = await renderHook(() => useSearchTrips(search));
    await advance(6_999);
    expect(rpcCalls).toHaveLength(0);
    await advance(1);
    expect(invoked[0]?.signal.aborted).toBe(true);
    expect(rpcCalls).toHaveLength(1);
    await advance(SEARCH_READ_TIMEOUT_MS - 7_000 - 1);
    expect(rpcCalls[0]?.signal.aborted).toBe(false);
    await act(() => {
      rpcCalls[0]?.settle(ok([row]));
    });
    expect(result.current.query.status).toBe('ready');
  });

  it('gives up as timeout at 10 s whatever the function and the RPC do', async () => {
    const { result } = await renderHook(() => useSearchTrips(search));
    await advance(7_000);
    expect(rpcCalls).toHaveLength(1);
    await advance(SEARCH_READ_TIMEOUT_MS - 7_000);
    expect(rpcCalls[0]?.signal.aborted).toBe(true);
    await act(() => {
      rpcCalls[0]?.settle({ data: null, error: { message: 'AbortError' }, status: 0 });
    });
    expect(result.current.query).toMatchObject({ status: 'error', error: { code: 'timeout' } });
  });

  it('shows rate_limited when the member limit is spent, and never reads again by itself', async () => {
    const { result } = await renderHook(() => useSearchTrips(search));
    await act(() => {
      invoked[0]?.settle(INTERNAL_500());
    });
    await act(() => {
      rpcCalls[0]?.settle(RATE_LIMITED);
    });
    expect(result.current.query).toEqual({
      status: 'error',
      error: { code: 'rate_limited', params: {}, hint: 'errors.rate_limited' },
      retrying: false,
    });
    await advance(60_000);
    expect(invoked).toHaveLength(1);
    expect(rpcCalls).toHaveLength(1);
  });

  it("shows the function's own upstream_timeout (504) and reads nothing more: a burst is not doubled", async () => {
    const { result } = await renderHook(() => useSearchTrips(search));
    await advance(2_300);
    await act(() => {
      invoked[0]?.settle({
        data: null,
        error: new Error('FunctionsHttpError'),
        response: new Response(
          JSON.stringify({
            code: 'PT504',
            message: 'upstream_timeout',
            details: null,
            hint: 'errors.upstream_timeout',
          }),
          { status: 504 },
        ),
      });
    });
    expect(rpcCalls).toHaveLength(0);
    expect(result.current.query).toMatchObject({
      status: 'error',
      error: { code: 'upstream_timeout' },
    });
    await advance(60_000);
    expect(invoked).toHaveLength(1);
    expect(rpcCalls).toHaveLength(0);
  });

  it('does not read the RPC again when the function itself passes the limit through (429)', async () => {
    const { result } = await renderHook(() => useSearchTrips(search));
    await act(() => {
      invoked[0]?.settle({
        data: null,
        error: new Error('FunctionsHttpError'),
        response: new Response(JSON.stringify({ message: 'rate_limited', details: '{}' }), {
          status: 429,
        }),
      });
    });
    expect(rpcCalls).toHaveLength(0);
    expect(result.current.query).toMatchObject({
      status: 'error',
      error: { code: 'rate_limited' },
    });
  });
});
