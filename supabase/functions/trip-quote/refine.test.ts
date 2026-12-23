// refine (B30 part 1b; 04 §2.3, 03 §3.7): the best-insertion detour of one pin in each of up to ten trips, from two
// `/table` calls whatever the number of trips. The fake table answers from fixed seconds between named points.
import assert from 'node:assert/strict';
import type { LngLat } from '../_shared/geo.ts';
import { OsrmError, type OsrmCell, type OsrmTable } from '../_shared/osrm.ts';
import { fallbackLeg } from '../_shared/geo.ts';
import { readRefineContext, refine, toMemberView, type RefineContext } from './refine.ts';

const T1 = '7a000000-0000-4000-8000-000000000001';
const T2 = '7a000000-0000-4000-8000-000000000002';
const S = (n: number, t = 0) =>
  `50000000-0000-4000-8000-000000${String(t)}00${String(n).padStart(3, '0')}`;

const PT: Record<string, LngLat> = {
  O: [35.6, 33.95],
  B1: [35.59, 33.92],
  B2: [35.58, 33.9],
  C: [35.5635, 33.8654],
  P: [35.595, 33.935],
  X: [35.61, 33.97],
};
const NAME = new Map(Object.entries(PT).map(([k, v]) => [v.join(','), k]));
const name = (p: LngLat) => NAME.get(p.join(',')) ?? '?';

/** Free-flow seconds from the first point P to each stop, and from each stop to P. */
const FROM_P: Record<string, number | null> = { O: 300, B1: 420, B2: 600, C: 1200, X: 200 };
const TO_P: Record<string, number | null> = { O: 300, B1: 300, B2: 900, C: 1200, X: 250 };

function fakeTable(
  over: { from?: Record<string, number | null>; to?: Record<string, number | null> } = {},
) {
  const calls: { names: string[]; direction: string }[] = [];
  const table: OsrmTable = {
    table(points, direction) {
      calls.push({ names: points.map(name), direction });
      const source =
        direction === 'from_first' ? { ...FROM_P, ...over.from } : { ...TO_P, ...over.to };
      return Promise.resolve(
        points.slice(1).map((p): OsrmCell => {
          const s = source[name(p)];
          return s === null || s === undefined ? null : { durationS: s, distanceM: s * 10 };
        }),
      );
    },
  };
  return { table, calls };
}

const SETTINGS = {
  tod_factors: { windows: [], otherwise: 1 },
  slice_s: 900,
  dwell_s: 60,
  max_snap_m: 500,
  min_distance_m: 1000,
  simplify_tolerance_m: 0,
  dataset_version: '2026-12-01',
  max_detour_s: 1200,
  detour_bucket_s: 120,
};

function stop(
  id: string,
  seq: number,
  kind: string,
  at: string,
  eta: string,
  promised: string | null,
  leg: number | null,
) {
  return {
    id,
    seq,
    kind,
    point: PT[at]!,
    label: `Fixture ${at}`,
    planned_eta_at: eta,
    promised_at: promised,
    leg_distance_m: leg === null ? null : leg * 10,
    leg_duration_s: leg,
  };
}

/** Tue 6 Oct 2026, 07:00 Beirut (04:00Z): O, B1 (promised 04:10), B2 (promised 04:40, the driver waits), CST. */
function toCampusTrip(id = T1, t = 0) {
  return {
    trip_id: id,
    route_version: 3,
    direction: 'to_campus' as const,
    departure_at: '2026-10-06T04:00:00+00:00',
    latest_arrival_at: '2026-10-06T05:00:00+00:00',
    route_distance_m: 18_000,
    route_duration_s: 1_800,
    stops: [
      stop(S(0, t), 0, 'origin', 'O', '2026-10-06T04:00:00+00:00', null, null),
      stop(
        S(1, t),
        1,
        'pickup',
        'B1',
        '2026-10-06T04:10:00+00:00',
        '2026-10-06T04:10:00+00:00',
        600,
      ),
      stop(
        S(2, t),
        2,
        'pickup',
        'B2',
        '2026-10-06T04:40:00+00:00',
        '2026-10-06T04:40:00+00:00',
        600,
      ),
      stop(S(3, t), 3, 'destination', 'C', '2026-10-06T04:51:00+00:00', null, 600),
    ],
  };
}

