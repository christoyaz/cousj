// B38's answer for a booked passenger (02 §7.1; 05 M26, M36; 08 V-4): get_trip's `passenger` page, built by
// 20261217100000_b38_get_trip_day_state.sql. After acceptance the passenger sees every live stop at its exact
// point with its rider's full name and mark, so the route line through them is given whole; the server leaves
// out a rider it hides (DM-7) and the route with that rider's stop. The parsed value keeps only the keys the
// screens use: an unknown key (a role, an e-mail, a faculty) is dropped. `driver_started_at` comes with B38a's
// part of get_trip; until then it reads as null. A malformed answer is null.
import { z } from 'zod';
import { TRIP_DIRECTIONS, seriesWeekdays, type LatLng, type TripDirection } from './search.ts';
import { SEAT_STATUSES, TRIP_STATUSES, type SeatStatus, type TripStatus } from './trip.ts';
import { hasPhotoShape, toHasPhoto } from './has-photo.ts';

export interface PassengerTripPerson {
  /** They have a photo the caller may ask for (B58). */
  hasPhoto?: boolean;
  id: string;
  firstName: string;
  lastName: string;
  verified: boolean;
}

export interface PassengerTripStop {
  seq: number;
  kind: 'origin' | 'pickup' | 'dropoff' | 'destination';
  label: string;
  point: LatLng | null;
  etaAt: string | null;
  promisedAt: string | null;
  status: 'pending' | 'done';
  rider: PassengerTripPerson | null;
}

export interface MyBooking {
  id: string;
  status: SeatStatus;
  pickupLabel: string;
  plannedEtaAt: string | null;
  promisedAt: string | null;
  changed: boolean;
  atPickupAt: string | null;
  boardedAt: string | null;
  driverReportOpensAt: string | null;
}

/** get_trip's answer for a member with a seat on the trip (05 M26, the booked view). */
export interface PassengerTrip {
  relation: 'passenger';
  id: string;
  status: TripStatus;
  isFull: boolean;
  direction: TripDirection;
  campus: { id: string; code: string; shortName: string };
  departureAt: string;
  latestArrivalAt: string | null;
  seatsLeft: number;
  editSeq: number;
  routeVersion: number;
  notes: string | null;
  /** The weekdays of this trip's own repeating series, for the person card; null for a one-off trip. */
  seriesWeekdays: readonly number[] | null;
  boardingAt: string | null;
  startedAt: string | null;
  arrivedAt: string | null;
  driverStartedAt: string | null;
  route: string | null;
  driver: PassengerTripPerson | null;
  stops: PassengerTripStop[];
  coRiders: PassengerTripPerson[];
  myBooking: MyBooking;
}

const instant = z.iso.datetime({ offset: true });
const text = z.string().min(1);
const count = z.int().min(0);
const latLng = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

const person = z.object({
  id: z.uuid(),
  first_name: text,
  last_name: text,
  verified: z.boolean(),
  ...hasPhotoShape,
});
const toPerson = (p: z.infer<typeof person>): PassengerTripPerson => ({
  id: p.id,
  firstName: p.first_name,
  lastName: p.last_name,
  verified: p.verified,
  ...toHasPhoto(p),
});

const stop = z.object({
  seq: count,
  kind: z.enum(['origin', 'pickup', 'dropoff', 'destination']),
  label: z.string(),
  point: latLng.nullable(),
  eta_at: instant.nullable(),
  promised_at: instant.nullable(),
  status: z.enum(['pending', 'done']),
  rider: person.nullable(),
});

const passengerTrip = z
  .object({
    relation: z.literal('passenger'),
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
    // The trip day's marks; optional so a server that has not got them yet still reads.
    boarding_at: instant.nullable().optional(),
    started_at: instant.nullable().optional(),
    arrived_at: instant.nullable().optional(),
    driver_started_at: instant.nullable().optional(),
    route: text.nullable(),
    driver: person.nullable(),
    stops: z.array(stop),
    co_riders: z.array(person),
    my_booking: z.object({
      id: z.uuid(),
      status: z.enum(SEAT_STATUSES),
      pickup_label: z.string(),
      planned_eta_at: instant.nullable(),
      promised_at: instant.nullable(),
      changed: z.boolean(),
      at_pickup_at: instant.nullable().optional(),
      boarded_at: instant.nullable().optional(),
      driver_report_opens_at: instant.nullable().optional(),
    }),
  })
  .refine((t) => (t.direction === 'to_campus') === (t.latest_arrival_at !== null));

export function parsePassengerTrip(answer: unknown): PassengerTrip | null {
  const parsed = passengerTrip.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  const b = d.my_booking;
  return {
    relation: 'passenger',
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
    boardingAt: d.boarding_at ?? null,
    startedAt: d.started_at ?? null,
    arrivedAt: d.arrived_at ?? null,
    driverStartedAt: d.driver_started_at ?? null,
    route: d.route,
    driver: d.driver === null ? null : toPerson(d.driver),
    stops: d.stops.map((s) => ({
      seq: s.seq,
      kind: s.kind,
      label: s.label,
      point: s.point === null ? null : { lat: s.point.lat, lng: s.point.lng },
      etaAt: s.eta_at,
      promisedAt: s.promised_at,
      status: s.status,
      rider: s.rider === null ? null : toPerson(s.rider),
    })),
    coRiders: d.co_riders.map(toPerson),
    myBooking: {
      id: b.id,
      status: b.status,
      pickupLabel: b.pickup_label,
      plannedEtaAt: b.planned_eta_at,
      promisedAt: b.promised_at,
      changed: b.changed,
      atPickupAt: b.at_pickup_at ?? null,
      boardedAt: b.boarded_at ?? null,
      driverReportOpensAt: b.driver_report_opens_at ?? null,
    },
  };
}
