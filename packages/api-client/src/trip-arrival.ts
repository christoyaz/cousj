// B38's arrival calls (03 §4.7, §3.9; 05 M36, M40; 09 §2.6): reportArrival (the driver's « Arrived » and
// « Dropped off ») and confirmArrival (the passenger's « I've arrived safely »). Each is one call under the caller's
// abort signal, parsed with @cousj/schemas and settled as the first run's reads are (first-run-reads.ts). An answer
// for another trip, booking or seat than the one sent is a fault, never taken for this one's. A key (`clientEventId`) is the
// caller's: one per tap, so a retry of the same tap returns its first answer. The driver's arrival is a tap or, from
// B38c part 2a, the geofence's report (reportGeofenceArrival): its evidence is the whitelist's buckets only (03 §3.9,
// 02 §6.10.2), written key by key below so no other value, a coordinate least of all, can ride along. No coordinate,
// code or key is logged.
import {
  parseArrivalConfirmed,
  parseArrivalReport,
  type ArrivalConfirmed,
  type ArrivalReport,
} from '@cousj/schemas';
import type { Database } from './database.types.ts';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

type Functions = Database['public']['Functions'];

// The generated types make every argument without a SQL default required and non-null. report_arrival takes null (a
// trip-level arrival), so its two arguments are widened here and nothing else.
type ReportArrivalArgs = Omit<
  Functions['report_arrival']['Args'],
  'p_booking_ids' | 'p_client_ts'
> & {
  p_booking_ids: string[] | null;
  p_client_ts: string | null;
};

/** The part of a client the two calls use; a SupabaseClient typed with the generated Database has it. */
export interface TripArrivalClient {
  rpc(
    name: 'report_arrival',
    args: ReportArrivalArgs,
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'confirm_arrival',
    args: Functions['confirm_arrival']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The device's evidence for an arrival (02 §6.10.2's whitelist): buckets and flags, never a position. */
export interface ArrivalEvidence {
  /** How far from the destination: inside the campus zone or within 150 m of a drop-off is `le150`. */
  distBucket?: 'le150' | 'le500' | 'le2000' | 'gt2000' | 'unknown';
  accBucket?: 'le20' | 'le50' | 'le100' | 'gt100' | 'unknown';
  /** The seconds since the entry, rounded down to a multiple of 10 (0 to 600). */
  dwellS?: number;
  mockedSeen?: boolean;
  teleportSeen?: boolean;
  liveShare?: boolean;
  /** `major.minor.patch`. */
  appVersion?: string;
}

// The evidence as report_arrival's jsonb: each whitelisted key by name, nothing else, so a property that is not in the
// type (a coordinate added by mistake) is never sent.
function evidenceArgs(e: ArrivalEvidence | undefined): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (e === undefined) return out;
  if (e.distBucket !== undefined) out['dist_bucket'] = e.distBucket;
  if (e.accBucket !== undefined) out['acc_bucket'] = e.accBucket;
  if (e.dwellS !== undefined) out['dwell_s'] = e.dwellS;
  if (e.mockedSeen !== undefined) out['mocked_seen'] = e.mockedSeen;
  if (e.teleportSeen !== undefined) out['teleport_seen'] = e.teleportSeen;
  if (e.liveShare !== undefined) out['live_share'] = e.liveShare;
  if (e.appVersion !== undefined) out['app_version'] = e.appVersion;
  return out;
}

/** What M36's « Arrived » and « Dropped off » send. */
export interface ReportArrivalInput {
  tripId: string;
  /** null is the trip-level « Arrived » (every seat on board); a list (1 to 8 seats) is « Dropped off ». */
  bookingIds: string[] | null;
  /** One key per tap. */
  clientEventId: string;
  /** The device's time of the tap, as an ISO 8601 instant; the server never trusts it past its own receipt. */
  clientTs: string;
  /** Set only after the driver confirmed an early tap (`confirm_early_required`). */
  confirmEarly?: boolean;
  /** What the device saw (the app sends none yet); the server flags far, mocked and teleport from it. */
  evidence?: ArrivalEvidence;
}

