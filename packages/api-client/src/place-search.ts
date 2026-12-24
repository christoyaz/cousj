// B94's read (review-log X7-5): searchPlaces, the pin screen's search by name. The answer is parsed with
// @cousj/schemas and settled as the first run's reads are (first-run-reads.ts). The caller owns the time limit and
// passes its abort signal. What the member typed goes to our own server only, and is never logged.
import { parsePlaceHits, type PlaceHit } from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

export type { PlaceHit };

/** The part of a client searchPlaces uses. */
export interface PlaceSearchClient {
  rpc(
    name: 'search_places',
    args: { p_query: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

export async function searchPlaces(
  client: PlaceSearchClient,
  query: string,
  signal: AbortSignal,
): Promise<RpcResult<readonly PlaceHit[]>> {
  return settle(
    await client.rpc('search_places', { p_query: query }).abortSignal(signal),
    signal,
    parsePlaceHits,
  );
}
