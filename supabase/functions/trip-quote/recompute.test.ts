// recompute.ts (B36 part 5b; 03 §3.7 "Removing a stop", DL-2; 04 §3.3.4): trip-quote's mode `recompute`, the quote
// of a trip's route after a passenger's stop was removed (or an estimated route is retried). Same stops, same order,
// the trip's own departure; the ETA chain waits for every pickup's promise, so a shorter route never plans a
// pickup earlier (DL-2). The stored shape is svc.store_recompute_quote's: the requester is the trip's driver.
import assert from 'node:assert/strict';
import type { Osrm } from '../_shared/osrm.ts';
import { fallbackLeg } from '../_shared/geo.ts';
import { editQuote } from './edit.ts';
import { context, downOsrm, legOsrm, STOP, TRIP, ME } from './edit-fixtures.ts';
import { readRecomputeContext, recomputeQuote, type RecomputeContext } from './recompute.ts';

const ctx = (over: Partial<RecomputeContext> = {}): RecomputeContext => ({
  ...context(),
  driver_id: ME,
  route_status: 'stale',
  ...over,
});
const legsOf = (seconds: number): Osrm => ({
  nearest: () => Promise.resolve(10),
  route: (points) => {
    const legs = points.slice(1).map(() => ({ distanceM: 4_000, durationS: seconds }));
    return Promise.resolve({
      distanceM: 4_000 * legs.length,
      durationS: seconds * legs.length,
      legs,
      line: points,
    });
  },
});
const etas = (stored: Record<string, unknown>): string[] =>
  (stored.stops as { eta_at: string }[]).map((s) => s.eta_at);

Deno.test(
  'the stored quote: mode recompute, the trip, its version, its driver, every live stop in order',
  async () => {
    const { stored } = await recomputeQuote(ctx(), legOsrm);
    assert.equal(stored.mode, 'recompute');
    assert.equal(stored.trip_id, TRIP);
    assert.equal(stored.route_version, 3);
    assert.equal(stored.requested_by, ME);
    assert.match(String(stored.inputs_hash), /^[0-9a-f]{64}$/);
    assert.deepEqual(
      (stored.stops as { seq: number; kind: string; stop_id: string }[]).map((s) => [
        s.seq,
        s.kind,
        s.stop_id,
      ]),
      [
        [0, 'origin', STOP(0)],
        [1, 'pickup', STOP(1)],
        [2, 'destination', STOP(9)],
      ],
    );
    assert.equal(stored.provider, 'osrm');
    assert.equal(stored.estimated, false);
    assert.equal(stored.osrm_dataset_version, '2026-12-01');
  },
);

Deno.test('the trip keeps its own departure: the origin is at it, to the instant', async () => {
  const { stored, view } = await recomputeQuote(ctx(), legOsrm);
  assert.equal(etas(stored)[0], '2026-10-06T04:00:00.000Z');
  assert.equal(view.departure_at, '2026-10-06T04:00:00.000Z');
});

Deno.test(
  'a shorter route never plans a pickup before its promise (DL-2): the driver waits',
  async () => {
    const { stored, view } = await recomputeQuote(ctx(), legsOf(300));
    // The pickup's promise is 04:13:20; 300 s from the origin would be 04:05:00.
    assert.deepEqual(etas(stored), [
      '2026-10-06T04:00:00.000Z',
      '2026-10-06T04:13:20.000Z',
      '2026-10-06T04:19:20.000Z', // + 60 s dwell + 300 s
    ]);
    assert.equal(
      stored.campus_eta_at,
      '2026-10-06T04:19:20.000Z',
      'the campus time is the last stop to the instant',
    );
    assert.equal(view.arrival_at, '2026-10-06T04:19:20.000Z');
  },
);

