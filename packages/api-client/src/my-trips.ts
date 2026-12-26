// B36's typed calls (03 §4.2, §4.6; 05 M12, M30, M31, M32; 09 §2.6): listMyTrips (the Trips tab), getCancelTerms,
// cancelBooking, cancelTrip, updateTrip, getLastTripChange and acknowledgeTripChange. Each answer goes through
// @cousj/schemas and settles as the first run's calls do (first-run-reads.ts): the server's parsed error, a fault
// on the way, or `unknown` on a malformed answer. An answer about another booking or trip than the one sent is a
// fault, never taken for this call's. The cancel terms are the server's: a cancel sends only the driver's choice
// (the reason) and the member's acknowledgement of the terms shown, never a fee (05 M31 Accept; X6 is the server's).
// Each write is idempotent by the caller's key. The cancels here send the scope `occurrence`; stopping a weekly trip is
// endTripSeries (B29), and the weekly seat comes with B37. A
// pin is personal data: never log the input.
import {
  parseBookingCancelled,
  parseCancelTerms,
  parseMyTrips,
  parseSeriesEnded,
  parsePassengerRemoved,
  parseSeriesUpdated,
  parseTripCancelled,
  parseTripCarId,
  parseTripSeries,
  parseWeeklySeat,
  parseTripChange,
  parseTripChangeAcknowledged,
  parseTripUpdated,
  type BookingCancelled,
  type CancelTerms,
  type DriverCancelReason,
  type MyTrip,
  type TripCancelled,
  type TripSeries,
  type TripChange,
  type TripChangeAcknowledged,
  type TripUpdated,
  type WeeklySeat,
} from '@cousj/schemas';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from './database.types.ts';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

type Functions = Database['public']['Functions'];
type Call = { abortSignal(signal: AbortSignal): Pending };

/** The part of a client the B36 calls use; a SupabaseClient typed with the generated Database has it. */
export interface MyTripsClient {
  rpc(name: 'list_my_trips', args: Functions['list_my_trips']['Args']): Call;
  rpc(name: 'get_cancel_terms', args: Functions['get_cancel_terms']['Args']): Call;
  rpc(name: 'cancel_booking', args: Functions['cancel_booking']['Args']): Call;
  rpc(name: 'remove_passenger', args: Functions['remove_passenger']['Args']): Call;
  rpc(name: 'cancel_trip', args: Functions['cancel_trip']['Args']): Call;
  rpc(name: 'end_trip_series', args: Functions['end_trip_series']['Args']): Call;
  rpc(name: 'update_trip_series', args: Functions['update_trip_series']['Args']): Call;
  rpc(name: 'update_trip', args: Functions['update_trip']['Args']): Call;
  rpc(name: 'get_last_trip_change', args: Functions['get_last_trip_change']['Args']): Call;
  rpc(name: 'acknowledge_trip_change', args: Functions['acknowledge_trip_change']['Args']): Call;
}

export type MyTripsRole = 'all' | 'driving' | 'riding';

/** The caller's trips departing in [from, to) (at most 31 days), soonest first. The caller passes valid dates. */
export async function listMyTrips(
  client: MyTripsClient,
  query: { from: Date; to: Date; role: MyTripsRole },
  signal: AbortSignal,
): Promise<RpcResult<MyTrip[]>> {
  const answer = await client
    .rpc('list_my_trips', {
      p_from: query.from.toISOString(),
      p_to: query.to.toISOString(),
      p_role: query.role,
    })
    .abortSignal(signal);
  return settle(answer, signal, (data) => {
    const rows = parseMyTrips(data);
    // A row outside the range or of the other side is not this page's.
    const from = query.from.getTime();
    const to = query.to.getTime();
    return rows !== null &&
      rows.every((r) => {
        const at = Date.parse(r.departsAt);
        return at >= from && at < to && (query.role === 'all' || r.side === query.role);
      })
      ? rows
      : null;
  });
}

