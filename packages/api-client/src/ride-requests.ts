// B31's two writes, B33's two reads and two writes (03 §4.5; 05 M13, M26, M27, M29; 09 §2.6): createRideRequest asks for
// a seat on a trip, withdrawRideRequest
// takes the caller's pending request back. Each is idempotent by the caller's key (`p_client_request_id`): a
// repeated tap or a retry with the same key returns the first answer. Each answer is parsed with @cousj/schemas and
// settled as the first run's reads are (first-run-reads.ts). The request carries the pin, its label and the note;
// never a price (X3, server-computed), or a passenger pin (B32); a scope only for the weekly seat (B37).
import {
  parseRideRequest,
  parseRideRequestAccepted,
  parseRideRequestCreated,
  parseRideRequestDeclined,
  parseRideRequestList,
  parseRideRequestWithdrawn,
  type RideRequestAccepted,
  type RideRequestBox,
  type RideRequestCreated,
  type RideRequestDeclined,
  type RideRequestDetail,
  type RideRequestRow,
  type RideRequestWithdrawn,
} from '@cousj/schemas';
import type { Database } from './database.types.ts';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

type Functions = Database['public']['Functions'];

/** The part of a client the four writes use; a SupabaseClient typed with the generated Database has it. */
export interface RideRequestClient {
  rpc(
    name: 'create_ride_request',
    args: Functions['create_ride_request']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'withdraw_ride_request',
    args: Functions['withdraw_ride_request']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'accept_ride_request',
    args: Functions['accept_ride_request']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'decline_ride_request',
    args: Functions['decline_ride_request']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** What M27 sends (05 M27 Writes). */
export interface CreateRideRequestInput {
  tripId: string;
  /** The passenger's pin from M17, in WGS84 degrees, and its label; the server rounds and checks it. */
  pickup: { lat: number; lng: number; label: string };
  /** The optional note, already trimmed; empty sends none. */
  note: string;
  /** "Every Monday" (M27): asks for the standing seat on the trip's weekday (scope 'weekly'). */
  weekly?: boolean;
  /** The amount M27 showed (x3 §3.3); left out when none was. A dearer one is refused as `price_changed`. */
  expectedPriceMinor?: number;
  /** One key per "Request a seat": a repeated tap or a retry returns the same request. */
  clientRequestId: string;
}

/** Asks for a seat; the answer names the new request and when it expires. */
export async function createRideRequest(
  client: RideRequestClient,
  input: CreateRideRequestInput,
  signal: AbortSignal,
): Promise<RpcResult<RideRequestCreated>> {
  const args: Functions['create_ride_request']['Args'] = {
    p_trip_id: input.tripId,
    p_pickup_lat: input.pickup.lat,
    p_pickup_lng: input.pickup.lng,
    p_pickup_label: input.pickup.label,
    ...(input.note === '' ? {} : { p_note: input.note }),
    ...(input.weekly === true ? { p_scope: 'weekly' } : {}),
    ...(input.expectedPriceMinor === undefined
      ? {}
      : { p_expected_price_minor: input.expectedPriceMinor }),
    p_client_request_id: input.clientRequestId,
  };
  return settle(
    await client.rpc('create_ride_request', args).abortSignal(signal),
    signal,
    parseRideRequestCreated,
  );
}

/** Takes the caller's pending request back; `expired` when its expiry closed it first (#202). */
export async function withdrawRideRequest(
  client: RideRequestClient,
  input: { requestId: string; clientRequestId: string },
  signal: AbortSignal,
): Promise<RpcResult<RideRequestWithdrawn>> {
  const answer = await client
    .rpc('withdraw_ride_request', {
      p_request_id: input.requestId,
      p_client_request_id: input.clientRequestId,
    })
    .abortSignal(signal);
  // An answer for another request than the one sent is a fault, never taken for this one's.
  const requestId = input.requestId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parseRideRequestWithdrawn(data);
    return done !== null && done.requestId.toLowerCase() === requestId ? done : null;
  });
}

