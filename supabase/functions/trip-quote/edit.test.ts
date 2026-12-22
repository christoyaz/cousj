// edit.ts (B36 part 3c; 03 §3.7, §3.8, §4.3): trip-quote's mode `edit`, the driver's quote for moving a scheduled
// trip's departure. The trip keeps its stops and their order; one OSRM route through them, the ETA chain run again
// from the new departure with no promise to wait for (an explicit edit may move a pickup earlier, §3.8 step 4), and
// the stored shape svc.store_edit_quote takes: every live stop by its id, the campus time the last stop's.
import assert from 'node:assert/strict';
import { OsrmError, type Osrm } from '../_shared/osrm.ts';
import { editQuote, readEditContext, type EditContext } from './edit.ts';

const TRIP = '7a000000-0000-4000-8000-000000000001';
const ME = '5b000000-0000-4000-8000-000000000001';
const STOP = (n: number) => `50000000-0000-4000-8000-00000000000${String(n)}`;

/** Every leg 800 s and 8 km, whatever its ends. */
const legOsrm: Osrm = {
  nearest: () => Promise.resolve(10),
  route: (points) => {
    const legs = points.slice(1).map(() => ({ distanceM: 8_000, durationS: 800 }));
    return Promise.resolve({
      distanceM: 8_000 * legs.length,
      durationS: 800 * legs.length,
      legs,
      line: points,
    });
  },
};
const downOsrm: Osrm = {
  nearest: () => Promise.reject(new OsrmError('unavailable')),
  route: () => Promise.reject(new OsrmError('unavailable')),
};

function context(over: Partial<EditContext> = {}): EditContext {
  return {
    campus: { point: [35.5635, 33.8654], label: 'CST Mar Roukoz' },
    settings: {
      tod_factors: { windows: [], otherwise: 1 },
      slice_s: 900,
      dwell_s: 60,
      max_snap_m: 500,
      min_distance_m: 1000,
      simplify_tolerance_m: 0,
      dataset_version: '2026-12-01',
    },
    holidays: [],
    trip_id: TRIP,
    route_version: 3,
    direction: 'to_campus',
    departure_at: '2026-10-06T04:00:00+00:00',
    latest_arrival_at: '2026-10-06T05:00:00+00:00',
    route_distance_m: 16_000,
    route_duration_s: 1_600,
    stops: [
      {
        id: STOP(0),
        seq: 0,
        kind: 'origin',
        point: [35.6, 33.95],
        label: 'Fixture O',
        planned_eta_at: '2026-10-06T04:00:00+00:00',
        promised_at: null,
        leg_distance_m: null,
        leg_duration_s: null,
      },
      {
        id: STOP(1),
        seq: 1,
        kind: 'pickup',
        point: [35.595, 33.935],
        label: 'Dbayeh',
        planned_eta_at: '2026-10-06T04:13:20+00:00',
        promised_at: '2026-10-06T04:13:20+00:00',
        leg_distance_m: 8_000,
        leg_duration_s: 800,
      },
      {
        id: STOP(9),
        seq: 2,
        kind: 'destination',
        point: [35.5635, 33.8654],
        label: 'CST Mar Roukoz',
        planned_eta_at: '2026-10-06T04:27:20+00:00',
        promised_at: null,
        leg_distance_m: 8_000,
        leg_duration_s: 800,
      },
    ],
    ...over,
  };
}

const EARLIER = new Date('2026-10-06T03:50:00Z');

Deno.test(
  'the stored quote: mode edit, the trip and its version, every live stop by its id in order',
  async () => {
    const { stored } = await editQuote(context(), EARLIER, legOsrm, ME);
    assert.equal(stored.mode, 'edit');
    assert.equal(stored.trip_id, TRIP);
    assert.equal(stored.route_version, 3);
    assert.equal(stored.requested_by, ME);
    assert.match(String(stored.inputs_hash), /^[0-9a-f]{64}$/);
    const stops = stored.stops as Record<string, unknown>[];
    assert.deepEqual(
      stops.map((s) => [s.seq, s.kind, s.stop_id]),
      [
        [0, 'origin', STOP(0)],
        [1, 'pickup', STOP(1)],
        [2, 'destination', STOP(9)],
      ],
    );
    assert.deepEqual(stops[1]!.point, [35.595, 33.935], 'each stop keeps its own point');
    assert.ok(!('leg_distance_m' in stops[0]!), 'the origin has no leg');
    assert.equal(stops[1]!.leg_duration_s, 800);
    assert.ok(
      stops.every((s) => !('promised_at' in s)),
      'a stored edit stop carries no promise',
    );
    for (const k of ['shifts', 'subject_request_id', 'base_distance_m', 'direct_distance_m'])
      assert.ok(!(k in stored), `${k} is not part of an edit quote`);
  },
);