function context(over: Partial<RefineContext> = {}): RefineContext {
  return {
    campus: { point: PT.C!, label: 'CST Mar Roukoz' },
    settings: SETTINGS,
    holidays: [],
    trips: [toCampusTrip()],
    ...over,
  };
}

Deno.test(
  'the winner is the smallest campus ETA, then the smallest largest shift, then the earliest position',
  async () => {
    const { table } = fakeTable();
    const r = await refine(context(), PT.P!, table);
    assert.equal(r.mode, 'refined');
    assert.equal(r.results.length, 1);
    // Positions 1 and 2 both reach CST at 04:51 (the driver waits at B2 until 04:40); position 1 moves B1 by 180 s,
    // position 2 moves nothing, so position 2 wins: the pin goes after B1 (seq 1).
    const t = r.results[0]!;
    assert.equal(t.trip_id, T1);
    assert.equal(t.route_version, 3);
    assert.equal(t.insert_after_seq, 1);
    assert.equal(t.campus_eta_at, '2026-10-06T04:51:00.000Z');
    assert.equal(t.stop_eta_at, '2026-10-06T04:16:00.000Z');
    // O→B1 600, B1→P 300, P→B2 600, B2→C 600 = 2,100 against the trip's 1,800.
    assert.equal(t.detour_s, 300);
    assert.equal(t.detour_m, 3_000);
    assert.equal(t.detour_min_display, 5);
    assert.equal(t.breaks_promise, false);
  },
);

Deno.test('a detour over match.max_detour_s drops the trip, a lower one keeps it', async () => {
  const { table } = fakeTable();
  const dropped = await refine(
    context({ settings: { ...SETTINGS, max_detour_s: 299 } }),
    PT.P!,
    table,
  );
  assert.deepEqual(dropped.results, []);
  const kept = await refine(
    context({ settings: { ...SETTINGS, max_detour_s: 300 } }),
    PT.P!,
    table,
  );
  assert.equal(kept.results.length, 1);
});

Deno.test('a null cell drops its position only; no position left drops the trip', async () => {
  // B1→P unreachable: position 2 (B1, B2) is out, position 1 (O, B1) wins with its own detour.
  const one = await refine(context(), PT.P!, fakeTable({ to: { B1: null } }).table);
  assert.equal(one.results[0]!.insert_after_seq, 0);
  assert.equal(one.results[0]!.detour_s, 120);
  // P→B1, P→B2 and P→C unreachable: every position needs one of them.
  const none = await refine(
    context(),
    PT.P!,
    fakeTable({ from: { B1: null, B2: null, C: null } }).table,
  );
  assert.deepEqual(none.results, []);
});

Deno.test(
  'two table calls whatever the number of trips, over the pin and the distinct stops only',
  async () => {
    const { table, calls } = fakeTable();
    const r = await refine(
      context({ trips: [toCampusTrip(T1, 0), toCampusTrip(T2, 1)] }),
      PT.P!,
      table,
    );
    assert.deepEqual(
      r.results.map((x) => x.trip_id),
      [T1, T2],
    );
    assert.equal(calls.length, 2);
    assert.deepEqual(calls.map((c) => c.direction).sort(), ['from_first', 'to_first']);
    // the pin first, then each distinct point once (both trips share O, B1, B2 and C)
    assert.deepEqual(calls[0]!.names, ['P', 'O', 'B1', 'B2', 'C']);
  },
);

Deno.test(
  'a promised pickup is never earlier than its promise, so a detour before it costs nothing extra there',
  async () => {
    const early = toCampusTrip();
    early.departure_at = '2026-10-06T03:00:00+00:00';
    const r = await refine(context({ trips: [early] }), PT.P!, fakeTable().table);
    // an hour early: every pickup waits for its promise, and CST is reached at 04:51 again
    assert.equal(r.results[0]!.campus_eta_at, '2026-10-06T04:51:00.000Z');
    assert.equal(r.results[0]!.breaks_promise, false);
  },
);

