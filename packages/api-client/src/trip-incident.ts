// B38's incident calls (03 §4.7, §3.12; 05 M41, M50; 09 §2.6): interruptTrip (the driver ends a running trip),
// openContest and withdrawContest (a no-show mark disputed, or the dispute taken back). Each is one call under the
// caller's abort signal, parsed with @cousj/schemas and settled as the first run's reads are (first-run-reads.ts). An
// answer for another trip, booking or dispute than the one sent is a fault, never taken for this one's. A key
// (`clientEventId`, `clientRequestId`) is the caller's: one per tap, so a retry of the same tap returns its first
// answer. No note, key or id is logged.
import {
  parseContestOpened,
  parseContestWithdrawn,
  parseTripContests,
  parseTripInterrupted,
  type ContestOpened,
  type ContestReasonCode,
  type ContestSubject,
  type ContestWithdrawn,
  type InterruptReason,
  type TripContest,
  type TripInterrupted,
} from '@cousj/schemas';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types.ts';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

type Functions = Database['public']['Functions'];

// The generated types make every argument without a SQL default required and non-null. These two take a null note, so
// that argument is widened here and nothing else.
type InterruptTripArgs = Omit<Functions['interrupt_trip']['Args'], 'p_note'> & {
  p_note: string | null;
};
type OpenContestArgs = Omit<Functions['open_contest']['Args'], 'p_note'> & {
  p_note: string | null;
};

/** The part of a client the three calls use; a SupabaseClient typed with the generated Database has it. */
export interface TripIncidentClient {
  rpc(
    name: 'interrupt_trip',
    args: InterruptTripArgs,
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(name: 'open_contest', args: OpenContestArgs): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'withdraw_contest',
    args: Functions['withdraw_contest']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** What M50's Urgence sheet sends. */
export interface InterruptTripInput {
  tripId: string;
  reason: InterruptReason;
  /** The driver's note (500 characters at most); empty or only spaces sends none, since the server refuses ''. */
  note?: string | undefined;
  /** One key per confirmation. */
  clientEventId: string;
}

/** The driver ends a running trip; the server cancels it or sends the seats on board to staff by the reason. */
export async function interruptTrip(
  client: TripIncidentClient,
  input: InterruptTripInput,
  signal: AbortSignal,
): Promise<RpcResult<TripInterrupted>> {
  const note = input.note?.trim() ?? '';
  const answer = await client
    .rpc('interrupt_trip', {
      p_trip_id: input.tripId,
      p_reason: input.reason,
      p_note: note === '' ? null : note,
      p_client_event_id: input.clientEventId,
    })
    .abortSignal(signal);
  const tripId = input.tripId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parseTripInterrupted(data);
    return done !== null && done.tripId.toLowerCase() === tripId ? done : null;
  });
}

/** What M41's contest sheet sends. */
export interface OpenContestInput {
  bookingId: string;
  subject: ContestSubject;
  reasonCode: ContestReasonCode;
  /** An optional note (500 characters at most); empty or only spaces sends none. */
  note?: string | undefined;
  /** One key per submit: a repeated tap or a retry returns the same dispute. */
  clientRequestId: string;
}

/** Contests a no-show mark inside its window (`too_late` with `detail.closed_at` once it has closed). */
export async function openContest(
  client: TripIncidentClient,
  input: OpenContestInput,
  signal: AbortSignal,
): Promise<RpcResult<ContestOpened>> {
  const note = input.note?.trim() ?? '';
  const answer = await client
    .rpc('open_contest', {
      p_booking_id: input.bookingId,
      p_subject: input.subject,
      p_reason_code: input.reasonCode,
      p_note: note === '' ? null : note,
      p_client_request_id: input.clientRequestId,
    })
    .abortSignal(signal);
  const bookingId = input.bookingId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parseContestOpened(data);
    return done !== null && done.bookingId.toLowerCase() === bookingId ? done : null;
  });
}

/** The opener withdraws an open contest; the booking goes back to the state it had. */
export async function withdrawContest(
  client: TripIncidentClient,
  disputeId: string,
  signal: AbortSignal,
): Promise<RpcResult<ContestWithdrawn>> {
  const answer = await client
    .rpc('withdraw_contest', { p_dispute_id: disputeId })
    .abortSignal(signal);
  const id = disputeId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parseContestWithdrawn(data);
    return done !== null && done.disputeId.toLowerCase() === id ? done : null;
  });
}

/**
 * The trip's open and withdrawn contests the member may read (RLS shows a dispute to its own parties; the answer of
 * get_trip_wrap_up carries no dispute id). A table read takes the real client. A fault on the way is an error, never
 * an empty list.
 */
export async function getTripContests(
  client: SupabaseClient<Database>,
  tripId: string,
  signal: AbortSignal,
): Promise<RpcResult<TripContest[]>> {
  const answer = await client
    .from('disputes')
    .select('id,trip_id,booking_id,subject,opened_role,status')
    .eq('trip_id', tripId)
    .in('status', ['open', 'withdrawn'])
    .abortSignal(signal);
  return settle(answer, signal, (rows) => parseTripContests(rows, tripId));
}
