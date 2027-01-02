// B31's request reads (03 §4.5; 02 §7.1; 05 M13, M29): list_ride_requests(box) and get_ride_request(id), as
// 20261128220000_b31_request_reads.sql builds them. The parsed values keep only the keys the screens use (no role,
// faculty, e-mail or price). Another member is their id, full name and `verified`, or null when the server hides
// them. A malformed answer, or one that breaks the table's own checks, is null.
import { z } from 'zod';
import { memberRatingsShape, toMemberRatings, type MemberRatings } from './member-ratings.ts';
import { TRIP_DIRECTIONS, type LatLng, type TripDirection } from './search.ts';
import { TRIP_STATUSES, type TripStatus } from './trip.ts';
import { hasPhotoShape, toHasPhoto } from './has-photo.ts';

export const RIDE_REQUEST_BOXES = ['to_answer', 'sent', 'history'] as const;
/** M13's three boxes (05): requests on my trips, requests I sent, closed ones of the last 7 days. */
export type RideRequestBox = (typeof RIDE_REQUEST_BOXES)[number];

export const RIDE_REQUEST_KINDS = ['request', 'invite'] as const;
export type RideRequestKind = (typeof RIDE_REQUEST_KINDS)[number];

export const RIDE_REQUEST_STATUSES = [
  'pending',
  'accepted',
  'declined',
  'withdrawn',
  'expired',
  'cancelled',
] as const;
export type RideRequestStatus = (typeof RIDE_REQUEST_STATUSES)[number];

/** Another member as a ride context shows them (02 §7.1): the full name and the mark. */
export interface RideRequestMember extends MemberRatings {
  /** They have a photo the caller may ask for (B58). */
  hasPhoto?: boolean;
  id: string;
  firstName: string;
  lastName: string;
  verified: boolean;
}

/** The trip a request is on, as private.request_trip builds it. */
export interface RideRequestTrip {
  id: string;
  status: TripStatus;
  direction: TripDirection;
  campus: { id: string; code: string; shortName: string };
  departureAt: string;
  /** The promise: set to a campus, null from it. */
  latestArrivalAt: string | null;
  seatsLeft: number;
  routeVersion: number;
  editSeq: number;
}

/** One row of a box (05 M13). */
export interface RideRequestRow {
  id: string;
  kind: RideRequestKind;
  status: RideRequestStatus;
  role: 'driver' | 'passenger';
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
  /** Why it closed (`expiry`, `sibling_accepted`, `blocked`, …); null for a member's own answer. */
  closedReason: string | null;
  note: string | null;
  pickupLabel: string;
  otherMember: RideRequestMember | null;
  trip: RideRequestTrip;
}

/** get_ride_request's answer (05 M29): the request to its passenger or its driver. */
export interface RideRequestDetail {
  id: string;
  kind: RideRequestKind;
  status: RideRequestStatus;
  scope: 'occurrence' | 'weekly';
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
  closedReason: string | null;
  note: string | null;
  pickup: { label: string; point: LatLng | null };
  otherMember: RideRequestMember | null;
  trip: RideRequestTrip;
}

const instant = z.iso.datetime({ offset: true });
const text = z.string().min(1);
const count = z.int().min(0);
const latLng = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

const member = z
  .object({
    id: z.uuid(),
    first_name: text,
    last_name: text,
    verified: z.boolean(),
    ...memberRatingsShape,
    ...hasPhotoShape,
  })
  .nullable();

const trip = z
  .object({
    id: z.uuid(),
    status: z.enum(TRIP_STATUSES),
    direction: z.enum(TRIP_DIRECTIONS),
    campus: z.object({ id: z.uuid(), code: text, short_name: text }),
    departure_at: instant,
    latest_arrival_at: instant.nullable(),
    seats_left: count,
    route_version: count,
    edit_seq: count,
  })
  // trips_promise_chk: the promise is set to a campus and null from it.
  .refine((t) => (t.direction === 'to_campus') === (t.latest_arrival_at !== null));

const common = {
  id: z.uuid(),
  kind: z.enum(RIDE_REQUEST_KINDS),
  status: z.enum(RIDE_REQUEST_STATUSES),
  created_at: instant,
  expires_at: instant,
  decided_at: instant.nullable(),
  closed_reason: text.nullable(),
  note: z.string().nullable(),
  other_member: member,
  trip,
};

// A pending request is undecided; every closed one carries its decision time (03 §3.4, RQ-6).
const decided = (r: { status: string; decided_at: string | null }): boolean =>
  (r.status === 'pending') === (r.decided_at === null);

const row = z
  .object({
    ...common,
    role: z.enum(['driver', 'passenger']),
    pickup_label: text,
  })
  .refine(decided);

const detail = z
  .object({
    ...common,
    scope: z.enum(['occurrence', 'weekly']),
    pickup: z.object({ label: text, point: latLng.nullable() }),
  })
  .refine(decided);

const toMember = (m: z.infer<typeof member>): RideRequestMember | null =>
  m === null
    ? null
    : {
        id: m.id,
        firstName: m.first_name,
        lastName: m.last_name,
        verified: m.verified,
        ...toHasPhoto(m),
        ...toMemberRatings(m),
      };

const toTrip = (t: z.infer<typeof trip>): RideRequestTrip => ({
  id: t.id,
  status: t.status,
  direction: t.direction,
  campus: { id: t.campus.id, code: t.campus.code, shortName: t.campus.short_name },
  departureAt: t.departure_at,
  latestArrivalAt: t.latest_arrival_at,
  seatsLeft: t.seats_left,
  routeVersion: t.route_version,
  editSeq: t.edit_seq,
});

/** A box's rows, in the server's order (newest first); a box holds 50 at most. Null when malformed. */
export function parseRideRequestList(answer: unknown): RideRequestRow[] | null {
  const parsed = z.array(row).max(50).safeParse(answer);
  if (!parsed.success) return null;
  return parsed.data.map((r) => ({
    id: r.id,
    kind: r.kind,
    status: r.status,
    role: r.role,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    decidedAt: r.decided_at,
    closedReason: r.closed_reason,
    note: r.note,
    pickupLabel: r.pickup_label,
    otherMember: toMember(r.other_member),
    trip: toTrip(r.trip),
  }));
}

/** One request as M29 reads it. Null when malformed. */
export function parseRideRequest(answer: unknown): RideRequestDetail | null {
  const parsed = detail.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  return {
    id: d.id,
    kind: d.kind,
    status: d.status,
    scope: d.scope,
    createdAt: d.created_at,
    expiresAt: d.expires_at,
    decidedAt: d.decided_at,
    closedReason: d.closed_reason,
    note: d.note,
    pickup: {
      label: d.pickup.label,
      point: d.pickup.point === null ? null : { lat: d.pickup.point.lat, lng: d.pickup.point.lng },
    },
    otherMember: toMember(d.other_member),
    trip: toTrip(d.trip),
  };
}
