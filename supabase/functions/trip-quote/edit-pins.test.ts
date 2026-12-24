// edit.ts (B36 part 3c): what the stored quote and the member's view hold, pinned to exact values. The estimate from
// the stored legs, the line OSRM drew and its polyline, the shifts, the view's keys, the from-campus times and the
// hash. Each of 69 one-line mutations of edit.ts turns a test of this file or of edit.test.ts red (review round 2).
import assert from 'node:assert/strict';
import { encodePolyline } from '../_shared/geo.ts';
import type { Osrm } from '../_shared/osrm.ts';
import { editQuote } from './edit.ts';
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
  const { stored, view } = await editQuote(
    { ...base, settings: { ...base.settings, simplify_tolerance_m: 50 } },
    EARLIER,
    straight,
    ME,
  );
  const kept = (stored.route_line as { coordinates: [number, number][] }).coordinates;
  assert.ok(kept.length < 4, 'the near-straight vertex is dropped');
  assert.equal(view.route, encodePolyline(kept), 'the view shows the simplified line');
  assert.deepEqual(kept[0], [35.6, 33.95]);
  assert.deepEqual(kept[kept.length - 1], [35.5635, 33.8654]);
});

Deno.test(
  'the view: each stop by its id, kind and exact time; the shifts against each planned time',
  async () => {
    const { view } = await quote();
    assert.deepEqual(view.stops, [
      { seq: 0, kind: 'origin', stop_id: STOP(0), eta_at: '2026-10-06T03:50:00.000Z' },
      { seq: 1, kind: 'pickup', stop_id: STOP(1), eta_at: '2026-10-06T04:03:20.000Z' },
      { seq: 2, kind: 'destination', stop_id: STOP(9), eta_at: '2026-10-06T04:17:40.000Z' },
    ]);
    assert.deepEqual(view.shifts, [
      { stop_id: STOP(0), shift_s: -600 },
      { stop_id: STOP(1), shift_s: -600 },
      { stop_id: STOP(9), shift_s: -580 },
    ]);
    assert.equal(view.campus_eta_at, '2026-10-06T04:17:40.000Z');
  },
);

Deno.test('shifts are rounded to the second and skip a stop with no planned time', async () => {
  const base = context();
  const stops = base.stops
    .map((s) =>
      s.seq === 0
        ? { ...s, planned_eta_at: '2026-10-06T04:00:00.400+00:00' } // -600.4 s: round, never floor
        : s.seq === 1
          ? { ...s, planned_eta_at: '2026-10-06T04:13:19.600+00:00' } // -599.6 s: round, never ceil or trunc
          : { ...s, planned_eta_at: null },
    )
    .map((s) => (s.seq === 1 ? { ...s, promised_at: '2026-10-06T04:30:00+00:00' } : s));
  const { view } = await editQuote({ ...base, stops }, EARLIER, legOsrm, ME);
  assert.deepEqual(view.shifts, [
    { stop_id: STOP(0), shift_s: -600 },
    { stop_id: STOP(1), shift_s: -600 },
  ]);
});

Deno.test(
  'from a campus: the times, the drop-off dwell, and the arrival is the last drop-off',
  async () => {
    const base = context();
    const ctx = context({
      direction: 'from_campus',
      latest_arrival_at: null,
      stops: base.stops.map((s) => ({
        ...s,
        kind: s.kind === 'pickup' ? 'dropoff' : s.kind,
        promised_at: null,
      })),
    });
    const { stored, view } = await editQuote(ctx, EARLIER, legOsrm, ME);
    assert.deepEqual(times(stored.stops), [
      '2026-10-06T03:50:00.000Z',
      '2026-10-06T04:03:20.000Z',
      '2026-10-06T04:17:40.000Z',
    ]);
    assert.equal(view.arrival_at, '2026-10-06T04:17:40.000Z');
    assert.equal(view.campus_eta_at, null);
  },
);

Deno.test('the route is what OSRM drew, simplified, and its polyline is the view`s', async () => {
  const drawn: Osrm = {
    nearest: () => Promise.resolve(10),
    route: (points) =>
      Promise.resolve({
        distanceM: 16_000,
        durationS: 1_600,
        legs: points.slice(1).map(() => ({ distanceM: 8_000, durationS: 800 })),
        line: [
          [-120.2, 38.5],
          [-120.95, 40.7],
        ],
      }),
  };
  const { stored, view } = await editQuote(context(), EARLIER, drawn, ME);
  assert.deepEqual(stored.route_line, {
    type: 'LineString',
    coordinates: [
      [-120.2, 38.5],
      [-120.95, 40.7],
    ],
  });
  assert.equal(
    view.route,
    '_p~iF~ps|U_ulLnnqC',
    'the encoded polyline of the stored line, precision 5',
  );
});

Deno.test(
  'no simplification when the tolerance is zero; a version that is not a dataset name is none',
  async () => {
    const base = context();
    const bend: Osrm = {
      nearest: () => Promise.resolve(10),
      route: (points) =>
        Promise.resolve({
          distanceM: 16_000,
          durationS: 1_600,
          legs: points.slice(1).map(() => ({ distanceM: 8_000, durationS: 800 })),
          line: [points[0]!, [35.5975, 33.9425 + 0.00001], points[1]!, points[2]!],
        }),
    };
    const kept = await editQuote(base, EARLIER, bend, ME);
    assert.equal((kept.stored.route_line as { coordinates: unknown[] }).coordinates.length, 4);
    const bad = await editQuote(
      { ...base, settings: { ...base.settings, dataset_version: 'not a dataset!' } },
      EARLIER,
      legOsrm,
      ME,
    );
    assert.equal(bad.stored.osrm_dataset_version, null);
  },
);

Deno.test(
  'more legs than stops is no route either; the version and the dataset are the trip`s and the setting`s',
  async () => {
    const many: Osrm = {
      nearest: () => Promise.resolve(10),
      route: (points) =>
        Promise.resolve({
          distanceM: 24_000,
          durationS: 2_400,
          legs: [1, 2, 3].map(() => ({ distanceM: 8_000, durationS: 800 })),
          line: points,
        }),
    };
    assert.equal((await editQuote(context(), EARLIER, many, ME)).stored.estimated, true);
    const four = await quote({ route_version: 4 });
    assert.equal(four.stored.route_version, 4);
    assert.equal(four.view.route_version, 4);
  },
);

Deno.test(
  'the hash is the sha-256 of the tag, trip, version, departure, dataset and asker',
  async () => {
    const { stored } = await quote();
    const bytes = new TextEncoder().encode(
      JSON.stringify(['edit', TRIP, 3, '2026-10-06T03:50:00.000Z', '2026-12-01', ME]),
    );
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    assert.equal(
      stored.inputs_hash,
      Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join(''),
    );
  },
);

Deno.test(
  'a from-campus trip has no promise even if one were stored; half a stored leg is no leg',
  async () => {
    const base = context();
    const from = await quote({
      direction: 'from_campus',
      latest_arrival_at: '2026-10-06T03:00:00+00:00',
      stops: base.stops.map((s) => ({
        ...s,
        kind: s.kind === 'pickup' ? 'dropoff' : s.kind,
        promised_at: null,
      })),
    });
    assert.equal(from.stored.breaks_promise, false);
    assert.equal(from.stored.late_by_s, null);
    const half = await quote(
      {
        stops: base.stops.map((s) => (s.seq === 2 ? { ...s, leg_duration_s: null } : s)),
      },
      EARLIER,
      downOsrm,
    );
    assert.equal((half.stored.stops as { leg_distance_m?: number }[])[2]!.leg_distance_m, 11_574);
  },
);