/** The terms of a cancel: the passenger's seat (or a driver's passenger) by booking, the driver's trip by trip. */
export async function getCancelTerms(
  client: MyTripsClient,
  target: { bookingId: string } | { tripId: string },
  signal: AbortSignal,
): Promise<RpcResult<CancelTerms>> {
  const args: Functions['get_cancel_terms']['Args'] =
    'bookingId' in target
      ? { p_booking_id: target.bookingId, p_scope: 'occurrence' }
      : { p_trip_id: target.tripId, p_scope: 'occurrence' };
  const answer = await client.rpc('get_cancel_terms', args).abortSignal(signal);
  return settle(answer, signal, parseCancelTerms);
}

/**
 * The standing weekly seat this booking belongs to. A seat that does not renew answers `invalid_input`; a booking
 * that is not live or not the caller's answers `invalid_state` or `not_found`. Any other failure leaves it unknown.
 */
export async function getWeeklySeat(
  client: MyTripsClient,
  bookingId: string,
  signal: AbortSignal,
): Promise<RpcResult<{ seat: WeeklySeat }>> {
  const answer = await client
    .rpc('get_cancel_terms', { p_booking_id: bookingId, p_scope: 'weekly' })
    .abortSignal(signal);
  return settle(answer, signal, parseWeeklySeat);
}

/** The passenger cancels their seat; `ackLate` is true only once a late cancel's notice was shown. */
export async function cancelBooking(
  client: MyTripsClient,
  input: { bookingId: string; ackLate: boolean; clientRequestId: string; weekly?: boolean },
  signal: AbortSignal,
): Promise<RpcResult<BookingCancelled>> {
  const answer = await client
    .rpc('cancel_booking', {
      p_booking_id: input.bookingId,
      p_scope: input.weekly === true ? 'weekly' : 'occurrence',
      p_ack_late: input.ackLate,
      p_client_request_id: input.clientRequestId,
    })
    .abortSignal(signal);
  const bookingId = input.bookingId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parseBookingCancelled(data);
    return done?.bookingId.toLowerCase() === bookingId ? done : null;
  });
}

export interface RemovePassengerInput {
  bookingId: string;
  /** Required on a late removal (the terms' reasonRequired); null otherwise. */
  reasonCode: DriverCancelReason | null;
  /** The optional text, already trimmed (at most 140 characters, the server checks); empty sends none. */
  reasonText: string;
  ackLate: boolean;
  clientRequestId: string;
}

/** The driver removes one confirmed passenger from a trip not yet over (03 §4.2; this one occurrence). */
export async function removePassenger(
  client: MyTripsClient,
  input: RemovePassengerInput,
  signal: AbortSignal,
): Promise<RpcResult<BookingCancelled>> {
  const args: Functions['remove_passenger']['Args'] = {
    p_booking_id: input.bookingId,
    p_scope: 'occurrence',
    ...(input.reasonCode === null ? {} : { p_reason_code: input.reasonCode }),
    ...(input.reasonText === '' ? {} : { p_reason_text: input.reasonText }),
    p_ack_late: input.ackLate,
    p_client_request_id: input.clientRequestId,
  };
  const answer = await client.rpc('remove_passenger', args).abortSignal(signal);
  const bookingId = input.bookingId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parsePassengerRemoved(data);
    return done?.bookingId.toLowerCase() === bookingId ? done : null;
  });
}

export interface CancelTripInput {
  tripId: string;
  /** Required on a late cancel (the terms' reasonRequired); null otherwise, or when not given. */
  reasonCode: DriverCancelReason | null;
  /** The optional text, already trimmed (at most 140 characters, the server checks); empty sends none. */
  reasonText: string;
  ackLate: boolean;
  clientRequestId: string;
}

/** The driver cancels one trip not yet started. */
export async function cancelTrip(
  client: MyTripsClient,
  input: CancelTripInput,
  signal: AbortSignal,
): Promise<RpcResult<TripCancelled>> {
  const args: Functions['cancel_trip']['Args'] = {
    p_trip_id: input.tripId,
    p_scope: 'occurrence',
    ...(input.reasonCode === null ? {} : { p_reason_code: input.reasonCode }),
    ...(input.reasonText === '' ? {} : { p_reason_text: input.reasonText }),
    p_ack_late: input.ackLate,
    p_client_request_id: input.clientRequestId,
  };
  const answer = await client.rpc('cancel_trip', args).abortSignal(signal);
  const tripId = input.tripId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parseTripCancelled(data);
    return done !== null && done.tripIds.length === 1 && done.tripIds[0] === tripId ? done : null;
  });
}

