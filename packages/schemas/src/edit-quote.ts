// trip-quote's answer in mode `edit` (B36 part 3c; 03 §3.8, §4.3; 05 M30): the driver's quote for moving a trip's
// departure, which M30 shows (the arrival, whether the promise breaks) and later hands to update_trip. Parsed before
// use; a malformed answer is null. Unknown keys are dropped. The answer must hold together as the function builds it:
// the trip's own stops in order from the origin to the destination, every one with its id, the first at the new
// departure and the last at the arrival (the campus time is that instant or none), times that never go back, every
// shift naming a stop of the quote, and a broken promise late by at least a second.
import { z } from 'zod';

export type EditStopKind = 'origin' | 'pickup' | 'dropoff' | 'destination';

/** The edit quote, in the app's camelCase. */
export interface EditQuote {
  quoteId: string;
  expiresAt: string;
  /** The trip's route version the quote was made on: update_trip refuses it once the trip changed. */
  routeVersion: number;
  departureAt: string;
  /** The last stop's time: the campus arrival to a campus, the drop-off at the driver's end from one. */
  arrivalAt: string;
  /** The arrival at the campus; null for a from_campus trip. */
  campusEtaAt: string | null;
  breaksPromise: boolean;
  /** Seconds after the promise (0 within it); null with no promise (from the campus). */
  lateByS: number | null;
  estimated: boolean;
  /** Each stop's move against its planned time, in seconds (negative: earlier). */
  shifts: { stopId: string; shiftS: number }[];
  /** The route as an encoded polyline, precision 5. */
  route: string;
  stops: { seq: number; kind: EditStopKind; stopId: string; etaAt: string }[];
}

const instant = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();
const same = (x: string, y: string): boolean => Date.parse(x) === Date.parse(y);

const stop = z.object({
  seq: count,
  kind: z.enum(['origin', 'pickup', 'dropoff', 'destination']),
  stop_id: z.uuid(),
  eta_at: instant,
});

const schema = z
  .object({
    quote_id: z.uuid(),
    expires_at: instant,
    route_version: count,
    departure_at: instant,
    arrival_at: instant,
    campus_eta_at: instant.nullable(),
    breaks_promise: z.boolean(),
    late_by_s: count.nullable(),
    estimated: z.boolean(),
    shifts: z.array(z.object({ stop_id: z.uuid(), shift_s: z.number().int() })).max(6),
    route: z.string(),
    // Seats are at most 4, so a trip holds at most six stops.
    stops: z.array(stop).min(2).max(6),
  })
  .refine((d) =>
    d.breaks_promise
      ? d.late_by_s !== null && d.late_by_s > 0 && d.campus_eta_at !== null
      : d.late_by_s === null || d.late_by_s === 0,
  )
  .refine((d) => {
    const last = d.stops.length - 1;
    return d.stops.every(
      (s, i) =>
        s.seq === i &&
        (i === 0
          ? s.kind === 'origin'
          : i === last
            ? s.kind === 'destination'
            : s.kind !== 'origin' && s.kind !== 'destination') &&
        (i === 0 || Date.parse(s.eta_at) >= Date.parse(d.stops[i - 1]?.eta_at ?? s.eta_at)),
    );
  })
  .refine((d) => {
    const first = d.stops[0];
    const last = d.stops[d.stops.length - 1];
    if (first === undefined || last === undefined) return false;
    return (
      same(d.departure_at, first.eta_at) &&
      same(d.arrival_at, last.eta_at) &&
      (d.campus_eta_at === null || same(d.campus_eta_at, last.eta_at)) &&
      d.shifts.every((h) => d.stops.some((s) => s.stop_id === h.stop_id))
    );
  });

export function parseEditQuote(answer: unknown): EditQuote | null {
  const parsed = schema.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  return {
    quoteId: d.quote_id,
    expiresAt: d.expires_at,
    routeVersion: d.route_version,
    departureAt: d.departure_at,
    arrivalAt: d.arrival_at,
    campusEtaAt: d.campus_eta_at,
    breaksPromise: d.breaks_promise,
    lateByS: d.late_by_s,
    estimated: d.estimated,
    shifts: d.shifts.map((h) => ({ stopId: h.stop_id, shiftS: h.shift_s })),
    route: d.route,
    stops: d.stops.map((s) => ({ seq: s.seq, kind: s.kind, stopId: s.stop_id, etaAt: s.eta_at })),
  };
}
