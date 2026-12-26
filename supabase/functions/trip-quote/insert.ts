// trip-quote's insert mode (B15 part 5b; 03 §3.7, §4.3; 04 §3.3.2): the driver's quote for accepting one pending
// request. This file starts with the reader of `svc.insert_quote_context`'s answer: the computation that tries the
// request's pin at every position between the trip's first and last stop follows it (`insertQuote`), then comes the
// handler's mode. The reader trusts nothing it is given: the service read is ours, so a shape it should never have
// is a fault (a 500), never a refusal. Pure apart from the OSRM client; it never logs.
import { planStopTimes, type StopKind } from '../_shared/eta-model.ts';
import { encodePolyline, fallbackLeg, simplify, type LngLat } from '../_shared/geo.ts';
import { OsrmError, type Osrm } from '../_shared/osrm.ts';
import { QuoteError, type Direction, type QuoteContext } from './quote.ts';

export interface InsertStop {
  id: string;
  seq: number;
  kind: string;
  point: LngLat;
  label: string;
  planned_eta_at: string | null;
  promised_at: string | null;
  leg_distance_m: number | null;
  leg_duration_s: number | null;
}

/** svc.insert_quote_context's answer. */
export interface InsertContext extends Omit<QuoteContext, 'home_label'> {
  trip_id: string;
  route_version: number;
  direction: Direction;
  departure_at: string;
  latest_arrival_at: string | null;
  route_distance_m: number | null;
  route_duration_s: number | null;
  stops: InsertStop[];
  request: { id: string; point: LngLat; label: string };
}

