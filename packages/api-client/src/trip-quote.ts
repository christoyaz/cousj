// quotePublish (B15; 04): one call to the trip-quote Edge Function in mode `publish`, under the caller's abort
// signal; quoteInsert (B15 part 5b, for B33's M29): the same call in mode `insert`, the driver's quote for one
// pending request on their trip; quoteEdit (B36 part 3c, for M30): mode `edit`, the driver's quote for a trip's new departure and, when moved, its new point; quoteInvite (B32 part 4): mode `invite`, the quote of an invite for a pin; quotePin (B27, for 05 M17): mode `pin`, the pin picker's check of one point. The answer is parsed with @cousj/schemas. functions-js resolves and never rejects: a non-2xx comes
// back as an error with the unread Response, a network fault or an abort as an error without one (status 0:
// `network`, or `timeout` when the signal aborted). The function's error body has a PostgREST RPC error's
// shape, so it goes through the same parser (new codes pin_off_road and route_too_short).
import {
  parseEditQuote,
  parseInsertQuote,
  parseInviteQuote,
  parsePinQuote,
  parsePinRefine,
  PIN_REFINE_MAX,
  parsePublishQuote,
  type EditQuote,
  type InsertQuote,
  type InviteQuote,
  type PinQuote,
  type PinRefineAnswer,
  type PublishQuote,
} from '@cousj/schemas';
import { settle, type RpcResult } from './first-run-reads.ts';

export type { EditQuote, InsertQuote, InviteQuote, PinQuote, PinRefineAnswer, PublishQuote };

/** The caller rounds the pin before it is sent. */
export interface PublishQuoteInput {
  campusId: string;
  direction: 'to_campus' | 'from_campus';
  point: { lat: number; lng: number };
  departureAt: Date;
}

/** The part of a SupabaseClient quotePublish uses. */
export interface TripQuoteClient {
  functions: {
    invoke(
      name: 'trip-quote',
      options: { body: Record<string, unknown>; signal: AbortSignal },
    ): Promise<{ data: unknown; error: unknown; response?: Response }>;
  };
}

/** The error body: JSON when it is, else `{ message: <text> }` so a block page is told apart. */
async function bodyOf(response: Response): Promise<unknown> {
  let text: string;
  try {
    text = await response.text();
  } catch {
    return { message: '' };
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { message: text };
  }
}

/**
 * The route quote for a trip to publish. Throws a RangeError when `departureAt` is an invalid Date (a
 * programming error: the screen holds a valid time); every other fault comes back as the result's error.
 */
export async function quotePublish(
  client: TripQuoteClient,
  input: PublishQuoteInput,
  signal: AbortSignal,
): Promise<RpcResult<PublishQuote>> {
  return invokeQuote(
    client,
    {
      mode: 'publish',
      campus_id: input.campusId,
      direction: input.direction,
      point: { lat: input.point.lat, lng: input.point.lng },
      departure_at: input.departureAt.toISOString(),
    },
    signal,
    parsePublishQuote,
  );
}

/**
 * The driver's quote for accepting one pending request (03 §4.3 insert): the server reads the trip, its stops
 * and the requester's pin itself, so the request id is all the app sends. A caller who is not the trip's
 * driver gets the request's `not_found`.
 */
export async function quoteInsert(
  client: TripQuoteClient,
  requestId: string,
  signal: AbortSignal,
): Promise<RpcResult<InsertQuote>> {
  return invokeQuote(client, { mode: 'insert', request_id: requestId }, signal, parseInsertQuote);
}

export interface EditQuoteInput {
  tripId: string;
  /** The new departure; the server reads the trip, its stops and its promise itself. */
  departureAt: Date;
  /**
   * The trip's new point, when the driver moves it (B36 pin edit): only `lat` and `lng` are sent, so a picker's label
   * or accuracy never reaches the function. The server snaps it, routes through it and refuses a pin off the roads
   * (`pin_off_road`), outside Lebanon (`pin_out_of_area`) or too near the campus (`route_too_short`), all with
   * `field: pin`.
   */
  pin?: { lat: number; lng: number };
}

/**
 * The driver's quote for moving a scheduled trip's departure (03 §4.3 edit): the answer's `quoteId` is what
 * update_trip is then called with (`p_route_quote_id`). `breaksPromise` is measured against the trip's CURRENT promise,
 * which the patch may move: the screen asks `p_ack_late_risk` of the driver by comparing `campusEtaAt` with the
 * promise after the patch, as update_trip does. A caller who is not the trip's driver gets `not_found`. Throws a RangeError when
 * `departureAt` is an invalid Date (a programming error: the screen holds a valid time).
 */