/**
 * The weekly series of one of the caller's own trips, or null for a one-off. A table read (trips_select shows the
 * driver their trip, trip_series_select their series), so it takes the real client as getOwnLiveSession does.
 */
export async function getTripSeries(
  client: SupabaseClient<Database>,
  tripId: string,
  signal: AbortSignal,
): Promise<RpcResult<{ series: TripSeries | null }>> {
  const answer = await client
    .from('trips')
    .select(
      'series:trip_series(id,weekdays,status,edit_seq,local_departure_time,local_latest_arrival_time,seats_total,notes,vehicle_id)',
    )
    .eq('id', tripId)
    .limit(1)
    .abortSignal(signal);
  return settle(answer, signal, parseTripSeries);
}

/** X1: the car on one of the caller's own trips (03 §3.8), for Edit trip; a table read, as the series. */
export async function getTripCarId(
  client: SupabaseClient<Database>,
  tripId: string,
  signal: AbortSignal,
): Promise<RpcResult<{ vehicleId: string | null }>> {
  const answer = await client
    .from('trips')
    .select('vehicle_id')
    .eq('id', tripId)
    .limit(1)
    .abortSignal(signal);
  return settle(answer, signal, parseTripCarId);
}

/**
 * The driver stops a weekly trip: the series ends and its trips that have not left are cancelled (03 §3.2 SE-4).
 * The reason and `ackLate` are as cancelTrip's.
 */
export async function endTripSeries(
  client: MyTripsClient,
  input: Omit<CancelTripInput, 'tripId'> & { seriesId: string },
  signal: AbortSignal,
): Promise<RpcResult<TripCancelled>> {
  const args: Functions['end_trip_series']['Args'] = {
    p_series_id: input.seriesId,
    p_cancel_materialised: true,
    ...(input.reasonCode === null ? {} : { p_reason_code: input.reasonCode }),
    ...(input.reasonText === '' ? {} : { p_reason_text: input.reasonText }),
    p_ack_late: input.ackLate,
    p_client_request_id: input.clientRequestId,
  };
  const answer = await client.rpc('end_trip_series', args).abortSignal(signal);
  const seriesId = input.seriesId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parseSeriesEnded(data);
    return done !== null && done.seriesId.toLowerCase() === seriesId ? done : null;
  });
}

/** What a weekly trip makes from now on: Beirut "HH:MM" clock times, the seats, the note (null clears it), the
 * car (X1). */
export interface SeriesPatch {
  departureTime?: string;
  latestArrivalTime?: string;
  seatsTotal?: number;
  notes?: string | null;
  vehicleId?: string;
}

/** "Every Monday" on Edit trip (03 §4.2): the days already made keep what they have. */
export async function updateTripSeries(
  client: MyTripsClient,
  input: {
    seriesId: string;
    expectedEditSeq: number;
    patch: SeriesPatch;
    clientRequestId: string;
  },
  signal: AbortSignal,
): Promise<RpcResult<{ seriesId: string; editSeq: number }>> {
  const { departureTime, latestArrivalTime, seatsTotal, notes, vehicleId } = input.patch;
  const args: Functions['update_trip_series']['Args'] = {
    p_series_id: input.seriesId,
    p_expected_edit_seq: input.expectedEditSeq,
    p_patch: {
      ...(departureTime === undefined ? {} : { departure_time: departureTime }),
      ...(latestArrivalTime === undefined ? {} : { latest_arrival_time: latestArrivalTime }),
      ...(seatsTotal === undefined ? {} : { seats_total: seatsTotal }),
      ...(notes === undefined ? {} : { notes }),
      ...(vehicleId === undefined ? {} : { vehicle_id: vehicleId }),
    },
    p_client_request_id: input.clientRequestId,
  };
  const answer = await client.rpc('update_trip_series', args).abortSignal(signal);
  const seriesId = input.seriesId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parseSeriesUpdated(data);
    return done !== null && done.seriesId.toLowerCase() === seriesId ? done : null;
  });
}