Deno.test(
  'the first stop is the new departure and the campus time is the last stop`s',
  async () => {
    const { stored, view } = await editQuote(context(), EARLIER, legOsrm, ME);
    const stops = stored.stops as { eta_at: string }[];
    assert.equal(stops[0]!.eta_at, '2026-10-06T03:50:00.000Z');
    assert.equal(stored.campus_eta_at, stops[2]!.eta_at, 'the store compares the two exactly');
    assert.equal(view.arrival_at, stops[2]!.eta_at);
    const times = stops.map((s) => Date.parse(s.eta_at));
    assert.ok(times[1]! - times[0]! >= 800_000 && times[2]! - times[1]! >= 800_000);
  },
);

Deno.test('no promise to wait for: the pickup moves earlier with the departure', async () => {
  const { stored } = await editQuote(context(), EARLIER, legOsrm, ME);
  const pickup = (stored.stops as { eta_at: string }[])[1]!;
  assert.ok(
    Date.parse(pickup.eta_at) < Date.parse('2026-10-06T04:13:20Z'),
    'before its old promise',
  );
});

Deno.test('shifts are against each stop`s planned time, whole seconds', async () => {
  const { view } = await editQuote(context(), EARLIER, legOsrm, ME);
  assert.equal(view.shifts.length, 3);
  assert.deepEqual(
    view.shifts.map((s) => s.stop_id),
    [STOP(0), STOP(1), STOP(9)],
  );
  assert.ok(view.shifts.every((s) => Number.isInteger(s.shift_s)));
  assert.equal(view.shifts[0]!.shift_s, -600, 'the origin moved ten minutes earlier');
});

Deno.test('breaking the promise: a later departure, with how late', async () => {
  const late = await editQuote(
    context({ latest_arrival_at: '2026-10-06T04:30:00+00:00' }),
    new Date('2026-10-06T04:10:00Z'),
    legOsrm,
    ME,
  );
  assert.equal(late.stored.breaks_promise, true);
  assert.ok((late.stored.late_by_s as number) > 0);
  assert.equal(late.view.breaks_promise, true);
  const fine = await editQuote(context(), EARLIER, legOsrm, ME);
  assert.equal(fine.stored.breaks_promise, false);
  assert.equal(fine.stored.late_by_s, 0);
});

Deno.test('from a campus: no campus time, no promise, drop-offs between the ends', async () => {
  const ctx = context({
    direction: 'from_campus',
    latest_arrival_at: null,
    stops: context().stops.map((s) => ({
      ...s,
      kind: s.kind === 'pickup' ? 'dropoff' : s.kind,
      promised_at: null,
    })),
  });
  const { stored, view } = await editQuote(ctx, EARLIER, legOsrm, ME);
  assert.equal(stored.campus_eta_at, null);
  assert.equal(stored.breaks_promise, false);
  assert.equal(stored.late_by_s, null);
  assert.equal(view.late_by_s, null);
  assert.equal((stored.stops as { kind: string }[])[1]!.kind, 'dropoff');
});

Deno.test('the detour is against the trip`s current totals and never below zero', async () => {
  const same = await editQuote(
    context({ route_distance_m: 16_000, route_duration_s: 1_600 }),
    EARLIER,
    legOsrm,
    ME,
  );
  assert.equal(same.stored.detour_m, 0);
  assert.equal(same.stored.detour_s, 0);
  const shorter = await editQuote(
    context({ route_distance_m: 99_000, route_duration_s: 9_000 }),
    EARLIER,
    legOsrm,
    ME,
  );
  assert.equal(shorter.stored.detour_m, 0, 'never below zero (the table checks it)');
  assert.equal(shorter.stored.distance_m, 16_000);
  assert.equal(shorter.stored.duration_s, 1_600);
});

