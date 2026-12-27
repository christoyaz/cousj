// trip-quote's edit mode (B36 part 3c; 03 §3.7, §3.8 steps 3 to 5, §4.3; 04 §3.3): the driver's quote for moving a
// scheduled trip's departure (05 M30). The trip keeps its live stops and their order: one OSRM `route` through
// them, then the ETA chain again from the new departure (04 §3.4) with no promise to wait for, because an explicit
// edit may move a pickup earlier (03 §3.8 step 4: update_trip promises every pickup again at its new time). OSRM
// down or unset gives 04 §3.7's estimate from the stored legs (`estimated`, provider `fallback`). The result is the
// shape svc.store_edit_quote takes: every live stop by its id, the first at the new departure and the campus time
// the last stop's, to the instant. A moved pin (B36 pin edit, 03 §3.8, 04 §3.3.2 step 6) replaces the driver's end, the
// start to a campus and the last stop from it: the pin is snapped like a publish pin (a road within max_snap_m, a route
// to the campus, a distance of at least min_distance_m), the stops are routed through it, and the base route of the pin
// and the campus is stored with the quote for update_trip to write on the trip (04 §3.3.3). A promise is not quoted.
// Pure apart from the OSRM client; it never logs.
import { planStopTimes, type StopKind } from '../_shared/eta-model.ts';
import { encodePolyline, fallbackLeg, haversineM, simplify, type LngLat } from '../_shared/geo.ts';
import { OsrmError, type Osrm } from '../_shared/osrm.ts';
import { DATASET, readTripContext, sha256Hex, type InsertContext } from './insert.ts';
import { QuoteError } from './quote.ts';

/** svc.edit_quote_context's answer: the insert context without a request, and up to six stops. */
export type EditContext = Omit<InsertContext, 'request'>;

export interface EditQuote {
  /** What svc.store_edit_quote stores. */
  stored: Record<string, unknown>;
  /** What the time fields (05 M30) get beside the quote id and its expiry. */
  view: {
    route_version: number;
    departure_at: string;
    /** The last stop's planned time: the campus arrival to a campus, the drop-off at the driver's end from one. */
    arrival_at: string;
    campus_eta_at: string | null;
    breaks_promise: boolean;
    /** Seconds after the promise (0 within it); null with no promise (from the campus). */
    late_by_s: number | null;
    estimated: boolean;
    /** The move against the planned time of every stop that has one, in order (update_trip decides who is told). */
    shifts: { stop_id: string; shift_s: number }[];
    route: string;
    stops: { seq: number; kind: string; stop_id: string; eta_at: string }[];
  };
}

/** The context as the computation needs it: insert.ts's checks, the trip's own stops only, at most six. */
export function readEditContext(raw: unknown): EditContext {
  return readTripContext(raw, false, 6);
}

interface Leg {
  distanceM: number;
  durationS: number;
}

const sum = (legs: Leg[], k: keyof Leg): number => legs.reduce((a, l) => a + l[k], 0);

