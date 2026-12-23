// trip-quote's recompute mode (B36 part 5b; 03 §3.7 "Removing a stop", DL-2; 04 §3.3.4): the quote of a trip's route
// after a stop left it (or an estimated route is tried again), for the sweep the internal wake runs. Same stops, same
// order, the trip's own departure; one OSRM route, then the ETA chain waits for every pickup's promise, so a shorter
// route never plans a pickup earlier (DL-2). The requester is the trip's driver, the stored shape that of
// svc.store_recompute_quote. Pure apart from the OSRM client; it never logs.
import type { Osrm } from '../_shared/osrm.ts';
import { editQuote, readEditContext, type EditContext, type EditQuote } from './edit.ts';

export type RouteStatus = 'ready' | 'stale' | 'estimated' | 'pending';
const STATUSES: readonly string[] = ['ready', 'stale', 'estimated', 'pending'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** svc.recompute_context's answer: the edit context, the trip's driver and where its route stands. */
export type RecomputeContext = EditContext & { driver_id: string; route_status: RouteStatus };

export function readRecomputeContext(raw: unknown): RecomputeContext {
  const base = readEditContext(raw);
  const r = raw as Record<string, unknown>;
  if (typeof r.driver_id !== 'string' || !UUID.test(r.driver_id))
    throw new Error('invalid recompute context: driver_id');
  if (typeof r.route_status !== 'string' || !STATUSES.includes(r.route_status))
    throw new Error('invalid recompute context: route_status');
  return { ...base, driver_id: r.driver_id, route_status: r.route_status as RouteStatus };
}

/** The trip's stops at its own departure, the pickups kept at their promises. */
export function recomputeQuote(ctx: RecomputeContext, osrm: Osrm): Promise<EditQuote> {
  return editQuote(ctx, new Date(ctx.departure_at), osrm, ctx.driver_id, 'recompute');
}
