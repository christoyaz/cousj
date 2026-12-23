// Fixtures of edit.test.ts and edit-pins.test.ts (B36 part 3c): a trip with an origin, one pick-up and the campus,
// every leg 800 s and 8 km, and an OSRM that is up or down.
import { OsrmError, type Osrm } from '../_shared/osrm.ts';
import { editQuote, type EditContext } from './edit.ts';

export const TRIP = '7a000000-0000-4000-8000-000000000001';
export const ME = '5b000000-0000-4000-8000-000000000001';
export const STOP = (n: number) => `50000000-0000-4000-8000-00000000000${String(n)}`;

/** Every leg 800 s and 8 km, whatever its ends. */
export const legOsrm: Osrm = {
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
export const downOsrm: Osrm = {
  nearest: () => Promise.reject(new OsrmError('unavailable')),
  route: () => Promise.reject(new OsrmError('unavailable')),
};

export function context(over: Partial<EditContext> = {}): EditContext {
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

export const EARLIER = new Date('2026-10-06T03:50:00Z');

export const times = (stops: unknown): string[] =>
  (stops as { eta_at: string }[]).map((s) => s.eta_at);

/** The quote of a trip (the fixture with `over` changed) departing at `at`, routed by `osrm`. */
export const quote = (
  over: Partial<EditContext> = {},
  at: Date = EARLIER,
  osrm: Osrm = legOsrm,
): ReturnType<typeof editQuote> => editQuote(context(over), at, osrm, ME);
