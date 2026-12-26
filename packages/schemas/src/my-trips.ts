// B36's answers (03 §4.2, §4.6; 02 §7.1; 05 M12, M30, M31, M32): list_my_trips (the Trips tab), get_cancel_terms,
// cancel_booking, cancel_trip, update_trip, get_last_trip_change and acknowledge_trip_change. Built by the B36
// migrations (parts 1 to 3b). The parsed values keep only the keys the screens use; a malformed answer is null.
// The terms are the server's: the app shows them and never computes its own (05 M31 Accept). A change's fields
// are those 05 M32 can show; a field this version does not know is left out, never shown raw.
import { z } from 'zod';
import { TRIP_DIRECTIONS, type TripDirection } from './search.ts';
import { TRIP_STATUSES, type TripStatus } from './trip.ts';

export const BOOKING_STATUSES = [
  'confirmed',
  'boarded',
  'completed',
  'no_show',
  'driver_no_show',
  'disputed',
  'cancelled_by_passenger',
  'cancelled_by_driver',
  'cancelled_by_system',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/**
 * The reasons a driver may pick for a cancellation (05 M31's list). The server also takes `holiday`, which only a
 * weekly trip's own skip uses (B29), so the app never offers it.
 */
export const DRIVER_CANCEL_REASONS = [
  'car_problem',
  'illness',
  'emergency',
  'schedule_change',
  'other',
] as const;
export type DriverCancelReason = (typeof DRIVER_CANCEL_REASONS)[number];

/**
 * The reasons a passenger is shown for a driver's cancellation (05 M12). "other" says nothing, and is also how a
 * block or a sanction reads (02 §7.1), so it is left out, as is any code this version does not know.
 */
export const SHOWN_CANCEL_REASONS = [
  'car_problem',
  'illness',
  'emergency',
  'schedule_change',
  'holiday',
] as const;
export type ShownCancelReason = (typeof SHOWN_CANCEL_REASONS)[number];

interface MyTripBase {
  tripId: string;
  departsAt: string;
  /** The promise: set to a campus, null from it. */
  latestArrivalAt: string | null;
  direction: TripDirection;
  campus: { id: string; code: string; shortName: string };
  tripStatus: TripStatus;
  /** The row belongs to a weekly trip or seat (false until B29 and B37). */
  weekly: boolean;
}

/** One row of list_my_trips: a trip the caller drives, or their seat on a trip. */
export type MyTrip =
  | (MyTripBase & {
      side: 'driving';
      status: TripStatus;
      passengers: number;
      seatsLeft: number;
      seatsTotal: number;
      pendingRequests: number;
    })
  | (MyTripBase & {
      side: 'riding';
      bookingId: string;
      status: BookingStatus;
      /** The driver changed the trip since the passenger last kept their seat (05 M32). */
      changed: boolean;
      /** Null when the server hides the driver (a block or a sanction). */
      driver: { id: string; firstName: string; lastName: string; verified: boolean } | null;
      pickupEtaAt: string | null;
      promisedPickupAt: string | null;
      /** Why the driver cancelled this seat; absent when there is nothing to say. */
      cancelReason?: ShownCancelReason;
    });

/** get_cancel_terms (03 §4.6): what the cancel will apply, computed by the server. */
export interface CancelTerms {
  free: boolean;
  reason: 'window' | 'trip_edited' | 'late';
  countsAsLate: boolean;
  /** X6's fee, null while the wallet is off. */
  feeMinor: number | null;
  /** A late driver cancellation needs a reason code. */
  reasonRequired: boolean;
  /** The driver's live seats the cancel touches; null for the passenger. */
  passengersAffected: number | null;
}

export interface BookingCancelled {
  bookingId: string;
  late: boolean;
}

export interface TripCancelled {
  tripIds: string[];
  late: boolean;
  refundedBookings: number;
}

export interface TripUpdated {
  tripIds: string[];
  editSeq: number;
  notified: number;
}

/** One changed field (05 M32): the old and new value; a moved pin has only its distance, as `new`. */
export type TripChangeField =
  | { name: 'departure_at' | 'latest_arrival_at'; old: string | null; new: string | null }
  | { name: 'seats_total'; old: number; new: number }
  | { name: 'notes' | 'home_label' | 'vehicle_id'; old: string | null; new: string | null }
  | { name: 'home_pin_moved_m'; old: null; new: number }
  | { name: 'price_mode'; old: string; new: string }
  | { name: 'price_cap_minor'; old: number | null; new: number | null };

export interface TripChange {
  changeId: number;
  editSeq: number;
  createdAt: string;
  /** The passenger has kept their seat since this change. */
  acknowledged: boolean;
  fields: TripChangeField[];
  /** The passenger's own pickup time now; null for the driver. */
  newPickupEtaAt: string | null;
}

export interface TripChangeAcknowledged {
  bookingId: string;
  editSeqSeen: number;
}

const instant = z.iso.datetime({ offset: true });
const count = z.number().int().min(0);
const text = z.string().min(1);
const campus = z.object({ id: z.uuid(), code: text, short_name: text });

const myTripBase = {
  trip_id: z.uuid(),
  departs_at: instant,
  latest_arrival_at: instant.nullable(),
  direction: z.enum(TRIP_DIRECTIONS),
  campus,
  trip_status: z.enum(TRIP_STATUSES),
  weekly: z.boolean(),
};

const drivingRow = z.object({
  ...myTripBase,
  side: z.literal('driving'),
  booking_id: z.null(),
  status: z.enum(TRIP_STATUSES),
  passengers: count,
  seats_left: count,
  seats_total: z.number().int().min(1).max(4),
  pending_requests: count,
});

const ridingRow = z.object({
  ...myTripBase,
  side: z.literal('riding'),
  booking_id: z.uuid(),
  status: z.enum(BOOKING_STATUSES),
  changed: z.boolean(),
  driver: z
    .object({ id: z.uuid(), first_name: text, last_name: text, verified: z.boolean() })
    .nullable(),
  pickup_eta_at: instant.nullable(),
  promised_pickup_at: instant.nullable(),
  cancel_reason_code: z.string().nullish(),
});

const myTrips = z.array(
  z
    .discriminatedUnion('side', [drivingRow, ridingRow])
    // trips_promise_chk: a promise to a campus, none from it.
    .refine((r) => (r.direction === 'to_campus') === (r.latest_arrival_at !== null))
    .refine((r) => r.side === 'riding' || r.seats_left + r.passengers <= r.seats_total),
);

/** The Trips tab's rows, in the server's order (soonest first). */
export function parseMyTrips(answer: unknown): MyTrip[] | null {
  const parsed = myTrips.safeParse(answer);
  if (!parsed.success) return null;
  return parsed.data.map((r): MyTrip => {
    const base = {
      tripId: r.trip_id,
      departsAt: r.departs_at,
      latestArrivalAt: r.latest_arrival_at,
      direction: r.direction,
      campus: { id: r.campus.id, code: r.campus.code, shortName: r.campus.short_name },
      tripStatus: r.trip_status,
      weekly: r.weekly,
    };
    if (r.side === 'driving') {
      return {
        ...base,
        side: 'driving',
        status: r.status,
        passengers: r.passengers,
        seatsLeft: r.seats_left,
        seatsTotal: r.seats_total,
        pendingRequests: r.pending_requests,
      };
    }
    const reason = SHOWN_CANCEL_REASONS.find((code) => code === r.cancel_reason_code);
    return {
      ...base,
      side: 'riding',
      bookingId: r.booking_id,
      status: r.status,
      changed: r.changed,
      driver:
        r.driver === null
          ? null
          : {
              id: r.driver.id,
              firstName: r.driver.first_name,
              lastName: r.driver.last_name,
              verified: r.driver.verified,
            },
      pickupEtaAt: r.pickup_eta_at,
      promisedPickupAt: r.promised_pickup_at,
      ...(r.status === 'cancelled_by_driver' && reason !== undefined
        ? { cancelReason: reason }
        : {}),
    };
  });
}

const terms = z
  .object({
    free: z.boolean(),
    reason: z.enum(['window', 'trip_edited', 'late']),
    counts_as_late: z.boolean(),
    fee_minor: count.nullable(),
    reason_required: z.boolean(),
    passengers_affected: count.nullable(),
  })
  // The three flags are one fact (03 §4.6): late is neither free nor counted otherwise.
  .refine((t) => t.free === (t.reason !== 'late') && t.counts_as_late === (t.reason === 'late'))
  .refine((t) => !t.reason_required || t.reason === 'late');

export function parseCancelTerms(answer: unknown): CancelTerms | null {
  const parsed = terms.safeParse(answer);
  if (!parsed.success) return null;
  const t = parsed.data;
  return {
    free: t.free,
    reason: t.reason,
    countsAsLate: t.counts_as_late,
    feeMinor: t.fee_minor,
    reasonRequired: t.reason_required,
    passengersAffected: t.passengers_affected,
  };
}

const bookingCancelled = z.object({
  booking_id: z.uuid(),
  status: z.literal('cancelled_by_passenger'),
  late: z.boolean(),
});

export function parseBookingCancelled(answer: unknown): BookingCancelled | null {
  const parsed = bookingCancelled.safeParse(answer);
  return parsed.success ? { bookingId: parsed.data.booking_id, late: parsed.data.late } : null;
}

const passengerRemoved = z.object({
  booking_id: z.uuid(),
  status: z.literal('cancelled_by_driver'),
  late: z.boolean(),
});

/** remove_passenger's answer (03 §4.2): the booking the driver removed, and whether it counted as late. */
export function parsePassengerRemoved(answer: unknown): BookingCancelled | null {
  const parsed = passengerRemoved.safeParse(answer);
  return parsed.success ? { bookingId: parsed.data.booking_id, late: parsed.data.late } : null;
}

const tripCancelled = z.object({
  cancelled_trip_ids: z.array(z.uuid()).min(1),
  late: z.boolean(),
  refunded_bookings: count,
});

export function parseTripCancelled(answer: unknown): TripCancelled | null {
  const parsed = tripCancelled.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  return { tripIds: d.cancelled_trip_ids, late: d.late, refundedBookings: d.refunded_bookings };
}

const tripUpdated = z.object({
  trip_ids: z.array(z.uuid()).min(1),
  edit_seq: z.number().int().min(1),
  notified: count,
});

export function parseTripUpdated(answer: unknown): TripUpdated | null {
  const parsed = tripUpdated.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  return { tripIds: d.trip_ids, editSeq: d.edit_seq, notified: d.notified };
}

const changeField = z.union([
  z.object({
    name: z.enum(['departure_at', 'latest_arrival_at']),
    old: instant.nullable(),
    new: instant.nullable(),
  }),
  z.object({
    name: z.literal('seats_total'),
    old: z.number().int().min(1).max(4),
    new: z.number().int().min(1).max(4),
  }),
  z.object({
    name: z.enum(['notes', 'home_label', 'vehicle_id']),
    old: z.string().nullable(),
    new: z.string().nullable(),
  }),
  z.object({ name: z.literal('home_pin_moved_m'), old: z.null(), new: count }),
  z.object({ name: z.literal('price_mode'), old: text, new: text }),
  z.object({ name: z.literal('price_cap_minor'), old: count.nullable(), new: count.nullable() }),
]);
const KNOWN_FIELDS = new Set([
  'departure_at',
  'latest_arrival_at',
  'seats_total',
  'notes',
  'home_label',
  'home_pin_moved_m',
  'vehicle_id',
  'price_mode',
  'price_cap_minor',
]);

const change = z.object({
  change_id: z.number().int().min(1),
  edit_seq: z.number().int().min(2),
  created_at: instant,
  acknowledged: z.boolean(),
  // Empty when every field ended where it began (the server merges the changes since the seat was kept).
  fields: z.array(z.object({ name: text }).loose()),
  new_pickup_eta_at: instant.nullable(),
});

/** The trip's last change, or null when it has none; `undefined` marks a malformed answer. */
export function parseTripChange(answer: unknown): TripChange | null | undefined {
  if (answer === null) return null;
  const parsed = change.safeParse(answer);
  if (!parsed.success) return undefined;
  const fields: TripChangeField[] = [];
  for (const raw of parsed.data.fields) {
    // A field a later version adds is left out; a known one that breaks its shape fails the whole answer. A change
    // of only such fields keeps an empty list: the trip still changed, and the sheet says so without details.
    if (!KNOWN_FIELDS.has(raw.name)) continue;
    const field = changeField.safeParse(raw);
    if (!field.success) return undefined;
    fields.push(field.data);
  }
  const d = parsed.data;
  return {
    changeId: d.change_id,
    editSeq: d.edit_seq,
    createdAt: d.created_at,
    acknowledged: d.acknowledged,
    fields,
    newPickupEtaAt: d.new_pickup_eta_at,
  };
}

const acknowledged = z.object({ booking_id: z.uuid(), edit_seq_seen: count });

export function parseTripChangeAcknowledged(answer: unknown): TripChangeAcknowledged | null {
  const parsed = acknowledged.safeParse(answer);
  return parsed.success
    ? { bookingId: parsed.data.booking_id, editSeqSeen: parsed.data.edit_seq_seen }
    : null;
}

/** The weekly series a driver's trip belongs to (B29), as its owner reads it from the tables. */
export interface TripSeries {
  id: string;
  /** ISO weekdays, 1 = Monday. */
  weekdays: number[];
  status: 'active' | 'paused' | 'ended';
  /** The series' version, which update_trip_series takes. */
  editSeq: number;
  /** What the weekly trip makes: Beirut "HH:MM" clock times (no promise from a campus), the seats, the note. */
  departureTime: string;
  latestArrivalTime: string | null;
  seatsTotal: number;
  notes: string | null;
  /** X1: the car the weeks to come are made with. */
  vehicleId: string | null;
}

/** A Postgres `time`, read to the minute. */
const clockTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:\d\d)?$/)
  .transform((time) => time.slice(0, 5));

