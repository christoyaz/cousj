// B28's typed calls (03 §4.2, §4.1; 05 M16, M20, M21, M26, M38; 09 §2.6): the active campuses for M16's picker,
// publish_trip for a one-off trip, get_trip for the driver's own trip page and record_consent for M38's
// live-location grant. Each answer goes
// through @cousj/schemas and settles as the first run's calls do (first-run-reads.ts): the server's parsed
// error (03 §1.3), a fault on the way (`timeout`, `network`, `edge_blocked`), or the `unknown` error on a
// malformed answer, which keeps nothing the server sent. The caller owns the time limit and passes its abort
// signal. publishTrip sends only what the driver chose, the quote and the idempotency key: the server computes
// the route, the stops and any price (CLAUDE.md, extra 3); the cost share and instant booking come with B71
// and B90, and the car is the driver's own (B57). publishSeries (B29) sends the weekly repeat the same way: the weekday, the two
// local times and the first date, never an instant or a date list, since the server makes the dates. The point is personal data: never log the input.
import {
  parseCampuses,
  parseCampusPoints,
  parseConsentRecord,
  parseDriverTrip,
  parsePassengerTrip,
  parseRequesterTrip,
  parsePublishedTrip,
  type Campus,
  type CampusPoint,
  type ConsentAction,
  type ConsentPurpose,
  type ConsentRecord,
  type DriverTrip,
  type PassengerTrip,
  type RequesterTrip,
  type PublishedTrip,
  type TripDirectionValue,
} from '@cousj/schemas';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types.ts';
import { settle, type RpcResult } from './first-run-reads.ts';

type Pending = PromiseLike<Parameters<typeof settle>[0]>;
type Functions = Database['public']['Functions'];

