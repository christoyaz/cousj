// B37 part 4's typed calls (03 §3.6 SB-4, §4.6; 05 M34; 09 §2.6): getSeriesBooking, endSeriesBooking and the weekly scope
// of the cancel (getWeeklyCancelTerms, cancelWeeklyBooking). Each is one call under the caller's abort signal, parsed with
// @cousj/schemas and settled as the first run's calls do (first-run-reads.ts): the server's parsed error, a fault on the
// way, or `unknown` on a malformed answer. An answer about another seat or booking than the one sent is a fault, never
// taken for this call's. Ending a seat is free and sends nothing but its id; the weekly cancel sends the member's
// acknowledgement of the terms shown (never a fee) and is idempotent by the caller's key.
import {
  parseSeriesBooking,
  parseSeriesBookingEnded,
  parseWeeklyBookingCancelled,
  parseWeeklyCancelTerms,
  type SeriesBooking,
  type SeriesBookingEnded,
  type WeeklyBookingCancelled,
  type WeeklyCancelTerms,
} from '@cousj/schemas';
import type { Database } from './database.types.ts';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

type Functions = Database['public']['Functions'];
type Call = { abortSignal(signal: AbortSignal): Pending };

/** The part of a client these calls use; a SupabaseClient typed with the generated Database has it. */
export interface SeriesBookingsClient {
  rpc(name: 'get_series_booking', args: Functions['get_series_booking']['Args']): Call;
  rpc(name: 'end_series_booking', args: Functions['end_series_booking']['Args']): Call;
  rpc(name: 'get_cancel_terms', args: Functions['get_cancel_terms']['Args']): Call;
  rpc(name: 'cancel_booking', args: Functions['cancel_booking']['Args']): Call;
}

/** M34: a standing weekly seat as its passenger (or its series' driver) reads it. */
export async function getSeriesBooking(
  client: SeriesBookingsClient,
  seriesBookingId: string,
  signal: AbortSignal,
): Promise<RpcResult<SeriesBooking>> {
  const answer = await client
    .rpc('get_series_booking', { p_series_booking_id: seriesBookingId })
    .abortSignal(signal);
  const id = seriesBookingId.toLowerCase();
  return settle(answer, signal, (data) => {
    const seat = parseSeriesBooking(data);
    return seat?.id.toLowerCase() === id ? seat : null;
  });
}

/** "Stop my weekly seat": ends the seat, free. The weeks already booked stay. Ending an ended seat answers the same. */
export async function endSeriesBooking(
  client: SeriesBookingsClient,
  seriesBookingId: string,
  signal: AbortSignal,
): Promise<RpcResult<SeriesBookingEnded>> {
  const answer = await client
    .rpc('end_series_booking', { p_series_booking_id: seriesBookingId })
    .abortSignal(signal);
  const id = seriesBookingId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parseSeriesBookingEnded(data);
    return done?.seriesBookingId.toLowerCase() === id ? done : null;
  });
}

/** The terms of cancelling one booked week and its weekly seat with it (the same terms as that week alone). */
export async function getWeeklyCancelTerms(
  client: SeriesBookingsClient,
  bookingId: string,
  signal: AbortSignal,
): Promise<RpcResult<WeeklyCancelTerms>> {
  const answer = await client
    .rpc('get_cancel_terms', { p_booking_id: bookingId, p_scope: 'weekly' })
    .abortSignal(signal);
  return settle(answer, signal, parseWeeklyCancelTerms);
}

/** The passenger cancels one booked week and ends its weekly seat; `ackLate` only once a late cancel's notice was shown. */
export async function cancelWeeklyBooking(
  client: SeriesBookingsClient,
  input: { bookingId: string; ackLate: boolean; clientRequestId: string },
  signal: AbortSignal,
): Promise<RpcResult<WeeklyBookingCancelled>> {
  const answer = await client
    .rpc('cancel_booking', {
      p_booking_id: input.bookingId,
      p_scope: 'weekly',
      p_ack_late: input.ackLate,
      p_client_request_id: input.clientRequestId,
    })
    .abortSignal(signal);
  const bookingId = input.bookingId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parseWeeklyBookingCancelled(data);
    return done?.bookingId.toLowerCase() === bookingId ? done : null;
  });
}