/** The driver's « Arrived » or « Dropped off ». The source is always `driver_tap`. */
export function reportArrival(
  client: TripArrivalClient,
  input: ReportArrivalInput,
  signal: AbortSignal,
): Promise<RpcResult<ArrivalReport>> {
  return sendReport(client, 'driver_tap', input, signal);
}

/** What the phone sends when the car enters the trip's campus zone (04 §6.1): a trip-level report with the dwell. */
export interface GeofenceArrivalInput {
  tripId: string;
  /** One key per detection. */
  clientEventId: string;
  /** The confirmation time on the device (ISO 8601); the server does not believe one received much later. */
  clientTs: string;
  /** `dwellS` is required: the seconds since the entry, rounded down to a multiple of 10. */
  evidence: ArrivalEvidence & { dwellS: number };
}

/**
 * The geofence's arrival (B38c): source `geofence`, always trip-level. The server refuses it while the live-location
 * switch is off, on a from_campus trip and without a dwell. An early one is refused with `confirm_early_required`; the
 * driver's tap is then the fallback (04 §6.1).
 */
export function reportGeofenceArrival(
  client: TripArrivalClient,
  input: GeofenceArrivalInput,
  signal: AbortSignal,
): Promise<RpcResult<ArrivalReport>> {
  return sendReport(
    client,
    'geofence',
    {
      tripId: input.tripId,
      bookingIds: null,
      clientEventId: input.clientEventId,
      clientTs: input.clientTs,
      evidence: input.evidence,
    },
    signal,
  );
}

async function sendReport(
  client: TripArrivalClient,
  source: 'driver_tap' | 'geofence',
  input: ReportArrivalInput,
  signal: AbortSignal,
): Promise<RpcResult<ArrivalReport>> {
  const evidence = evidenceArgs(input.evidence);
  const args: ReportArrivalArgs = {
    p_trip_id: input.tripId,
    p_booking_ids: input.bookingIds,
    p_source: source,
    p_client_event_id: input.clientEventId,
    p_client_ts: input.clientTs,
    ...(Object.keys(evidence).length > 0 ? { p_evidence: evidence } : {}),
    ...(input.confirmEarly === true ? { p_confirm_early: true } : {}),
  };
  const answer = await client.rpc('report_arrival', args).abortSignal(signal);
  const named = input.bookingIds?.map((id) => id.toLowerCase());
  return settle(answer, signal, (data) => {
    const report = parseArrivalReport(data);
    if (report === null || named === undefined) return report;
    // A seat the call never named cannot be in its answer.
    const ids = [...report.completedBookingIds, ...report.disputedBookingIds];
    return ids.every((id) => named.includes(id.toLowerCase())) ? report : null;
  });
}

/** What M40's « I've arrived safely » sends. */
export interface ConfirmArrivalInput {
  bookingId: string;
  /** One key per tap. */
  clientEventId: string;
  /** The device's time of the tap (ISO 8601); left out, the server uses its own. */
  clientTs?: string;
}

/** The passenger's « I've arrived safely »; completes the seat if the driver had not. */
export async function confirmArrival(
  client: TripArrivalClient,
  input: ConfirmArrivalInput,
  signal: AbortSignal,
): Promise<RpcResult<ArrivalConfirmed>> {
  const answer = await client
    .rpc('confirm_arrival', {
      p_booking_id: input.bookingId,
      p_client_event_id: input.clientEventId,
      ...(input.clientTs === undefined ? {} : { p_client_ts: input.clientTs }),
    })
    .abortSignal(signal);
  const bookingId = input.bookingId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parseArrivalConfirmed(data);
    return done !== null && done.bookingId.toLowerCase() === bookingId ? done : null;
  });
}