/** The part of a client publishTrip uses; a SupabaseClient typed with the generated Database has it. */
export interface PublishTripClient {
  rpc(
    name: 'publish_trip',
    args: Functions['publish_trip']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client getTrip uses; a SupabaseClient typed with the generated Database has it. */
export interface TripClient {
  rpc(
    name: 'get_trip',
    args: Functions['get_trip']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client recordConsent uses; a SupabaseClient typed with the generated Database has it. */
export interface ConsentClient {
  rpc(
    name: 'record_consent',
    args: Functions['record_consent']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** M19's choice for a seat's cost share (B71): free, or less than the server's suggestion. None: the suggestion. */
export type PriceChoice = { mode: 'free' } | { mode: 'lowered'; capMinor: number };

const priceArgs = (choice: PriceChoice | null | undefined) => {
  if (choice == null) return {};
  return choice.mode === 'free'
    ? { p_price_mode: 'free' }
    : { p_price_mode: 'lowered', p_price_cap_minor: choice.capMinor };
};

/** What M16 to M20 collected (05 M20 Writes), for one one-off trip. The caller passes valid instants. */
export interface PublishTripInput {
  direction: TripDirectionValue;
  campusId: string;
  /** The driver's point from M17, in WGS84 degrees, and its label. */
  pin: { lat: number; lng: number; label: string };
  departureAt: Date;
  /** The promise of a trip to the campus; null for a trip from it. */
  latestArrivalAt: Date | null;
  seats: number;
  /** The `trip-quote` `publish` quote for this point, campus and direction. */
  routeQuoteId: string;
  /** One key per Publish: a repeated tap or a retry returns the same trip (05 M20 Accept). */
  clientRequestId: string;
  /** B57: the driver's car; left out, or null, the trip has none. */
  vehicleId?: string | null;
  /** B71: left out, or null, the server's suggestion. It never sends an amount above it. */
  priceChoice?: PriceChoice | null;
}

/** The weekly repeat M16's "Every week" switch makes (03 §4.2 `p_repeat`; 05 S0-101: one weekday per series). */
export interface PublishRepeat {
  /** 1 = Monday … 7 = Sunday, distinct. */
  weekdays: readonly number[];
  /** "HH:MM", Beirut. The quote's first stop must leave at this time of day. */
  localDepartureTime: string;
  /** "HH:MM", Beirut: the promise of a trip to the campus; null for a trip from it. */
  localLatestArrivalTime: string | null;
  /** "YYYY-MM-DD", Beirut: the first date the series may run on. */
  startsOn: string;
}

/** What M16 to M20 collected for a weekly trip: the same as a one-off's, with the repeat in place of the instants. */
export type PublishSeriesInput = Omit<PublishTripInput, 'departureAt' | 'latestArrivalAt'> & {
  repeat: PublishRepeat;
};

/** Publishes one one-off trip; the answer names that one trip, and no series. */
export async function publishTrip(
  client: PublishTripClient,
  input: PublishTripInput,
  signal: AbortSignal,
): Promise<RpcResult<PublishedTrip>> {
  const args: Functions['publish_trip']['Args'] = {
    p_direction: input.direction,
    p_campus_id: input.campusId,
    p_pin_lat: input.pin.lat,
    p_pin_lng: input.pin.lng,
    p_pin_label: input.pin.label,
    p_departure_at: input.departureAt.toISOString(),
    ...(input.latestArrivalAt === null
      ? {}
      : { p_latest_arrival_at: input.latestArrivalAt.toISOString() }),
    p_seats: input.seats,
    p_route_quote_id: input.routeQuoteId,
    p_client_request_id: input.clientRequestId,
    ...(input.vehicleId == null ? {} : { p_vehicle_id: input.vehicleId }),
    ...priceArgs(input.priceChoice),
  };
  const answer = await client.rpc('publish_trip', args).abortSignal(signal);
  // A one-off publish creates exactly one trip and no series, at the departure sent; any other answer is a fault.
  return settle(answer, signal, (data) => {
    const trip = parsePublishedTrip(data);
    // The server echoes the departure sent (03 §4.2), so an answer for another departure is not this publish's.
    return trip !== null &&
      trip.seriesId === null &&
      trip.tripIds.length === 1 &&
      trip.firstDepartureAt !== null &&
      Date.parse(trip.firstDepartureAt) === input.departureAt.getTime()
      ? trip
      : null;
  });
}

/**
 * Publishes a weekly trip: the series and its trips inside the horizon. The answer names a series and may hold
 * no trip yet (it starts later, or every date is a holiday); one that names no series is not this publish's.
 */
export async function publishSeries(
  client: PublishTripClient,
  input: PublishSeriesInput,
  signal: AbortSignal,
): Promise<RpcResult<PublishedTrip>> {
  const { repeat } = input;
  const args: Functions['publish_trip']['Args'] = {
    p_direction: input.direction,
    p_campus_id: input.campusId,
    p_pin_lat: input.pin.lat,
    p_pin_lng: input.pin.lng,
    p_pin_label: input.pin.label,
    p_repeat: {
      weekdays: [...repeat.weekdays],
      local_departure_time: repeat.localDepartureTime,
      local_latest_arrival_time: repeat.localLatestArrivalTime,
      starts_on: repeat.startsOn,
    },
    p_seats: input.seats,
    p_route_quote_id: input.routeQuoteId,
    p_client_request_id: input.clientRequestId,
    ...(input.vehicleId == null ? {} : { p_vehicle_id: input.vehicleId }),
    ...priceArgs(input.priceChoice),
  };
  const answer = await client.rpc('publish_trip', args).abortSignal(signal);
  return settle(answer, signal, (data) => {
    const trip = parsePublishedTrip(data);
    return trip !== null && trip.seriesId !== null ? trip : null;
  });
}

/** The trip page, the driver's, a booked passenger's (B38) or a requester's (B31); the page of another trip than the one asked for is a fault. */
export async function getTrip(
  client: TripClient,
  tripId: string,
  signal: AbortSignal,
): Promise<RpcResult<DriverTrip | PassengerTrip | RequesterTrip>> {
  const answer = await client.rpc('get_trip', { p_trip_id: tripId }).abortSignal(signal);
  return settle(answer, signal, (data) => {
    // B31: a member with a pending request on the trip reads the requester's page (05 M26).
    // B38: a booked passenger reads its own page, with the stops and the seat (05 M26, 08 V-4).
    const trip = parseDriverTrip(data) ?? parsePassengerTrip(data) ?? parseRequesterTrip(data);
    return trip !== null && trip.id === tripId.toLowerCase() ? trip : null;
  });
}

/** Records a grant or a withdrawal at the text version named (03 §4.1; a repeat is a no-op). */
async function changeConsent(
  client: ConsentClient,
  purpose: ConsentPurpose,
  textVersion: string,
  action: ConsentAction,
  signal: AbortSignal,
): Promise<RpcResult<ConsentRecord>> {
  const answer = await client
    .rpc('record_consent', { p_purpose: purpose, p_text_version: textVersion, p_action: action })
    .abortSignal(signal);
  return settle(answer, signal, (data) => parseConsentRecord(data, purpose, action));
}

/** Grants a consent at the text version shown (03 §4.1; a grant already on record is a no-op). */
export function recordConsent(
  client: ConsentClient,
  purpose: ConsentPurpose,
  textVersion: string,
  signal: AbortSignal,
): Promise<RpcResult<ConsentRecord>> {
  return changeConsent(client, purpose, textVersion, 'grant', signal);
}

/** Withdraws a consent, at the version its grant named (B43 M59; as easy as giving it, 08 §20.8). */
export function withdrawConsent(
  client: ConsentClient,
  purpose: ConsentPurpose,
  textVersion: string,
  signal: AbortSignal,
): Promise<RpcResult<ConsentRecord>> {
  return changeConsent(client, purpose, textVersion, 'withdraw', signal);
}

/** The columns the picker reads (05 M22 Reads), never the location or the geofence. */
const CAMPUS_COLUMNS = 'id,code,name,short_name,aliases,address,sort';

/**
 * The active campuses, by `sort` (campuses_select lets every signed-in member read them, 02 §6.14). A table read
 * takes the real client: a narrow interface of the query builder is too deep for TypeScript to match (TS2589).
 */
export async function listCampuses(
  client: SupabaseClient<Database>,
  signal: AbortSignal,
): Promise<RpcResult<Campus[]>> {
  const answer = await client
    .from('campuses')
    .select(CAMPUS_COLUMNS)
    .eq('active', true)
    .order('sort')
    .abortSignal(signal);
  return settle(answer, signal, parseCampuses);
}

/**
 * Where each active campus is, by `sort`, for Home's map (05 M11): the id, code, short name and the point. A campus
 * is a public place, and campuses_select lets every signed-in member read the whole row (02 §6.14).
 */
export async function listCampusPoints(
  client: SupabaseClient<Database>,
  signal: AbortSignal,
): Promise<RpcResult<CampusPoint[]>> {
  const answer = await client
    .from('campuses')
    .select('id,code,short_name,location')
    .eq('active', true)
    .order('sort')
    .abortSignal(signal);
  return settle(answer, signal, parseCampusPoints);
}