export async function quoteEdit(
  client: TripQuoteClient,
  input: EditQuoteInput,
  signal: AbortSignal,
): Promise<RpcResult<EditQuote>> {
  return invokeQuote(
    client,
    {
      mode: 'edit',
      trip_id: input.tripId,
      departure_at: input.departureAt.toISOString(),
      ...(input.pin === undefined ? {} : { pin: { lat: input.pin.lat, lng: input.pin.lng } }),
    },
    signal,
    parseEditQuote,
  );
}

export interface InviteQuoteInput {
  tripId: string;
  /** The pin the invite comes from (`passenger_requests.id`). */
  passengerRequestId: string;
}

/**
 * The quote of an invite for a pin (03 §4.3, B32 part 4), for the inviting driver and the pin's owner (DL-13). The
 * answer has the invite card's numbers only, never a route or a point (S0-96); anyone else gets `not_found`.
 */
export async function quoteInvite(
  client: TripQuoteClient,
  input: InviteQuoteInput,
  signal: AbortSignal,
): Promise<RpcResult<InviteQuote>> {
  return invokeQuote(
    client,
    { mode: 'invite', trip_id: input.tripId, passenger_request_id: input.passengerRequestId },
    signal,
    parseInviteQuote,
  );
}

/** The same quote for the invite's passenger, from the invite's own request id (the app holds no pin id). */
export async function quoteInviteForRequest(
  client: TripQuoteClient,
  requestId: string,
  signal: AbortSignal,
): Promise<RpcResult<InviteQuote>> {
  return invokeQuote(client, { mode: 'invite', request_id: requestId }, signal, parseInviteQuote);
}

/** The point is the map's centre; quotePin rounds it to the server's 5 decimals (about 1 m) before it is sent. */
export interface PinQuoteInput {
  campusId: string;
  direction: 'to_campus' | 'from_campus';
  /** 05 M17: a departure or a pickup goes to the campus, a destination or a drop-off from it (else invalid_input). */
  purpose: 'departure' | 'destination' | 'pickup' | 'dropoff';
  point: { lat: number; lng: number };
}

const round5 = (n: number): number => Math.round(n * 1e5) / 1e5;

/**
 * The pin picker's check of one point for the campus already picked (03 §4.3 `pin`): the road point, the area's
 * label, the drive between the point and the campus and up to three nearby places; nothing is stored. Refusals
 * come back as their codes (pin_out_of_area, pin_off_road, invalid_input, not_found, rate_limited, ...).
 */
export async function quotePin(
  client: TripQuoteClient,
  input: PinQuoteInput,
  signal: AbortSignal,
): Promise<RpcResult<PinQuote>> {
  return invokeQuote(
    client,
    {
      mode: 'pin',
      campus_id: input.campusId,
      direction: input.direction,
      purpose: input.purpose,
      point: { lat: round5(input.point.lat), lng: round5(input.point.lng) },
    },
    signal,
    parsePinQuote,
  );
}

/**
 * The driver's refine of the passenger pins along their trip (B32, 04 §2.6; M28): mode `refine` with the trip and
 * the first ten pin ids, never a coordinate. An answer about a pin that was not asked is a fault.
 */
export async function getPinRefine(
  client: TripQuoteClient,
  tripId: string,
  pinIds: readonly string[],
  signal: AbortSignal,
): Promise<RpcResult<PinRefineAnswer>> {
  const asked = pinIds.slice(0, PIN_REFINE_MAX);
  const known = new Set(asked.map((id) => id.toLowerCase()));
  return invokeQuote(
    client,
    { mode: 'refine', trip_id: tripId, passenger_request_ids: asked },
    signal,
    (answer) => {
      const parsed = parsePinRefine(answer);
      return parsed?.results.every((r) => known.has(r.id.toLowerCase())) ? parsed : null;
    },
  );
}

/** One call to trip-quote, its answer or error settled as an RPC's (the header). */
async function invokeQuote<T>(
  client: TripQuoteClient,
  body: Record<string, unknown>,
  signal: AbortSignal,
  parse: (answer: unknown) => T | null,
): Promise<RpcResult<T>> {
  const { data, error, response } = await client.functions.invoke('trip-quote', { body, signal });
  if (error !== null && error !== undefined) {
    if (response === undefined) return settle({ data: null, error, status: 0 }, signal, parse);
    return settle(
      { data: null, error: await bodyOf(response), status: response.status },
      signal,
      parse,
    );
  }
  // functions-js hands a body that is not JSON over as text: at 2xx that is a filter's page (05 §4.4).
  if (typeof data === 'string') {
    return settle({ data: null, error: { message: data }, status: 200 }, signal, parse);
  }
  return settle({ data, error: null, status: 200 }, signal, parse);
}