Deno.test('OSRM down: the stored legs, an estimate from the fallback provider', async () => {
  const { stored, view } = await editQuote(context(), EARLIER, downOsrm, ME);
  assert.equal(stored.provider, 'fallback');
  assert.equal(stored.estimated, true);
  assert.equal(view.estimated, true);
  assert.equal(stored.osrm_dataset_version, null);
  assert.equal(stored.duration_s, 1_600, 'the stored legs, as 04 §3.7 says');
});

Deno.test('OSRM answering: provider osrm and the dataset version', async () => {
  const { stored } = await editQuote(context(), EARLIER, legOsrm, ME);
  assert.equal(stored.provider, 'osrm');
  assert.equal(stored.estimated, false);
  assert.equal(stored.osrm_dataset_version, '2026-12-01');
});

Deno.test('the hash names the trip, version, departure and asker', async () => {
  const a = await editQuote(context(), EARLIER, legOsrm, ME);
  const b = await editQuote(context(), new Date('2026-10-06T03:40:00Z'), legOsrm, ME);
  const c = await editQuote(context(), EARLIER, legOsrm, '5b000000-0000-4000-8000-000000000004');
  const d = await editQuote(context({ route_version: 4 }), EARLIER, legOsrm, ME);
  assert.equal(new Set([a, b, c, d].map((q) => q.stored.inputs_hash)).size, 4);
});

Deno.test('the context reader: up to six stops, no request, a fault on anything else', () => {
  const base = context();
  assert.doesNotThrow(() => readEditContext(base));
  const more = (n: number) => {
    const mid = Array.from({ length: n }, (_, i) => ({
      ...base.stops[1]!,
      id: STOP(3 + i),
      seq: 1 + i,
    }));
    return { ...base, stops: [base.stops[0]!, ...mid, { ...base.stops[2]!, seq: n + 1 }] };
  };
  assert.doesNotThrow(() => readEditContext(more(4)), 'a full car: two ends and four passengers');
  assert.throws(() => readEditContext(more(5)), /stops/);
  assert.throws(() => readEditContext({ ...base, stops: [base.stops[0]!] }), /stops/);
  assert.throws(() => readEditContext({ ...base, route_version: -1 }), /route_version/);
  assert.throws(() => readEditContext({ ...base, direction: 'sideways' }), /direction/);
  assert.throws(() => readEditContext(null), /object/);
  assert.throws(
    () =>
      readEditContext({
        ...base,
        stops: [base.stops[0]!, { ...base.stops[1]!, kind: 'dropoff' }, base.stops[2]!],
      }),
    /stop/,
    'a drop-off on a trip to a campus',
  );
});

// Review round 1 (Opus): the tests above pass with the times, the lateness, the detour and the fallback broken,
// so these pin them to exact numbers.
const times = (stops: unknown): string[] => (stops as { eta_at: string }[]).map((s) => s.eta_at);

Deno.test('the times are exact: each leg, then the 60 s pick-up dwell', async () => {
  const { stored, view } = await editQuote(context(), EARLIER, legOsrm, ME);
  assert.deepEqual(times(stored.stops), [
    '2026-10-06T03:50:00.000Z',
    '2026-10-06T04:03:20.000Z',
    '2026-10-06T04:17:40.000Z',
  ]);
  assert.equal(view.arrival_at, '2026-10-06T04:17:40.000Z');
  assert.equal(stored.campus_eta_at, '2026-10-06T04:17:40.000Z');
});

