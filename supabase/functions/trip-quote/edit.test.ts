// edit.ts (B36 part 3c; 03 §3.7, §3.8, §4.3): trip-quote's mode `edit`, the driver's quote for moving a scheduled
// trip's departure. The trip keeps its stops and their order; one OSRM route through them, the ETA chain run again
// from the new departure with no promise to wait for (an explicit edit may move a pickup earlier, §3.8 step 4), and
// the stored shape svc.store_edit_quote takes: every live stop by its id, the campus time the last stop's.
import assert from 'node:assert/strict';
import { fallbackLeg } from '../_shared/geo.ts';
import type { Osrm } from '../_shared/osrm.ts';
import { editQuote, readEditContext, type EditContext } from './edit.ts';
import {
  EARLIER,
  ME,
  STOP,
  TRIP,
  context,
  downOsrm,
  legOsrm,
  quote,
  times,
} from './edit-fixtures.ts';

Deno.test(
  'the stored quote: mode edit, the trip and its version, every live stop by its id in order',
  async () => {
    const { stored } = await quote();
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

Deno.test('breaking the promise: a later departure, with how late', async () => {
  const late = await quote(
    { latest_arrival_at: '2026-10-06T04:30:00+00:00' },
    new Date('2026-10-06T04:10:00Z'),
  );
  assert.equal(late.stored.breaks_promise, true);
  assert.ok((late.stored.late_by_s as number) > 0);
  assert.equal(late.view.breaks_promise, true);
  const fine = await quote();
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
  const same = await quote({ route_distance_m: 16_000, route_duration_s: 1_600 });
  assert.equal(same.stored.detour_m, 0);
  assert.equal(same.stored.detour_s, 0);
  const shorter = await quote({ route_distance_m: 99_000, route_duration_s: 9_000 });
  assert.equal(shorter.stored.detour_m, 0, 'never below zero (the table checks it)');
  assert.equal(shorter.stored.detour_s, 0);
  assert.equal(shorter.stored.distance_m, 16_000);
  assert.equal(shorter.stored.duration_s, 1_600);
});

Deno.test('OSRM down: the stored legs, an estimate from the fallback provider', async () => {
  const { stored, view } = await quote({}, EARLIER, downOsrm);
  assert.equal(stored.provider, 'fallback');
  assert.equal(stored.estimated, true);
  assert.equal(view.estimated, true);
  assert.equal(stored.osrm_dataset_version, null);
  assert.equal(stored.duration_s, 1_600, 'the stored legs, as 04 §3.7 says');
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

Deno.test('a leg is timed slice by slice: the factor changes inside a long leg', async () => {
  const base = context();
  const window = {
    windows: [{ days: [1, 2, 3, 4, 5], start: '06:00', end: '07:00', factor: 1.5 }],
    otherwise: 1,
  };
  const at = (slice_s: number) =>
    editQuote(
      { ...base, settings: { ...base.settings, tod_factors: window, slice_s } },
      EARLIER,
      legOsrm,
      ME,
    );
  // Leaving at 06:50 in Beirut, ten minutes of the busy window are left.
  assert.deepEqual(times((await at(100)).stored.stops), [
    '2026-10-06T03:50:00.000Z',
    '2026-10-06T04:06:40.000Z',
    '2026-10-06T04:21:00.000Z',
  ]);
  assert.deepEqual(times((await at(900)).stored.stops), [
    '2026-10-06T03:50:00.000Z',
    '2026-10-06T04:10:00.000Z',
    '2026-10-06T04:24:20.000Z',
  ]);
});

Deno.test('late by whole seconds, and arriving exactly on the promise is not late', async () => {
  const depart = new Date('2026-10-06T04:10:00Z'); // reaches the campus at 04:37:40
  const late = await quote({ latest_arrival_at: '2026-10-06T04:30:00+00:00' }, depart);
  assert.equal(late.stored.late_by_s, 460);
  assert.equal(late.view.late_by_s, 460);
  const on = await quote({ latest_arrival_at: '2026-10-06T04:37:40+00:00' }, depart);
  assert.equal(on.stored.breaks_promise, false);
  assert.equal(on.stored.late_by_s, 0);
  const second = await quote({ latest_arrival_at: '2026-10-06T04:37:39+00:00' }, depart);
  assert.equal(second.stored.breaks_promise, true, 'one second after the promise');
  assert.equal(second.stored.late_by_s, 1);
  const half = await quote({ latest_arrival_at: '2026-10-06T04:37:39.500+00:00' }, depart);
  assert.equal(
    half.stored.late_by_s,
    1,
    'half a second late is a second late, never 0 while breaking',
  );
});

Deno.test(
  'a positive detour against the current totals, and totals missing from the trip',
  async () => {
    const longer = await quote({ route_distance_m: 10_000, route_duration_s: 1_000 });
    assert.equal(longer.stored.detour_m, 6_000);
    assert.equal(longer.stored.detour_s, 600);
    // No totals: the sum of the stored legs (8 km and 800 s twice) is the trip as it runs.
    const none = await quote({ route_distance_m: null, route_duration_s: null });
    assert.equal(none.stored.detour_m, 0);
    assert.equal(none.stored.detour_s, 0);
  },
);

const fromCampus = (): Partial<EditContext> => ({
  direction: 'from_campus',
  stops: context().stops.map((s) => ({
    ...s,
    kind: s.kind === 'pickup' ? 'dropoff' : s.kind,
    promised_at: null,
  })),
});

Deno.test('from a campus: the drop-off dwell counts, and a stored promise is ignored', async () => {
  const { stored } = await quote({
    ...fromCampus(),
    latest_arrival_at: '2026-10-06T03:00:00+00:00',
  });
  assert.equal(times(stored.stops)[2], '2026-10-06T04:17:40.000Z');
  assert.equal(stored.breaks_promise, false);
  assert.equal(stored.late_by_s, null);
});

Deno.test('OSRM down: half a stored leg is a straight-line estimate of that leg', async () => {
  const stops = context().stops.map((s) => (s.seq === 2 ? { ...s, leg_duration_s: null } : s));
  const { stored } = await quote({ stops }, EARLIER, downOsrm);
  const legs = stored.stops as { leg_distance_m?: number }[];
  assert.deepEqual([legs[1]!.leg_distance_m, legs[2]!.leg_distance_m], [8_000, 11_574]);
});

Deno.test('a wrong number of legs is the estimate; any other fault is raised', async () => {
  const legs = (n: number): Osrm => ({
    ...legOsrm,
    route: async (points) => ({
      ...(await legOsrm.route(points)),
      legs: Array.from({ length: n }, () => ({ distanceM: 8_000, durationS: 800 })),
    }),
  });
  for (const n of [1, 3])
    assert.equal((await quote({}, EARLIER, legs(n))).stored.estimated, true, `${String(n)} legs`);
  const broken: Osrm = { ...legOsrm, route: () => Promise.reject(new Error('boom')) };
  await assert.rejects(quote({}, EARLIER, broken), /boom/);
});

// private.release_booking only marks a removed pickup, so the live seqs have a gap, and the stored leg of the stop after
// the gap starts at the removed stop. With OSRM down that leg is not the live route's: it is the straight line (04 §3.7).
Deno.test(
  'OSRM down after a pickup was removed: the leg after the gap is the straight line, a contiguous leg its stored value',
  async () => {
    const fixture = context().stops;
    const gap = fixture.map((s) =>
      s.seq === 2 ? { ...s, seq: 3, leg_distance_m: 2_000, leg_duration_s: 200 } : s,
    );
    const { stored } = await quote({ stops: gap }, EARLIER, downOsrm);
    const legs = stored.stops as { leg_distance_m?: number; leg_duration_s?: number }[];
    const line = fallbackLeg(fixture[1]!.point, fixture[2]!.point);
    assert.deepEqual([legs[1]!.leg_distance_m, legs[1]!.leg_duration_s], [8_000, 800]);
    assert.deepEqual(
      [legs[2]!.leg_distance_m, legs[2]!.leg_duration_s],
      [line.distanceM, line.durationS],
    );
    assert.equal(stored.distance_m, 8_000 + line.distanceM);
    assert.equal(stored.estimated, true);
  },
);

Deno.test('with OSRM up a gap changes nothing', async () => {
  const gap = context().stops.map((s) => (s.seq === 2 ? { ...s, seq: 3 } : s));
  const withGap = await quote({ stops: gap }, EARLIER, legOsrm);
  const without = await quote({}, EARLIER, legOsrm);
  assert.equal(withGap.stored.distance_m, without.stored.distance_m);
  assert.equal(withGap.stored.provider, 'osrm');
});

Deno.test(
  'OSRM down, the gap right after the origin: that leg is the line, the next keeps its stored value',
  async () => {
    const fixture = context().stops;
    const gap = fixture.map((s) => (s.seq === 0 ? s : { ...s, seq: s.seq + 1 }));
    const { stored } = await quote({ stops: gap }, EARLIER, downOsrm);
    const legs = stored.stops as { leg_distance_m?: number }[];
    const line = fallbackLeg(fixture[0]!.point, fixture[1]!.point);
    assert.deepEqual([legs[1]!.leg_distance_m, legs[2]!.leg_distance_m], [line.distanceM, 8_000]);
  },
);
