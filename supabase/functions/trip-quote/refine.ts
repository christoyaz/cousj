// trip-quote's refine mode (B30 part 1b; 04 §2.3, 03 §3.7, §4.4): the best-insertion detour of one passenger pin in each
// of up to ten trips, for the search's ranking. Two OSRM `/table` calls whatever the number of trips (the pin to every
// distinct stop, and every stop to the pin); the legs between two existing stops are the stored ones. Nothing is stored.
// `refine` itself answers with EXACT numbers, for the server's own use: they are a distance oracle on a stop that a
// searcher may see only as an area (08 V-9). Whatever goes to a member passes through `toMemberView` first (whole
// detour buckets, nothing that places a stop). No stop point, label or id ever leaves this file. OSRM unavailable is
// `estimates_only` with no result (the search then keeps today's estimates), never a fault. Pure apart from the table
// it is given; it never logs.
import { planStopTimes, todFactor, type StopKind } from '../_shared/eta-model.ts';
import { fallbackLeg, type LngLat } from '../_shared/geo.ts';
import { OsrmError, type OsrmCell, type OsrmTable } from '../_shared/osrm.ts';
import { QuoteError, type Direction } from './quote.ts';
import { readTripContext, type InsertContext } from './insert.ts';

/** At most this many trips in one call (`match.refine_top_n`; 04 §2.3). */
export const MAX_REFINE_TRIPS = 10;
/** A trip holds at most six stops: the two ends and up to four passenger stops (seats ≤ 4). */
const MAX_STOPS = 6;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEYS = new Set(['mode', 'campus_id', 'direction', 'point', 'trip_ids']);
const invalid = (field: string, rule: string): QuoteError =>
  new QuoteError(400, 'invalid_input', { field, rule });

export interface ParsedRefine {
  mode: 'refine';
  campusId: string;
  direction: Direction;
  lat: number;
  lng: number;
  tripIds: string[];
}

/** The body of a `refine` call: exactly five keys, one to ten distinct trip ids (no time: nothing is timed). */
export function parseRefine(body: Record<string, unknown>): ParsedRefine {
  const unknown = Object.keys(body)
    .filter((k) => !KEYS.has(k))
    .sort()[0];
  if (unknown !== undefined) throw invalid(unknown, 'unknown_key');
  if (typeof body.campus_id !== 'string' || !UUID.test(body.campus_id))
    throw invalid('campus_id', 'uuid');
  if (body.direction !== 'to_campus' && body.direction !== 'from_campus')
    throw invalid('direction', 'one_of');
  const point = body.point as Record<string, unknown> | null | undefined;
  const lat = point?.lat;
  const lng = point?.lng;
  if (
    typeof point !== 'object' ||
    point === null ||
    Object.keys(point).some((k) => k !== 'lat' && k !== 'lng') ||
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !(Math.abs(lat) <= 90) ||
    !(Math.abs(lng) <= 180)
  )
    throw invalid('pin', 'lat_lng');
  const ids = body.trip_ids;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > MAX_REFINE_TRIPS)
    throw invalid('trip_ids', 'one_to_ten');
  if (!ids.every((id) => typeof id === 'string' && UUID.test(id)))
    throw invalid('trip_ids', 'uuid');
  const tripIds = (ids as string[]).map((id) => id.toLowerCase());
  if (new Set(tripIds).size !== tripIds.length) throw invalid('trip_ids', 'distinct');
  return {
    mode: 'refine',
    campusId: body.campus_id.toLowerCase(),
    direction: body.direction,
    lat,
    lng,
    tripIds,
  };
}

export type RefineTrip = Omit<InsertContext, 'request' | 'campus' | 'settings' | 'holidays'>;

/** svc.refine_context's answer: the shared settings once, then the trips. */
export interface RefineContext {
  campus: InsertContext['campus'];
  settings: InsertContext['settings'] & { max_detour_s: number; detour_bucket_s: number };
  holidays: string[];
  trips: RefineTrip[];
}

export interface RefinedTrip {
  trip_id: string;
  route_version: number;
  /** The new stop's place in the trip: it goes after the stop with this seq. */
  insert_after_seq: number;
  detour_s: number;
  detour_m: number;
  /** ceil(detour_s × the time-of-day factor at the stop ÷ 60): the minutes the driver's screens show. */
  detour_min_display: number;
  /** The time-of-day factor at the new stop, so the member view can redo the minutes from a bucket. */
  tod_factor: number;
  stop_eta_at: string;
  /** Campus arrival with the stop inserted (to the campus only; null from the campus). */
  campus_eta_at: string | null;
  breaks_promise: boolean;
}

export interface RefineResult {
  mode: 'refined' | 'estimates_only';
  results: RefinedTrip[];
}

