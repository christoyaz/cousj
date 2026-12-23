// B38's two trip-day reads (03 §4.7; 05 M37, M40; 04 §4.4.2), as 20261217050000_b38_trip_day_reads.sql builds them:
// get_navigation_stops (the stops the car still has to reach, with coordinates for the « Naviguer » deep link) and
// get_trip_wrap_up (what M40 shows per seat). A malformed answer is null and keeps nothing the server sent. `late` is
// null until B38c fills it; the X6 `money` and `outcome` and the X4 `rating` keys come with those extras.
import { z } from 'zod';
import { BOOKING_STATUSES, type BookingStatus } from './my-trips.ts';
import { TRIP_DIRECTIONS, type TripDirection } from './search.ts';
import { TRIP_STATUSES, type TripStatus } from './trip.ts';

const instant = z.iso.datetime({ offset: true });

export const NAVIGATION_STOP_KINDS = ['pickup', 'dropoff', 'campus', 'destination'] as const;
export type NavigationStopKind = (typeof NAVIGATION_STOP_KINDS)[number];

/** One stop to drive to: `seq` is the route position of a pickup or drop-off, null for the campus. */
export interface NavigationStop {
  seq: number | null;
  kind: NavigationStopKind;
  label: string;
  lat: number;
  lng: number;
}

/** get_navigation_stops' answer: the pending stops in route order, the trip's end last. */
export interface NavigationStops {
  tripId: string;
  direction: TripDirection;
  stops: NavigationStop[];
}

const navigationStops = z.object({
  trip_id: z.uuid(),
  direction: z.enum(TRIP_DIRECTIONS),
  // 4 seats at most, each with a pickup and a drop-off, then the end.
  stops: z
    .array(
      z.object({
        seq: z.int().min(0).nullable(),
        kind: z.enum(NAVIGATION_STOP_KINDS),
        label: z.string().min(1),
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      }),
    )
    .max(16),
});

export function parseNavigationStops(answer: unknown): NavigationStops | null {
  const parsed = navigationStops.safeParse(answer);
  if (!parsed.success) return null;
  const n = parsed.data;
  return {
    tripId: n.trip_id,
    direction: n.direction,
    stops: n.stops.map((s) => ({
      seq: s.seq,
      kind: s.kind,
      label: s.label,
      lat: s.lat,
      lng: s.lng,
    })),
  };
}

export const ARRIVAL_SOURCES = ['driver_tap', 'geofence', 'passenger_tap', 'cron'] as const;
export type ArrivalSource = (typeof ARRIVAL_SOURCES)[number];

/** The rider of a seat, as the driver's wrap-up shows them (02 §7.1: the full name and the mark). */
export interface WrapUpRider {
  id: string;
  firstName: string;
  lastName: string;
  verified: boolean;
}

/** One seat of M40. `rider` is the driver's view only; a passenger reads their own seat, so it is null. */
export interface WrapUpBooking {
  bookingId: string;
  status: BookingStatus;
  arrival: { at: string; source: ArrivalSource } | null;
  /** The late-arrival mark (B38c); null until then. */
  late: {
    minutes: number;
    mark: boolean;
    /** The mark's state: null when the seat carries no mark (or a server that does not say). */
    markStatus: 'pending' | 'disputed' | 'confirmed' | null;
    contestUntil: string | null;
  } | null;
  /** The seat's no-show mark: who earned it (`by`), when, its contest window and its state. */
  noShow: {
    by: 'driver' | 'passenger';
    at: string;
    contestUntil: string | null;
    status: 'pending' | 'confirmed' | 'disputed' | 'voided';
  } | null;
  rider: WrapUpRider | null;
}

/** get_trip_wrap_up's answer. */
export interface TripWrapUp {
  tripId: string;
  tripStatus: TripStatus;
  arrivedAt: string | null;
  bookings: WrapUpBooking[];
}

const wrapUpBooking = z.object({
  booking_id: z.uuid(),
  status: z.enum(BOOKING_STATUSES),
  arrival: z.object({ at: instant, source: z.enum(ARRIVAL_SOURCES) }).nullable(),
  late: z
    .object({
      minutes: z.int().min(0),
      mark: z.boolean(),
      // B38c part 2b-1; a voided mark is not sent (the read leaves it out), so only these three.
      mark_status: z.enum(['pending', 'disputed', 'confirmed']).nullish(),
      contest_until: instant.nullable(),
    })
    .nullable(),
  no_show: z
    .object({
      by: z.enum(['driver', 'passenger']),
      at: instant,
      contest_until: instant.nullable(),
      status: z.enum(['pending', 'confirmed', 'disputed', 'voided']),
    })
    .nullable(),
  rider: z
    .object({
      id: z.uuid(),
      first_name: z.string().min(1),
      last_name: z.string().min(1),
      verified: z.boolean(),
    })
    .optional(),
});

const tripWrapUp = z
  .object({
    trip_id: z.uuid(),
    trip_status: z.enum(TRIP_STATUSES),
    arrived_at: instant.nullable(),
    bookings: z.array(wrapUpBooking).max(8),
  })
  // A seat is listed once.
  .refine((w) => new Set(w.bookings.map((b) => b.booking_id)).size === w.bookings.length);

export function parseTripWrapUp(answer: unknown): TripWrapUp | null {
  const parsed = tripWrapUp.safeParse(answer);
  if (!parsed.success) return null;
  const w = parsed.data;
  return {
    tripId: w.trip_id,
    tripStatus: w.trip_status,
    arrivedAt: w.arrived_at,
    bookings: w.bookings.map((b) => ({
      bookingId: b.booking_id,
      status: b.status,
      arrival: b.arrival === null ? null : { at: b.arrival.at, source: b.arrival.source },
      late:
        b.late === null
          ? null
          : {
              minutes: b.late.minutes,
              mark: b.late.mark,
              markStatus: b.late.mark_status ?? null,
              contestUntil: b.late.contest_until,
            },
      noShow:
        b.no_show === null
          ? null
          : {
              by: b.no_show.by,
              at: b.no_show.at,
              contestUntil: b.no_show.contest_until,
              status: b.no_show.status,
            },
      rider:
        b.rider === undefined
          ? null
          : {
              id: b.rider.id,
              firstName: b.rider.first_name,
              lastName: b.rider.last_name,
              verified: b.rider.verified,
            },
    })),
  };
}
