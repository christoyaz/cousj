// The three reads of a seat's cost share (x3-pricing-impact §4.1), each parsed with @cousj/schemas and settled as the
// first run's reads are (first-run-reads.ts).
import {
  parseSeatShare,
  parseTripPriceBreakdown,
  parseTripPrices,
  type SeatPreview,
  type SeatShare,
  type TripPrice,
  type TripPriceBreakdown,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';
import type { Database } from './database.types.ts';

export type {
  SeatPreview,
  SeatShare,
  SeatShareState,
  SeatShareWorking,
  TripPrice,
  TripPriceBreakdown,
} from '@cousj/schemas';

type Functions = Database['public']['Functions'];

/** The part of a client getTripPrices uses; a SupabaseClient typed with the generated Database has it. */
export interface TripPricesClient {
  rpc(
    name: 'get_trip_prices',
    args: Functions['get_trip_prices']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client getTripPriceBreakdown uses. */
export interface TripPriceBreakdownClient {
  rpc(
    name: 'get_trip_price_breakdown',
    args: Functions['get_trip_price_breakdown']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client previewSeatShare uses. */
export interface SeatShareClient {
  rpc(
    name: 'preview_seat_share',
    args: Functions['preview_seat_share']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The amounts of up to 50 trips; a trip the caller may not see has no row, and none while cost sharing is off. */
export async function getTripPrices(
  client: TripPricesClient,
  tripIds: string[],
  signal: AbortSignal,
): Promise<RpcResult<TripPrice[]>> {
  const answer = await client.rpc('get_trip_prices', { p_trip_ids: tripIds }).abortSignal(signal);
  return settle(answer, signal, parseTripPrices);
}

export async function getTripPriceBreakdown(
  client: TripPriceBreakdownClient,
  tripId: string,
  signal: AbortSignal,
): Promise<RpcResult<{ price: TripPriceBreakdown | null }>> {
  const answer = await client
    .rpc('get_trip_price_breakdown', { p_trip_id: tripId })
    .abortSignal(signal);
  return settle(answer, signal, parseTripPriceBreakdown);
}

/** The amount for one rider before publishing. */
export async function previewSeatShare(
  client: SeatShareClient,
  input: { routeQuoteId: string; vehicleId: string | null; departureAt: string },
  signal: AbortSignal,
): Promise<RpcResult<{ share: SeatPreview | null }>> {
  const args = {
    p_route_quote_id: input.routeQuoteId,
    p_vehicle_id: input.vehicleId,
    p_departure_at: input.departureAt,
  } as Functions['preview_seat_share']['Args'];
  const answer = await client.rpc('preview_seat_share', args).abortSignal(signal);
  return settle(answer, signal, parseSeatShare);
}