/** What a member may read of a refined trip (08 V-9, decisions log 18 Dec, B32 part 4B): the detour in whole buckets. */
export interface MemberRefined {
  trip_id: string;
  route_version: number;
  /** The detour rounded up to a whole `match.detour_bucket_s`. */
  detour_s: number;
  /** ceil(that bucketed detour × the time-of-day factor ÷ 60). */
  detour_min_display: number;
  breaks_promise: boolean;
}

/** No `insert_after_seq`, `detour_m`, stop or campus time: each is a fine measure of where another rider waits. */
export function toMemberView(results: RefinedTrip[], bucketS: number): MemberRefined[] {
  return results.map((r) => {
    const detourS = Math.ceil(r.detour_s / bucketS) * bucketS;
    return {
      trip_id: r.trip_id,
      route_version: r.route_version,
      detour_s: detourS,
      detour_min_display: Math.ceil((detourS * r.tod_factor) / 60),
      breaks_promise: r.breaks_promise,
    };
  });
}

/** A leg or a drive over a day is no leg: the time model refuses it, and the reader and the cells must too. */
const MAX_LEG_S = 86_400;

function broken(what: string): never {
  throw new Error(`refine context: ${what}`);
}

/**
 * The context as the computation needs it, or an error (a 500: the service read is ours, so a shape it should never
 * have is a fault): at most ten trips, each held to the checks of every other mode that reads a trip's stops.
 */
export function readRefineContext(raw: unknown): RefineContext {
  if (typeof raw !== 'object' || raw === null) broken('object');
  const c = raw as Record<string, unknown>;
  const settings = c.settings as Record<string, unknown> | null | undefined;
  if (
    typeof settings !== 'object' ||
    settings === null ||
    typeof settings.max_detour_s !== 'number' ||
    !Number.isFinite(settings.max_detour_s) ||
    settings.max_detour_s < 0 ||
    typeof settings.detour_bucket_s !== 'number' ||
    !Number.isInteger(settings.detour_bucket_s) ||
    settings.detour_bucket_s < 1 ||
    typeof settings.slice_s !== 'number' ||
    !(settings.slice_s > 0)
  )
    broken('settings');
  if (!Array.isArray(c.trips) || c.trips.length > MAX_REFINE_TRIPS) broken('trips');
  const seen = new Set<string>();
  for (const trip of c.trips as unknown[]) {
    if (typeof trip !== 'object' || trip === null) broken('trip');
    const merged: Record<string, unknown> = {
      ...(trip as Record<string, unknown>),
      campus: c.campus,
      settings,
      holidays: c.holidays,
    };
    // the shared checks throw their own `insert context` fault: re-say it as ours
    try {
      readTripContext(merged, false, MAX_STOPS);
    } catch {
      broken('trip');
    }
    const id = merged.trip_id as string;
    if (seen.has(id)) broken('trip');
    const legs = (merged.stops as { leg_duration_s: number | null }[]).map((x) => x.leg_duration_s);
    if (legs.some((l) => l !== null && l > MAX_LEG_S)) broken('trip');
    seen.add(id);
  }
  return raw as RefineContext;
}

interface Leg {
  distanceM: number;
  durationS: number;
}

const key = (p: LngLat): string => `${String(p[0])},${String(p[1])}`;