Deno.test(
  'the time-of-day factors and the holiday calendar move the times (the day counts as a Sunday)',
  async () => {
    const busy = {
      windows: [{ days: [1, 2, 3, 4, 5], start: '06:00', end: '09:00', factor: 1.5 }],
      otherwise: 1,
    };
    const base = context();
    const plain = await editQuote(
      { ...base, settings: { ...base.settings, tod_factors: busy } },
      EARLIER, // 06:50 in Beirut on a Tuesday
      legOsrm,
      ME,
    );
    // 800 s legs become 1200 s inside the window.
    assert.equal(times(plain.stored.stops)[1], '2026-10-06T04:10:00.000Z');
    const holiday = await editQuote(
      { ...base, settings: { ...base.settings, tod_factors: busy }, holidays: ['2026-10-06'] },
      EARLIER,
      legOsrm,
      ME,
    );
    assert.equal(
      times(holiday.stored.stops)[1],
      '2026-10-06T04:03:20.000Z',
      'a holiday is not a weekday',
    );
  },
);

Deno.test('a leg longer than the slice is timed slice by slice', async () => {
  const base = context();
  const sliced = await editQuote(
    { ...base, settings: { ...base.settings, slice_s: 100 } },
    EARLIER,
    legOsrm,
    ME,
  );
  const whole = await editQuote(context(), EARLIER, legOsrm, ME);
  assert.ok(times(sliced.stored.stops).every((t) => typeof t === 'string'));
  assert.equal(
    sliced.view.arrival_at,
    whole.view.arrival_at,
    'a flat factor makes the slices add up the same',
  );
});

Deno.test('late by whole seconds, and arriving exactly on the promise is not late', async () => {
  const depart = new Date('2026-10-06T04:10:00Z'); // reaches the campus at 04:37:40
  const late = await editQuote(
    context({ latest_arrival_at: '2026-10-06T04:30:00+00:00' }),
    depart,
    legOsrm,
    ME,
  );
  assert.equal(late.stored.late_by_s, 460);
  assert.equal(late.view.late_by_s, 460);
  const on = await editQuote(
    context({ latest_arrival_at: '2026-10-06T04:37:40+00:00' }),
    depart,
    legOsrm,
    ME,
  );
  assert.equal(on.stored.breaks_promise, false);
  assert.equal(on.stored.late_by_s, 0);
  const second = await editQuote(
    context({ latest_arrival_at: '2026-10-06T04:37:39+00:00' }),
    depart,
    legOsrm,
    ME,
  );
  assert.equal(second.stored.breaks_promise, true, 'one second after the promise');
  assert.equal(second.stored.late_by_s, 1);
});

Deno.test(
  'a positive detour against the current totals, and totals missing from the trip',
  async () => {
    const longer = await editQuote(
      context({ route_distance_m: 10_000, route_duration_s: 1_000 }),
      EARLIER,
      legOsrm,
      ME,
    );
    assert.equal(longer.stored.detour_m, 6_000);
    assert.equal(longer.stored.detour_s, 600);
    // No totals: the sum of the stored legs (8 km and 800 s twice) is the trip as it runs.
    const none = await editQuote(
      context({ route_distance_m: null, route_duration_s: null }),
      EARLIER,
      legOsrm,
      ME,
    );
    assert.equal(none.stored.detour_m, 0);
    assert.equal(none.stored.detour_s, 0);
  },
);

Deno.test(
  'OSRM down: a missing stored leg is a straight-line estimate, the line is the stops',
  async () => {
    const base = context();
    const ctx = context({
      stops: base.stops.map((s) =>
        s.seq === 2 ? { ...s, leg_distance_m: null, leg_duration_s: null } : s,
      ),
    });
    const { stored } = await editQuote(ctx, EARLIER, downOsrm, ME);
    const stops = stored.stops as { leg_distance_m?: number; leg_duration_s?: number }[];
    assert.equal(stops[1]!.leg_distance_m, 8_000, 'a stored leg is kept');
    // Dbayeh to CST: about 8 km straight, times 1.4, at 30 km/h.
    const fromStops = stops[2]!.leg_distance_m!;
    assert.ok(
      fromStops > 5_000 && fromStops < 20_000 && fromStops !== 8_000,
      `estimated ${String(fromStops)}`,
    );
    assert.equal(stops[2]!.leg_duration_s, Math.ceil(fromStops / (30_000 / 3_600)));
    assert.deepEqual((stored.route_line as { coordinates: number[][] }).coordinates, [
      [35.6, 33.95],
      [35.595, 33.935],
      [35.5635, 33.8654],
    ]);
  },
);

