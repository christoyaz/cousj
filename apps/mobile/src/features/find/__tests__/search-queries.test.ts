// The search's data hooks (B30; 05 §2: a screen calls hooks, the hooks call the api-client; 05 M22, M23).
// useSearchTrips(search) reads search_trips once per search under 05 §4.4's 10 s: the rows are a snapshot, read
// again only by retry() (05 §10's "manual refresh only"). The state names the search it belongs to, so another
// search's rows or error are never shown under this one; a read left behind (another search, the screen gone)
// is aborted and its answer dropped. useRecentCampuses() reads get_my_recent_campuses once per mount.
// lib/supabase is a fake client; the persona and ids are fixtures.
import type {
  RecentCampusesClient,
  RecentPinsClient,
  SearchTripsClient,
  SearchTripsQuery,
} from '@cousj/api-client';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  SEARCH_READ_TIMEOUT_MS,
  useRecentCampuses,
  useRecentPickup,
  useSearchTrips,
  useSearchWindowMin,
  type RecentCampusesQuery,
  type SearchTripsState,
} from '../search-queries';

type Answer = { data: unknown; error: unknown; status: number };

interface Call {
  name: string;
  args: unknown;
  signal: AbortSignal;
  answer: (value: Answer) => void;
  fail: (reason: unknown) => void;
}

/** Every call the hooks made, in order; each waits until the test answers it. */
const calls: Call[] = [];

const mockClient: SearchTripsClient & RecentCampusesClient & RecentPinsClient = {
  rpc: (name: string, args?: unknown) => ({
    abortSignal: (signal: AbortSignal) =>
      new Promise<Answer>((resolve, reject) => {
        calls.push({ name, args, signal, answer: resolve, fail: reject });
      }),
  }),
};

jest.mock('../../../lib/supabase', () => ({ getSupabase: () => mockClient }));
const mockPerfMark = jest.fn<void, unknown[]>();
let mockSubmitted: number | undefined;
jest.mock('../../../lib/perf', () => ({
  perfMark: (...args: unknown[]) => mockPerfMark(...args),
  perfNow: () => 1_000,
  perfTakeSubmitted: () => mockSubmitted,
}));

const cst = '0d000000-0000-4000-8000-000000000001';
const csm = '0d000000-0000-4000-8000-000000000002';
const tripId = '30000000-0000-4000-8000-000000000001';

const search: SearchTripsQuery = {
  direction: 'to_campus',
  campusId: cst,
  pin: { lat: 33.9561, lng: 35.6044 },
  localDate: '2026-12-14',
  localTime: '08:00',
};

const row = (campusId: string) => ({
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
});

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const RATE_LIMITED: Answer = {
  data: null,
  error: { code: 'PT429', message: 'rate_limited', details: null, hint: 'errors.rate_limited' },
  status: 429,
};
const ABORTED: Answer = { data: null, error: { message: 'AbortError' }, status: 0 };

async function nextCall(count: number): Promise<Call> {
  await waitFor(() => expect(calls).toHaveLength(count));
  const call = calls[count - 1];
  if (call === undefined) throw new Error(`no call ${count}`);
  return call;
}

async function answer(call: Call, value: Answer): Promise<void> {
  await act(() => {
    call.answer(value);
  });
}