/** The trip's stops at the new departure: one route through all of them, the times from the model. */
export async function editQuote(
  ctx: EditContext,
  departureAt: Date,
  osrm: Osrm,
  requestedBy: string,
  /** `recompute` (recompute.ts) keeps every pickup's promise (DL-2); `edit` plans with none. */
  mode: 'edit' | 'recompute' = 'edit',
  /** The driver's new pin (an edit only); one within a metre of the stop it replaces is no move. */
  pin?: LngLat,
): Promise<EditQuote> {
  const s = ctx.settings;
  const toCampus = ctx.direction === 'to_campus';
  const stops = ctx.stops;
  if (pin !== undefined && mode !== 'edit')
    throw new Error('edit: only an edit quote moves the pin');
  // The driver's end: the start to a campus, the last stop from it (03 §3.8: the pin is the trip's own end).
  const endAt = toCampus ? 0 : stops.length - 1;
  const moved = pin !== undefined && haversineM(pin, stops[endAt]!.point) > 1;
  const points: LngLat[] = stops.map((x, k) => (moved && k === endAt ? pin! : x.point));
  // 04 E11, as the save checks it: inside Lebanon's box, so that no estimate is made for a point on another continent.
  if (moved && !(pin![0] >= 35.1 && pin![0] <= 36.63 && pin![1] >= 33.05 && pin![1] <= 34.7))
    throw new QuoteError(400, 'pin_out_of_area', { field: 'pin' });
  const campus = stops[toCampus ? stops.length - 1 : 0]!.point;
  const ends: [LngLat, LngLat] = toCampus ? [points[0]!, campus] : [campus, points[endAt]!];

  // 04 §3.3.2: one route through the stops. Any OSRM answer that is not a route (down, unset, no road) gives the
  // stored legs, with the straight line where one is missing or where a removed stop leaves a gap (below): the trip
  // already runs on these stops.
  let estimated = false;
  let legs: Leg[];
  let line: LngLat[];
  /** The base route of the new pin and the campus, only for a moved pin. */
  let base: Leg | null = null;
  try {
    // A moved pin is snapped first, as a publish pin is (04 §3.3.2 step 2): a road within max_snap_m.
    if (moved && (await osrm.nearest(pin!)) > s.max_snap_m)
      throw new QuoteError(400, 'pin_off_road', { field: 'pin' });
    if (moved) {
      // The base route first: no road from the pin to the campus is a pin the driver has to move. A stop that no
      // road reaches is not the pin's fault: the stops below fall to the estimate, as an unmoved trip does.
      try {
        const driven = await osrm.route(ends);
        base = { distanceM: driven.distanceM, durationS: driven.durationS };
      } catch (error) {
        if (error instanceof OsrmError && error.kind === 'no_route')
          throw new QuoteError(400, 'pin_off_road', { field: 'pin' });
        throw error;
      }
    }
    const routed = await osrm.route(points);
    legs = routed.legs;
    line = routed.line;
    if (legs.length !== stops.length - 1) throw new OsrmError('unavailable');
  } catch (error) {
    if (!(error instanceof OsrmError)) throw error;
    estimated = true;
    line = points;
    legs = stops.slice(1).map((x, k): Leg => {
      // private.release_booking only marks a removed stop, so the live seqs may have a gap: the leg after it may have
      // been measured from the removed stop, not from the live one before it, so it is not trusted: the straight line
      // (04 §3.7). A committed edit keeps the gap but rewrites the legs, so this can undo a good leg while OSRM is down.
      // The stop before it with no legs of its own (a renewed seat's stop is inserted with none, private.renew_series_bookings)
      // gives the same: the leg after it was measured from the stop before the insertion (an origin has none, k = 0).
      const before = stops[k]!;
      const measured =
        x.seq === before.seq + 1 &&
        (k === 0 || (before.leg_distance_m !== null && before.leg_duration_s !== null));
      // The leg that touches a moved end was measured from the old point: the straight line from the new one.
      const atPin = moved && (toCampus ? k === 0 : k === stops.length - 2);
      if (measured && !atPin && x.leg_distance_m !== null && x.leg_duration_s !== null)
        return { distanceM: x.leg_distance_m, durationS: x.leg_duration_s };
      return fallbackLeg(points[k]!, points[k + 1]!);
    });
    // A base route OSRM did measure stays: only the stops' route failed, and the base sets the seat price.
    if (moved && base === null) base = fallbackLeg(ends[0], ends[1]);
  }
  // 04 §3.3.2 step 4, as publish: a pin that leaves less than min_distance_m to the campus is no trip.
  if (base !== null && base.distanceM < s.min_distance_m)
    throw new QuoteError(400, 'route_too_short', { field: 'pin', min_m: s.min_distance_m });

  // 04 §3.4: the ETA chain from the departure. An edit has no promise to wait for; a recompute waits for each (DL-2).
  const holidays = new Set(ctx.holidays);
  const after = stops.slice(1);
  const arrivals = planStopTimes(
    legs.map((l) => l.durationS),
    departureAt,
    after.map((x) => x.kind as StopKind),
    after.map((x) => (mode === 'recompute' && x.promised_at ? new Date(x.promised_at) : null)),
    {
      factors: s.tod_factors,
      sliceS: s.slice_s,
      dwellS: s.dwell_s,
      isHoliday: (date: string) => holidays.has(date),
    },
  );
  const lastAt = arrivals[arrivals.length - 1]!;

  const distanceM = sum(legs, 'distanceM');
  const durationS = sum(legs, 'durationS');
  const currentM = ctx.route_distance_m ?? after.reduce((a, x) => a + (x.leg_distance_m ?? 0), 0);
  const currentS = ctx.route_duration_s ?? after.reduce((a, x) => a + (x.leg_duration_s ?? 0), 0);
  const campusEtaAt = toCampus ? lastAt.toISOString() : null;
  const latest =
    toCampus && ctx.latest_arrival_at !== null ? Date.parse(ctx.latest_arrival_at) : null;
  const breaksPromise = latest !== null && lastAt.getTime() > latest;
  const lateByS =
    latest === null ? null : Math.max(0, Math.ceil((lastAt.getTime() - latest) / 1000));
  const simplified = simplify(line, s.simplify_tolerance_m);
  const version =
    estimated || s.dataset_version === 'unset' || !DATASET.test(s.dataset_version)
      ? null
      : s.dataset_version;

  const storedStops = stops.map((x, seq) => {
    const leg = seq > 0 ? legs[seq - 1]! : null;
    return {
      seq,
      kind: x.kind,
      stop_id: x.id,
      point: points[seq]!,
      label: x.label,
      eta_at: seq === 0 ? departureAt.toISOString() : arrivals[seq - 1]!.toISOString(),
      ...(leg === null ? {} : { leg_distance_m: leg.distanceM, leg_duration_s: leg.durationS }),
    };
  });
  const shifts = stops.flatMap((x, seq) =>
    x.planned_eta_at
      ? [
          {
            stop_id: x.id,
            shift_s: Math.round(
              (Date.parse(storedStops[seq]!.eta_at) - Date.parse(x.planned_eta_at)) / 1000,
            ),
          },
        ]
      : [],
  );

  const stored = {
    mode,
    trip_id: ctx.trip_id,
    route_version: ctx.route_version,
    requested_by: requestedBy,
    inputs_hash: await sha256Hex(
      JSON.stringify([
        mode,
        ctx.trip_id,
        ctx.route_version,
        departureAt.toISOString(),
        version,
        requestedBy,
        ...(moved ? [pin] : []),
      ]),
    ),
    stops: storedStops,
    route_line: { type: 'LineString', coordinates: simplified },
    distance_m: distanceM,
    duration_s: durationS,
    detour_m: Math.max(0, distanceM - currentM),
    detour_s: Math.max(0, durationS - currentS),
    campus_eta_at: campusEtaAt,
    breaks_promise: breaksPromise,
    late_by_s: lateByS,
    provider: estimated ? 'fallback' : 'osrm',
    ...(base === null ? {} : { base_distance_m: base.distanceM, base_duration_s: base.durationS }),
    osrm_dataset_version: version,
    estimated,
  };
  return {
    stored,
    view: {
      route_version: ctx.route_version,
      departure_at: departureAt.toISOString(),
      arrival_at: lastAt.toISOString(),
      campus_eta_at: campusEtaAt,
      breaks_promise: breaksPromise,
      late_by_s: lateByS,
      estimated,
      shifts,
      route: encodePolyline(simplified),
      stops: storedStops.map((x) => ({
        seq: x.seq,
        kind: x.kind,
        stop_id: x.stop_id,
        eta_at: x.eta_at,
      })),
    },
  };
}