Deno.test(
  'a longer route plans the pickup later than its promise, as it is (the database decides)',
  async () => {
    const { stored } = await recomputeQuote(ctx(), legsOf(1_000));
    assert.deepEqual(etas(stored), [
      '2026-10-06T04:00:00.000Z',
      '2026-10-06T04:16:40.000Z',
      '2026-10-06T04:34:20.000Z', // + 60 s dwell + 1 000 s
    ]);
  },
);

Deno.test('a trip from a campus has no campus time, and its stops are drop-offs', async () => {
  const from = ctx({
    direction: 'from_campus',
    latest_arrival_at: null,
    stops: ctx().stops.map((s) =>
      s.kind === 'pickup' ? { ...s, kind: 'dropoff', promised_at: null } : s,
    ),
  });
  const { stored } = await recomputeQuote(from, legOsrm);
  assert.equal(stored.campus_eta_at, null);
  assert.equal((stored.stops as { kind: string }[])[1]!.kind, 'dropoff');
});

Deno.test(
  'OSRM down: the stored legs, the straight line where one is missing, fallback and estimated',
  async () => {
    const { stored, view } = await recomputeQuote(ctx(), downOsrm);
    assert.equal(stored.provider, 'fallback');
    assert.equal(stored.estimated, true);
    assert.equal(stored.osrm_dataset_version, null);
    assert.equal(view.estimated, true);
    // The stored legs are 800 s each: the pickup is reached at its promise, the campus 60 s + 800 s later.
    assert.deepEqual(etas(stored), [
      '2026-10-06T04:00:00.000Z',
      '2026-10-06T04:13:20.000Z',
      '2026-10-06T04:27:40.000Z',
    ]);
  },
);

Deno.test(
  'the inputs hash names the mode: an edit quote of the same trip and time has another one',
  async () => {
    const { editQuote } = await import('./edit.ts');
    const recomputed = await recomputeQuote(ctx(), legOsrm);
    const edited = await editQuote(ctx(), new Date('2026-10-06T04:00:00Z'), legOsrm, ME);
    assert.notEqual(recomputed.stored.inputs_hash, edited.stored.inputs_hash);
    const again = await recomputeQuote(ctx(), legOsrm);
    assert.equal(again.stored.inputs_hash, recomputed.stored.inputs_hash, 'and it is stable');
  },
);

Deno.test('the context: the edit context plus the driver and the route status', () => {
  const read = readRecomputeContext(ctx());
  assert.equal(read.driver_id, ME);
  assert.equal(read.route_status, 'stale');
  assert.equal(read.stops.length, 3);
});

Deno.test(
  'a context without a driver, with another status, or a stop the trip lacks is a fault',
  () => {
    const bad = (over: Record<string, unknown>) => () =>
      readRecomputeContext({ ...ctx(), ...over });
    assert.throws(bad({ driver_id: undefined }));
    assert.throws(bad({ driver_id: 'not-a-uuid' }));
    assert.throws(bad({ route_status: 'ready_or_not' }));
    assert.throws(bad({ route_status: undefined }));
    assert.throws(bad({ stops: [] }));
  },
);

// The stored legs of a stop that follows a removed one start at the removed stop (private.release_booking only marks the
// stop removed, so the live seqs have a gap): they are not the leg of the live route, and neither is the old total.
const GAP = (): RecomputeContext => {
  const c = ctx();
  return {
    ...c,
    stops: [
      c.stops[0]!,
      { ...c.stops[1]!, seq: 2, leg_distance_m: 8_000, leg_duration_s: 800 }, // the pickup left of a removed one
      { ...c.stops[2]!, seq: 3, leg_distance_m: 2_000, leg_duration_s: 200 }, // the campus, 2 km after the removed pickup
    ],
  };
};

