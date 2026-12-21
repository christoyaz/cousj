// trip-quote's invite mode (B32 part 4; 03 §3.7, §4.3, §4.5; 08 V-3 as amended by S0-96, §20.7): the quote of a driver
// inviting an open pin, or of the pin's owner accepting that invite (the invite's re-quote, DL-13). The computation is
// insert.ts's, run for the pin as the new stop and stored as mode `invite` (it names the pin, never a request); what
// is new here is the answer. It is what the invite card shows, narrowed so that the driver, who has not been given
// the pin's exact point (S0-96), cannot read it back from the quote: no route line, no stops, no shifts and no point;
// the detour in whole buckets of `match.detour_bucket_s` (the unit 04 §2.6 ranks in), the arrival in whole minutes and
// the lateness up to the minute. The store keeps the exact numbers: create_invite and the acceptance check them.
// Pure apart from the OSRM client; it never logs.
import { type Osrm } from '../_shared/osrm.ts';
import { insertQuote, readInsertContext, type InsertContext } from './insert.ts';

/** svc.invite_quote_context's answer: the insert context, the pin as `request`, and the detour bucket. */
export interface InviteContext extends InsertContext {
  detour_bucket_s: number;
}

export interface InviteQuote {
  /** What svc.store_route_quote stores. */
  stored: Record<string, unknown>;
  /** What the invite card gets beside the quote id and its expiry. */
  view: {
    route_version: number;
    /** Rounded up to a whole `match.detour_bucket_s`. */
    detour_s: number;
    /** To a campus: the 4-minute range around the pickup ETA (03 §3.7), as the passenger's trip card shows it. */
    pickup_window: { from: string; to: string } | null;
    /** To a campus: the campus arrival; from one: the drop-off time. Whole minutes (30 s rounds up). */
    arrival_at: string;
    /** The driver's fixed promise (V-2 shows it to every searcher); null from a campus. */
    latest_arrival_at: string | null;
    breaks_promise: boolean;
    /** Up to the next whole minute; null when there is no promise. */
    late_by_s: number | null;
    estimated: boolean;
  };
}

const MINUTE_MS = 60_000;

/** The context as the computation needs it: insert.ts's checks, then the bucket (a fault, never a refusal). */
export function readInviteContext(raw: unknown): InviteContext {
  const ctx = readInsertContext(raw);
  const bucket = (raw as Record<string, unknown>).detour_bucket_s;
  if (typeof bucket !== 'number' || !Number.isInteger(bucket) || bucket < 1 || bucket >= 1e9)
    throw new Error('invite context: detour_bucket_s');
  return { ...ctx, detour_bucket_s: bucket };
}

/** The nearest whole minute, a half rounding up (03 §3.7's pickup range: 07:40:30 is 07:41). */
const roundMinute = (ms: number): number =>
  Math.floor((ms + MINUTE_MS / 2) / MINUTE_MS) * MINUTE_MS;

/** The pin at every position between the trip's ends, as `insertQuote`, for an invite's driver or its passenger. */
export async function inviteQuote(
  ctx: InviteContext,
  osrm: Osrm,
  requestedBy: string,
): Promise<InviteQuote> {
  const { stored, view } = await insertQuote(ctx, osrm, requestedBy, 'invite');
  const toCampus = ctx.direction === 'to_campus';
  const iso = (ms: number): string => new Date(ms).toISOString();
  const pickupAt = roundMinute(Date.parse(view.new_stop_eta_at));
  const arrival =
    toCampus && view.campus_eta_at !== null ? view.campus_eta_at : view.new_stop_eta_at;
  const bucket = ctx.detour_bucket_s;
  return {
    stored,
    view: {
      route_version: view.route_version,
      detour_s: Math.ceil(view.detour_s / bucket) * bucket,
      pickup_window: toCampus
        ? { from: iso(pickupAt - 2 * MINUTE_MS), to: iso(pickupAt + 2 * MINUTE_MS) }
        : null,
      arrival_at: iso(roundMinute(Date.parse(arrival))),
      latest_arrival_at: toCampus ? ctx.latest_arrival_at : null,
      breaks_promise: view.breaks_promise,
      late_by_s: view.late_by_s === null ? null : Math.ceil(view.late_by_s / 60) * 60,
      estimated: view.estimated,
    },
  };
}