Deno.test('a campus ETA after latest_arrival_at is flagged, never filtered', async () => {
  const late = toCampusTrip();
  late.latest_arrival_at = '2026-10-06T04:30:00+00:00';
  const r = await refine(context({ trips: [late] }), PT.P!, fakeTable().table);
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0]!.breaks_promise, true);
});

Deno.test('a trip from the campus: the pin is a drop-off and there is no campus ETA', async () => {
  const from = {
    trip_id: T1,
    route_version: 1,
    direction: 'from_campus' as const,
    departure_at: '2026-10-06T14:00:00+00:00',
    latest_arrival_at: null,
    route_distance_m: 12_000,
    route_duration_s: 1_200,
    stops: [
      stop(S(0), 0, 'origin', 'C', '2026-10-06T14:00:00+00:00', null, null),
      stop(S(1), 1, 'dropoff', 'B2', '2026-10-06T14:10:00+00:00', null, 600),
      stop(S(2), 2, 'destination', 'O', '2026-10-06T14:21:00+00:00', null, 600),
    ],
  };
  const r = await refine(context({ trips: [from] }), PT.P!, fakeTable().table);
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0]!.campus_eta_at, null);
  assert.equal(r.results[0]!.breaks_promise, false);
});

Deno.test('OSRM down: estimates_only with no result, never a fault', async () => {
  const down: OsrmTable = { table: () => Promise.reject(new OsrmError('unavailable')) };
  assert.deepEqual(await refine(context(), PT.P!, down), { mode: 'estimates_only', results: [] });
  // any other fault is the caller's to see
  const broken: OsrmTable = { table: () => Promise.reject(new Error('boom')) };
  await assert.rejects(refine(context(), PT.P!, broken), /boom/);
});

Deno.test('the answer carries no point, label or stop id of a trip', async () => {
  const r = await refine(context(), PT.P!, fakeTable().table);
  const text = JSON.stringify(r);
  for (const bad of ['35.59', '33.92', 'Fixture', S(1)])
    assert.equal(text.includes(bad), false, bad);
});

Deno.test(
  'readRefineContext takes at most ten trips of at most six stops and refuses anything else as a fault',
  () => {
    assert.equal(readRefineContext(context()).trips.length, 1);
    const eleven = Array.from({ length: 11 }, (_, i) =>
      toCampusTrip(`7a000000-0000-4000-8000-0000000000${String(10 + i)}`, i),
    );
    assert.throws(() => readRefineContext(context({ trips: eleven })), /refine context/);
    assert.throws(() => readRefineContext({ ...context(), trips: 'x' }), /refine context/);
    assert.throws(
      () => readRefineContext({ ...context(), settings: { ...SETTINGS, max_detour_s: -1 } }),
      /refine context/,
    );
    assert.throws(
      () => readRefineContext({ ...context(), settings: { ...SETTINGS, max_detour_s: undefined } }),
      /refine context/,
    );
    assert.throws(() => readRefineContext(null), /refine context/);
    const dup = toCampusTrip();
    assert.throws(() => readRefineContext(context({ trips: [dup, dup] })), /refine context/);
    const bad = toCampusTrip();
    bad.stops[1]!.kind = 'dropoff';
    assert.throws(() => readRefineContext(context({ trips: [bad] })), /refine context/);
  },
);