Deno.test(
  'OSRM down after a stop was removed: a leg that follows the gap is the straight line (04 §3.7), not the stored one',
  async () => {
    const g = GAP();
    const { stored } = await recomputeQuote(g, downOsrm);
    const legs = (stored.stops as { leg_distance_m?: number; leg_duration_s?: number }[]).slice(1);
    const first = fallbackLeg(g.stops[0]!.point, g.stops[1]!.point);
    // seq 0 to 2 has a gap (the removed stop was 1): a straight line; 2 to 3 is contiguous: its stored leg.
    assert.deepEqual(
      [legs[0]!.leg_distance_m, legs[0]!.leg_duration_s],
      [first.distanceM, first.durationS],
    );
    assert.deepEqual(
      [legs[1]!.leg_distance_m, legs[1]!.leg_duration_s],
      [2_000, 200],
      'a contiguous leg keeps its stored value',
    );
    assert.equal(stored.distance_m, first.distanceM + 2_000);
  },
);

Deno.test('OSRM down, the gap just before the campus: that leg is the straight line', async () => {
  const g = ctx();
  const gapped: RecomputeContext = {
    ...g,
    stops: [
      g.stops[0]!,
      g.stops[1]!,
      { ...g.stops[2]!, seq: 3, leg_distance_m: 2_000, leg_duration_s: 200 },
    ],
  };
  const { stored } = await recomputeQuote(gapped, downOsrm);
  const last = fallbackLeg(gapped.stops[1]!.point, gapped.stops[2]!.point);
  const legs = stored.stops as { leg_distance_m?: number; leg_duration_s?: number }[];
  assert.deepEqual([legs[1]!.leg_distance_m, legs[1]!.leg_duration_s], [8_000, 800]);
  assert.deepEqual(
    [legs[2]!.leg_distance_m, legs[2]!.leg_duration_s],
    [last.distanceM, last.durationS],
  );
  assert.equal(stored.distance_m, 8_000 + last.distanceM);
  assert.equal(stored.duration_s, 800 + last.durationS);
});

Deno.test(
  'with OSRM up the gap changes nothing, and a member edit keeps its stored legs as before',
  async () => {
    const gapped = GAP();
    const up = await recomputeQuote(gapped, legOsrm);
    assert.equal(up.stored.provider, 'osrm');
    const edited = await editQuote(gapped, new Date('2026-10-06T04:00:00Z'), downOsrm, ME);
    const legs = edited.stored.stops as { leg_distance_m?: number }[];
    assert.equal(legs[2]!.leg_distance_m, 2_000, 'edit mode is unchanged');
  },
);

// A renewed seat (private.renew_series_bookings) inserts its stop with no legs and moves the later stops up, so the stop after
// it keeps the leg that was measured from the stop before the insertion (here the whole 16 km from the origin): its
// seqs are contiguous, but that stored leg is not the live one. With OSRM down it is the straight line too (04 §3.7).
Deno.test(
  'OSRM down after a seat was renewed: the leg after a stop with no legs is the straight line, not the stored one',
  async () => {
    const c = ctx();
    const renewed: RecomputeContext = {
      ...c,
      stops: [
        c.stops[0]!,
        { ...c.stops[1]!, leg_distance_m: null, leg_duration_s: null },
        { ...c.stops[2]!, leg_distance_m: 16_000, leg_duration_s: 1_600 },
      ],
    };
    const { stored } = await recomputeQuote(renewed, downOsrm);
    const first = fallbackLeg(renewed.stops[0]!.point, renewed.stops[1]!.point);
    const last = fallbackLeg(renewed.stops[1]!.point, renewed.stops[2]!.point);
    const legs = stored.stops as { leg_distance_m?: number; leg_duration_s?: number }[];
    assert.deepEqual(
      [legs[1]!.leg_distance_m, legs[1]!.leg_duration_s],
      [first.distanceM, first.durationS],
    );
    assert.deepEqual(
      [legs[2]!.leg_distance_m, legs[2]!.leg_duration_s],
      [last.distanceM, last.durationS],
    );
    assert.equal(stored.distance_m, first.distanceM + last.distanceM);
  },
);
