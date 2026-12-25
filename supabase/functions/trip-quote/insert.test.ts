// insert.ts (B15 part 5b; 03 §3.7, §4.3; 04 §3.3.2): the reader of `svc.insert_quote_context`'s answer. It takes the
// ends first and last, the passenger stops of the trip's one kind between them, at most five stops, every point, time
// and count in range, and refuses anything else as a fault. The insert computation's tests join this file with it.
import assert from 'node:assert/strict';
import { fallbackLeg, type LngLat } from '../_shared/geo.ts';
import { OsrmError, type Osrm } from '../_shared/osrm.ts';
import { QuoteError } from './quote.ts';
import { insertQuote, readInsertContext, type InsertContext } from './insert.ts';

const ME = '5b000000-0000-4000-8000-000000000001';
const TRIP = '7a000000-0000-4000-8000-000000000001';
const REQ = '9e000000-0000-4000-8000-000000000001';
const S_O = '50000000-0000-4000-8000-000000000000';
const S_B1 = '50000000-0000-4000-8000-000000000001';
const S_B2 = '50000000-0000-4000-8000-000000000002';
const S_C = '50000000-0000-4000-8000-000000000009';

const PT: Record<string, LngLat> = {
  O: [35.6, 33.95],
  B1: [35.59, 33.92],
  B2: [35.58, 33.9],
  C: [35.5635, 33.8654],
  P: [35.595, 33.935],
};

const NAME = new Map(Object.entries(PT).map(([k, v]) => [v.join(','), k]));

/** Free-flow seconds between two named points (either way); a metre is a tenth of a second. */
const SECONDS: Record<string, number> = {
  'O|B1': 600,
  'B1|B2': 600,
  'B2|C': 600,
  'O|P': 300,
  'P|B1': 420,
  'B1|P': 300,
  'P|B2': 600,
  'B2|P': 900,
  'P|C': 1200,
  'O|C': 1500,
  'C|O': 1500,
  'C|P': 1200,
  'P|O': 300,
};
function legS(a: LngLat, b: LngLat): number {
  const key = `${NAME.get(a.join(',')) ?? '?'}|${NAME.get(b.join(',')) ?? '?'}`;
  const s = SECONDS[key];
  if (s === undefined) throw new Error(`no fixture leg ${key}`);
  return s;
}

function fakeOsrm(
  opts: { snap?: number | OsrmError; route?: OsrmError; noRouteAt?: number } = {},
): Osrm & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    nearest(point) {
      calls.push(`nearest ${NAME.get(point.join(',')) ?? '?'}`);
      const snap = opts.snap ?? 12;
      return snap instanceof OsrmError ? Promise.reject(snap) : Promise.resolve(snap);
    },
    route(points) {
      const names = points.map((p) => NAME.get(p.join(',')) ?? '?');
      calls.push(`route ${names.join(';')}`);
      if (opts.route) return Promise.reject(opts.route);
      if (opts.noRouteAt !== undefined && names.indexOf('P') === opts.noRouteAt)
        return Promise.reject(new OsrmError('no_route'));
      const legs = points.slice(1).map((p, i) => {
        const s = legS(points[i]!, p);
        return { distanceM: s * 10, durationS: s };
      });
      return Promise.resolve({
        distanceM: legs.reduce((a, l) => a + l.distanceM, 0),
        durationS: legs.reduce((a, l) => a + l.durationS, 0),
        legs,
        line: points,
      });
    },
  };
}

const SETTINGS = {
  tod_factors: { windows: [], otherwise: 1 },
  slice_s: 900,
  dwell_s: 60,
  max_snap_m: 500,
  min_distance_m: 1000,
  simplify_tolerance_m: 0,
  dataset_version: '2026-12-01',
};

