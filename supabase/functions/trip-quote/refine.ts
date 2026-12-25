// trip-quote's refine mode (B30 part 1b; 04 §2.3, 03 §3.7, §4.4): the best-insertion detour of one passenger pin in each
// of up to ten trips, for the search's ranking. ONE OSRM `/table` over the pin and the distinct stop points of all
// the trips gives every leg: the pin to a stop, a stop to the pin, and the legs between two stops, so the line as it
// stands and the line with the pin are measured the same way. Nothing is stored.
// What goes in is public (08 V-9): a rider's stop arrives as the centre of its area, the trip's two ends exact, no stored
// leg, route total or promise (svc.refine_context); a stored promise would be the quoted ETA at the exact stop, so a
// field `promised_at` is IGNORED even if one is sent. The chain therefore runs on public points and times only
// (a driver who waits for a promised pickup is not modelled; the accept quote still holds the true promise). Even so, what goes
// to a member passes through `toMemberView` (whole detour buckets, the ranking's own unit). No stop point, label or id
// ever leaves this file. OSRM unavailable is `estimates_only` with no result (the search then keeps today's
// estimates), never a fault. Pure apart from the matrix it is given; it never logs.
import { planStopTimes, todFactor, type StopKind } from '../_shared/eta-model.ts';
import type { LngLat } from '../_shared/geo.ts';
import { OsrmError, type OsrmCell, type OsrmMatrix } from '../_shared/osrm.ts';
import { readTripContext, type InsertContext } from './insert.ts';

/** At most this many trips in one call (`match.refine_top_n`; 04 §2.3). */
export const MAX_REFINE_TRIPS = 10;
/** A trip holds at most six stops: the two ends and up to four passenger stops (seats ≤ 4). */
const MAX_STOPS = 6;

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

/** What a member may read of a refined trip: the detour in whole buckets (decisions log 18 Dec, B32 part 4B). */
export interface MemberRefined {
  trip_id: string;
  route_version: number;
  /** The detour rounded up to a whole `match.detour_bucket_s`. */
  detour_s: number;
  /** ceil(that bucketed detour × the time-of-day factor ÷ 60). */
  detour_min_display: number;
  breaks_promise: boolean;
}

