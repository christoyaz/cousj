// B37 part 4's typed calls (03 §3.6 SB-4, §4.6; 05 M34; 09 §2.6): getSeriesBooking and endSeriesBooking. Each is one call under the caller's abort signal, parsed with
// @cousj/schemas and settled as the first run's calls do (first-run-reads.ts): the server's parsed error, a fault on the
// way, or `unknown` on a malformed answer. An answer about another seat or booking than the one sent is a fault, never
// taken for this call's. Ending a seat is free and sends nothing but its id. (The weekly cancel goes through cancelBooking's weekly flag.)
import {
  parseSeriesBooking,
  parseSeriesBookingEnded,
  type SeriesBooking,
  type SeriesBookingEnded,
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