const tripSeries = z.object({
  series: z
    .object({
      id: z.uuid(),
      weekdays: z.array(z.number().int().min(1).max(7)).min(1),
      status: z.enum(['active', 'paused', 'ended']),
      edit_seq: z.number().int().positive(),
      local_departure_time: clockTime,
      local_latest_arrival_time: clockTime.nullable(),
      seats_total: z.number().int().min(1).max(4),
      notes: z.string().nullable(),
      vehicle_id: z.uuid().nullable().default(null),
    })
    .nullable(),
});

/** The read's rows: one, whose `series` is null for a one-off trip. No row or another shape is null. */
export function parseTripSeries(answer: unknown): { series: TripSeries | null } | null {
  const parsed = z.tuple([tripSeries]).safeParse(answer);
  if (!parsed.success) return null;
  const { series } = parsed.data[0];
  if (series === null) return { series: null };
  return {
    series: {
      id: series.id,
      weekdays: series.weekdays,
      status: series.status,
      editSeq: series.edit_seq,
      departureTime: series.local_departure_time,
      latestArrivalTime: series.local_latest_arrival_time,
      seatsTotal: series.seats_total,
      notes: series.notes,
      vehicleId: series.vehicle_id,
    },
  };
}

const seriesUpdated = z.object({ series_id: z.uuid(), edit_seq: z.number().int().positive() });