Deno.test(
  'a route with the wrong number of legs is the estimate; any other fault is raised',
  async () => {
    const short: Osrm = {
      nearest: () => Promise.resolve(10),
      route: (points) =>
        Promise.resolve({
          distanceM: 8_000,
          durationS: 800,
          legs: [{ distanceM: 8_000, durationS: 800 }],
          line: points,
        }),
    };
    const { stored } = await editQuote(context(), EARLIER, short, ME);
    assert.equal(stored.estimated, true);
    const broken: Osrm = {
      nearest: () => Promise.resolve(10),
      route: () => Promise.reject(new Error('boom')),
    };
    await assert.rejects(editQuote(context(), EARLIER, broken, ME), /boom/);
  },
);

Deno.test(
  'the stored stops, line and legs are exactly the trip`s, and a dataset not yet built is none',
  async () => {
    const base = context();
    const { stored } = await editQuote(
      { ...base, settings: { ...base.settings, dataset_version: 'unset' } },
      EARLIER,
      legOsrm,
      ME,
    );
    assert.equal(stored.osrm_dataset_version, null);
    assert.deepEqual(stored.stops, [
      {
        seq: 0,
        kind: 'origin',
        stop_id: STOP(0),
        point: [35.6, 33.95],
        label: 'Fixture O',
        eta_at: '2026-10-06T03:50:00.000Z',
      },
      {
        seq: 1,
        kind: 'pickup',
        stop_id: STOP(1),
        point: [35.595, 33.935],
        label: 'Dbayeh',
        eta_at: '2026-10-06T04:03:20.000Z',
        leg_distance_m: 8_000,
        leg_duration_s: 800,
      },
      {
        seq: 2,
        kind: 'destination',
        stop_id: STOP(9),
        point: [35.5635, 33.8654],
        label: 'CST Mar Roukoz',
        eta_at: '2026-10-06T04:17:40.000Z',
        leg_distance_m: 8_000,
        leg_duration_s: 800,
      },
    ]);
    assert.deepEqual(stored.route_line, {
      type: 'LineString',
      coordinates: [
        [35.6, 33.95],
        [35.595, 33.935],
        [35.5635, 33.8654],
      ],
    });
  },
);

Deno.test('the line is simplified by the setting', async () => {
  const base = context();
  const straight: Osrm = {
    nearest: () => Promise.resolve(10),
    route: (points) =>
      Promise.resolve({
        distanceM: 16_000,
        durationS: 1_600,
        legs: points.slice(1).map(() => ({ distanceM: 8_000, durationS: 800 })),
        // A bend of a few metres inside a straight run.
        line: [points[0]!, [35.5975, 33.9425 + 0.00001], points[1]!, points[2]!],
      }),
  };
  const { stored } = await editQuote(
    { ...base, settings: { ...base.settings, simplify_tolerance_m: 50 } },
    EARLIER,
    straight,
    ME,
  );
  const kept = (stored.route_line as { coordinates: number[][] }).coordinates;
  assert.ok(kept.length < 4, 'the near-straight vertex is dropped');
  assert.deepEqual(kept[0], [35.6, 33.95]);
  assert.deepEqual(kept[kept.length - 1], [35.5635, 33.8654]);
});

Deno.test('the member`s view holds only what M30 shows: no point, no label, no asker', async () => {
  const { view } = await editQuote(context(), EARLIER, legOsrm, ME);
  assert.deepEqual(Object.keys(view).sort(), [
    'arrival_at',
    'breaks_promise',
    'campus_eta_at',
    'departure_at',
    'estimated',
    'late_by_s',
    'route',
    'route_version',
    'shifts',
    'stops',
  ]);
  for (const s of view.stops)
    assert.deepEqual(Object.keys(s).sort(), ['eta_at', 'kind', 'seq', 'stop_id']);
  assert.ok(view.route.length > 0);
  assert.equal(view.route_version, 3);
  assert.equal(view.departure_at, '2026-10-06T03:50:00.000Z');
});