beforeEach(() => {
  calls.length = 0;
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useSearchTrips', () => {
  it('reads search_trips once with the search, and gives the rows in the server order', async () => {
    const { result } = await renderHook(() => useSearchTrips(search));
    expect(result.current.query).toEqual({ status: 'loading' });
    const call = await nextCall(1);
    expect(call.name).toBe('search_trips');
    expect(call.args).toEqual({
      p_direction: 'to_campus',
      p_campus_id: cst,
      p_pin_lat: 33.9561,
      p_pin_lng: 35.6044,
      p_local_date: '2026-12-14',
      p_local_time: '08:00',
    });
    await answer(call, ok([row(cst)]));
    const query = result.current.query as Extract<SearchTripsState, { status: 'ready' }>;
    expect(query.status).toBe('ready');
    // The RPC alone ranks by estimated detours.
    expect(query.estimated).toBe(true);
    expect(query.trips.map((t) => t.tripId)).toEqual([tripId]);
    expect(calls).toHaveLength(1);
  });

  it('reads no result as ready with an empty list', async () => {
    const { result } = await renderHook(() => useSearchTrips(search));
    await answer(await nextCall(1), ok([]));
    expect(result.current.query).toEqual({ status: 'ready', trips: [], estimated: true });
  });

  it('does not read again when the screen renders the same search as a new object', async () => {
    const { rerender } = await renderHook(({ s }: { s: SearchTripsQuery }) => useSearchTrips(s), {
      initialProps: { s: search },
    });
    await answer(await nextCall(1), ok([]));
    await rerender({ s: { ...search, pin: { ...search.pin } } });
    await act(async () => {});
    expect(calls).toHaveLength(1);
  });

  it("aborts a left-behind search and never shows its rows under the new one's", async () => {
    const { result, rerender } = await renderHook(
      ({ s }: { s: SearchTripsQuery }) => useSearchTrips(s),
      {
        initialProps: { s: search },
      },
    );
    const first = await nextCall(1);
    await rerender({ s: { ...search, campusId: csm } });
    const second = await nextCall(2);
    expect(first.signal.aborted).toBe(true);
    expect(second.signal.aborted).toBe(false);
    await answer(first, ok([row(cst)]));
    expect(result.current.query).toEqual({ status: 'loading' });
    await answer(second, ok([]));
    expect(result.current.query).toEqual({ status: 'ready', trips: [], estimated: true });
  });

  it('never shows an answered search under the next one: it is loading', async () => {
    for (const first of [ok([row(cst)]), RATE_LIMITED]) {
      calls.length = 0;
      const { result, rerender, unmount } = await renderHook(
        ({ s }: { s: SearchTripsQuery }) => useSearchTrips(s),
        { initialProps: { s: search } },
      );
      await answer(await nextCall(1), first);
      expect(result.current.query.status).not.toBe('loading');
      await rerender({ s: { ...search, campusId: csm } });
      await nextCall(2);
      expect(result.current.query).toEqual({ status: 'loading' });
      await unmount();
    }
  });

  it('going back to an earlier search reads it again and shows loading, never its old answer', async () => {
    const { result, rerender } = await renderHook(
      ({ s }: { s: SearchTripsQuery }) => useSearchTrips(s),
      { initialProps: { s: search } },
    );
    await answer(await nextCall(1), ok([row(cst)]));
    await rerender({ s: { ...search, campusId: csm } });
    await nextCall(2);
    await rerender({ s: search });
    const third = await nextCall(3);
    expect(result.current.query).toEqual({ status: 'loading' });
    await answer(third, RATE_LIMITED);
    expect(result.current.query).toMatchObject({ status: 'error', retrying: false });
  });

  it('drops a left-behind read that answers after the current one', async () => {
    const { result, rerender } = await renderHook(
      ({ s }: { s: SearchTripsQuery }) => useSearchTrips(s),
      { initialProps: { s: search } },
    );
    const first = await nextCall(1);
    await rerender({ s: { ...search, campusId: csm } });
    await answer(await nextCall(2), ok([]));
    expect(result.current.query).toEqual({ status: 'ready', trips: [], estimated: true });
    await answer(first, RATE_LIMITED);
    expect(result.current.query).toEqual({ status: 'ready', trips: [], estimated: true });
  });

  it("drops a retried read's first attempt that answers late", async () => {
    const { result } = await renderHook(() => useSearchTrips(search));
    const first = await nextCall(1);
    await act(() => result.current.retry());
    await nextCall(2);
    await answer(first, RATE_LIMITED);
    expect(result.current.query).toEqual({ status: 'loading' });
  });

  it("shows the server's error, and retry keeps it, retrying, until the new answer", async () => {
    const { result } = await renderHook(() => useSearchTrips(search));
    await answer(await nextCall(1), RATE_LIMITED);
    expect(result.current.query).toEqual({
      status: 'error',
      error: { code: 'rate_limited', params: {}, hint: 'errors.rate_limited' },
      retrying: false,
    });
    await act(() => result.current.retry());
    expect(result.current.query).toMatchObject({ status: 'error', retrying: true });
    await answer(await nextCall(2), ok([row(cst)]));
    expect(result.current.query.status).toBe('ready');
  });

  it('gives up after 10 s as timeout', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() => useSearchTrips(search));
    const call = await nextCall(1);
    await act(() => {
      jest.advanceTimersByTime(SEARCH_READ_TIMEOUT_MS - 1);
    });
    expect(call.signal.aborted).toBe(false);
    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(call.signal.aborted).toBe(true);
    await answer(call, ABORTED);
    expect(result.current.query).toMatchObject({ status: 'error', error: { code: 'timeout' } });
  });

  it('keeps nothing of a call that rejected', async () => {
    const { result } = await renderHook(() => useSearchTrips(search));
    const call = await nextCall(1);
    await act(() => {
      call.fail(new Error('Maya Khoury 33.9561'));
    });
    expect(result.current.query).toEqual({
      status: 'error',
      error: { code: 'unknown', params: {} },
      retrying: false,
    });
  });

  it('aborts the read when the screen goes', async () => {
    const { unmount } = await renderHook(() => useSearchTrips(search));
    const call = await nextCall(1);
    await unmount();
    expect(call.signal.aborted).toBe(true);
  });
});

