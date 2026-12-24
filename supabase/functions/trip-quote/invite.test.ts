// invite.ts (B32 part 4; 03 §3.7, §4.3; 08 V-3 as amended by S0-96, §20.7): trip-quote's mode `invite`. The same
// insertion computation as `insert`, stored as mode `invite` for a pin, but the answer is only what the invite card
// shows: a detour in whole buckets, the pickup window (a 4-minute range around the pickup ETA, 03 §3.7), the arrival
// in whole minutes, the promise and the late-risk flag. Never the route line, the stops, the shifts or the pin's
// point: the driver must not read the exact point of a pin it has not been given (S0-96).
import assert from 'node:assert/strict';
import { type Osrm } from '../_shared/osrm.ts';
import { insertQuote } from './insert.ts';
import { inviteQuote, readInviteContext, type InviteContext } from './invite.ts';

const TRIP = '7a000000-0000-4000-8000-000000000001';
const PIN = '9e000000-0000-4000-8000-000000000002';
const ME = '5b000000-0000-4000-8000-000000000001';

/**
 * The stops as they are (the origin straight to the campus) drive 15 km in `currentS`; every other leg takes 800 s and
 * 8 km, so the pin at the only position gives 1,600 s against 1,500 s.
 */
const road = (currentS: number): Osrm => ({
  nearest: () => Promise.resolve(10),
  route: (points) => {
    const current = points.length === 2 && points[0]![0] === 35.6;
    const legs = points
      .slice(1)
      .map(() =>
        current ? { distanceM: 15_000, durationS: currentS } : { distanceM: 8_000, durationS: 800 },
      );
    return Promise.resolve({
      distanceM: legs.reduce((a, l) => a + l.distanceM, 0),
      durationS: legs.reduce((a, l) => a + l.durationS, 0),
      legs,
      line: points,
    });
  },
});
const legOsrm = road(1_500);

function context(over: Partial<InviteContext> = {}): InviteContext {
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
    route_version: 2,
    direction: 'to_campus',
    departure_at: '2026-10-06T04:00:00+00:00',
    latest_arrival_at: '2026-10-06T05:00:00+00:00',
    route_distance_m: 15_000,
    route_duration_s: 1_500,
    detour_bucket_s: 120,
    stops: [
      {
        id: '50000000-0000-4000-8000-000000000000',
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
        id: '50000000-0000-4000-8000-000000000009',
        seq: 1,
        kind: 'destination',
        point: [35.5635, 33.8654],
        label: 'CST Mar Roukoz',
        planned_eta_at: '2026-10-06T04:25:00+00:00',
        promised_at: null,
        leg_distance_m: 15_000,
        leg_duration_s: 1_500,
      },
    ],
    request: { id: PIN, point: [35.595, 33.935], label: 'Dbayeh' },
    ...over,
  };
}

Deno.test('stored as mode invite, naming its pin and no request', async () => {
  const { stored } = await inviteQuote(context(), legOsrm, ME);
  assert.equal(stored.mode, 'invite');
  assert.equal(stored.subject_passenger_request_id, PIN);
  assert.ok(!('subject_request_id' in stored));
  assert.equal(stored.requested_by, ME);
  assert.equal(stored.trip_id, TRIP);
  assert.equal(stored.route_version, 2);
  assert.equal(stored.detour_s, 100, 'the exact detour is stored: create_invite checks it');
  assert.match(String(stored.inputs_hash), /^[0-9a-f]{64}$/);
});

Deno.test('the invite hash names its asker', async () => {
  const a = await inviteQuote(context(), legOsrm, ME);
  const b = await inviteQuote(context(), legOsrm, '5b000000-0000-4000-8000-000000000004');
  assert.notEqual(a.stored.inputs_hash, b.stored.inputs_hash, 'the asker is part of it');
});

Deno.test('the invite hash differs from the insert hash of the same ids', async () => {
  const invite = await inviteQuote(context(), legOsrm, ME);
  const insert = await insertQuote(context(), legOsrm, ME, 'insert');
  assert.notEqual(invite.stored.inputs_hash, insert.stored.inputs_hash, 'the mode is part of it');
});

