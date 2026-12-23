// B32's passenger pin, the owner's calls (03 §3.3 PR-1 and PR-3; 05 M13 Sent, M24): post a request pin, read my
// open ones, remove one. Each is one call under the caller's abort signal, settled as the first run's reads are
// (first-run-reads.ts) and parsed with @cousj/schemas. A post sends the campus, direction, point, label, day,
// time, the note and the caller's key: no price and no expiry, which the server computes. The point is sent to
// the server and never logged. Refusals are the server's: `horizon_exceeded`, `too_late`, `booking_conflict`,
// `rate_limited` (`detail.limit` is `pin.max_open_per_passenger` or `pin.max_created_per_day`), `not_found` for a
// closed campus or a pin that is not mine, `invalid_state` when the pin is no longer open, and the shared ones: `invalid_input`,
// `pin_out_of_area`, `idempotency_key_reused` (a retry must send the same arguments, note included) and
// `account_inactive`.
import {
  parseMyPassengerRequests,
  parsePassengerRequestCancelled,
  parsePassengerRequestCreated,
  type MyPassengerRequest,
  type PassengerRequestCreated,
} from '@cousj/schemas';
import type { Database } from './database.types.ts';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

type Functions = Database['public']['Functions'];

/** The part of a client the calls use; a SupabaseClient typed with the generated Database has it. */
export interface MyPassengerRequestsClient {
  rpc(
    name: 'create_passenger_request',
    args: Functions['create_passenger_request']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'list_my_passenger_requests',
    args: Functions['list_my_passenger_requests']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'cancel_passenger_request',
    args: Functions['cancel_passenger_request']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

export interface CreatePassengerRequestInput {
  direction: 'to_campus' | 'from_campus';
  campusId: string;
  /** The pin the member chose; the server rounds it to 5 decimals and checks it is in Lebanon. */
  pin: { lat: number; lng: number };
  /** The area label shown to drivers ("Jal el Dib"). */
  pinLabel: string;
  /** The Beirut day (`YYYY-MM-DD`) and time (`HH:MM`): the arrival (to the campus) or the departure (from it). */
  localDate: string;
  localTime: string;
  /** Up to 200 characters; left out when empty. */
  note?: string;
  /** One fresh key per tap on Post: a retry of the same tap returns the same pin. */
  clientRequestId: string;
}

export async function createPassengerRequest(
  client: MyPassengerRequestsClient,
  input: CreatePassengerRequestInput,
  signal: AbortSignal,
): Promise<RpcResult<PassengerRequestCreated>> {
  return settle(
    await client
      .rpc('create_passenger_request', {
        p_direction: input.direction,
        p_campus_id: input.campusId,
        p_pin_lat: input.pin.lat,
        p_pin_lng: input.pin.lng,
        p_pin_label: input.pinLabel,
        p_local_date: input.localDate,
        p_local_time: input.localTime,
        ...(input.note === undefined || input.note === '' ? {} : { p_note: input.note }),
        p_client_request_id: input.clientRequestId,
      })
      .abortSignal(signal),
    signal,
    parsePassengerRequestCreated,
  );
}

/** My open request pins that have not expired, the soonest first. */
export async function listMyPassengerRequests(
  client: MyPassengerRequestsClient,
  signal: AbortSignal,
): Promise<RpcResult<MyPassengerRequest[]>> {
  return settle(
    await client.rpc('list_my_passenger_requests', {}).abortSignal(signal),
    signal,
    parseMyPassengerRequests,
  );
}

/** Removes one of my open pins (05 M13: after the member confirms). */
export async function cancelPassengerRequest(
  client: MyPassengerRequestsClient,
  passengerRequestId: string,
  signal: AbortSignal,
): Promise<RpcResult<{ id: string }>> {
  return settle(
    await client
      .rpc('cancel_passenger_request', { p_passenger_request_id: passengerRequestId })
      .abortSignal(signal),
    signal,
    // The answer names the pin that was removed; an answer for another pin is a fault, never taken for this one.
    (data) => {
      const removed = parsePassengerRequestCancelled(data);
      return removed?.id.toLowerCase() === passengerRequestId.toLowerCase() ? removed : null;
    },
  );
}
