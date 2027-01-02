// B30's two search reads (02 §7.1; 03 §4.4 as built; 04 §2.5; 08 V-1, V-9): search_trips' ranked rows and
// get_my_recent_campuses' list, built by 20261128180000_b30_search_trips.sql and 20261128190000_b30_stop_view.sql.
// A malformed answer is null. A row keeps the server's order (detour, then time fit: never re-sorted) and no driver
// id, role, faculty or date about the mark, even if the server ever sent one (S0-19, S0-20, S0-35). The stops run
// from the trip's origin to its destination, each end `{seq, kind, label, point}`; between them each pickup or
// drop-off is an area `{centre, radius_m, count, locality}` or, in the `snapped` and `exact` modes, a point
// `{point, locality}`. Such a stop is read strictly: one with both a centre and a point, or with an owner, a label,
// a seq or a time, makes the whole answer null, so a screen never draws a passenger's point from an area row.
import { z } from 'zod';
import { memberRatingsShape, toMemberRatings, type MemberRatings } from './member-ratings.ts';
import { hasPhotoShape, toHasPhoto } from './has-photo.ts';

/** A trip's direction (02 `trip_direction`). */
export const TRIP_DIRECTIONS = ['to_campus', 'from_campus'] as const;

export type TripDirection = (typeof TRIP_DIRECTIONS)[number];

export interface LatLng {
  lat: number;
  lng: number;
}

/** The trip's start or end, exact (S0-100; the campus's point is public). */
export interface SearchEndStop {
  type: 'end';
  seq: number;
  kind: 'origin' | 'destination';
  label: string;
  /** Null only if the stop has no point stored. */
  point: LatLng | null;
}

/** A pickup or drop-off as a circle (08 V-9, `area`): one per cell and kind, with the count of its stops. */
export interface SearchAreaStop {
  type: 'area';
  kind: 'pickup' | 'dropoff';
  centre: LatLng;
  radiusM: number;
  count: number;
  locality: string | null;
}

/** A pickup or drop-off as a point (08 V-9, `snapped` or `exact`). */
export interface SearchPointStop {
  type: 'point';
  kind: 'pickup' | 'dropoff';
  point: LatLng;
  locality: string | null;
}

export type SearchStop = SearchEndStop | SearchAreaStop | SearchPointStop;

/**
 * The weekdays (ISO, 1 = Monday) of the series a trip belongs to, as search_trips, get_trip's passenger page and
 * its requester page send them since B29 (`series_weekdays`, S0-58): sorted, never empty, null for a one-off trip.
 * Optional on the wire so a server that does not send it yet still reads (null).
 */
export const seriesWeekdays = z
  .array(z.number().int().min(1).max(7))
  .min(1)
  .max(7)
  .nullable()
  .optional();

/** One ranked row of search_trips. Times stay ISO 8601 strings with their offset. */
export interface SearchTrip {
  tripId: string;
  routeVersion: number;
  direction: TripDirection;
  campusId: string;
  departureAt: string;
  /** The promise to the campus; null from it. */
  latestArrivalAt: string | null;
  seatsLeft: number;
  homeLabel: string;
  /** The weekdays of this trip's own repeating series, for the person card; null for a one-off trip. */
  seriesWeekdays: readonly number[] | null;
  /**
   * The route as encoded polylines, precision 5, in the trip's order: one part, the whole line (`route`, as
   * get_trip), or, once B33 part 2d cuts each rider's stop circle out (`route_parts`), one per piece. Each part
   * is drawn as its own line.
   */
  routeParts: readonly string[];
  /** The driver's full name and the earned mark, a boolean only (S0-35); no id. */
  driver: {
    firstName: string;
    lastName: string;
    verified: boolean;
    hasPhoto?: boolean;
  } & MemberRatings;
  estDetourS: number;
  timeDeltaS: number;
  routeFraction: number;
  /** To the campus, the estimated pickup (04 §2.5); null from it, or when the trip has no route duration. */
  estPickupEtaAt: string | null;
  /**
   * The server's refined detour (04 §2.5, B30 part 2), only on a row the search-trips function refined: whole
   * `match.detour_bucket_s` seconds, its minutes and whether the stop would put the trip past its promise. Never an
   * exact figure: those would place another rider's stop (08 V-9). A passenger's card shows no detour (S0-58).
   */
  detourS?: number;
  detourMinDisplay?: number;
  breaksPromise?: boolean;
  stops: readonly SearchStop[];
}

/** One campus of the "Where to?" list's first rows (02 §7.1, S0-31). */
export interface RecentCampus {
  campusId: string;
  lastChosenAt: string;
}

/** The V-1 cap: no answer holds more rows, even from a direct call. */
export const SEARCH_MAX_RESULTS = 20;

const timestamp = z.iso.datetime({ offset: true });
const text = z.string().min(1);
const latLng = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
const middleKind = z.enum(['pickup', 'dropoff']);

const endStop = z.object({
  seq: z.int().min(0),
  kind: z.enum(['origin', 'destination']),
  label: text,
  point: latLng.nullable(),
});
const areaStop = z.strictObject({
  kind: middleKind,
  centre: latLng,
  radius_m: z.int().positive(),
  count: z.int().positive(),
  locality: text.nullable(),
});
const pointStop = z.strictObject({
  kind: middleKind,
  point: latLng,
  locality: text.nullable(),
});

/**
 * Another rider's pickup or drop-off as the stop view gives it (08 V-9): an area, or a point in the `snapped` or
 * `exact` mode; anything else (an owner, a label, a time, both forms) is null. get_trip's requester page reads it too.
 */