Deno.test('a member sees the detour in whole buckets and nothing that places a stop', async () => {
  const r = await refine(context(), PT.P!, fakeTable().table);
  // 300 s exact: three minutes... five minutes shown to the driver, but a member's is the bucket above it (360 s).
  const view = toMemberView(r.results, 120);
  assert.deepEqual(view, [
    { trip_id: T1, route_version: 3, detour_s: 360, detour_min_display: 6, breaks_promise: false },
  ]);
  // The time-of-day factor applies to the bucket, not the exact figure.
  const slow = { ...SETTINGS, tod_factors: { windows: [], otherwise: 1.5 } };
  const r2 = await refine(context({ settings: slow }), PT.P!, fakeTable().table);
  assert.equal(r2.results[0]!.detour_min_display, 8); // ceil(300 × 1.5 / 60)
  assert.equal(toMemberView(r2.results, 120)[0]!.detour_min_display, 9); // ceil(360 × 1.5 / 60)
  // Two pins whose exact detours differ inside one bucket are told apart by nothing a member reads.
  const near = fakeTable({ from: { B2: 610 } }); // detour 310 s
  const r3 = await refine(context(), PT.P!, near.table);
  assert.equal(r3.results[0]!.detour_s, 310);
  assert.deepEqual(toMemberView(r3.results, 120), view);
  // No stop, no point, no position, no distance, no time of a stop or the campus.
  const text = JSON.stringify(view);
  for (const bad of [
    'insert_after_seq',
    '"detour_m"',
    'stop_eta_at',
    'campus_eta_at',
    'point',
    'label',
    S(1),
  ])
    assert.equal(text.includes(bad), false, bad);
});

Deno.test(
  'a trip with no stored totals and a leg never stored is not turned into a detour',
  async () => {
    const withLeg = (totals: boolean) => {
      const t = toCampusTrip();
      t.stops[3]!.leg_distance_m = null;
      t.stops[3]!.leg_duration_s = null;
      const fb = fallbackLeg(PT.B2!, PT.C!);
      t.route_duration_s = totals ? 600 + 600 + fb.durationS : (null as unknown as number);
      t.route_distance_m = totals ? 6_000 + 6_000 + fb.distanceM : (null as unknown as number);
      return t;
    };
    const a = await refine(context({ trips: [withLeg(false)] }), PT.P!, fakeTable().table);
    const b = await refine(context({ trips: [withLeg(true)] }), PT.P!, fakeTable().table);
    assert.equal(a.results.length, 1);
    assert.equal(a.results[0]!.detour_s, 300);
    assert.deepEqual(a.results, b.results);
  },
);

Deno.test(
  'a drive over a day, or no number, is no answer for its position; a bad row costs only itself',
  async () => {
    // the pin to B1 over a day: position 1 is out, position 2 still wins
    const r = await refine(context(), PT.P!, fakeTable({ from: { B1: 90_000 } }).table);
    assert.equal(r.results[0]!.insert_after_seq, 1);
    // every route to the pin over a day: no position left
    const none = await refine(
      context(),
      PT.P!,
      fakeTable({ from: { B1: 90_000, B2: 90_000, C: Number.NaN } }).table,
    );
    assert.deepEqual(none, { mode: 'refined', results: [] });
    // a row the time model cannot chain leaves the others alone
    const odd = toCampusTrip(T2, 1);
    odd.departure_at = 'not a time';
    const both = await refine(context({ trips: [odd, toCampusTrip()] }), PT.P!, fakeTable().table);
    assert.deepEqual(
      both.results.map((x) => x.trip_id),
      [T1],
    );
  },
);

Deno.test('a pin that is not a point is refused before any call', async () => {
  const { table, calls } = fakeTable();
  await assert.rejects(refine(context(), [Number.NaN, 33.9], table), /refine: pin/);
  assert.equal(calls.length, 0);
});

Deno.test('the reader bounds what the computation relies on', () => {
  const bad = (settings: Record<string, unknown>) =>
    assert.throws(() => readRefineContext({ ...context(), settings }), /refine context/);
  bad({ ...SETTINGS, detour_bucket_s: undefined });
  bad({ ...SETTINGS, detour_bucket_s: 0 });
  bad({ ...SETTINGS, detour_bucket_s: 1.5 });
  bad({ ...SETTINGS, slice_s: 0 });
  const long = toCampusTrip();
  long.stops[1]!.leg_duration_s = 90_000;
  assert.throws(() => readRefineContext(context({ trips: [long] })), /refine context/);
});
