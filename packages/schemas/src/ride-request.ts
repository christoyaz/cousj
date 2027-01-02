// B31's answers (03 §4.5; 02 §7.1; 05 M26, M27): get_trip's requester page, and what create_ride_request and
// withdraw_ride_request return. Built by 20261128220000_b31_request_reads.sql and 20261128210000_b31_request_rpcs.sql
// (withdraw's `expired` outcome by the #202 fix). The parsed values keep only the keys the screens use: an unknown
// key (a role, a faculty, an owner, a passenger id) is dropped. The other riders' stops are read as the search
// reads them (08 V-9), never as points of their own. A malformed answer is null.
import { z } from 'zod';
import {
  parseMiddleStop,
  seriesWeekdays,
  TRIP_DIRECTIONS,
  type LatLng,
  type SearchAreaStop,
  type SearchPointStop,
  type TripDirection,
} from './search.ts';
import { TRIP_STATUSES, type TripStatus } from './trip.ts';
import { hasPhotoShape, toHasPhoto } from './has-photo.ts';

/** One end of the trip, its start or its campus, exact (S0-100; the campus's point is public). */
export interface RequesterTripEnd {
  kind: 'origin' | 'destination';
  label: string;
  point: LatLng | null;
}

/** The caller's own pending request on the trip (05 M26's "Request pending"). */
export interface MyRideRequest {
  id: string;
  pickupLabel: string;
  /** The caller's own pin; null only if none is stored. */
  pickup: LatLng | null;
  note: string | null;
  expiresAt: string;
}

/** get_trip's answer for a member with a pending request on the trip (05 M26, the requester's view). */
export interface RequesterTrip {
  relation: 'requester';
  id: string;
  status: TripStatus;
  isFull: boolean;
  direction: TripDirection;
  campus: { id: string; code: string; shortName: string };
  departureAt: string;
  /** The promise: set to a campus, null from it. */
  latestArrivalAt: string | null;
  seatsLeft: number;
  editSeq: number;
  routeVersion: number;
  notes: string | null;
  /** The weekdays of this trip's own repeating series, for the person card; null for a one-off trip. */
  seriesWeekdays: readonly number[] | null;
  /** The route as precision-5 polylines in the trip's order (`route`, or B33 part 2d's `route_parts`); [] before it is known. */
  routeParts: readonly string[];
  /** The driver's id, full name and mark; null when the server hides them (a block or a sanction). */
  driver: {
    id: string;
    firstName: string;
    lastName: string;
    verified: boolean;
    hasPhoto?: boolean;
  } | null;
  /** The trip's start, then its end. */
  ends: readonly [RequesterTripEnd, RequesterTripEnd];
  /** The other riders' pickups and drop-offs, as the search shows them. */
  stops: readonly (SearchAreaStop | SearchPointStop)[];
  myRequest: MyRideRequest;
  /** To a campus, the estimated pickup at the caller's pin; null from a campus or with no route. */
  estPickupEtaAt: string | null;
}

/** create_ride_request's answer (03 §4.5): a replay with the same key returns the same request. */
export interface RideRequestCreated {
  requestId: string;
  expiresAt: string;
  /** The price the passenger saw (X3); null while X3 is off. */
  priceSeenMinor: number | null;
}

/**
 * accept_ride_request's answer (03 §4.5; 20261128234000_b33_accept.sql). An expired request or a passenger who is no
 * longer active comes back committed, as an outcome and not as an error (03 §1.3). `priceLockedMinor` is null while
 * X3 is off; the server computes it, the client never sends one.
 */
export type RideRequestAccepted =
  | { outcome: 'accepted'; bookingId: string; priceLockedMinor: number | null }
  | { outcome: 'expired' }
  | { outcome: 'unavailable' }
  /** An invite whose fresh quote grew the detour or newly breaks the promise (03 DL-13): it expired, the driver is told. */
  | { outcome: 'invite_stale' };

/** decline_ride_request's answer: `expired` or `cancelled` when the request was already closed that way. */
export interface RideRequestDeclined {
  requestId: string;
  status: 'declined' | 'expired' | 'cancelled';
}

/** withdraw_ride_request's answer: `expired` when the request's expiry closed it first (#202). */
export interface RideRequestWithdrawn {
  requestId: string;
  status: 'withdrawn' | 'expired';
}

const instant = z.iso.datetime({ offset: true });
const text = z.string().min(1);
const count = z.int().min(0);
const latLng = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const point = (p: z.infer<typeof latLng> | null): LatLng | null =>
  p === null ? null : { lat: p.lat, lng: p.lng };

const end = z.object({
  kind: z.enum(['origin', 'destination']),
  label: text,
  point: latLng.nullable(),
});