/** The part of a client the two reads use; a SupabaseClient typed with the generated Database has it. */
export interface RideRequestReadsClient {
  rpc(
    name: 'list_ride_requests',
    args: Functions['list_ride_requests']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'get_ride_request',
    args: Functions['get_ride_request']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** A pending row the caller has to answer (a request on their trip, an invite to them) or one they sent. */
const isToAnswer = (r: RideRequestRow) => r.role === (r.kind === 'invite' ? 'passenger' : 'driver');

/** What a row must be to belong to a box (the server's own filters, 05 M13): another box's row is a fault. */
const BOX_RULES: Record<RideRequestBox, (r: RideRequestRow) => boolean> = {
  to_answer: (r) => r.status === 'pending' && isToAnswer(r),
  sent: (r) => r.status === 'pending' && !isToAnswer(r),
  history: (r) => r.status !== 'pending',
};

/** One box of M13: the caller's requests to answer, sent, or closed in the last 7 days (50 at most, newest first). */
export async function listRideRequests(
  client: RideRequestReadsClient,
  box: RideRequestBox,
  signal: AbortSignal,
): Promise<RpcResult<RideRequestRow[]>> {
  const answer = await client.rpc('list_ride_requests', { p_box: box }).abortSignal(signal);
  return settle(answer, signal, (data) => {
    const rows = parseRideRequestList(data);
    return rows !== null && rows.every(BOX_RULES[box]) ? rows : null;
  });
}

/** One request for M29, to its passenger or its driver; `not_found` for a stranger and across a block alike. */
export async function getRideRequest(
  client: RideRequestReadsClient,
  requestId: string,
  signal: AbortSignal,
): Promise<RpcResult<RideRequestDetail>> {
  const answer = await client
    .rpc('get_ride_request', { p_request_id: requestId })
    .abortSignal(signal);
  // An answer for another request than the one asked for is a fault, never taken for this one's.
  const id = requestId.toLowerCase();
  return settle(answer, signal, (data) => {
    const request = parseRideRequest(data);
    return request !== null && request.id.toLowerCase() === id ? request : null;
  });
}

/** What M29 sends to accept (05 M29 Writes): the shown insert quote and the driver's answer on the late risk. */
export interface AcceptRideRequestInput {
  requestId: string;
  /** The id of the insert quote the driver was shown (trip-quote `insert`, B15); the server checks it. */
  routeQuoteId: string;
  /** True only when the driver ticked the late-risk notice; the server refuses an unticked one that needs it. */
  ackLateRisk: boolean;
  /** One fresh key per tap on Accept (03 §1.4): a retry with the same key returns the first answer. */
  clientRequestId: string;
}

/**
 * The driver accepts a pending request with its insert quote (B33; 03 §4.5). Sends the four arguments and nothing
 * else: no price, no fuel figure, no stops (server-computed). An expired request or an unavailable passenger is an
 * outcome of a successful call; route_changed, quote_expired, seat_unavailable, booking_conflict and
 * late_risk_not_acknowledged come back as the error's code.
 */
export async function acceptRideRequest(
  client: RideRequestClient,
  input: AcceptRideRequestInput,
  signal: AbortSignal,
): Promise<RpcResult<RideRequestAccepted>> {
  return settle(
    await client
      .rpc('accept_ride_request', {
        p_request_id: input.requestId,
        p_route_quote_id: input.routeQuoteId,
        p_ack_late_risk: input.ackLateRisk,
        p_client_request_id: input.clientRequestId,
      })
      .abortSignal(signal),
    signal,
    parseRideRequestAccepted,
  );
}

/** The driver declines a pending request (B33; no reason is taken, 03 keeps it private). */
export async function declineRideRequest(
  client: RideRequestClient,
  input: { requestId: string; clientRequestId: string },
  signal: AbortSignal,
): Promise<RpcResult<RideRequestDeclined>> {
  const answer = await client
    .rpc('decline_ride_request', {
      p_request_id: input.requestId,
      p_client_request_id: input.clientRequestId,
    })
    .abortSignal(signal);
  // An answer for another request than the one sent is a fault, never taken for this one's.
  const requestId = input.requestId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parseRideRequestDeclined(data);
    return done !== null && done.requestId.toLowerCase() === requestId ? done : null;
  });
}