/** Tue 6 Oct 2026, 07:00 Beirut (04:00Z): O, B1 (promised 04:10), B2 (promised 04:40, the driver waits), CST. */
function twoRiders(over: Partial<InsertContext> = {}): InsertContext {
  return {
    campus: { point: PT.C!, label: 'CST Mar Roukoz' },
    settings: SETTINGS,
    holidays: [],
    trip_id: TRIP,
    route_version: 3,
    direction: 'to_campus',
    departure_at: '2026-10-06T04:00:00+00:00',
    latest_arrival_at: '2026-10-06T05:00:00+00:00',
    route_distance_m: 18_000,
    route_duration_s: 1_800,
    stops: [
      stop(S_O, 0, 'origin', 'O', '2026-10-06T04:00:00+00:00', null, null),
      stop(S_B1, 1, 'pickup', 'B1', '2026-10-06T04:10:00+00:00', '2026-10-06T04:10:00+00:00', 600),
      stop(S_B2, 2, 'pickup', 'B2', '2026-10-06T04:40:00+00:00', '2026-10-06T04:40:00+00:00', 600),
      stop(S_C, 3, 'destination', 'C', '2026-10-06T04:51:00+00:00', null, 600),
    ],
    request: { id: REQ, point: PT.P!, label: 'Fixture Pickup' },
    ...over,
  };
}

