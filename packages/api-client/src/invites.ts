// B32's driver invite (03 §4.5 `create_invite`; 05 M28 Writes; S0-109): invites the owner of one open pin to the
// driver's trip on the invite quote shown (`quoteInvite`), idempotent by the caller's key. The answer has a seat
// request's shape. Sends the trip, pin, quote, late-risk answer and key: no note, no price, no fuel figure.
import { parseRideRequestCreated, type RideRequestCreated } from '@cousj/schemas';
import type { Database } from './database.types.ts';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

type Functions = Database['public']['Functions'];

/** The part of a client the call uses; a SupabaseClient typed with the generated Database has it. */
export interface InviteClient {
  rpc(
    name: 'create_invite',
    args: Functions['create_invite']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

export interface CreateInviteInput {
  tripId: string;
  /** The pin the invite comes from (`passenger_requests.id`). */
  passengerRequestId: string;
  /** The id of the invite quote the driver was shown (trip-quote `invite`); the server checks it. */
  routeQuoteId: string;
  /** True only after the driver chose "Invite anyway"; the server refuses an unacknowledged late risk. */
  ackLateRisk: boolean;
  /** One fresh key per tap on Invite: a retry of the same tap returns the same invite. */
  clientRequestId: string;
}

export async function createInvite(
  client: InviteClient,
  input: CreateInviteInput,
  signal: AbortSignal,
): Promise<RpcResult<RideRequestCreated>> {
  return settle(
    await client
      .rpc('create_invite', {
        p_trip_id: input.tripId,
        p_passenger_request_id: input.passengerRequestId,
        p_route_quote_id: input.routeQuoteId,
        p_ack_late_risk: input.ackLateRisk,
        p_client_request_id: input.clientRequestId,
      })
      .abortSignal(signal),
    signal,
    parseRideRequestCreated,
  );
}