const requesterTrip = z
  .object({
    relation: z.literal('requester'),
    id: z.uuid(),
    status: z.enum(TRIP_STATUSES),
    is_full: z.boolean(),
    direction: z.enum(TRIP_DIRECTIONS),
    campus: z.object({ id: z.uuid(), code: text, short_name: text }),
    departure_at: instant,
    latest_arrival_at: instant.nullable(),
    seats_left: count,
    edit_seq: count,
    route_version: count,
    notes: z.string().nullable(),
    series_weekdays: seriesWeekdays,
    route: text.nullable().optional(),
    route_parts: z.array(text).min(1).optional(),
    driver: z
      .object({
        id: z.uuid(),
        first_name: text,
        last_name: text,
        verified: z.boolean(),
        ...hasPhotoShape,
      })
      .nullable(),
    ends: z.tuple([end, end]),
    stops: z.array(z.unknown()),
    my_request: z.object({
      id: z.uuid(),
      status: z.literal('pending'),
      pickup_label: text,
      pickup: latLng.nullable(),
      note: z.string().nullable(),
      expires_at: instant,
    }),
    est_pickup_eta_at: instant.nullable(),
  })
  // Exactly one form of the route (B33 part 2d moves `route` to `route_parts`).
  .refine((t) => (t.route === undefined) !== (t.route_parts === undefined))
  .refine((t) => t.ends[0].kind === 'origin' && t.ends[1].kind === 'destination')
  // trips_promise_chk; from a campus there is no pickup estimate (03 §4.4).
  .refine((t) =>
    t.direction === 'to_campus'
      ? t.latest_arrival_at !== null
      : t.latest_arrival_at === null && t.est_pickup_eta_at === null,
  );

export function parseRequesterTrip(answer: unknown): RequesterTrip | null {
  const parsed = requesterTrip.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  const stops = d.stops.map(parseMiddleStop);
  if (stops.some((stop) => stop === null)) return null;
  const toEnd = (e: z.infer<typeof end>): RequesterTripEnd => ({
    kind: e.kind,
    label: e.label,
    point: point(e.point),
  });
  return {
    relation: 'requester',
    id: d.id,
    status: d.status,
    isFull: d.is_full,
    direction: d.direction,
    campus: { id: d.campus.id, code: d.campus.code, shortName: d.campus.short_name },
    departureAt: d.departure_at,
    latestArrivalAt: d.latest_arrival_at,
    seatsLeft: d.seats_left,
    editSeq: d.edit_seq,
    routeVersion: d.route_version,
    notes: d.notes,
    seriesWeekdays: d.series_weekdays ?? null,
    routeParts: d.route_parts ?? (typeof d.route === 'string' ? [d.route] : []),
    driver:
      d.driver === null
        ? null
        : {
            id: d.driver.id,
            firstName: d.driver.first_name,
            lastName: d.driver.last_name,
            verified: d.driver.verified,
            ...toHasPhoto(d.driver),
          },
    ends: [toEnd(d.ends[0]), toEnd(d.ends[1])],
    stops: stops as (SearchAreaStop | SearchPointStop)[],
    myRequest: {
      id: d.my_request.id,
      pickupLabel: d.my_request.pickup_label,
      pickup: point(d.my_request.pickup),
      note: d.my_request.note,
      expiresAt: d.my_request.expires_at,
    },
    estPickupEtaAt: d.est_pickup_eta_at,
  };
}

const created = z.object({
  request_id: z.uuid(),
  expires_at: instant,
  price_seen_minor: z.int().min(0).nullable(),
});

export function parseRideRequestCreated(answer: unknown): RideRequestCreated | null {
  const parsed = created.safeParse(answer);
  if (!parsed.success) return null;
  return {
    requestId: parsed.data.request_id,
    expiresAt: parsed.data.expires_at,
    priceSeenMinor: parsed.data.price_seen_minor,
  };
}

const withdrawn = z.object({ request_id: z.uuid(), status: z.enum(['withdrawn', 'expired']) });

export function parseRideRequestWithdrawn(answer: unknown): RideRequestWithdrawn | null {
  const parsed = withdrawn.safeParse(answer);
  if (!parsed.success) return null;
  return { requestId: parsed.data.request_id, status: parsed.data.status };
}

const accepted = z.discriminatedUnion('outcome', [
  z.object({
    outcome: z.literal('accepted'),
    booking_id: z.uuid(),
    price_locked_minor: z.int().min(0).nullable().optional(),
  }),
  z.object({ outcome: z.literal('expired') }),
  z.object({ outcome: z.literal('unavailable') }),
  z.object({ outcome: z.literal('invite_stale') }),
]);

export function parseRideRequestAccepted(answer: unknown): RideRequestAccepted | null {
  const parsed = accepted.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  if (d.outcome !== 'accepted') return { outcome: d.outcome };
  return {
    outcome: 'accepted',
    bookingId: d.booking_id,
    priceLockedMinor: d.price_locked_minor ?? null,
  };
}

const declined = z.object({
  request_id: z.uuid(),
  status: z.enum(['declined', 'expired', 'cancelled']),
});

export function parseRideRequestDeclined(answer: unknown): RideRequestDeclined | null {
  const parsed = declined.safeParse(answer);
  if (!parsed.success) return null;
  return { requestId: parsed.data.request_id, status: parsed.data.status };
}