/** The pin in the trip at every position its answers allow; the winner is 03 §3.7 step 4's. */
function best(
  ctx: RefineContext,
  trip: RefineTrip,
  cell: (from: boolean, point: LngLat) => OsrmCell | undefined,
): RefinedTrip | null {
  const s = ctx.settings;
  const toCampus = trip.direction === 'to_campus';
  const stops = trip.stops;
  const holidays = new Set(ctx.holidays);
  const eta = {
    factors: s.tod_factors,
    sliceS: s.slice_s,
    dwellS: s.dwell_s,
    isHoliday: (date: string) => holidays.has(date),
  };
  const departureAt = new Date(trip.departure_at);
  const newKind: StopKind = toCampus ? 'pickup' : 'dropoff';
  // the stored leg that ends at stop j; the straight line where one was never stored (04 §3.7)
  const stored = (j: number): Leg => {
    const x = stops[j]!;
    return x.leg_distance_m !== null && x.leg_duration_s !== null
      ? { distanceM: x.leg_distance_m, durationS: x.leg_duration_s }
      : fallbackLeg(stops[j - 1]!.point, x.point);
  };

  let win: {
    at: number;
    legs: Leg[];
    arrivals: Date[];
    last: number;
    maxShift: number;
  } | null = null;
  for (let at = 1; at < stops.length; at++) {
    const into = cell(false, stops[at - 1]!.point); // S(at−1) → pin
    const out = cell(true, stops[at]!.point); // pin → S(at)
    if (!into || !out) continue; // null or unknown: this position is out
    const legs: Leg[] = [];
    for (let j = 1; j < stops.length; j++) {
      if (j === at) legs.push(into, out);
      else legs.push(stored(j));
    }
    const order = [...stops.slice(0, at), null, ...stops.slice(at)].slice(1);
    const arrivals = planStopTimes(
      legs.map((l) => l.durationS),
      departureAt,
      order.map((x) => (x === null ? newKind : (x.kind as StopKind))),
      order.map((x) => (x?.promised_at ? new Date(x.promised_at) : null)),
      eta,
    );
    const maxShift = Math.max(
      0,
      ...order.flatMap((x, k) =>
        x?.planned_eta_at
          ? [Math.round((arrivals[k]!.getTime() - Date.parse(x.planned_eta_at)) / 1000)]
          : [],
      ),
    );
    const last = arrivals[arrivals.length - 1]!.getTime();
    // the positions come in order, so the first of equals is the earliest
    if (win === null || last < win.last || (last === win.last && maxShift < win.maxShift)) {
      win = { at, legs, arrivals, last, maxShift };
    }
  }
  if (win === null) return null;

  // The line as it stands: its stored totals, else its legs as the new chain counts them (a leg never stored is the
  // straight line on both sides, so a missing total never turns that leg into a detour).
  const current = stops.slice(1).map((_, j) => stored(j + 1));
  const currentS = trip.route_duration_s ?? current.reduce((a, l) => a + l.durationS, 0);
  const currentM = trip.route_distance_m ?? current.reduce((a, l) => a + l.distanceM, 0);
  const detourS = Math.max(0, win.legs.reduce((a, l) => a + l.durationS, 0) - currentS);
  const detourM = Math.max(0, win.legs.reduce((a, l) => a + l.distanceM, 0) - currentM);
  if (detourS > s.max_detour_s) return null;

  const lastAt = win.arrivals[win.arrivals.length - 1]!;
  const stopAt = win.arrivals[win.at - 1]!;
  const latest =
    toCampus && trip.latest_arrival_at !== null ? Date.parse(trip.latest_arrival_at) : null;
  return {
    trip_id: trip.trip_id,
    route_version: trip.route_version,
    insert_after_seq: stops[win.at - 1]!.seq,
    detour_s: detourS,
    detour_m: detourM,
    detour_min_display: Math.ceil((detourS * todFactor(stopAt, eta)) / 60),
    tod_factor: todFactor(stopAt, eta),
    stop_eta_at: stopAt.toISOString(),
    campus_eta_at: toCampus ? lastAt.toISOString() : null,
    breaks_promise: latest !== null && lastAt.getTime() > latest,
  };
}

/** 04 §2.3: the pin against every trip, from two `/table` calls. */
export async function refine(
  ctx: RefineContext,
  pin: LngLat,
  osrm: OsrmTable,
): Promise<RefineResult> {
  const points: LngLat[] = [];
  const index = new Map<string, number>();
  for (const trip of ctx.trips) {
    for (const x of trip.stops) {
      if (!index.has(key(x.point))) {
        index.set(key(x.point), points.length);
        points.push(x.point);
      }
    }
  }
  if (!Number.isFinite(pin[0]) || !Number.isFinite(pin[1])) throw new Error('refine: pin');
  if (points.length === 0) return { mode: 'refined', results: [] };
  let fromPin: OsrmCell[];
  let toPin: OsrmCell[];
  try {
    [fromPin, toPin] = await Promise.all([
      osrm.table([pin, ...points], 'from_first'),
      osrm.table([pin, ...points], 'to_first'),
    ]);
  } catch (error) {
    // `unavailable` is OSRM missing, down, slow, answering a wrong shape, or unable to route from this pin at all
    // (no segment near it): the search keeps its estimates in each case.
    if (error instanceof OsrmError) return { mode: 'estimates_only', results: [] };
    throw error;
  }
  const cell = (from: boolean, point: LngLat): OsrmCell | undefined => {
    const i = index.get(key(point));
    const c = i === undefined ? undefined : (from ? fromPin : toPin)[i];
    // a drive over a day is not a route the time model can chain: no answer for that position
    return c !== undefined && c !== null && !(c.durationS >= 0 && c.durationS <= MAX_LEG_S)
      ? null
      : c;
  };
  const results: RefinedTrip[] = [];
  for (const trip of ctx.trips) {
    // One row the time model cannot chain never takes the other trips down with it: that trip keeps its estimate.
    let one: RefinedTrip | null = null;
    try {
      one = best(ctx, trip, cell);
    } catch {
      one = null;
    }
    if (one !== null) results.push(one);
  }
  return { mode: 'refined', results };
}
