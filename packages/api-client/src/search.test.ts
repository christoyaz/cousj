// B30's two search reads (02 §7.1; 03 §4.4; 09 §2.6: every answer is parsed with @cousj/schemas before the app
// sees it): search_trips(…), the ranked trips to or from one campus, and get_my_recent_campuses(), the "Where
// to?" list's first rows. Each is one call under the caller's abort signal, settled as the first run's reads are
// (first-run-reads.ts): the parsed answer, the server's parsed error (03 §1.3: not_found for the campus,
// invalid_input, pin_out_of_area, horizon_exceeded, rate_limited, account_inactive) or a fault on the way, never
// both; a malformed answer is the `unknown` error and keeps nothing the server sent.
import { describe, expect, it, vi } from 'vitest';
import {
  getMyRecentCampuses,
  getSearchTimeWindow,
  SEARCH_FUNCTION_TIMEOUT_MS,
  searchTrips,
  type RecentCampusesClient,
  type SearchTimeWindowClient,
  type SearchTripsClient,
  type SearchTripsQuery,
} from '../index.ts';

const tripId = '30000000-0000-4000-8000-000000000001';
const campusId = '0d000000-0000-4000-8000-000000000001';

// The shape the migrations build (20261128180000_b30_search_trips.sql, 20261128190000_b30_stop_view.sql), with
// a fictitious persona.
const row = {
  trip_id: tripId,
  route_version: 1,
  direction: 'to_campus',
  campus_id: campusId,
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

const query: SearchTripsQuery = {
  direction: 'to_campus',
  campusId,
  pin: { lat: 33.9561, lng: 35.6044 },
  localDate: '2026-12-14',
  localTime: '08:00',
};

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

function rpcClient(answer: Answer) {
  const calls: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const call = (name: string, args?: unknown) => ({
    abortSignal: (signal: AbortSignal) => {
      calls.push({ name, args, signal });
      return answer();
    },
  });
  const client: SearchTripsClient & RecentCampusesClient & SearchTimeWindowClient = {
    rpc: call,
  };
  return { client, calls };
}

const ok =
  (data: unknown): Answer =>
  () =>
    Promise.resolve({ data, error: null, status: 200 });
const failing =
  (error: unknown, status: number): Answer =>
  () =>
    Promise.resolve({ data: null, error, status });
const unknownError = { code: 'unknown', params: {}, hint: null };

// B30 part 2: the search-trips function first (04 §2.5), the RPC when it cannot be used.
type Invoke = (
  name: 'search-trips',
  options: { body: Record<string, unknown>; signal: AbortSignal },
) => Promise<{ data: unknown; error: unknown; response?: Response }>;

function functionClient(invoke: Invoke, answer: Answer) {
  const invoked: { name: string; body: Record<string, unknown>; signal: AbortSignal }[] = [];
  const rpc = rpcClient(answer);
  const client: SearchTripsClient & RecentCampusesClient = {
    ...rpc.client,
    functions: {
      invoke: (name, options) => {
        invoked.push({ name, ...options });
        return invoke(name, options);
      },
    },
  };
  return { client, invoked, rpcCalls: rpc.calls };
}

describe('searchTrips through the search-trips function', () => {
  const refinedRow = { ...row, detour_s: 240, detour_min_display: 4, breaks_promise: false };

  it("sends the query as the function's body and takes the refined rows, never calling the RPC", async () => {
    const { client, invoked, rpcCalls } = functionClient(
      () => Promise.resolve({ data: { mode: 'refined', results: [refinedRow] }, error: null }),
      ok([row]),
    );
    const controller = new AbortController();
    const result = await searchTrips(client, query, controller.signal);
    expect(result.error).toBeNull();
    expect(result.data?.[0]).toMatchObject({ tripId, detourS: 240, detourMinDisplay: 4 });
    expect(invoked).toHaveLength(1);
    expect(invoked[0]).toMatchObject({
      name: 'search-trips',
      body: {
        direction: 'to_campus',
        campus_id: campusId,
        pin: { lat: 33.9561, lng: 35.6044 },
        local_date: '2026-12-14',
        local_time: '08:00',
      },
    });
    expect(invoked[0]?.signal.aborted).toBe(false);
    expect(rpcCalls).toEqual([]);
  });

  it("takes an estimates_only answer as it is: search_trips' rows, its order", async () => {
    const { client, rpcCalls } = functionClient(
      () => Promise.resolve({ data: { mode: 'estimates_only', results: [row] }, error: null }),
      ok([]),
    );
    const result = await searchTrips(client, query, new AbortController().signal);
    expect(result.data?.map((r) => r.tripId)).toEqual([tripId]);
    expect(result.data?.[0]).not.toHaveProperty('detourS');
    expect(result.estimated).toBe(true);
    expect(rpcCalls).toEqual([]);
  });

  it('says a refined answer is not an estimate', async () => {
    const { client } = functionClient(
      () => Promise.resolve({ data: { mode: 'refined', results: [refinedRow] }, error: null }),
      ok([]),
    );
    const result = await searchTrips(client, query, new AbortController().signal);
    expect(result.estimated).toBeUndefined();
  });

  it.each([
    [
      'a function that is not deployed (404)',
      () =>
        Promise.resolve({
          data: null,
          error: new Error('x'),
          response: new Response('no', { status: 404 }),
        }),
    ],
    [
      'a 500',
      () =>
        Promise.resolve({
          data: null,
          error: new Error('x'),
          response: new Response('{}', { status: 500 }),
        }),
    ],
    ['a network fault', () => Promise.resolve({ data: null, error: new Error('network') })],
    ['a rejected call', () => Promise.reject(new Error('boom'))],
    ['a body that is text', () => Promise.resolve({ data: '<html>', error: null })],
    [
      'a malformed answer',
      () => Promise.resolve({ data: { mode: 'refined', results: [{ trip_id: 1 }] }, error: null }),
    ],
    [
      'a row of another campus',
      () =>
        Promise.resolve({
          data: {
            mode: 'refined',
            results: [{ ...row, campus_id: '0d000000-0000-4000-8000-000000000002' }],
          },
          error: null,
        }),
    ],
  ])('falls back to search_trips on %s', async (_name, invoke) => {
    const { client, rpcCalls } = functionClient(invoke, ok([row]));
    const result = await searchTrips(client, query, new AbortController().signal);
    expect(result.error).toBeNull();
    expect(result.estimated).toBe(true);
    expect(result.data?.map((r) => r.tripId)).toEqual([tripId]);
    expect(rpcCalls.map((c) => c.name)).toEqual(['search_trips']);
  });

  it("does not fall back once the caller's signal has aborted", async () => {
    const controller = new AbortController();
    const { client, rpcCalls } = functionClient(
      () => {
        controller.abort();
        return Promise.resolve({ data: null, error: new Error('aborted') });
      },
      ok([row]),
    );
    const result = await searchTrips(client, query, controller.signal);
    expect(result.data).toBeNull();
    expect(result.error).not.toBeNull();
    expect(rpcCalls).toEqual([]);
  });

  it('falls back to search_trips when the function stalls past its own limit', async () => {
    vi.useFakeTimers();
    try {
      const { client, rpcCalls } = functionClient(
        (_name, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              reject(new Error('aborted'));
            });
          }),
        ok([row]),
      );
      const caller = new AbortController();
      const pending = searchTrips(client, query, caller.signal);
      await vi.advanceTimersByTimeAsync(SEARCH_FUNCTION_TIMEOUT_MS + 1);
      const result = await pending;
      expect(result.error).toBeNull();
      expect(result.data?.map((r) => r.tripId)).toEqual([tripId]);
      expect(rpcCalls.map((c) => c.name)).toEqual(['search_trips']);
      expect(rpcCalls[0]?.signal).toBe(caller.signal);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not read the RPC again after a refusal the function passed through', async () => {
    const refusal = new Response(JSON.stringify({ message: 'rate_limited', details: '{}' }), {
      status: 429,
    });
    const { client, rpcCalls } = functionClient(
      () => Promise.resolve({ data: null, error: new Error('x'), response: refusal }),
      ok([row]),
    );
    const result = await searchTrips(client, query, new AbortController().signal);
    expect(result.data).toBeNull();
    expect(result.error).toMatchObject({ code: 'rate_limited' });
    expect(rpcCalls).toEqual([]);
  });

  it("does not read the RPC after the function's own upstream_timeout (504): a burst's slow database is not asked twice", async () => {
    const slow = new Response(
      JSON.stringify({
        code: 'PT504',
        message: 'upstream_timeout',
        details: null,
        hint: 'errors.upstream_timeout',
      }),
      { status: 504 },
    );
    const { client, rpcCalls } = functionClient(
      () => Promise.resolve({ data: null, error: new Error('x'), response: slow }),
      ok([row]),
    );
    const result = await searchTrips(client, query, new AbortController().signal);
    expect(result.data).toBeNull();
    expect(result.error).toMatchObject({
      code: 'upstream_timeout',
      hint: 'errors.upstream_timeout',
    });
    expect(rpcCalls).toEqual([]);
  });

  it('does not take upstream_timeout for ours on any status but 504', async () => {
    const other = new Response(JSON.stringify({ message: 'upstream_timeout', details: null }), {
      status: 500,
    });
    const { client, rpcCalls } = functionClient(
      () => Promise.resolve({ data: null, error: new Error('x'), response: other }),
      ok([row]),
    );
    const result = await searchTrips(client, query, new AbortController().signal);
    expect(result.error).toBeNull();
    expect(rpcCalls.map((c) => c.name)).toEqual(['search_trips']);
  });

  it('still falls back on a 504 that is the platform gateway, not our function', async () => {
    const gateway = new Response(
      JSON.stringify({
        code: 'IDLE_TIMEOUT',
        message: 'Request idle timeout limit (150s) reached',
      }),
      { status: 504 },
    );
    const { client, rpcCalls } = functionClient(
      () => Promise.resolve({ data: null, error: new Error('x'), response: gateway }),
      ok([row]),
    );
    const result = await searchTrips(client, query, new AbortController().signal);
    expect(result.error).toBeNull();
    expect(rpcCalls.map((c) => c.name)).toEqual(['search_trips']);
  });

  it('falls back on a refusal that is not one of ours (a gateway page, a platform 404)', async () => {
    const platform = new Response(JSON.stringify({ message: 'Requested function was not found' }), {
      status: 404,
    });
    const { client, rpcCalls } = functionClient(
      () => Promise.resolve({ data: null, error: new Error('x'), response: platform }),
      ok([row]),
    );
    const result = await searchTrips(client, query, new AbortController().signal);
    expect(result.error).toBeNull();
    expect(rpcCalls.map((c) => c.name)).toEqual(['search_trips']);
  });

  it.each([
    ['an HTML 404 page', 404, '<html>404</html>'],
    ['an HTML 403 page', 403, '<html>blocked</html>'],
    ['a JSON edge_blocked 403', 403, JSON.stringify({ code: 'edge_blocked' })],
    ['a known code on a 500', 500, JSON.stringify({ message: 'rate_limited' })],
  ])('falls back on %s in front of the function', async (_name, status, text) => {
    const { client, rpcCalls } = functionClient(
      () =>
        Promise.resolve({
          data: null,
          error: new Error('x'),
          response: new Response(text, { status }),
        }),
      ok([row]),
    );
    const result = await searchTrips(client, query, new AbortController().signal);
    expect(result.error).toBeNull();
    expect(rpcCalls.map((c) => c.name)).toEqual(['search_trips']);
  });

  it('cancels the function call when the caller aborts, and leaves no timer behind', async () => {
    vi.useFakeTimers();
    try {
      let seen: AbortSignal | undefined;
      const { client } = functionClient(
        (_name, { signal }) =>
          new Promise((_resolve, reject) => {
            seen = signal;
            signal.addEventListener('abort', () => {
              reject(new Error('aborted'));
            });
          }),
        ok([row]),
      );
      const caller = new AbortController();
      const pending = searchTrips(client, query, caller.signal);
      await vi.advanceTimersByTimeAsync(10);
      expect(seen?.aborted).toBe(false);
      caller.abort();
      expect(seen?.aborted).toBe(true);
      expect((await pending).data).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
      // Already aborted before the call: the function call starts aborted.
      const early = new AbortController();
      early.abort();
      let startedAborted: boolean | undefined;
      const second = functionClient(
        (_name, { signal }) => {
          startedAborted = signal.aborted;
          return Promise.resolve({ data: null, error: new Error('aborted') });
        },
        ok([row]),
      );
      await searchTrips(second.client, query, early.signal);
      expect(startedAborted).toBe(true);
      expect(second.rpcCalls).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('falls back on a row of another direction', async () => {
    const { client, rpcCalls } = functionClient(
      () =>
        Promise.resolve({
          data: { mode: 'refined', results: [{ ...row, direction: 'from_campus' }] },
          error: null,
        }),
      ok([row]),
    );
    const result = await searchTrips(client, query, new AbortController().signal);
    expect(result.data?.[0]?.direction).toBe('to_campus');
    expect(rpcCalls.map((c) => c.name)).toEqual(['search_trips']);
  });

  it('with no functions on the client, searches as before', async () => {
    const { client, calls } = rpcClient(ok([row]));
    expect((await searchTrips(client, query, new AbortController().signal)).data).toHaveLength(1);
    expect(calls.map((c) => c.name)).toEqual(['search_trips']);
  });
});

describe('searchTrips', () => {
  it('calls search_trips with the query as its named arguments, no limit, and parses the rows', async () => {
    const { client, calls } = rpcClient(ok([row]));
    const result = await searchTrips(client, query, new AbortController().signal);
    expect(result.error).toBeNull();
    expect(result.data?.map((r) => r.tripId)).toEqual([tripId]);
    expect(result.data?.[0]?.driver).toEqual({
      firstName: 'Maya',
      lastName: 'Khoury',
      verified: true,
    });
    expect(calls.map(({ name, args }) => ({ name, args }))).toEqual([
      {
        name: 'search_trips',
        args: {
          p_direction: 'to_campus',
          p_campus_id: campusId,
          p_pin_lat: 33.9561,
          p_pin_lng: 35.6044,
          p_local_date: '2026-12-14',
          p_local_time: '08:00',
        },
      },
    ]);
  });

  it('reads no result as an empty list, not as an error', async () => {
    expect(
      await searchTrips(rpcClient(ok([])).client, query, new AbortController().signal),
    ).toEqual({
      data: [],
      error: null,
      estimated: true,
    });
  });

  it("returns the server's error with its field and rule, and an error wins beside a good answer", async () => {
    const signal = new AbortController().signal;
    const outside = {
      code: 'PT400',
      message: 'pin_out_of_area',
      details: '{"field":"pin","rule":"outside_lebanon"}',
      hint: 'errors.pin_out_of_area',
    };
    const expected = {
      data: null,
      error: {
        code: 'pin_out_of_area',
        params: { field: 'pin', rule: 'outside_lebanon' },
        hint: 'errors.pin_out_of_area',
      },
    };
    expect(await searchTrips(rpcClient(failing(outside, 400)).client, query, signal)).toEqual(
      expected,
    );
    const both = rpcClient(() => Promise.resolve({ data: [row], error: outside, status: 400 }));
    expect(await searchTrips(both.client, query, signal)).toEqual(expected);
  });

  it('returns a timeout when the caller aborts, and the unknown error on a malformed answer', async () => {
    const controller = new AbortController();
    controller.abort();
    const aborted = rpcClient(() =>
      Promise.resolve({ data: null, error: { message: '' }, status: 0 }),
    );
    expect(await searchTrips(aborted.client, query, controller.signal)).toMatchObject({
      data: null,
      error: { code: 'timeout' },
    });
    const signal = new AbortController().signal;
    for (const data of [null, {}, [{ ...row, driver: { ...row.driver, verified: 'yes' } }]]) {
      expect(await searchTrips(rpcClient(ok(data)).client, query, signal)).toEqual({
        data: null,
        error: unknownError,
      });
    }
  });

  it('refuses rows of another campus or direction than the one asked for (T-CAMP-1)', async () => {
    const signal = new AbortController().signal;
    const elsewhere = { ...row, campus_id: '0d000000-0000-4000-8000-000000000002' };
    const leaving = {
      ...row,
      // Its own trip: the parser takes the row, so only the wrapper's direction check can refuse it.
      trip_id: '30000000-0000-4000-8000-000000000002',
      direction: 'from_campus',
      latest_arrival_at: null,
      est_pickup_eta_at: null,
    };
    for (const data of [[elsewhere], [leaving], [row, leaving]]) {
      expect(await searchTrips(rpcClient(ok(data)).client, query, signal)).toEqual({
        data: null,
        error: unknownError,
      });
    }
    // The campus id is read in any case, as the server may print it.
    const upper = { ...query, campusId: campusId.toUpperCase() };
    expect((await searchTrips(rpcClient(ok([row])).client, upper, signal)).error).toBeNull();
  });

  it("passes the caller's abort signal to the call", async () => {
    const controller = new AbortController();
    const { client, calls } = rpcClient(ok([]));
    await searchTrips(client, query, controller.signal);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.signal).toBe(controller.signal);
  });
});

describe('getMyRecentCampuses', () => {
  it('calls get_my_recent_campuses() once, with no argument, and keeps the server order', async () => {
    const second = '0d000000-0000-4000-8000-000000000002';
    const { client, calls } = rpcClient(
      ok([
        { campus_id: second, last_chosen_at: '2026-12-08T09:00:00+02:00' },
        { campus_id: campusId, last_chosen_at: '2026-12-01T09:00:00+02:00' },
      ]),
    );
    expect(await getMyRecentCampuses(client, new AbortController().signal)).toEqual({
      data: [
        { campusId: second, lastChosenAt: '2026-12-08T09:00:00+02:00' },
        { campusId, lastChosenAt: '2026-12-01T09:00:00+02:00' },
      ],
      error: null,
    });
    expect(calls.map(({ name, args }) => ({ name, args }))).toEqual([
      { name: 'get_my_recent_campuses', args: undefined },
    ]);
  });

  it("returns the server's error, and the unknown error on a malformed answer", async () => {
    const signal = new AbortController().signal;
    const inactive = {
      code: 'PT403',
      message: 'account_inactive',
      details: '{"reason":"suspended"}',
      hint: 'errors.account_inactive',
    };
    expect(await getMyRecentCampuses(rpcClient(failing(inactive, 403)).client, signal)).toEqual({
      data: null,
      error: {
        code: 'account_inactive',
        params: { reason: 'suspended' },
        hint: 'errors.account_inactive',
      },
    });
    expect(
      await getMyRecentCampuses(rpcClient(ok({ campus_id: campusId })).client, signal),
    ).toEqual({
      data: null,
      error: unknownError,
    });
  });
});

// 04 §2.5: the window search_trips searched, in minutes each side of the asked time.
describe('getSearchTimeWindow', () => {
  it('calls get_search_time_window and gives the minutes', async () => {
    const { client, calls } = rpcClient(ok(45));
    expect(await getSearchTimeWindow(client, new AbortController().signal)).toEqual({
      data: 45,
      error: null,
    });
    expect(calls.map(({ name }) => name)).toEqual(['get_search_time_window']);
  });

  it.each([0, -30, 1.5, '30', null])(
    'gives the unknown error on an answer of %j',
    async (value) => {
      const { client } = rpcClient(ok(value));
      expect(await getSearchTimeWindow(client, new AbortController().signal)).toEqual({
        data: null,
        error: unknownError,
      });
    },
  );
});