describe('useRecentCampuses', () => {
  it('reads get_my_recent_campuses once per mount, in the server order', async () => {
    const { result } = await renderHook(() => useRecentCampuses());
    expect(result.current.query).toEqual<RecentCampusesQuery>({ status: 'loading' });
    const call = await nextCall(1);
    expect(call.name).toBe('get_my_recent_campuses');
    await answer(
      call,
      ok([
        { campus_id: csm, last_chosen_at: '2026-12-08T09:00:00+02:00' },
        { campus_id: cst, last_chosen_at: '2026-12-01T09:00:00+02:00' },
      ]),
    );
    expect(result.current.query).toEqual({
      status: 'ready',
      campuses: [
        { campusId: csm, lastChosenAt: '2026-12-08T09:00:00+02:00' },
        { campusId: cst, lastChosenAt: '2026-12-01T09:00:00+02:00' },
      ],
    });
  });

  it('shows an error, and retry reads again', async () => {
    const { result } = await renderHook(() => useRecentCampuses());
    await answer(await nextCall(1), RATE_LIMITED);
    expect(result.current.query).toMatchObject({ status: 'error', retrying: false });
    await act(() => result.current.retry());
    expect(result.current.query).toMatchObject({ status: 'error', retrying: true });
    await answer(await nextCall(2), ok([]));
    expect(result.current.query).toEqual({ status: 'ready', campuses: [] });
  });
});

// 05 M22 Accept: "the last used values prefill (from get_my_recent_pins() ...)"; it is an optional tool, so a
// failed or empty read is silent and the point row stays empty (as M17's Recent list does).
describe('useRecentPickup', () => {
  const pins = [
    {
      label: 'Kaslik exit',
      point: { lat: 33.9795, lng: 35.6191 },
      last_used_at: '2026-12-08T09:00:00+02:00',
    },
    {
      label: 'Zouk Mosbeh',
      point: { lat: 33.96512, lng: 35.61234 },
      last_used_at: '2026-12-01T09:00:00+02:00',
    },
  ];

  it('reads get_my_recent_pins once per mount and gives the newest point, with its label', async () => {
    const { result } = await renderHook(() => useRecentPickup());
    expect(result.current).toBeNull();
    const call = await nextCall(1);
    expect(call.name).toBe('get_my_recent_pins');
    await answer(call, ok(pins));
    expect(result.current).toEqual({ label: 'Kaslik exit', lat: 33.9795, lng: 35.6191 });
    expect(calls).toHaveLength(1);
  });

  it.each([
    ['an empty list', ok([])],
    ['a server error', RATE_LIMITED],
    ['a malformed answer', ok([{ label: 'x' }])],
  ])('gives nothing for %s', async (_case, value) => {
    const { result } = await renderHook(() => useRecentPickup());
    await answer(await nextCall(1), value);
    expect(result.current).toBeNull();
  });

  it('gives nothing when the call rejects', async () => {
    const { result } = await renderHook(() => useRecentPickup());
    const call = await nextCall(1);
    await act(() => {
      call.fail(new Error('boom'));
    });
    expect(result.current).toBeNull();
  });
});

describe('useSearchWindowMin', () => {
  it('reads get_search_time_window once and gives the minutes; a failed read gives null', async () => {
    const { result } = await renderHook(() => useSearchWindowMin());
    expect(result.current).toBeNull();
    const call = await nextCall(1);
    expect(call.name).toBe('get_search_time_window');
    await answer(call, ok(45));
    expect(result.current).toBe(45);

    let attempt = 0;
    const failed = await renderHook(() => useSearchWindowMin(attempt));
    await answer(await nextCall(2), RATE_LIMITED);
    expect(failed.result.current).toBeNull();

    // Try again reads it again, and a later failed read keeps what was read
    attempt = 1;
    await failed.rerender({});
    await answer(await nextCall(3), ok(45));
    expect(failed.result.current).toBe(45);
    attempt = 2;
    await failed.rerender({});
    await answer(await nextCall(4), RATE_LIMITED);
    expect(failed.result.current).toBe(45);
  });
});

it('marks once how long a search took to reach the screen, and nothing about the search', async () => {
  mockPerfMark.mockClear();
  calls.length = 0;
  const { result, rerender } = await renderHook(() => useSearchTrips(search));
  expect(mockPerfMark).not.toHaveBeenCalled();
  await act(() =>
    Promise.resolve(calls[0]?.answer({ data: [row(cst)], error: null, status: 200 })),
  );
  await waitFor(() => expect(result.current.query.status).toBe('ready'));
  await rerender(undefined);
  expect(mockPerfMark.mock.calls).toEqual([['search_results', 0]]);
});

it('counts from the moment the search was sent, not from the read', async () => {
  mockPerfMark.mockClear();
  mockSubmitted = 400;
  calls.length = 0;
  const { result } = await renderHook(() => useSearchTrips(search));
  mockSubmitted = undefined;
  await act(() =>
    Promise.resolve(calls[0]?.answer({ data: [row(cst)], error: null, status: 200 })),
  );
  await waitFor(() => expect(result.current.query.status).toBe('ready'));
  expect(mockPerfMark.mock.calls).toEqual([['search_results', 600]]);
});