export function parseMiddleStop(stop: unknown): SearchAreaStop | SearchPointStop | null {
  const area = areaStop.safeParse(stop);
  if (area.success) {
    const { kind, centre, radius_m: radiusM, count, locality } = area.data;
    return { type: 'area', kind, centre: { ...centre }, radiusM, count, locality };
  }
  const point = pointStop.safeParse(stop);
  if (!point.success) return null;
  return {
    type: 'point',
    kind: point.data.kind,
    point: { ...point.data.point },
    locality: point.data.locality,
  };
}

function readStop(stop: unknown, at: number, last: number): SearchStop | null {
  if (at === 0 || at === last) {
    const end = endStop.safeParse(stop);
    if (!end.success || end.data.kind !== (at === 0 ? 'origin' : 'destination')) return null;
    const { seq, kind, label, point } = end.data;
    return { type: 'end', seq, kind, label, point: point === null ? null : { ...point } };
  }
  return parseMiddleStop(stop);
}

const row = z
  .object({
    trip_id: z.uuid(),
    route_version: z.int().positive(),
    direction: z.enum(TRIP_DIRECTIONS),
    campus_id: z.uuid(),
    departure_at: timestamp,
    latest_arrival_at: timestamp.nullable(),
    seats_left: z.int().positive(),
    home_label: text,
    series_weekdays: seriesWeekdays,
    route: text.optional(),
    route_parts: z.array(text).min(1).optional(),
    driver: z.object({
      first_name: text,
      last_name: text,
      verified: z.boolean(),
      ...memberRatingsShape,
      ...hasPhotoShape,
    }),
    est_detour_s: z.int().min(0),
    time_delta_s: z.int(),
    route_fraction: z.number().min(0).max(1),
    est_pickup_eta_at: timestamp.nullable(),
    detour_s: z.int().min(0).optional(),
    detour_min_display: z.int().min(0).optional(),
    breaks_promise: z.boolean().optional(),
    stops: z.array(z.unknown()).min(2),
  })
  // The three refined fields come together or not at all.
  .refine(
    (r) =>
      (r.detour_s === undefined) === (r.detour_min_display === undefined) &&
      (r.detour_s === undefined) === (r.breaks_promise === undefined),
  )
  // To a campus the trip has its promise; from it, neither the promise nor a pickup estimate (03 §4.4).
  // Exactly one form of the route (B33 part 2d moves `route` to `route_parts`).
  .refine((r) => (r.route === undefined) !== (r.route_parts === undefined))
  .refine((r) =>
    r.direction === 'to_campus'
      ? r.latest_arrival_at !== null
      : r.latest_arrival_at === null && r.est_pickup_eta_at === null,
  );

const rows = z
  .array(row)
  .max(SEARCH_MAX_RESULTS)
  .refine((all) => new Set(all.map((r) => r.trip_id.toLowerCase())).size === all.length);

/** The ranked rows in the server's order; no result is []. */
export function parseSearchTrips(answer: unknown): readonly SearchTrip[] | null {
  const parsed = rows.safeParse(answer);
  if (!parsed.success) return null;
  const trips: SearchTrip[] = [];
  for (const r of parsed.data) {
    const last = r.stops.length - 1;
    const stops = r.stops.map((stop: unknown, at) => readStop(stop, at, last));
    if (stops.some((stop) => stop === null)) return null;
    trips.push({
      tripId: r.trip_id,
      routeVersion: r.route_version,
      direction: r.direction,
      campusId: r.campus_id,
      departureAt: r.departure_at,
      latestArrivalAt: r.latest_arrival_at,
      seatsLeft: r.seats_left,
      homeLabel: r.home_label,
      seriesWeekdays: r.series_weekdays ?? null,
      routeParts: r.route_parts ?? [r.route as string],
      driver: {
        firstName: r.driver.first_name,
        lastName: r.driver.last_name,
        verified: r.driver.verified,
        ...toHasPhoto(r.driver),
        ...toMemberRatings(r.driver),
      },
      estDetourS: r.est_detour_s,
      timeDeltaS: r.time_delta_s,
      routeFraction: r.route_fraction,
      estPickupEtaAt: r.est_pickup_eta_at,
      ...(r.detour_s === undefined
        ? {}
        : {
            detourS: r.detour_s,
            detourMinDisplay: r.detour_min_display as number,
            breaksPromise: r.breaks_promise as boolean,
          }),
      stops: stops as SearchStop[],
    });
  }
  return trips;
}

const answer = z.strictObject({
  mode: z.enum(['refined', 'estimates_only']),
  results: z.unknown(),
});

/**
 * The search-trips function's answer (04 §2.5): `refined`, or `estimates_only` when OSRM or the refine failed (then
 * the rows are search_trips' own, in its own order). Malformed is null.
 */
export function parseSearchAnswer(
  value: unknown,
): { mode: 'refined' | 'estimates_only'; trips: readonly SearchTrip[] } | null {
  const parsed = answer.safeParse(value);
  if (!parsed.success) return null;
  const trips = parseSearchTrips(parsed.data.results);
  return trips === null ? null : { mode: parsed.data.mode, trips };
}

const recent = z
  .array(z.object({ campus_id: z.uuid(), last_chosen_at: timestamp }))
  .max(3)
  .refine((all) => new Set(all.map((c) => c.campus_id.toLowerCase())).size === all.length);

/** Up to three campuses, newest first, in the server's order; none is []. */
export function parseRecentCampuses(answer: unknown): readonly RecentCampus[] | null {
  const parsed = recent.safeParse(answer);
  if (!parsed.success) return null;
  return parsed.data.map((c) => ({ campusId: c.campus_id, lastChosenAt: c.last_chosen_at }));
}