function stop(
  id: string,
  seq: number,
  kind: string,
  at: string,
  eta: string | null,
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

/** O then CST only, no rider yet. */
function empty(over: Partial<InsertContext> = {}): InsertContext {
  return twoRiders({
    route_version: 1,
    route_distance_m: 15_000,
    route_duration_s: 1_500,
    stops: [
      stop(S_O, 0, 'origin', 'O', '2026-10-06T04:00:00+00:00', null, null),
      stop(S_C, 1, 'destination', 'C', '2026-10-06T04:25:00+00:00', null, 1500),
    ],
    ...over,
  });
}

type Stored = Record<string, unknown> & { stops: Record<string, unknown>[] };

Deno.test(
  'one position: the pin between the ends, its legs, the ETA chain and the detour',
  async () => {
    const osrm = fakeOsrm();
    const q = await insertQuote(empty(), osrm, ME);
    const s = q.stored as Stored;
    assert.equal(s.mode, 'insert');
    assert.equal(s.trip_id, TRIP);
    assert.equal(s.route_version, 1);
    assert.equal(s.subject_request_id, REQ);
    assert.equal(s.requested_by, ME);
    assert.match(String(s.inputs_hash), /^[0-9a-f]{64}$/);
    // O -> P 300 s, dwell 60, P -> C 1,200 s: P at 04:05, CST at 04:26.
    assert.deepEqual(s.stops, [
      {
        seq: 0,
        kind: 'origin',
        stop_id: S_O,
        point: PT.O,
        label: 'Fixture O',
        eta_at: '2026-10-06T04:00:00.000Z',
      },
      {
        seq: 1,
        kind: 'pickup',
        point: PT.P,
        label: 'Fixture Pickup',
        eta_at: '2026-10-06T04:05:00.000Z',
        leg_distance_m: 3000,
        leg_duration_s: 300,
      },
      {
        seq: 2,
        kind: 'destination',
        stop_id: S_C,
        point: PT.C,
        label: 'Fixture C',
        eta_at: '2026-10-06T04:26:00.000Z',
        leg_distance_m: 12000,
        leg_duration_s: 1200,
      },
    ]);
    assert.equal(s.distance_m, 15_000);
    assert.equal(s.duration_s, 1_500);
    assert.equal(s.detour_s, 0, '1,500 s against the current 1,500 s');
    assert.equal(s.detour_m, 0);
    assert.equal(s.campus_eta_at, '2026-10-06T04:26:00.000Z');
    assert.equal(s.breaks_promise, false);
    assert.equal(s.late_by_s, 0);
    assert.deepEqual(s.shifts, [{ stop_id: S_C, shift_s: 60 }]);
    assert.equal(s.provider, 'osrm');
    assert.equal(s.estimated, false);
    assert.equal(s.osrm_dataset_version, '2026-12-01');
    assert.equal(s.direct_distance_m, 12_000, 'one extra route, the pin to the campus');
    assert.deepEqual((s.route_line as { coordinates: unknown }).coordinates, [PT.O, PT.P, PT.C]);
    for (const k of ['base_distance_m', 'base_duration_s'])
      assert.equal(k in s, false, `${k} is publish's`);
    assert.deepEqual(osrm.calls.sort(), ['nearest P', 'route O;C', 'route O;P;C', 'route P;C']);
    assert.deepEqual(q.view, {
      route_version: 1,
      detour_s: 0,
      detour_m: 0,
      new_stop_eta_at: '2026-10-06T04:05:00.000Z',
      campus_eta_at: '2026-10-06T04:26:00.000Z',
      breaks_promise: false,
      late_by_s: 0,
      shifts: [{ stop_id: S_C, shift_s: 60 }],
      estimated: false,
      route: q.view.route,
      stops: [
        { seq: 0, kind: 'origin', stop_id: S_O, eta_at: '2026-10-06T04:00:00.000Z' },
        { seq: 1, kind: 'pickup', stop_id: null, eta_at: '2026-10-06T04:05:00.000Z' },
        { seq: 2, kind: 'destination', stop_id: S_C, eta_at: '2026-10-06T04:26:00.000Z' },
      ],
    });
    assert.equal(typeof q.view.route, 'string');
  },
);

Deno.test(
  'the winner: a campus tie goes to the smaller largest shift, the existing order is kept',
  async () => {
    // Before B1: B1 moves 3 min later, CST 04:51. Between B1 and B2: nothing moves, CST 04:51 (B2's promise
    // absorbs it). After B2: CST 05:17. The second wins.
    const q = await insertQuote(twoRiders(), fakeOsrm(), ME);
    const s = q.stored as Stored;
    assert.deepEqual(
      s.stops.map((x) => [x.seq, x.kind, x.stop_id ?? 'new', x.eta_at]),
      [
        [0, 'origin', S_O, '2026-10-06T04:00:00.000Z'],
        [1, 'pickup', S_B1, '2026-10-06T04:10:00.000Z'],
        [2, 'pickup', 'new', '2026-10-06T04:16:00.000Z'],
        [3, 'pickup', S_B2, '2026-10-06T04:40:00.000Z'],
        [4, 'destination', S_C, '2026-10-06T04:51:00.000Z'],
      ],
    );
    assert.deepEqual(
      s.stops.map((x) => x.promised_at ?? null),
      [null, '2026-10-06T04:10:00+00:00', null, '2026-10-06T04:40:00+00:00', null],
      'existing pickups keep their promise; the new one has none yet',
    );
    assert.deepEqual(s.shifts, [
      { stop_id: S_B1, shift_s: 0 },
      { stop_id: S_B2, shift_s: 0 },
      { stop_id: S_C, shift_s: 0 },
    ]);
    // 600 + 300 + 600 + 600 = 2,100 s against 1,800 s.
    assert.equal(s.duration_s, 2_100);
    assert.equal(s.detour_s, 300);
    assert.equal(s.detour_m, 3_000);
    assert.equal(q.view.new_stop_eta_at, '2026-10-06T04:16:00.000Z');
  },
);

Deno.test('the winner: the smallest campus arrival first', async () => {
  // Without B2's wait, between B1 and B2 arrives at 04:28 + 60 + 600 = 04:39; before B1 at 04:24 + ... = 04:35.
  const ctx = twoRiders({
    stops: [
      stop(S_O, 0, 'origin', 'O', '2026-10-06T04:00:00+00:00', null, null),
      stop(S_B1, 1, 'pickup', 'B1', '2026-10-06T04:10:00+00:00', null, 600),
      stop(S_B2, 2, 'pickup', 'B2', '2026-10-06T04:21:00+00:00', null, 600),
      stop(S_C, 3, 'destination', 'C', '2026-10-06T04:32:00+00:00', null, 600),
    ],
  });
  const q = await insertQuote(ctx, fakeOsrm(), ME);
  // Before B1: P 04:05, B1 04:13, B2 04:24, CST 04:35. Between: B1 04:10, P 04:16, B2 04:27, CST 04:38.
  assert.equal(q.view.stops[1]!.stop_id, null, 'the pin goes first');
  assert.equal(q.view.campus_eta_at, '2026-10-06T04:35:00.000Z');
  assert.deepEqual(q.view.shifts, [
    { stop_id: S_B1, shift_s: 180 },
    { stop_id: S_B2, shift_s: 180 },
    { stop_id: S_C, shift_s: 180 },
  ]);
});

Deno.test('the promise: a campus arrival after it breaks it, with late_by_s', async () => {
  const q = await insertQuote(
    empty({ latest_arrival_at: '2026-10-06T04:24:30+00:00' }),
    fakeOsrm(),
    ME,
  );
  assert.equal(q.view.breaks_promise, true);
  assert.equal(q.view.late_by_s, 90);
  assert.equal((q.stored as Stored).breaks_promise, true);
});

Deno.test('from a campus: a drop-off, no campus arrival, no promise', async () => {
  const ctx = empty({
    direction: 'from_campus',
    latest_arrival_at: null,
    stops: [
      stop(S_C, 0, 'origin', 'C', '2026-10-06T04:00:00+00:00', null, null),
      stop(S_O, 1, 'destination', 'O', '2026-10-06T04:25:00+00:00', null, 1500),
    ],
  });
  const osrm = fakeOsrm();
  const q = await insertQuote(ctx, osrm, ME);
  const s = q.stored as Stored;
  assert.deepEqual(
    s.stops.map((x) => [x.kind, x.eta_at]),
    [
      ['origin', '2026-10-06T04:00:00.000Z'],
      ['dropoff', '2026-10-06T04:20:00.000Z'],
      ['destination', '2026-10-06T04:26:00.000Z'],
    ],
  );
  assert.equal(s.campus_eta_at, null);
  assert.equal(s.breaks_promise, false);
  assert.equal(s.late_by_s, null);
  assert.ok(osrm.calls.includes('route C;P'), 'the direct leg is the campus to the pin');
});

Deno.test(
  'the snap check: a pin far from a road is pin_off_road, and OSRM NoRoute too',
  async () => {
    await assert.rejects(
      insertQuote(empty(), fakeOsrm({ snap: 501 }), ME),
      (e: unknown) => e instanceof QuoteError && e.code === 'pin_off_road' && e.status === 400,
    );
    await assert.rejects(
      insertQuote(empty(), fakeOsrm({ route: new OsrmError('no_route') }), ME),
      (e: unknown) => e instanceof QuoteError && e.code === 'pin_off_road',
    );
  },
);

Deno.test('a position OSRM cannot route is dropped; the others still compete', async () => {
  const q = await insertQuote(twoRiders(), fakeOsrm({ noRouteAt: 2 }), ME);
  assert.equal(q.view.stops[1]!.stop_id, null, 'position 2 is gone, so the pin goes first');
});

Deno.test(
  'OSRM down: the straight-line estimate for the new legs, the stored legs elsewhere',
  async () => {
    const q = await insertQuote(twoRiders(), fakeOsrm({ route: new OsrmError('unavailable') }), ME);
    const s = q.stored as Stored;
    assert.equal(s.estimated, true);
    assert.equal(s.provider, 'fallback');
    assert.equal(s.osrm_dataset_version, null);
    assert.equal(s.direct_distance_m, null);
    const legs = s.stops.slice(1).map((x) => x.leg_duration_s);
    const toP = fallbackLeg(PT.O!, PT.P!).durationS;
    const pToB1 = fallbackLeg(PT.P!, PT.B1!).durationS;
    const b1ToP = fallbackLeg(PT.B1!, PT.P!).durationS;
    const pToB2 = fallbackLeg(PT.P!, PT.B2!).durationS;
    // Whatever position wins, every leg that does not touch the pin is the stored 600 s.
    const position = s.stops.findIndex((x) => x.stop_id === undefined);
    const expected =
      position === 1 ? [toP, pToB1, 600, 600] : position === 2 ? [600, b1ToP, pToB2, 600] : null;
    assert.notEqual(expected, null, `position ${String(position)}`);
    assert.deepEqual(legs, expected);
    assert.deepEqual(
      (s.route_line as { coordinates: LngLat[] }).coordinates,
      s.stops.map((x) => x.point),
      'the line is the stops in order',
    );
  },
);

// A renewed seat's stop is inserted with no legs of its own (private.renew_series_bookings), so the stored leg of the stop
// after it was measured from the stop before the insertion, not from it: with OSRM down it is the straight line, as the
// edit and the recompute already have it (edit.ts). The origin before a stop is the other kind that has no legs.
for (const mode of ['insert', 'invite'] as const) {
  Deno.test(
    `${mode}, OSRM down: the leg after a stop with no legs of its own is the straight line, not the stored one`,
    async () => {
      const ctx = twoRiders({
        stops: [
          stop(S_O, 0, 'origin', 'O', '2026-10-06T04:00:00+00:00', null, null),
          stop(
            S_B1,
            1,
            'pickup',
            'B1',
            '2026-10-06T04:10:00+00:00',
            '2026-10-06T04:10:00+00:00',
            600,
          ),
          stop(
            S_B2,
            2,
            'pickup',
            'B2',
            '2026-10-06T04:40:00+00:00',
            '2026-10-06T04:40:00+00:00',
            null,
          ),
          stop(S_C, 3, 'destination', 'C', '2026-10-06T04:51:00+00:00', null, 600),
        ],
      });
      const q = await insertQuote(ctx, fakeOsrm({ route: new OsrmError('unavailable') }), ME, mode);
      const s = q.stored as Stored;
      const at = s.stops.findIndex((x) => x.stop_id === S_C);
      assert.equal(
        s.stops[at - 1]!.stop_id,
        S_B2,
        'the pin is not between B2 and the campus in this quote',
      );
      assert.equal(s.stops[at]!.leg_duration_s, fallbackLeg(PT.B2!, PT.C!).durationS);
      assert.equal(s.stops[at]!.leg_distance_m, fallbackLeg(PT.B2!, PT.C!).distanceM);
      assert.notEqual(s.stops[at]!.leg_duration_s, 600, 'not the stored leg');
    },
  );
}

Deno.test('a snap check OSRM cannot answer falls back too', async () => {
  const q = await insertQuote(empty(), fakeOsrm({ snap: new OsrmError('unavailable') }), ME);
  assert.equal(q.view.estimated, true);
});

// Critique round 1 (B15 part 5b, G2): the last tie-break, the detour floor and the promise's edge.
Deno.test('the winner: a full tie goes to the earliest position', async () => {
  // B1 promised 04:20: before it and after it both give B1 04:20, B2 04:40, CST 04:51, no shift.
  const ctx = twoRiders();
  const t = '2026-10-06T04:20:00+00:00';
  ctx.stops[1] = stop(S_B1, 1, 'pickup', 'B1', t, t, 600);
  const q = await insertQuote(ctx, fakeOsrm(), ME);
  assert.equal(q.view.stops[1]!.stop_id, null, 'the pin goes first');
  assert.equal(q.view.campus_eta_at, '2026-10-06T04:51:00.000Z');
});

Deno.test('the detour is never below zero; a promise kept to the second is kept', async () => {
  const view = async (over: Partial<InsertContext>, road: Osrm = fakeOsrm()) =>
    (await insertQuote(empty(over), road, ME)).view;
  // A road where the stops as they are take longer than with the pin: the difference is negative.
  const fake = fakeOsrm();
  const longer: Osrm = {
    nearest: fake.nearest,
    route: async (points) => {
      const r = await fake.route(points);
      const current = points.length === 2 && points[0]!.join() === PT.O!.join();
      return current ? { ...r, legs: [{ distanceM: 99_000, durationS: 9_999 }] } : r;
    },
  };
  const v = await view({}, longer);
  assert.deepEqual([v.detour_m, v.detour_s], [0, 0]);
  const on = await view({ latest_arrival_at: '2026-10-06T04:26:00+00:00' });
  assert.deepEqual([on.breaks_promise, on.late_by_s], [false, 0]);
  const late = await view({ latest_arrival_at: '2026-10-06T04:25:59.500+00:00' });
  assert.deepEqual([late.breaks_promise, late.late_by_s], [true, 1], 'a part of a second is late');
});

// Review round 1 (B15 part 5b): a fault that is not OSRM's rejects the quote, and the direct leg's own rejection is
// handled, so it never surfaces as an unhandled rejection that would end the isolate.
Deno.test(
  'a fault in the OSRM client rejects the quote without an unhandled rejection',
  async () => {
    const faulty: Osrm = {
      nearest: () => Promise.resolve(12),
      route: () => Promise.reject(new TypeError('fixture fault')),
    };
    await assert.rejects(insertQuote(twoRiders(), faulty, ME), TypeError);
    await new Promise((resolve) => setTimeout(resolve, 10));
  },
);

Deno.test('readInsertContext refuses a shape the computation cannot trust', () => {
  const good = JSON.parse(JSON.stringify(twoRiders())) as Record<string, unknown>;
  assert.equal(readInsertContext(good).trip_id, TRIP);
  const broken: [string, (c: Record<string, unknown>) => void][] = [
    ['no stops', (c) => (c.stops = [])],
    ['origin not first', (c) => ((c.stops as { kind: string }[])[0]!.kind = 'pickup')],
    ['destination not last', (c) => ((c.stops as { kind: string }[])[3]!.kind = 'pickup')],
    ['a drop-off to a campus', (c) => ((c.stops as { kind: string }[])[1]!.kind = 'dropoff')],
    ['a bad point', (c) => ((c.request as { point: unknown }).point = [200, 1])],
    ['a bad direction', (c) => (c.direction = 'sideways')],
    ['a bad trip id', (c) => (c.trip_id = 'x')],
    ['a bad time', (c) => (c.departure_at = 'soon')],
    [
      'six stops already',
      (c) => {
        // Every kind in its place, ids unique, seqs growing, so only the count refuses it.
        type S = { id: string; seq: number };
        const [o, b1, b2, d] = c.stops as S[];
        const more = (s: S, n: number): S => ({ ...s, id: s.id.replace(/.$/, String(n)), seq: n });
        c.stops = [o, b1, b2, more(b1!, 3), more(b2!, 4), { ...d!, seq: 5 }];
      },
    ],
    ['one stop only', (c) => (c.stops = (c.stops as unknown[]).slice(0, 1))],
    ['a bad request id', (c) => ((c.request as { id: unknown }).id = 'x')],
    ['an empty request label', (c) => ((c.request as { label: unknown }).label = '')],
    ['no request', (c) => (c.request = null)],
    ['no campus point', (c) => (c.campus = { label: 'CST Mar Roukoz' })],
    ['no settings', (c) => (c.settings = null)],
    ['a holiday that is not a date string', (c) => (c.holidays = [20261008])],
    ['a fractional route count', (c) => (c.route_distance_m = 1.5)],
    ['a negative route version', (c) => (c.route_version = -1)],
    ['a time without its offset', (c) => (c.departure_at = '2026-10-06T04:00:00')],
    ['a negative leg', (c) => ((c.stops as { leg_duration_s: unknown }[])[1]!.leg_duration_s = -1)],
    [
      'a promise on the origin',
      (c) => ((c.stops as { promised_at: unknown }[])[0]!.promised_at = '2026-10-06T04:00:00Z'),
    ],
    ['a bad stop id', (c) => ((c.stops as { id: unknown }[])[2]!.id = 'x')],
    // Critique round 1 (B15 part 5b, G1): the stop ids, the seq order and the settings the computation reads.
    ['two stops with one id', (c) => ((c.stops as { id: unknown }[])[2]!.id = S_B1)],
    ['a seq that is not a count', (c) => ((c.stops as { seq: unknown }[])[1]!.seq = 'x')],
    ['seqs out of order', (c) => ((c.stops as { seq: unknown }[])[2]!.seq = 1)],
    ['no campus label', (c) => (c.campus = { point: PT.C })],
    ['a setting missing', (c) => (c.settings = { ...(c.settings as object), slice_s: undefined })],
    ['a negative setting', (c) => (c.settings = { ...(c.settings as object), dwell_s: -1 })],
    ['no dataset version', (c) => (c.settings = { ...(c.settings as object), dataset_version: 7 })],
    [
      'no time-of-day factors',
      (c) => (c.settings = { ...(c.settings as object), tod_factors: null }),
    ],
  ];
  for (const [name, edit] of broken) {
    const c = JSON.parse(JSON.stringify(twoRiders())) as Record<string, unknown>;
    edit(c);
    assert.throws(() => readInsertContext(c), Error, name);
  }
});

Deno.test('readInsertContext refuses an empty stop label (the store would)', () => {
  const c = JSON.parse(JSON.stringify(twoRiders())) as { stops: { label: string }[] };
  c.stops[1]!.label = '';
  assert.throws(() => readInsertContext(c), Error);
});

Deno.test(
  'readInsertContext takes a trip from a campus with its drop-offs, and refuses a non-object',
  () => {
    const c = JSON.parse(JSON.stringify(twoRiders())) as {
      direction: string;
      latest_arrival_at: string | null;
      stops: { kind: string; promised_at: string | null }[];
    };
    c.direction = 'from_campus';
    c.latest_arrival_at = null;
    for (const s of c.stops.slice(1, -1)) {
      s.kind = 'dropoff';
      s.promised_at = null;
    }
    assert.equal(readInsertContext(c).direction, 'from_campus');
    c.stops[1]!.promised_at = '2026-10-06T04:10:00Z';
    assert.throws(() => readInsertContext(c), Error, 'a promise on a drop-off');
    for (const raw of [null, 'context', 42, undefined]) {
      assert.throws(() => readInsertContext(raw), Error);
    }
  },
);