export interface InsertQuote {
  /** What svc.store_route_quote stores. */
  stored: Record<string, unknown>;
  /** What the driver's preview (05 M29) gets beside the quote id and its expiry. */
  view: {
    route_version: number;
    detour_s: number;
    detour_m: number;
    new_stop_eta_at: string;
    campus_eta_at: string | null;
    breaks_promise: boolean;
    late_by_s: number | null;
    shifts: { stop_id: string; shift_s: number }[];
    estimated: boolean;
    route: string;
    stops: {
      seq: number;
      kind: string;
      stop_id: string | null;
      eta_at: string;
    }[];
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DATASET = /^[A-Za-z0-9._:-]{1,64}$/;

function broken(what: string): never {
  throw new Error(`insert context: ${what}`);
}
const isLngLat = (v: unknown): v is LngLat =>
  Array.isArray(v) &&
  v.length === 2 &&
  typeof v[0] === 'number' &&
  typeof v[1] === 'number' &&
  Math.abs(v[0]) <= 180 &&
  Math.abs(v[1]) <= 90;
const isTime = (v: unknown): v is string =>
  typeof v === 'string' && /[Zz]$|[+-]\d{2}(:?\d{2})?$/.test(v) && !Number.isNaN(Date.parse(v));
const isCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1e9;
const isFiniteSize = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v) && v >= 0;
/** The settings the insert computation reads as numbers (the publish mode's QuoteContext settings). */
const SETTING_COUNTS = [
  'slice_s',
  'dwell_s',
  'max_snap_m',
  'min_distance_m',
  'simplify_tolerance_m',
] as const;
const orNull = <T>(v: unknown, ok: (x: unknown) => x is T): v is T | null => v === null || ok(v);

/**
 * The context as the computation needs it, or an error (a 500: the service read is ours, so a shape it should never
 * have is a fault, never a refusal): the ends first and last, the passenger stops of the trip's one kind between
 * them, at most five stops (seats ≤ 4, so the quote holds at most six), every point, time and count in range.
 */
export function readInsertContext(raw: unknown): InsertContext {
  return readTripContext(raw, true, 5) as InsertContext;
}

/**
 * The same checks for any quote that reads a trip's live stops: `withRequest` for the insert and invite modes (the
 * request or pin is the new stop, so the existing stops are at most five), without it for `edit` (edit.ts: the
 * trip's own stops only, at most six).
 */
export function readTripContext(
  raw: unknown,
  withRequest: boolean,
  maxStops: number,
): Omit<InsertContext, 'request'> {
  if (typeof raw !== 'object' || raw === null) broken('object');
  const c = raw as Record<string, unknown>;
  if (typeof c.trip_id !== 'string' || !UUID.test(c.trip_id)) broken('trip_id');
  if (!isCount(c.route_version)) broken('route_version');
  if (c.direction !== 'to_campus' && c.direction !== 'from_campus') broken('direction');
  if (!isTime(c.departure_at)) broken('departure_at');
  if (!orNull(c.latest_arrival_at, isTime)) broken('latest_arrival_at');
  if (!orNull(c.route_distance_m, isCount) || !orNull(c.route_duration_s, isCount)) broken('route');
  const req = c.request as Record<string, unknown> | null | undefined;
  if (
    withRequest &&
    (typeof req !== 'object' ||
      req === null ||
      typeof req.id !== 'string' ||
      !UUID.test(req.id) ||
      !isLngLat(req.point) ||
      typeof req.label !== 'string' ||
      req.label === '')
  )
    broken('request');
  const campus = c.campus as Record<string, unknown> | null | undefined;
  if (
    typeof campus !== 'object' ||
    campus === null ||
    !isLngLat(campus.point) ||
    typeof campus.label !== 'string'
  )
    broken('campus');
  const settings = c.settings as Record<string, unknown> | null | undefined;
  if (
    typeof settings !== 'object' ||
    settings === null ||
    typeof settings.tod_factors !== 'object' ||
    settings.tod_factors === null ||
    typeof settings.dataset_version !== 'string' ||
    !SETTING_COUNTS.every((k) => isFiniteSize(settings[k]))
  )
    broken('settings');
  if (!Array.isArray(c.holidays) || !c.holidays.every((d) => typeof d === 'string'))
    broken('holidays');
  const stops = c.stops;
  if (!Array.isArray(stops) || stops.length < 2 || stops.length > maxStops) broken('stops');
  const passenger = c.direction === 'to_campus' ? 'pickup' : 'dropoff';
  const ids = new Set<string>();
  let lastSeq = -1;
  stops.forEach((x: unknown, i) => {
    const s = x as Record<string, unknown> | null;
    // The computation keeps the stops in the order given and names them by id: seq must grow, ids must differ.
    if (typeof s !== 'object' || s === null || !isCount(s.seq) || s.seq <= lastSeq) broken('stop');
    if (typeof s.id !== 'string' || ids.has(s.id)) broken('stop');
    lastSeq = s.seq;
    ids.add(s.id);
    const kind = i === 0 ? 'origin' : i === stops.length - 1 ? 'destination' : passenger;
    if (
      typeof s !== 'object' ||
      s === null ||
      typeof s.id !== 'string' ||
      !UUID.test(s.id) ||
      s.kind !== kind ||
      !isLngLat(s.point) ||
      typeof s.label !== 'string' ||
      s.label === '' ||
      !orNull(s.planned_eta_at, isTime) ||
      !orNull(s.promised_at, isTime) ||
      (s.promised_at !== null && kind !== 'pickup') ||
      !orNull(s.leg_distance_m, isCount) ||
      !orNull(s.leg_duration_s, isCount)
    )
      broken('stop');
  });
  return raw as Omit<InsertContext, 'request'>;
}

interface Leg {
  distanceM: number;
  durationS: number;
}

interface Candidate {
  /** The pin goes before the existing stop at this index (1 … n − 1). */
  at: number;
  legs: Leg[];
  line: LngLat[];
}

interface Scored extends Candidate {
  arrivals: Date[];
  shifts: { stop_id: string; shift_s: number }[];
  last: number;
  maxShift: number;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const sum = (legs: Leg[], k: keyof Leg): number => legs.reduce((a, l) => a + l[k], 0);

/**
 * The pin at every position between the trip's ends, the existing order kept (D4-4). `mode` is `insert` for a
 * request's quote and `invite` for a pin's (invite.ts: the stored quote names the pin, and the hash its own mode).
 * Each position is one OSRM
 * `route` through all its stops (03 §3.7 step 2 allows it), so every leg comes from one dataset; OSRM down gives
 * 04 §3.7's straight line for the two legs at the pin and the stored legs elsewhere (`estimated`). The detour is
 * measured against the stops as they are now, not the stored totals: those still count a stop that has left.
 */
export async function insertQuote(
  ctx: InsertContext,
  osrm: Osrm,
  requestedBy: string,
  mode: 'insert' | 'invite' = 'insert',
): Promise<InsertQuote> {
  const s = ctx.settings;
  const toCampus = ctx.direction === 'to_campus';
  const pin = ctx.request.point;
  const stops = ctx.stops;
  const points = stops.map((x) => x.point);
  const sequence = (at: number): LngLat[] => [...points.slice(0, at), pin, ...points.slice(at)];
  const positions = Array.from({ length: stops.length - 1 }, (_, i) => i + 1);
  // The leg into stops[k] as stored, or the straight line: where one is missing, where a removed stop leaves a gap in
  // the seqs (the stored leg then starts at that stop), and where the stop before it has no legs of its own (a renewed
  // seat's stop is inserted with none, private.renew_series_bookings: the stored leg was measured from the stop before
  // the insertion). The origin, k - 1 = 0, has none by nature. The same rule as edit.ts's. It also prices the detour
  // baseline when OSRM finds no route through the current stops although a pin position routes (below).
  const keptLeg = (k: number): Leg => {
    const x = stops[k]!;
    const before = stops[k - 1]!;
    const measured =
      x.seq === before.seq + 1 &&
      (k === 1 || (before.leg_distance_m !== null && before.leg_duration_s !== null));
    if (measured && x.leg_distance_m !== null && x.leg_duration_s !== null)
      return { distanceM: x.leg_distance_m, durationS: x.leg_duration_s };
    return fallbackLeg(points[k - 1]!, points[k]!);
  };

  // 04 §3.3.2 steps 2 to 4: the snap check, then one route per position and the direct leg (step 6).
  let estimated = false;
  let candidates: Candidate[] = [];
  let directM: number | null = null;
  let current: Leg[] | null = null;
  try {
    const snapM = await osrm.nearest(pin);
    if (snapM > s.max_snap_m) throw new QuoteError(400, 'pin_off_road', { field: 'pin' });
    const direct = osrm
      .route(toCampus ? [pin, ctx.campus.point] : [ctx.campus.point, pin])
      .then((r) => r.distanceM)
      .catch((error: unknown) => {
        if (error instanceof OsrmError) return null;
        throw error;
      });
    // Review round 1: awaited only after the positions, so a fault there must not leave this one unhandled.
    direct.catch(() => undefined);
    // The route through the stops as they are. No road for it leaves the kept legs; down is down for all.
    const through = osrm.route(points).catch((error: unknown) => {
      if (error instanceof OsrmError && error.kind !== 'unavailable') return null;
      throw error;
    });
    through.catch(() => undefined);
    const settled = await Promise.allSettled(positions.map((at) => osrm.route(sequence(at))));
    for (const [i, result] of settled.entries()) {
      if (result.status === 'fulfilled') {
        candidates.push({ at: positions[i]!, legs: result.value.legs, line: result.value.line });
        continue;
      }
      const error: unknown = result.reason;
      if (!(error instanceof OsrmError)) throw error;
      if (error.kind === 'unavailable') throw error;
    }
    if (candidates.length === 0) throw new QuoteError(400, 'pin_off_road', { field: 'pin' });
    directM = await direct;
    current = (await through)?.legs ?? null;
  } catch (error) {
    if (error instanceof OsrmError && error.kind === 'no_route') {
      throw new QuoteError(400, 'pin_off_road', { field: 'pin' });
    }
    if (!(error instanceof OsrmError)) throw error;
    // 04 §3.7: the straight line for the two legs that touch the pin; a stored leg elsewhere, or the line too.
    estimated = true;
    directM = null;
    candidates = positions.map((at) => {
      const seq = sequence(at);
      const legs = seq.slice(1).map((p, k): Leg => {
        if (k + 1 === at || k === at) return fallbackLeg(seq[k]!, p); // the two legs at the pin
        return keptLeg(k + 1 > at ? k : k + 1); // the existing stop this leg ends at
      });
      return { at, legs, line: seq };
    });
  }

  // 04 §3.4 and 03 §3.7 step 3: the ETA chain with the existing promises (the driver waits, never earlier).
  const departureAt = new Date(ctx.departure_at);
  const holidays = new Set(ctx.holidays);
  const eta = {
    factors: s.tod_factors,
    sliceS: s.slice_s,
    dwellS: s.dwell_s,
    isHoliday: (date: string) => holidays.has(date),
  };
  const newKind: StopKind = toCampus ? 'pickup' : 'dropoff';
  const scored: Scored[] = candidates.map((c) => {
    const order = [...stops.slice(0, c.at), null, ...stops.slice(c.at)].slice(1);
    const arrivals = planStopTimes(
      c.legs.map((l) => l.durationS),
      departureAt,
      order.map((x) => (x === null ? newKind : (x.kind as StopKind))),
      order.map((x) => (x?.promised_at ? new Date(x.promised_at) : null)),
      eta,
    );
    const shifts = order.flatMap((x, k) =>
      x?.planned_eta_at
        ? [
            {
              stop_id: x.id,
              shift_s: Math.round((arrivals[k]!.getTime() - Date.parse(x.planned_eta_at)) / 1000),
            },
          ]
        : [],
    );
    return {
      ...c,
      arrivals,
      shifts,
      last: arrivals[arrivals.length - 1]!.getTime(),
      maxShift: Math.max(0, ...shifts.map((h) => h.shift_s)),
    };
  });
  // 03 §3.7 step 4: the candidates are in position order, so the first of equals is the earliest.
  const win = scored.reduce((best, c) =>
    c.last < best.last || (c.last === best.last && c.maxShift < best.maxShift) ? c : best,
  );

  // 03 §3.7 step 5: the detour against the trip as it is now, never below zero (the store's rule).
  const distanceM = sum(win.legs, 'distanceM');
  const durationS = sum(win.legs, 'durationS');
  // Both sides of the difference summed leg by leg from the same source: OSRM's two routes, or, with no route through
  // the stops as they are, the stored and straight legs.
  const now = current ?? stops.slice(1).map((_, k) => keptLeg(k + 1));
  const lastAt = win.arrivals[win.arrivals.length - 1]!;
  const campusEtaAt = toCampus ? lastAt.toISOString() : null;
  const latest =
    toCampus && ctx.latest_arrival_at !== null ? Date.parse(ctx.latest_arrival_at) : null;
  const breaksPromise = latest !== null && lastAt.getTime() > latest;
  const lateByS =
    latest === null ? null : Math.max(0, Math.ceil((lastAt.getTime() - latest) / 1000));
  const simplified = simplify(win.line, s.simplify_tolerance_m);
  const version =
    estimated || s.dataset_version === 'unset' || !DATASET.test(s.dataset_version)
      ? null
      : s.dataset_version;

  const order = [...stops.slice(0, win.at), null, ...stops.slice(win.at)];
  const storedStops = order.map((x, seq) => {
    const leg = seq > 0 ? win.legs[seq - 1]! : null;
    const etaAt = seq === 0 ? departureAt.toISOString() : win.arrivals[seq - 1]!.toISOString();
    return {
      seq,
      kind: x === null ? newKind : x.kind,
      ...(x === null ? {} : { stop_id: x.id }),
      point: x === null ? pin : x.point,
      label: x === null ? ctx.request.label : x.label,
      eta_at: etaAt,
      ...(x?.promised_at ? { promised_at: x.promised_at } : {}),
      ...(leg === null ? {} : { leg_distance_m: leg.distanceM, leg_duration_s: leg.durationS }),
    };
  });
  const newStopEtaAt = win.arrivals[win.at - 1]!.toISOString();

  const stored = {
    mode,
    trip_id: ctx.trip_id,
    route_version: ctx.route_version,
    ...(mode === 'invite'
      ? { subject_passenger_request_id: ctx.request.id }
      : { subject_request_id: ctx.request.id }),
    requested_by: requestedBy,
    inputs_hash: await sha256Hex(
      JSON.stringify([
        mode,
        ctx.trip_id,
        ctx.route_version,
        ctx.request.id,
        pin,
        departureAt.toISOString(),
        version,
        requestedBy,
      ]),
    ),
    stops: storedStops,
    route_line: { type: 'LineString', coordinates: simplified },
    distance_m: distanceM,
    duration_s: durationS,
    detour_m: Math.max(0, distanceM - sum(now, 'distanceM')),
    detour_s: Math.max(0, durationS - sum(now, 'durationS')),
    campus_eta_at: campusEtaAt,
    breaks_promise: breaksPromise,
    late_by_s: lateByS,
    shifts: win.shifts,
    provider: estimated ? 'fallback' : 'osrm',
    direct_distance_m: directM,
    osrm_dataset_version: version,
    estimated,
  };
  return {
    stored,
    view: {
      route_version: ctx.route_version,
      detour_s: stored.detour_s,
      detour_m: stored.detour_m,
      new_stop_eta_at: newStopEtaAt,
      campus_eta_at: campusEtaAt,
      breaks_promise: breaksPromise,
      late_by_s: lateByS,
      shifts: win.shifts,
      estimated,
      route: encodePolyline(simplified),
      stops: storedStops.map((x) => ({
        seq: x.seq,
        kind: x.kind,
        stop_id: 'stop_id' in x ? (x.stop_id as string) : null,
        eta_at: x.eta_at,
      })),
    },
  };
}