Deno.test(
  'the view: a bucketed detour, a 4-minute pickup window, the arrival in whole minutes',
  async () => {
    const { view } = await inviteQuote(context(), legOsrm, ME);
    assert.deepEqual(view, {
      route_version: 2,
      detour_s: 120,
      pickup_window: { from: '2026-10-06T04:11:00.000Z', to: '2026-10-06T04:15:00.000Z' },
      arrival_at: '2026-10-06T04:28:00.000Z',
      latest_arrival_at: '2026-10-06T05:00:00+00:00',
      breaks_promise: false,
      late_by_s: 0,
      estimated: false,
    });
  },
);

Deno.test('the pickup centre rounds half up to the minute', async () => {
  // 800 s after 04:00:00 is 04:13:20; a start 10 s later puts it at 04:13:30, which rounds up.
  const { view } = await inviteQuote(
    context({ departure_at: '2026-10-06T04:00:10+00:00' }),
    legOsrm,
    ME,
  );
  assert.deepEqual(view.pickup_window, {
    from: '2026-10-06T04:12:00.000Z',
    to: '2026-10-06T04:16:00.000Z',
  });
});

Deno.test('a detour is rounded up to its bucket, a zero detour stays zero', async () => {
  const exact = await inviteQuote(context({ route_duration_s: 1_600 }), road(1_600), ME);
  assert.equal(exact.stored.detour_s, 0);
  assert.equal(exact.view.detour_s, 0);
  const over = await inviteQuote(context({ route_duration_s: 1_459 }), road(1_459), ME);
  assert.equal(over.stored.detour_s, 141);
  assert.equal(over.view.detour_s, 240);
});

Deno.test('a late arrival: the flag and the lateness, rounded up to the minute', async () => {
  const { stored, view } = await inviteQuote(
    context({ latest_arrival_at: '2026-10-06T04:27:00+00:00' }),
    legOsrm,
    ME,
  );
  assert.equal(stored.late_by_s, 40, 'the store keeps the exact seconds');
  assert.equal(view.breaks_promise, true);
  assert.equal(view.late_by_s, 60);
});

Deno.test(
  'from a campus: no pickup window, the drop-off time is the arrival, no promise',
  async () => {
    const { view } = await inviteQuote(
      context({ direction: 'from_campus', latest_arrival_at: null }),
      legOsrm,
      ME,
    );
    assert.equal(view.pickup_window, null);
    assert.equal(view.arrival_at, '2026-10-06T04:13:00.000Z');
    assert.equal(view.latest_arrival_at, null);
    assert.equal(view.late_by_s, null);
    assert.equal(view.breaks_promise, false);
  },
);

Deno.test('the answer never carries the route, the stops, the shifts or a point', async () => {
  const { view } = await inviteQuote(context(), legOsrm, ME);
  const text = JSON.stringify(view);
  for (const key of ['route"', 'stops', 'shifts', 'point', 'new_stop', 'label']) {
    assert.ok(!text.includes(key), key);
  }
  assert.ok(!text.includes('35.595') && !text.includes('33.935'));
  assert.deepEqual(Object.keys(view).sort(), [
    'arrival_at',
    'breaks_promise',
    'detour_s',
    'estimated',
    'late_by_s',
    'latest_arrival_at',
    'pickup_window',
    'route_version',
  ]);
});

Deno.test(
  'readInviteContext: the insert context plus a detour bucket, nothing else trusted',
  () => {
    assert.equal(readInviteContext(context()).detour_bucket_s, 120);
    for (const bad of [0, -1, 1.5, '120', null, 1e9]) {
      assert.throws(
        () => readInviteContext({ ...context(), detour_bucket_s: bad }),
        /invite context: detour_bucket_s/,
        String(bad),
      );
    }
    assert.throws(() => readInviteContext({ ...context(), stops: [] }), /insert context: stops/);
  },
);
