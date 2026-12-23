// refine (B30 part 1b; 04 §2.3, 03 §3.7): the best-insertion detour of one pin in each of up to ten trips, from ONE
// `/table` over the pin and the distinct stop points whatever the number of trips. The fake matrix answers from fixed
// seconds between named points. Every point a trip carries is public (a rider's stop is its area centre, 08 V-9), and
// no stored leg or total is used: a case below proves they are ignored.
import assert from 'node:assert/strict';
import type { LngLat } from '../_shared/geo.ts';
import { OsrmError, type OsrmCell, type OsrmMatrix } from '../_shared/osrm.ts';
import {
  readRefineContext,
  refine,
  toMemberView,
  type RefineContext,
  type RefinedTrip,
} from './refine.ts';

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

/** Free-flow seconds from the pin to each stop, and from each stop to the pin. */
const FROM_P: Record<string, number | null> = { O: 300, B1: 420, B2: 600, C: 1200, X: 200 };
const TO_P: Record<string, number | null> = { O: 300, B1: 300, B2: 900, C: 1200, X: 250 };
/** The legs between two stops as the line stands (a pair not named is far). */
const LEGS: Record<string, number | null> = {
  'O>B1': 600,
  'B1>B2': 600,
  'B2>C': 600,
  'C>B2': 600,
  'B2>O': 600,
};

interface Over {
  from?: Record<string, number | null>;
  to?: Record<string, number | null>;
  legs?: Record<string, number | null>;
}

