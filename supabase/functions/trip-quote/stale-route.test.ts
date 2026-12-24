// A quote on a trip whose stored route no longer matches its stops (a seat was cancelled, or the trip was published
// while OSRM was down). The contexts are what the service reads return after private.release_booking: the stop is
// `removed` and the route `stale`, with no seq renumbered and no leg or total rewritten. Fictitious data only.
import assert from 'node:assert/strict';
import { fallbackLeg, type LngLat } from '../_shared/geo.ts';
import { OsrmError, type Osrm } from '../_shared/osrm.ts';
import { insertQuote, readInsertContext } from './insert.ts';
import { inviteQuote, readInviteContext } from './invite.ts';

const id = (n: number) => `50000000-0000-4000-8000-00000000000${String(n)}`;
const ME = '5b000000-0000-4000-8000-000000000001';
const P: Record<string, LngLat> = {
  O: [35.6, 33.95],
  B2: [35.58, 33.9],
  C: [35.5635, 33.8654],
  N: [35.572, 33.88], // the new pin, between B2 and the campus
};
const NAME = new Map(Object.entries(P).map(([k, v]) => [v.join(','), k]));
/** Real free-flow drives with the removed passenger (B1) gone: O→B2→C is 1,500 s; with N it is 1,800 s (+300 s). */
const ROAD: Record<string, number> = {
  'O|B2': 900,
  'B2|C': 600,
  'O|C': 1400,
  'O|N': 1500,
  'N|B2': 700,
  'B2|N': 500,
  'N|C': 400,
};
const osrm = (road = ROAD): Osrm => ({
  nearest: () => Promise.resolve(5),
  route(points) {
    const legs = points.slice(1).map((p, i) => {
      const s = road[`${NAME.get(points[i]!.join(','))!}|${NAME.get(p.join(','))!}`]!;
      return { durationS: s, distanceM: s * 10 };
    });
    const sum = legs.reduce((a, l) => a + l.durationS, 0);
    return Promise.resolve({ durationS: sum, distanceM: sum * 10, legs, line: points });
  },
});
const down: Osrm = {
  nearest: () => Promise.reject(new OsrmError('unavailable')),
  route: () => Promise.reject(new OsrmError('unavailable')),
};

function raw(over: Record<string, unknown> = {}) {
  const stop = (
    n: number,
    seq: number,
    kind: string,
    at: string,
    eta: string,
    leg: number | null,
  ) => ({
    id: id(n),
    seq,
    kind,
    point: P[at],
    label: `Fixture ${at}`,
    planned_eta_at: eta,
    promised_at: kind === 'pickup' ? eta : null,
    leg_distance_m: leg === null ? null : leg * 10,
    leg_duration_s: leg,
  });
  return {
    campus: { point: P.C, label: 'CST Mar Roukoz' },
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
    trip_id: '7a000000-0000-4000-8000-000000000001',
    route_version: 4,
    direction: 'to_campus',
    departure_at: '2026-10-06T04:00:00+00:00',
    latest_arrival_at: '2026-10-06T05:00:00+00:00',
    // O→B1 1,100, B1→B2 100, B2→C 600: the route as it was while B1's passenger had a seat
    route_distance_m: 18_000,
    route_duration_s: 1_800,
    stops: [
      stop(0, 0, 'origin', 'O', '2026-10-06T04:00:00+00:00', null),
      stop(2, 2, 'pickup', 'B2', '2026-10-06T04:21:00+00:00', 100), // seq 1 was removed; this leg is B1→B2
      stop(9, 3, 'destination', 'C', '2026-10-06T04:32:00+00:00', 600),
    ],
    request: { id: '9e000000-0000-4000-8000-000000000001', point: P.N, label: 'Fixture N' },
    ...over,
  };
}

Deno.test(
  'insert after a cancelled seat: the detour is what the new stop adds to the route that is left',
  async () => {
    const q = await insertQuote(readInsertContext(raw()), osrm(), ME);
    // O→B2→N→C 1,800 s against O→B2→C 1,500 s
    assert.equal(q.view.detour_s, 300);
  },
);

Deno.test(
  'invite after a cancelled seat: a 1,500 s detour stays over match.max_detour_s (1,200 s)',
  async () => {
    const far = { ...ROAD, 'B2|N': 1_100, 'N|C': 1_000, 'O|N': 3_000, 'N|B2': 3_000 };
    const q = await inviteQuote(readInviteContext(raw({ detour_bucket_s: 120 })), osrm(far), ME);
    // 900 + 1,100 + 1,000 - 1,500 = 1,500: create_invite must refuse it (no_match); it reads this stored number
    assert.equal(q.stored.detour_s, 1_500);
  },
);

Deno.test(
  'insert on a trip published while OSRM was down: both totals of the detour come from the same source',
  async () => {
    const c = raw({
      // the straight-line estimate of the same two stops (route_status estimated), 30 km/h
      route_distance_m: 20_000,
      route_duration_s: 2_400,
      stops: [
        raw().stops[0],
        { ...raw().stops[2], seq: 1, leg_distance_m: 20_000, leg_duration_s: 2_400 },
      ],
    });
    const q = await insertQuote(readInsertContext(c), osrm(), ME);
    // O→N→C 1,900 s against O→C 1,400 s
    assert.equal(q.view.detour_s, 500);
  },
);

Deno.test(
  'insert with OSRM down after a cancelled seat: the kept leg into B2 starts at the origin',
  async () => {
    const q = await insertQuote(readInsertContext(raw()), down, ME);
    const stops = q.stored.stops as { stop_id?: string; leg_duration_s?: number }[];
    assert.equal(stops[1]!.stop_id, id(2)); // the pin goes after B2
    assert.equal(stops[1]!.leg_duration_s, fallbackLeg(P.O!, P.B2!).durationS);
    // Both sides of the detour drop the removed stop: the straight line into B2, then the stored 600 s.
    const added = stops.reduce((a, x) => a + (x.leg_duration_s ?? 0), 0);
    assert.equal(q.stored.detour_s, Math.max(0, added - fallbackLeg(P.O!, P.B2!).durationS - 600));
  },
);

Deno.test('a current route OSRM cannot draw is measured on the legs that are left', async () => {
  const road = osrm();
  const noCurrent: Osrm = {
    nearest: road.nearest,
    route: (points) =>
      points.length === 3 ? Promise.reject(new OsrmError('no_route')) : road.route(points),
  };
  const q = await insertQuote(readInsertContext(raw()), noCurrent, ME);
  // never the stored 1,800 s, which still holds the removed stop
  assert.equal(q.view.detour_s, Math.max(0, 1_800 - fallbackLeg(P.O!, P.B2!).durationS - 600));
});

Deno.test('each side of the detour is the sum of its legs, rounded the same way', async () => {
  const road = osrm();
  const rounded: Osrm = {
    nearest: road.nearest,
    route: async (points) => {
      const r = await road.route(points);
      // as osrmClient answers: each leg rounded up, the total rounded up once
      return points.length === 3 ? { ...r, durationS: r.durationS - 2 } : r;
    },
  };
  const q = await insertQuote(readInsertContext(raw()), rounded, ME);
  assert.equal(q.view.detour_s, 300);
});