/** No `insert_after_seq`, `detour_m`, stop or campus time: nothing finer than the ranking needs leaves the server. */
export function toMemberView(results: RefinedTrip[], bucketS: number): MemberRefined[] {
  return results.map((r) => {
    const detourS = Math.ceil(r.detour_s / bucketS) * bucketS;
    return {
      trip_id: r.trip_id,
      route_version: r.route_version,
      detour_s: detourS,
      detour_min_display: ceilTol((detourS * r.tod_factor) / 60),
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
    !Number.isInteger(settings.slice_s) ||
    (settings.slice_s as number) < 1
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

    seen.add(id);
  }
  return raw as RefineContext;
}

interface Leg {
  distanceM: number;
  durationS: number;
}

const key = (p: LngLat): string => `${String(p[0])},${String(p[1])}`;
const ceilTol = (n: number): number => Math.ceil(n - 1e-9);

/** Minutes shown for a duration: whole minutes up, with a hair of tolerance for a factor such as 1.12 × 375 s. */
const minutes = (s: number, factor: number): number => ceilTol((s * factor) / 60);

/**
 * The pin in the trip at every position the matrix allows; the winner is 03 §3.7 step 4's. `at(i, j)` is the leg from
 * point i to point j of the matrix (point `pinAt` is the pin (0 unless several pins share the matrix)); null when OSRM has no route or a drive over a day.
 */
function best(
  ctx: RefineContext,
  trip: RefineTrip,
  index: Map<string, number>,
  at: (from: number, to: number) => OsrmCell | undefined,
  /** The pin's row and column of the matrix: 0 for the search, one of several for a driver's pins. */
  pinAt = 0,
): RefinedTrip | null {
  const s = ctx.settings;
  const toCampus = trip.direction === 'to_campus';
  const stops = trip.stops;
  const eta = etaOf(ctx);
  const departureAt = new Date(trip.departure_at);
  const newKind: StopKind = toCampus ? 'pickup' : 'dropoff';
  const idx = stops.map((x) => index.get(key(x.point))!);
  // No stored promise is used: a stop's promised_at is the quoted ETA at the rider's EXACT stop, so it measures the
  // drive to it, and `breaks_promise` made that a bisectable oracle (round 3). The chain runs on public times only.
  const noPromise = (): null => null;

  // The line as it stands, from the same matrix: no leg, no total is taken from storage.
  const base: Leg[] = [];
  for (let j = 1; j < stops.length; j++) {
    const c = at(idx[j - 1]!, idx[j]!);
    if (!c) return null;
    base.push(c);
  }
  const baseArrivals = planStopTimes(
    base.map((l) => l.durationS),
    departureAt,
    stops.slice(1).map((x) => x.kind as StopKind),
    stops.slice(1).map(noPromise),
    eta,
  );

  let win: {
    pos: number;
    legs: Leg[];
    arrivals: Date[];
    last: number;
    maxShift: number;
  } | null = null;
  for (let pos = 1; pos < stops.length; pos++) {
    const into = at(idx[pos - 1]!, pinAt); // S(pos−1) → pin
    const out = at(pinAt, idx[pos]!); // pin → S(pos)
    if (!into || !out) continue; // null or unknown: this position is out
    const legs: Leg[] = [];
    for (let j = 1; j < stops.length; j++) {
      if (j === pos) legs.push(into, out);
      else legs.push(base[j - 1]!);
    }
    // stops 1..pos−1, the pin, then stops pos..k
    const order = [...stops.slice(1, pos), null, ...stops.slice(pos)];
    const arrivals = planStopTimes(
      legs.map((l) => l.durationS),
      departureAt,
      order.map((x) => (x === null ? newKind : (x.kind as StopKind))),
      order.map(noPromise),
      eta,
    );
    // how far an existing stop moves against the line as it stands
    let maxShift = 0;
    for (let j = 1; j < stops.length; j++) {
      const now = arrivals[j < pos ? j - 1 : j]!;
      maxShift = Math.max(
        maxShift,
        Math.round((now.getTime() - baseArrivals[j - 1]!.getTime()) / 1000),
      );
    }
    const last = arrivals[arrivals.length - 1]!.getTime();
    // the positions come in order, so the first of equals is the earliest
    if (win === null || last < win.last || (last === win.last && maxShift < win.maxShift)) {
      win = { pos, legs, arrivals, last, maxShift };
    }
  }
  if (win === null) return null;

  const detourS = Math.max(
    0,
    win.legs.reduce((a, l) => a + l.durationS, 0) - base.reduce((a, l) => a + l.durationS, 0),
  );
  const detourM = Math.max(
    0,
    win.legs.reduce((a, l) => a + l.distanceM, 0) - base.reduce((a, l) => a + l.distanceM, 0),
  );
  if (detourS > s.max_detour_s) return null;

  const lastAt = win.arrivals[win.arrivals.length - 1]!;
  const stopAt = win.arrivals[win.pos - 1]!;
  const latest =
    toCampus && trip.latest_arrival_at !== null ? Date.parse(trip.latest_arrival_at) : null;
  const factor = todFactor(stopAt, eta);
  return {
    trip_id: trip.trip_id,
    route_version: trip.route_version,
    insert_after_seq: stops[win.pos - 1]!.seq,
    detour_s: detourS,
    detour_m: detourM,
    detour_min_display: minutes(detourS, factor),
    tod_factor: factor,
    stop_eta_at: stopAt.toISOString(),
    campus_eta_at: toCampus ? lastAt.toISOString() : null,
    breaks_promise: latest !== null && lastAt.getTime() > latest,
  };
}

function etaOf(ctx: RefineContext) {
  const holidays = new Set(ctx.holidays);
  return {
    factors: ctx.settings.tod_factors,
    sliceS: ctx.settings.slice_s,
    dwellS: ctx.settings.dwell_s,
    isHoliday: (date: string) => holidays.has(date),
  };
}

/** 04 §2.3: the pin against every trip, from one `/table`. */
export async function refine(
  ctx: RefineContext,
  pin: LngLat,
  osrm: OsrmMatrix,
): Promise<RefineResult> {
  if (!Number.isFinite(pin[0]) || !Number.isFinite(pin[1])) throw new Error('refine: pin');
  // A settings fault is a fault of the whole call, never a trip quietly missing from it.
  todFactor(new Date(0), etaOf(ctx));
  const points: LngLat[] = [pin];
  const index = new Map<string, number>();
  for (const trip of ctx.trips) {
    for (const x of trip.stops) {
      if (!index.has(key(x.point))) {
        index.set(key(x.point), points.length);
        points.push(x.point);
      }
    }
  }
  if (points.length === 1) return { mode: 'refined', results: [] };
  let grid: OsrmCell[][];
  try {
    grid = await osrm.matrix(points);
  } catch (error) {
    // `unavailable` is OSRM missing, down, slow, answering a wrong shape, or unable to route from this pin at all
    // (no segment near it): the search keeps its estimates in each case.
    if (error instanceof OsrmError) return { mode: 'estimates_only', results: [] };
    throw error;
  }
  const at = (from: number, to: number): OsrmCell | undefined => {
    const c = grid[from]?.[to];
    // a drive over a day is not a route the time model can chain: no answer for that leg
    return c !== undefined && c !== null && !(c.durationS >= 0 && c.durationS <= MAX_LEG_S)
      ? null
      : c;
  };
  const results: RefinedTrip[] = [];
  for (const trip of ctx.trips) {
    // One row the time model cannot chain leaves only its own trip out of the answer (rank.ts drops it).
    let one: RefinedTrip | null = null;
    try {
      one = best(ctx, trip, index, at);
    } catch {
      one = null;
    }
    if (one !== null) results.push(one);
  }
  return { mode: 'refined', results };
}

// --- B32 part 5b (04 §2.6): one trip of the caller's, up to ten passenger pins ---------------------------------------

/** svc.refine_pins_context's answer: the refine context for the one trip, and each asked pin as its area's centre. */
export interface PinsContext extends RefineContext {
  pins: { passenger_request_id: string; point: LngLat }[];
}

/** What the driver reads of one pin: the whole-bucket detour, the campus time to the minute, the flag. */
export interface PinRefined {
  passenger_request_id: string;
  detour_s: number;
  detour_min_display: number;
  /** To a campus only, rounded UP to a whole minute; null from a campus. */
  campus_eta_at: string | null;
  breaks_promise: boolean;
}

/**
 * The context as the computation needs it, or an error (a 500: the read is ours): the refine context's checks with
 * at most one trip, and pins that are asked ids, once each, as a point in range; no pin without a trip.
 */
export function readPinsContext(raw: unknown, asked: readonly string[]): PinsContext {
  const ctx = readRefineContext(raw);
  const pins = (raw as Record<string, unknown>).pins;
  if (ctx.trips.length > 1) broken('trips');
  if (!Array.isArray(pins) || pins.length > MAX_REFINE_TRIPS) broken('pins');
  if ((pins as unknown[]).length > 0 && ctx.trips.length === 0) broken('pins without a trip');
  const seen = new Set<string>();
  for (const pin of pins as unknown[]) {
    const p = pin as { passenger_request_id?: unknown; point?: unknown } | null;
    if (typeof p !== 'object' || p === null) broken('pin');
    const id = p.passenger_request_id;
    if (typeof id !== 'string' || !asked.includes(id) || seen.has(id)) broken('pin id');
    seen.add(id);
    const pt = p.point;
    if (
      !Array.isArray(pt) ||
      pt.length !== 2 ||
      typeof pt[0] !== 'number' ||
      typeof pt[1] !== 'number' ||
      !(Math.abs(pt[0]) <= 180) ||
      !(Math.abs(pt[1]) <= 90)
    )
      broken('pin point');
  }
  return raw as PinsContext;
}

/** The best insertion of each pin in the one trip, from one `/table` over the pins then the trip's stops. */
export async function refinePins(
  ctx: PinsContext,
  osrm: OsrmMatrix,
): Promise<{
  mode: 'refined' | 'estimates_only';
  results: (RefinedTrip & { passenger_request_id: string })[];
}> {
  todFactor(new Date(0), etaOf(ctx));
  const trip = ctx.trips[0];
  if (trip === undefined || ctx.pins.length === 0) return { mode: 'refined', results: [] };
  const points: LngLat[] = ctx.pins.map((p) => p.point);
  const index = new Map<string, number>();
  for (const x of trip.stops) {
    if (!index.has(key(x.point))) {
      index.set(key(x.point), points.length);
      points.push(x.point);
    }
  }
  let grid: OsrmCell[][];
  try {
    grid = await osrm.matrix(points);
  } catch (error) {
    if (error instanceof OsrmError) return { mode: 'estimates_only', results: [] };
    throw error;
  }
  const at = (from: number, to: number): OsrmCell | undefined => {
    const c = grid[from]?.[to];
    return c !== undefined && c !== null && !(c.durationS >= 0 && c.durationS <= MAX_LEG_S)
      ? null
      : c;
  };
  const results: (RefinedTrip & { passenger_request_id: string })[] = [];
  ctx.pins.forEach((pin, i) => {
    // One pin the time model cannot chain is left out alone; the others keep their answer.
    try {
      const one = best(ctx, trip, index, at, i);
      if (one !== null) results.push({ ...one, passenger_request_id: pin.passenger_request_id });
    } catch {
      /* left out */
    }
  });
  return { mode: 'refined', results };
}

/** What a driver may read of a pin: nothing finer than the ranking's own unit (whole detour buckets, whole minutes). */
export function toPinView(
  results: (RefinedTrip & { passenger_request_id: string })[],
  bucketS: number,
): PinRefined[] {
  return results.map((r) => {
    const detourS = Math.ceil(r.detour_s / bucketS) * bucketS;
    return {
      passenger_request_id: r.passenger_request_id,
      detour_s: detourS,
      detour_min_display: ceilTol((detourS * r.tod_factor) / 60),
      campus_eta_at:
        r.campus_eta_at === null
          ? null
          : new Date(Math.ceil(Date.parse(r.campus_eta_at) / 60_000) * 60_000).toISOString(),
      breaks_promise: r.breaks_promise,
    };
  });
}