function fakeMatrix(over: Over = {}) {
  const calls: string[][] = [];
  const matrix: OsrmMatrix = {
    matrix(points) {
      calls.push(points.map(name));
      const secs = (a: string, b: string): number | null => {
        if (a === b) return 0;
        if (a === 'P') return { ...FROM_P, ...over.from }[b] ?? null;
        if (b === 'P') return { ...TO_P, ...over.to }[a] ?? null;
        const l = { ...LEGS, ...over.legs };
        return `${a}>${b}` in l ? l[`${a}>${b}`]! : 5_000;
      };
      return Promise.resolve(
        points.map((from) =>
          points.map((to): OsrmCell => {
            const s = secs(name(from), name(to));
            return s === null ? null : { durationS: s, distanceM: s * 10 };
          }),
        ),
      );
    },
  };
  return { matrix, calls };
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

/** A stop as svc.refine_context sends it: its point, its promise; never a stored leg or a planned time. */
function stop(id: string, seq: number, kind: string, at: string, promised: string | null) {
  return {
    id,
    seq,
    kind,
    point: PT[at]!,
    label: kind,
    planned_eta_at: null as string | null,
    promised_at: promised,
    leg_distance_m: null as number | null,
    leg_duration_s: null as number | null,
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
    route_distance_m: null as number | null,
    route_duration_s: null as number | null,
    stops: [
      stop(S(0, t), 0, 'origin', 'O', null),
      stop(S(1, t), 1, 'pickup', 'B1', '2026-10-06T04:10:00+00:00'),
      stop(S(2, t), 2, 'pickup', 'B2', '2026-10-06T04:40:00+00:00'),
      stop(S(3, t), 3, 'destination', 'C', null),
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
    const { matrix } = fakeMatrix();
    const r = await refine(context(), PT.P!, matrix);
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
    // The line as it stands, O→B1 600, B1→B2 600, B2→C 600 = 1,800; with the pin B1→P 300, P→B2 600: 2,100.
    assert.equal(t.detour_s, 300);
    assert.equal(t.detour_m, 3_000);
    assert.equal(t.detour_min_display, 5);
    assert.equal(t.breaks_promise, false);
  },
);

Deno.test('a full tie goes to the earliest position', async () => {
  // O, B1, C with no promise: before B1 and after B1 reach CST together and move nothing (B1 at 600 s either way).
  const trip = toCampusTrip();
  trip.stops = [
    stop(S(0), 0, 'origin', 'O', null),
    stop(S(1), 1, 'pickup', 'B1', null),
    stop(S(2), 2, 'destination', 'C', null),
  ];
  const r = await refine(
    context({ trips: [trip] }),
    PT.P!,
    fakeMatrix({
      from: { B1: 240, C: 240 },
      to: { O: 300, B1: 300 },
      legs: { 'B1>C': 600, 'O>B1': 600 },
    }).matrix,
  );
  assert.equal(r.results[0]!.insert_after_seq, 0);
  // 1,140 s either way against 1,200 s as the line stands: a shorter way is no negative detour
  assert.equal(r.results[0]!.detour_s, 0);
});

Deno.test('a detour over match.max_detour_s drops the trip, a lower one keeps it', async () => {
  const { matrix } = fakeMatrix();
  const dropped = await refine(
    context({ settings: { ...SETTINGS, max_detour_s: 299 } }),
    PT.P!,
    matrix,
  );
  assert.deepEqual(dropped.results, []);
  const kept = await refine(
    context({ settings: { ...SETTINGS, max_detour_s: 300 } }),
    PT.P!,
    matrix,
  );
  assert.equal(kept.results.length, 1);
});

Deno.test('a null cell drops its position only; no position left drops the trip', async () => {
  // B1→P unreachable: position 2 (B1, B2) is out, position 1 (O, B1) wins with its own detour.
  const one = await refine(context(), PT.P!, fakeMatrix({ to: { B1: null } }).matrix);
  assert.equal(one.results[0]!.insert_after_seq, 0);
  assert.equal(one.results[0]!.detour_s, 120);
  // P→B1, P→B2 and P→C unreachable: every position needs one of them.
  const none = await refine(
    context(),
    PT.P!,
    fakeMatrix({ from: { B1: null, B2: null, C: null } }).matrix,
  );
  assert.deepEqual(none.results, []);
  // the line as it stands cannot be measured: no baseline, no detour
  const noBase = await refine(context(), PT.P!, fakeMatrix({ legs: { 'O>B1': null } }).matrix);
  assert.deepEqual(noBase.results, []);
});

Deno.test(
  'one matrix call whatever the number of trips, over the pin and the distinct stops',
  async () => {
    const { matrix, calls } = fakeMatrix();
    const r = await refine(
      context({ trips: [toCampusTrip(T1, 0), toCampusTrip(T2, 1)] }),
      PT.P!,
      matrix,
    );
    assert.deepEqual(
      r.results.map((x) => x.trip_id),
      [T1, T2],
    );
    // the pin first, then each distinct point once (both trips share O, B1, B2 and C)
    assert.deepEqual(calls, [['P', 'O', 'B1', 'B2', 'C']]);
  },
);

Deno.test(
  'no stored leg, total or planned time is read: only the matrix and the promises',
  async () => {
    const noisy = toCampusTrip();
    noisy.route_duration_s = 99_999;
    noisy.route_distance_m = 999_999;
    noisy.stops.forEach((x, i) => {
      x.leg_duration_s = 7_000 + i;
      x.leg_distance_m = 70_000 + i;
      x.planned_eta_at = '2026-10-06T09:00:00+00:00';
    });
    const a = await refine(context({ trips: [noisy] }), PT.P!, fakeMatrix().matrix);
    const b = await refine(context(), PT.P!, fakeMatrix().matrix);
    assert.deepEqual(a, b);
  },
);

Deno.test(
  'a promised pickup is never earlier than its promise, so a detour before it costs nothing extra there',
  async () => {
    const early = toCampusTrip();
    early.departure_at = '2026-10-06T03:00:00+00:00';
    const r = await refine(context({ trips: [early] }), PT.P!, fakeMatrix().matrix);
    // an hour early: every pickup waits for its promise, and CST is reached at 04:51 again
    assert.equal(r.results[0]!.campus_eta_at, '2026-10-06T04:51:00.000Z');
    assert.equal(r.results[0]!.breaks_promise, false);
  },
);

Deno.test('a campus ETA after latest_arrival_at is flagged, never filtered', async () => {
  const late = toCampusTrip();
  late.latest_arrival_at = '2026-10-06T04:30:00+00:00';
  const r = await refine(context({ trips: [late] }), PT.P!, fakeMatrix().matrix);
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0]!.breaks_promise, true);
  // arriving exactly at the promise is on time
  const exact = toCampusTrip();
  exact.latest_arrival_at = '2026-10-06T04:51:00+00:00';
  const e = await refine(context({ trips: [exact] }), PT.P!, fakeMatrix().matrix);
  assert.equal(e.results[0]!.breaks_promise, false);
});

