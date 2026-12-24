// X4 ratings (03 §4.8; 05 M48; 09 §2.6): the caller's rides still to rate, and one rating. Each is one call under the
// caller's abort signal, parsed with @cousj/schemas and settled as the first run's reads are. Nothing is logged.
import {
  parsePendingRatings,
  parseRatingSubmitted,
  parseRatingSummary,
  type PendingRating,
  type RatingSubmitted,
  type RatingSummary,
  type RatingTag,
} from '@cousj/schemas';
import type { Database } from './database.types.ts';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

type Functions = Database['public']['Functions'];

/** The part of a client the two calls use; a SupabaseClient typed with the generated Database has it. */
export interface RatingsClient {
  rpc(name: 'list_pending_ratings'): { abortSignal(signal: AbortSignal): Pending };
  rpc(name: 'get_my_rating_summary'): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'submit_rating',
    args: Functions['submit_rating']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

export async function listPendingRatings(
  client: RatingsClient,
  signal: AbortSignal,
): Promise<RpcResult<PendingRating[]>> {
  const answer = await client.rpc('list_pending_ratings').abortSignal(signal);
  return settle(answer, signal, parsePendingRatings);
}

export interface SubmitRatingInput {
  bookingId: string;
  /** 1 to 5. */
  stars: number;
  tags: RatingTag[];
  /** One key per rating sent: a retry returns the first answer. */
  clientRequestId: string;
}

export async function submitRating(
  client: RatingsClient,
  input: SubmitRatingInput,
  signal: AbortSignal,
): Promise<RpcResult<RatingSubmitted>> {
  const answer = await client
    .rpc('submit_rating', {
      p_booking_id: input.bookingId,
      p_stars: input.stars,
      p_tags: input.tags,
      p_client_request_id: input.clientRequestId,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseRatingSubmitted);
}

export async function getMyRatingSummary(
  client: RatingsClient,
  signal: AbortSignal,
): Promise<RpcResult<RatingSummary>> {
  const answer = await client.rpc('get_my_rating_summary').abortSignal(signal);
  return settle(answer, signal, parseRatingSummary);
}