/** What M30 may change (03 §4.2): the seats and the note, or the times and the pin with an edit quote; valid dates. */
export interface TripPatch {
  seatsTotal?: number;
  /** The note, already trimmed; null clears it. */
  notes?: string | null;
  departureAt?: Date;
  latestArrivalAt?: Date;
  /** The driver's new point from M17, in WGS84 degrees, and its label. */
  pin?: { lat: number; lng: number; label: string };
  /** X1: another of the driver's own cars. */
  vehicleId?: string;
}

export interface UpdateTripInput {
  tripId: string;
  /** The edit_seq of the trip the driver saw (05 S-STALE: another edit since is version_conflict). */
  expectedEditSeq: number;
  patch: TripPatch;
  /** The `trip-quote` `edit` quote; required with a time or a pin, none otherwise. */
  routeQuoteId: string | null;
  /** The driver saw the late-risk warning (03 §3.8 step 5). */
  ackLateRisk: boolean;
  clientRequestId: string;
}

function patchJson(patch: TripPatch): { [key: string]: Json } {
  return {
    ...(patch.vehicleId === undefined ? {} : { vehicle_id: patch.vehicleId }),
    ...(patch.seatsTotal === undefined ? {} : { seats_total: patch.seatsTotal }),
    ...(patch.notes === undefined ? {} : { notes: patch.notes }),
    ...(patch.departureAt === undefined ? {} : { departure_at: patch.departureAt.toISOString() }),
    ...(patch.latestArrivalAt === undefined
      ? {}
      : { latest_arrival_at: patch.latestArrivalAt.toISOString() }),
    ...(patch.pin === undefined
      ? {}
      : { pin: { lat: patch.pin.lat, lng: patch.pin.lng, label: patch.pin.label } }),
  };
}

/** The driver edits one trip; every passenger is told (05 M30 Accept). */
export async function updateTrip(
  client: MyTripsClient,
  input: UpdateTripInput,
  signal: AbortSignal,
): Promise<RpcResult<TripUpdated>> {
  const args: Functions['update_trip']['Args'] = {
    p_trip_id: input.tripId,
    p_expected_edit_seq: input.expectedEditSeq,
    p_patch: patchJson(input.patch),
    p_scope: 'occurrence',
    ...(input.routeQuoteId === null ? {} : { p_route_quote_id: input.routeQuoteId }),
    p_ack_late_risk: input.ackLateRisk,
    p_client_request_id: input.clientRequestId,
  };
  const answer = await client.rpc('update_trip', args).abortSignal(signal);
  const tripId = input.tripId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parseTripUpdated(data);
    return done !== null &&
      done.tripIds.length === 1 &&
      done.tripIds[0] === tripId &&
      done.editSeq > input.expectedEditSeq
      ? done
      : null;
  });
}

/** The trip's last change for this booking (05 M32); `change` is null when the trip has none. */
export async function getLastTripChange(
  client: MyTripsClient,
  bookingId: string,
  signal: AbortSignal,
): Promise<RpcResult<{ change: TripChange | null }>> {
  const answer = await client
    .rpc('get_last_trip_change', { p_booking_id: bookingId })
    .abortSignal(signal);
  return settle(answer, signal, (data) => {
    const change = parseTripChange(data);
    return change === undefined ? null : { change };
  });
}

/** "Keep my seat" (05 M32): the passenger has seen the trip up to `editSeq`. */
export async function acknowledgeTripChange(
  client: MyTripsClient,
  input: { bookingId: string; editSeq: number },
  signal: AbortSignal,
): Promise<RpcResult<TripChangeAcknowledged>> {
  const answer = await client
    .rpc('acknowledge_trip_change', { p_booking_id: input.bookingId, p_edit_seq: input.editSeq })
    .abortSignal(signal);
  const bookingId = input.bookingId.toLowerCase();
  return settle(answer, signal, (data) => {
    const done = parseTripChangeAcknowledged(data);
    return done !== null &&
      done.bookingId.toLowerCase() === bookingId &&
      done.editSeqSeen >= input.editSeq
      ? done
      : null;
  });
}