Deno.test('a trip from the campus: the pin is a drop-off and there is no campus ETA', async () => {
  const from = {
    trip_id: T1,
    route_version: 1,
    direction: 'from_campus' as const,
    departure_at: '2026-10-06T14:00:00+00:00',
    latest_arrival_at: null,
    route_distance_m: null as number | null,
    route_duration_s: null as number | null,
    stops: [
      stop(S(0), 0, 'origin', 'C', null),
      stop(S(1), 1, 'dropoff', 'B2', null),
      stop(S(2), 2, 'destination', 'O', null),
    ],
  };
  const r = await refine(context({ trips: [from] }), PT.P!, fakeMatrix().matrix);
  assert.equal(r.results.length, 1);
  const t = r.results[0]!;
  // C→P 1,200 + P→B2 600 = 1,800 (position 1) against B2→P 900 + P→O 300 = 1,200 (position 2): after B2 is earlier
  assert.equal(t.insert_after_seq, 1);
  assert.equal(t.detour_s, 600);
  assert.equal(t.campus_eta_at, null);
  assert.equal(t.breaks_promise, false);
});

Deno.test('OSRM down: estimates_only with no result, never a fault', async () => {
  const down: OsrmMatrix = { matrix: () => Promise.reject(new OsrmError('unavailable')) };
  assert.deepEqual(await refine(context(), PT.P!, down), { mode: 'estimates_only', results: [] });
  const noSegment: OsrmMatrix = { matrix: () => Promise.reject(new OsrmError('no_route')) };
  assert.deepEqual(await refine(context(), PT.P!, noSegment), {
    mode: 'estimates_only',
    results: [],
  });
  // any other fault is the caller's to see
  const broken: OsrmMatrix = { matrix: () => Promise.reject(new Error('boom')) };
  await assert.rejects(refine(context(), PT.P!, broken), /boom/);
});

Deno.test('the answer carries no point, label or stop id of a trip', async () => {
  const r = await refine(context(), PT.P!, fakeMatrix().matrix);
  const text = JSON.stringify(r);
  for (const bad of ['35.59', '33.92', 'pickup', S(1)])
    assert.equal(text.includes(bad), false, bad);
});

Deno.test(
  'a drive over a day, or no number, is no answer for its leg; a bad row costs only itself',
  async () => {
    // the pin to B1 over a day: position 1 is out, position 2 still wins
    const r = await refine(context(), PT.P!, fakeMatrix({ from: { B1: 90_000 } }).matrix);
    assert.equal(r.results[0]!.insert_after_seq, 1);
    // every route from the pin over a day or not a number: no position left
    const none = await refine(
      context(),
      PT.P!,
      fakeMatrix({ from: { B1: 90_000, B2: 90_000, C: Number.NaN } }).matrix,
    );
    assert.deepEqual(none, { mode: 'refined', results: [] });
    // a row the time model cannot chain leaves the others alone
    const odd = toCampusTrip(T2, 1);
    odd.departure_at = 'not a time';
    const both = await refine(
      context({ trips: [odd, toCampusTrip()] }),
      PT.P!,
      fakeMatrix().matrix,
    );
    assert.deepEqual(
      both.results.map((x) => x.trip_id),
      [T1],
    );
  },
);