/** update_trip_series' answer; the dates already made (made_trip_ids) are not read here. */
export function parseSeriesUpdated(answer: unknown): { seriesId: string; editSeq: number } | null {
  const parsed = seriesUpdated.safeParse(answer);
  return parsed.success ? { seriesId: parsed.data.series_id, editSeq: parsed.data.edit_seq } : null;
}

const seriesEnded = z.object({
  series_id: z.uuid(),
  status: z.literal('ended'),
  cancelled_trip_ids: z.array(z.uuid()),
  late: z.boolean(),
  refunded_bookings: count,
});

export function parseSeriesEnded(answer: unknown): (TripCancelled & { seriesId: string }) | null {
  const parsed = seriesEnded.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  return {
    seriesId: d.series_id,
    tripIds: d.cancelled_trip_ids,
    late: d.late,
    refundedBookings: d.refunded_bookings,
  };
}

/** The standing weekly seat a booking belongs to (B37), as the weekly cancel terms name it. */
export interface WeeklySeat {
  seriesBookingId: string;
  /** ISO weekday, 1 = Monday. */
  weekday: number;
}

const weeklyTerms = z.object({
  weekly: z.object({ series_booking_id: z.uuid(), weekday: z.number().int().min(1).max(7) }),
});

/** get_cancel_terms with the scope `weekly`: only its `weekly` part; the terms themselves are the booking's. */
export function parseWeeklySeat(answer: unknown): { seat: WeeklySeat } | null {
  const parsed = weeklyTerms.safeParse(answer);
  if (!parsed.success) return null;
  const { weekly } = parsed.data;
  return { seat: { seriesBookingId: weekly.series_booking_id, weekday: weekly.weekday } };
}

const tripCar = z.tuple([z.object({ vehicle_id: z.uuid().nullable() })]);

/** X1: the car id on one of the caller's trips, from the one row read; no row or another shape is null. */
export function parseTripCarId(answer: unknown): { vehicleId: string | null } | null {
  const parsed = tripCar.safeParse(answer);
  return parsed.success ? { vehicleId: parsed.data[0].vehicle_id } : null;
}
