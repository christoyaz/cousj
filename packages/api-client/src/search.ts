// B30's two search reads (02 §7.1; 03 §4.4; 05 M22, M23; 09 §2.6): searchTrips, the ranked trips to or from one
// campus, and getMyRecentCampuses, the "Where to?" list's first rows. Each answer is parsed with @cousj/schemas
// and settled as the first run's reads are (first-run-reads.ts). searchTrips calls the search-trips Edge Function
// first (B30 part 2; 04 §2.5): the same rows, re-ranked by the server's refined detour, or exactly search_trips' rows
// in its order when the refine could not run (`estimates_only`). Where the function cannot be used at all (not
// deployed, a fault, a malformed answer) it reads the search_trips RPC as before, so a search does not depend on it, except that its own 504 upstream_timeout is final (see viaFunction).
// The server ranks the rows; the client never re-sorts them (05 M23), and refuses a row of another campus or
// direction than the one asked for (T-CAMP-1), never showing it in its place.
import {
  parseRecentCampuses,
  parseRpcError,
  parseSearchAnswer,
  parseSearchTrips,
  type LatLng,
  type RecentCampus,
  type SearchTrip,
  type TripDirection,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

/** One search, as M22 asks it (03 §4.4): the time is the arrive-by to a campus, the departure from it. */
export interface SearchTripsQuery {
  direction: TripDirection;
  campusId: string;
  /** The member's pin; the server rounds it to 5 decimals. */
  pin: LatLng;
  /** The Beirut day, `YYYY-MM-DD`. */
  localDate: string;
  /** The Beirut time, `HH:MM`. */
  localTime: string;
}

/** The part of a client searchTrips uses; a SupabaseClient typed with the generated Database has it. */
export interface SearchTripsClient {
  /** Absent: the search reads the RPC only. */
  functions?: SearchTripsFunctions;
  rpc(
    name: 'search_trips',
    args: {
      p_direction: string;
      p_campus_id: string;
      p_pin_lat: number;
      p_pin_lng: number;
      p_local_date: string;
      p_local_time: string;
    },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client searchTrips uses to reach the search-trips function; a SupabaseClient has it. */
export interface SearchTripsFunctions {
  invoke(
    name: 'search-trips',
    options: { body: Record<string, unknown>; signal: AbortSignal },
  ): Promise<{ data: unknown; error: unknown; response?: Response }>;
}

/** The part of a client getMyRecentCampuses uses. */
export interface RecentCampusesClient {
  rpc(name: 'get_my_recent_campuses'): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client getSearchTimeWindow uses. */
export interface SearchTimeWindowClient {
  rpc(name: 'get_search_time_window'): { abortSignal(signal: AbortSignal): Pending };
}

/**
 * How long the function may take before the search reads the RPC instead. The app's own limit for a whole search is
 * 10 s (find/search-queries.ts), so this leaves the RPC about 3 s; the function's own calls (search 2 s, refine 4.5 s
 * at most) fit inside it.
 */
export const SEARCH_FUNCTION_TIMEOUT_MS = 7_000;

/** The search's result. `estimated` when the rows are ranked by the server's estimated detours only (04 §2.9). */
export type SearchTripsResult = RpcResult<readonly SearchTrip[]> & { estimated?: true };

/** What the function gave: its answer or error, and whether searchTrips may still read the RPC instead. */
type ViaFunction = { result: SearchTripsResult; final: boolean };

async function textOf(response: Response): Promise<unknown> {
  try {
    const text = await response.text();
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return { message: text };
    }
  } catch {
    return { message: '' };
  }
}

/**
 * The search-trips function's answer as a result: an answer only when it parses and every row is of the campus and
 * direction asked for. Anything else is an error that sends searchTrips to the RPC, except a refusal of ours
 * (a 4xx, or the function's own 504 upstream_timeout, whose body is one of the design 03 §1.3 codes: the function passes search_trips' own through), which is
 * final: the RPC would only repeat it and count against the member's limit twice.
 */
async function viaFunction(
  functions: SearchTripsFunctions,
  query: SearchTripsQuery,
  caller: AbortSignal,
): Promise<ViaFunction> {
  const campusId = query.campusId.toLowerCase();
  // Set by parse (a holder, so the check after settle is not narrowed to its first value).
  const seen = { estimated: false };
  const parse = (data: unknown): readonly SearchTrip[] | null => {
    const answer = parseSearchAnswer(data);
    seen.estimated = answer?.mode === 'estimates_only';
    return answer?.trips.every(
      (t) => t.campusId.toLowerCase() === campusId && t.direction === query.direction,
    )
      ? answer.trips
      : null;
  };
  // The function's own limit: only the caller's abort ends the search; this one hands over to the RPC.
  const own = new AbortController();
  const stop = () => {
    own.abort();
  };
  if (caller.aborted) own.abort();
  else caller.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, SEARCH_FUNCTION_TIMEOUT_MS);
  try {
    let sent: Awaited<ReturnType<SearchTripsFunctions['invoke']>>;
    try {
      sent = await functions.invoke('search-trips', {
        body: {
          direction: query.direction,
          campus_id: query.campusId,
          pin: { lat: query.pin.lat, lng: query.pin.lng },
          local_date: query.localDate,
          local_time: query.localTime,
        },
        signal: own.signal,
      });
    } catch (error) {
      return { result: settle({ data: null, error, status: 0 }, own.signal, parse), final: false };
    }
    if (sent.error !== null && sent.error !== undefined) {
      const response = sent.response;
      if (response === undefined) {
        return {
          result: settle({ data: null, error: sent.error, status: 0 }, own.signal, parse),
          final: false,
        };
      }
      const body = await textOf(response);
      const result = settle(
        { data: null, error: body, status: response.status },
        own.signal,
        parse,
      );
      // Ours only if the body itself is one of the design codes: a gateway's page or JSON (edge_blocked) is not.
      // The function's own 504 upstream_timeout (its search_trips call ran out of 2 s, 03 §1.3) is ours too and
      // final: the RPC would ask the same slow database again, which in a burst doubles the load that caused it
      // (24 Dec 2026, 20 searches at once). The member sees the error and retries when they choose.
      const code = parseRpcError(body).code;
      const ours =
        (response.status >= 400 && response.status < 500 && code !== 'unknown') ||
        (response.status === 504 && code === 'upstream_timeout');
      return { result, final: ours };
    }
    // functions-js hands a body that is not JSON over as text: at 2xx that is a filter's page (05 §4.4).
    const data = typeof sent.data === 'string' ? null : sent.data;
    const result = settle({ data, error: null, status: 200 }, own.signal, parse);
    return {
      result: seen.estimated && result.error === null ? { ...result, estimated: true } : result,
      final: false,
    };
  } finally {
    clearTimeout(timer);
    caller.removeEventListener('abort', stop);
  }
}

/**
 * At most 20 trips (08 V-1), ranked by the server; none is []. The search-trips function first, when the client has
 * one; if it cannot answer (or stalls past SEARCH_FUNCTION_TIMEOUT_MS), search_trips itself, whose own errors
 * (not_found, rate_limited, account_inactive …) are the ones the caller sees; a refusal the function passed through is
 * not repeated. An aborted search is not retried.
 */
export async function searchTrips(
  client: SearchTripsClient,
  query: SearchTripsQuery,
  signal: AbortSignal,
): Promise<SearchTripsResult> {
  if (client.functions !== undefined) {
    const refined = await viaFunction(client.functions, query, signal);
    if (refined.result.error === null || refined.final || signal.aborted) return refined.result;
  }
  const answer = await client
    .rpc('search_trips', {
      p_direction: query.direction,
      p_campus_id: query.campusId,
      p_pin_lat: query.pin.lat,
      p_pin_lng: query.pin.lng,
      p_local_date: query.localDate,
      p_local_time: query.localTime,
    })
    .abortSignal(signal);
  const campusId = query.campusId.toLowerCase();
  const result = settle(answer, signal, (data) => {
    const trips = parseSearchTrips(data);
    return trips?.every(
      (t) => t.campusId.toLowerCase() === campusId && t.direction === query.direction,
    )
      ? trips
      : null;
  });
  return result.error === null ? { ...result, estimated: true } : result;
}

/** Up to three campuses the caller chose, newest first; none is []. */
export async function getMyRecentCampuses(
  client: RecentCampusesClient,
  signal: AbortSignal,
): Promise<RpcResult<readonly RecentCampus[]>> {
  return settle(
    await client.rpc('get_my_recent_campuses').abortSignal(signal),
    signal,
    parseRecentCampuses,
  );
}

/** The minutes each side of the asked time that a search covers (04 §2.5): a whole number of at least 1. */
export async function getSearchTimeWindow(
  client: SearchTimeWindowClient,
  signal: AbortSignal,
): Promise<RpcResult<number>> {
  return settle(await client.rpc('get_search_time_window').abortSignal(signal), signal, (data) =>
    typeof data === 'number' && Number.isInteger(data) && data >= 1 ? data : null,
  );
}
