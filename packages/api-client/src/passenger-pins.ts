// B32's driver pin search (03 §4.4; 05 M28 Reads; 09 §2.6): searchPassengerRequests asks for the open passenger
// pins along the caller's own scheduled trip. One call under the caller's abort signal, parsed with
// @cousj/schemas and settled as the first run's reads are (first-run-reads.ts). It sends the trip id and nothing
// else. A trip that is not the caller's is `not_found`, as an unknown trip; the two limits of 08 §14.2 are
// `rate_limited`; a trip that is no longer scheduled is `invalid_state`. No pin, name or note is logged.
import { parsePassengerPins, type PassengerPin } from '@cousj/schemas';
import type { Database } from './database.types.ts';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

type Functions = Database['public']['Functions'];

/** The part of a client the call uses; a SupabaseClient typed with the generated Database has it. */
export interface PassengerPinsClient {
  rpc(
    name: 'search_passenger_requests',
    args: Functions['search_passenger_requests']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The open pins along the driver's trip (20 at most, nearest detour first), each with its `invited` flag. */
export async function searchPassengerRequests(
  client: PassengerPinsClient,
  tripId: string,
  signal: AbortSignal,
): Promise<RpcResult<PassengerPin[]>> {
  return settle(
    await client.rpc('search_passenger_requests', { p_trip_id: tripId }).abortSignal(signal),
    signal,
    parsePassengerPins,
  );
}
