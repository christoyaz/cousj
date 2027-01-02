// get_home's answer (05 M11 Reads; S0-86, S0-87; 02 §7.1), built by 20261216010000_b30_get_home.sql: the caller's
// first name, the next occurrence within 7 days (My trips' row, from list_my_trips) and the counts of what waits.
// The parsed value keeps only the keys Home uses: an unknown key (a count a later step adds, a cancel code) is
// dropped. A malformed answer is null.
import { z } from 'zod';
import { BOOKING_STATUSES, type BookingStatus } from './my-trips.ts';
import { TRIP_DIRECTIONS, type TripDirection } from './search.ts';
import { TRIP_STATUSES, type TripStatus } from './trip.ts';
import { hasPhotoShape, toHasPhoto } from './has-photo.ts';

interface OccurrenceBase {
  tripId: string;
  departsAt: string;
  /** The promise: set to a campus, null from it. */
  latestArrivalAt: string | null;
  direction: TripDirection;
  campus: { id: string; code: string; shortName: string };
  tripStatus: TripStatus;
  /** The driver's own Start trip tap (B38a; null until it, never the clock's start): the ride status line reads it. */
  driverStartedAt: string | null;
}

/** A trip the caller drives: its passengers and free seats. */
export interface DrivingOccurrence extends OccurrenceBase {
  side: 'driving';
  bookingId: null;
  status: TripStatus;
  passengers: number;
  seatsLeft: number;
  changed: false;
  driver: null;
  pickupEtaAt: null;
  promisedPickupAt: null;
}

/** A seat the caller holds: the driver and, to a campus, the pickup's planned and promised times (S0-58). */
export interface RidingOccurrence extends OccurrenceBase {
  side: 'riding';
  bookingId: string;
  status: BookingStatus;
  passengers: null;
  seatsLeft: null;
  /** An edit of the trip the passenger has not seen yet ("Changed · review"). */
  changed: boolean;
  /** The driver's id, full name and mark; null when the server hides them (a block or a sanction). */
  driver: {
    id: string;
    firstName: string;
    lastName: string;
    verified: boolean;
    hasPhoto?: boolean;
  } | null;
  pickupEtaAt: string | null;
  promisedPickupAt: string | null;
}

export type HomeOccurrence = DrivingOccurrence | RidingOccurrence;

export interface Home {
  firstName: string;
  next: HomeOccurrence | null;
  attention: { requestsToAnswer: number; invites: number; tripChanges: number };
}

const instant = z.iso.datetime({ offset: true });
const text = z.string().min(1);
const count = z.int().min(0);

const common = {
  trip_id: z.uuid(),
  departs_at: instant,
  latest_arrival_at: instant.nullable(),
  direction: z.enum(TRIP_DIRECTIONS),
  campus: z.object({ id: z.uuid(), code: text, short_name: text }),
  trip_status: z.enum(TRIP_STATUSES),
  // 20261218190000: absent on an older answer, null until the driver's tap.
  driver_started_at: instant.nullish(),
};

const drivingRow = z.object({
  ...common,
  side: z.literal('driving'),
  booking_id: z.null(),
  status: z.enum(TRIP_STATUSES),
  passengers: count,
  seats_left: count,
  changed: z.literal(false),
  driver: z.null(),
  pickup_eta_at: z.null(),
  promised_pickup_at: z.null(),
});

const ridingRow = z.object({
  ...common,
  side: z.literal('riding'),
  booking_id: z.uuid(),
  status: z.enum(BOOKING_STATUSES),
  passengers: z.null(),
  seats_left: z.null(),
  changed: z.boolean(),
  driver: z
    .object({
      id: z.uuid(),
      first_name: text,
      last_name: text,
      verified: z.boolean(),
      ...hasPhotoShape,
    })
    .nullable(),
  pickup_eta_at: instant.nullable(),
  promised_pickup_at: instant.nullable(),
});

const home = z.object({
  first_name: text,
  next_occurrence: z
    .discriminatedUnion('side', [drivingRow, ridingRow])
    // trips_promise_chk: to a campus there is a promise, from it none.
    .refine((r) => (r.direction === 'to_campus') === (r.latest_arrival_at !== null))
    .nullable(),
  attention: z.object({ requests_to_answer: count, invites: count, trip_changes: count }),
});

export function parseHome(answer: unknown): Home | null {
  const parsed = home.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  const r = d.next_occurrence;
  let next: HomeOccurrence | null = null;
  if (r !== null) {
    const base: OccurrenceBase = {
      tripId: r.trip_id,
      departsAt: r.departs_at,
      latestArrivalAt: r.latest_arrival_at,
      direction: r.direction,
      campus: { id: r.campus.id, code: r.campus.code, shortName: r.campus.short_name },
      tripStatus: r.trip_status,
      driverStartedAt: r.driver_started_at ?? null,
    };
    next =
      r.side === 'driving'
        ? {
            ...base,
            side: 'driving',
            bookingId: null,
            status: r.status,
            passengers: r.passengers,
            seatsLeft: r.seats_left,
            changed: false,
            driver: null,
            pickupEtaAt: null,
            promisedPickupAt: null,
          }
        : {
            ...base,
            side: 'riding',
            bookingId: r.booking_id,
            status: r.status,
            passengers: null,
            seatsLeft: null,
            changed: r.changed,
            driver:
              r.driver === null
                ? null
                : {
                    id: r.driver.id,
                    firstName: r.driver.first_name,
                    lastName: r.driver.last_name,
                    verified: r.driver.verified,
                    ...toHasPhoto(r.driver),
                  },
            pickupEtaAt: r.pickup_eta_at,
            promisedPickupAt: r.promised_pickup_at,
          };
  }
  return {
    firstName: d.first_name,
    next,
    attention: {
      requestsToAnswer: d.attention.requests_to_answer,
      invites: d.attention.invites,
      tripChanges: d.attention.trip_changes,
    },
  };
}