Deno.test(
  'a pin that is not a point, or a broken settings table, is a fault of the call',
  async () => {
    const { matrix, calls } = fakeMatrix();
    await assert.rejects(refine(context(), [Number.NaN, 33.9], matrix), /refine: pin/);
    assert.equal(calls.length, 0);
    // never a trip quietly missing: the table is read once before any trip
    await assert.rejects(
      refine(
        context({ settings: { ...SETTINGS, tod_factors: {} as never } }),
        PT.P!,
        fakeMatrix().matrix,
      ),
      /tod_factors/,
    );
  },
);

Deno.test(
  'a member sees the detour in whole buckets, rounded up, and nothing that places a stop',
  async () => {
    const r = await refine(context(), PT.P!, fakeMatrix().matrix);
    const view = toMemberView(r.results, 120);
    assert.deepEqual(view, [
      {
        trip_id: T1,
        route_version: 3,
        detour_s: 360,
        detour_min_display: 6,
        breaks_promise: false,
      },
    ]);
    // The time-of-day factor applies to the bucket, not the exact figure.
    const slow = { ...SETTINGS, tod_factors: { windows: [], otherwise: 1.5 } };
    const r2 = await refine(context({ settings: slow }), PT.P!, fakeMatrix().matrix);
    assert.equal(r2.results[0]!.detour_min_display, 8); // ceil(300 × 1.5 / 60)
    assert.equal(toMemberView(r2.results, 120)[0]!.detour_min_display, 9); // ceil(360 × 1.5 / 60)
    // Rounded up, never to the nearest: 130 s is the 240 s bucket, 120 s stays 120 s, 0 stays 0.
    const at = (detour_s: number): RefinedTrip => ({ ...r.results[0]!, detour_s });
    assert.deepEqual(
      toMemberView([at(130), at(120), at(0), at(1)], 120).map((x) => x.detour_s),
      [240, 120, 0, 120],
    );
    // Two detours inside one bucket are told apart by nothing a member reads.
    const near = await refine(context(), PT.P!, fakeMatrix({ from: { B2: 610 } }).matrix); // 310 s
    assert.equal(near.results[0]!.detour_s, 310);
    assert.deepEqual(toMemberView(near.results, 120), view);
    // No position, no distance, no time of a stop or the campus, no point.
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
  },
);

Deno.test(
  'readRefineContext takes at most ten trips of at most six stops and refuses anything else as a fault',
  () => {
    assert.equal(readRefineContext(context()).trips.length, 1);
    const eleven = Array.from({ length: 11 }, (_, i) =>
      toCampusTrip(`7a000000-0000-4000-8000-0000000000${String(10 + i)}`, i),
    );
    assert.throws(() => readRefineContext(context({ trips: eleven })), /refine context/);
    assert.throws(() => readRefineContext({ ...context(), trips: 'x' }), /refine context/);
    assert.throws(() => readRefineContext(null), /refine context/);
    const dup = toCampusTrip();
    assert.throws(() => readRefineContext(context({ trips: [dup, dup] })), /refine context/);
    const bad = toCampusTrip();
    bad.stops[1]!.kind = 'dropoff';
    assert.throws(() => readRefineContext(context({ trips: [bad] })), /refine context/);
    // the settings the computation relies on
    for (const settings of [
      { ...SETTINGS, max_detour_s: -1 },
      { ...SETTINGS, max_detour_s: undefined },
      { ...SETTINGS, detour_bucket_s: undefined },
      { ...SETTINGS, detour_bucket_s: 0 },
      { ...SETTINGS, detour_bucket_s: 1.5 },
      { ...SETTINGS, slice_s: 0 },
      { ...SETTINGS, slice_s: 0.5 },
    ])
      assert.throws(
        () => readRefineContext({ ...context(), settings }),
        /refine context/,
        JSON.stringify(settings),
      );
  },
);
