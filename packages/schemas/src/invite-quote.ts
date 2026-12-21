// trip-quote's answer in mode `invite` (B32 part 4; 03 §3.7, §4.3, §4.5; 05 M29, M28): the quote of an invite for a pin,
// asked by the inviting driver (create_invite takes its id) or by the pin's owner (the acceptance takes its id).
// Parsed before use; a malformed answer is null. It is the invite card's numbers and nothing else: the function
// leaves out the route, the stops and the pin's point on purpose (the driver is not given the exact point of a pin
// before the passenger accepts, S0-96), so there is nothing here to draw. The detour is in whole buckets and the
// times in whole minutes. Unknown keys are dropped.
import { z } from 'zod';

/** The invite quote, in the app's camelCase. */
export interface InviteQuote {
  quoteId: string;
  expiresAt: string;
  /** The trip's route version the quote was made on: the invite and its acceptance refuse it once the trip changed. */
  routeVersion: number;
  /** The stop's added drive, rounded up to a whole `match.detour_bucket_s`. */
  detourS: number;
  /** To a campus: the 4-minute pickup range (03 §3.7); null from one, where the card keeps the departure. */
  pickupWindow: { from: string; to: string } | null;
  /** To a campus: the arrival there with the stop; from one: the drop-off time. */
  arrivalAt: string;
  /** The driver's fixed promise ("Arrives by"); null from a campus. */
  latestArrivalAt: string | null;
  breaksPromise: boolean;
  /** Seconds after the promise, up to the next minute (0 within it); null with no promise. */
  lateByS: number | null;
  estimated: boolean;
}

const instant = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();

const schema = z
  .object({
    quote_id: z.uuid(),
    expires_at: instant,
    route_version: count,
    detour_s: count,
    pickup_window: z.object({ from: instant, to: instant }).nullable(),
    arrival_at: instant,
    latest_arrival_at: instant.nullable(),
    breaks_promise: z.boolean(),
    late_by_s: count.nullable(),
    estimated: z.boolean(),
  })
  .refine((d) =>
    d.breaks_promise
      ? d.late_by_s !== null && d.late_by_s > 0
      : d.late_by_s === null || d.late_by_s === 0,
  )
  // 03 §3.7: the range is the centre minus two minutes to the centre plus two.
  .refine(
    (d) =>
      d.pickup_window === null ||
      Date.parse(d.pickup_window.to) - Date.parse(d.pickup_window.from) === 4 * 60_000,
  );

export function parseInviteQuote(answer: unknown): InviteQuote | null {
  const parsed = schema.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  return {
    quoteId: d.quote_id,
    expiresAt: d.expires_at,
    routeVersion: d.route_version,
    detourS: d.detour_s,
    pickupWindow:
      d.pickup_window === null ? null : { from: d.pickup_window.from, to: d.pickup_window.to },
    arrivalAt: d.arrival_at,
    latestArrivalAt: d.latest_arrival_at,
    breaksPromise: d.breaks_promise,
    lateByS: d.late_by_s,
    estimated: d.estimated,
  };
}
