// B37 part 4's answers (03 §3.6 SB-4, §4.6; 05 M34): get_series_booking, end_series_booking and the weekly scope of the
// cancel (cancel_booking and get_cancel_terms with scope 'weekly'). The parsed values keep only the keys the screens use;
// a malformed answer is null. A seat is read by its passenger and its series' driver (`as` says which), the other
// member is named in full and carries `verified` as a boolean (never a date), and the upcoming weeks are the seat's own
// booked weeks (at most 8). A weekly cancel's terms are the server's, as an occurrence cancel's.
import { z } from 'zod';
import {
  parseBookingCancelled,
  parseCancelTerms,
  type BookingCancelled,
  type CancelTerms,
} from './my-trips.ts';
import { TRIP_DIRECTIONS, type TripDirection } from './search.ts';

export const SERIES_BOOKING_STATUSES = ['active', 'paused', 'ended'] as const;
export type SeriesBookingStatus = (typeof SERIES_BOOKING_STATUSES)[number];

export interface SeriesBookingMember {
  userId: string;
  firstName: string;
  lastName: string;
  verified: boolean;
}

export interface SeriesBookingWeek {
  tripId: string;
  bookingId: string;
  departsAt: string;
  bookingStatus: 'confirmed' | 'boarded';
}

export interface SeriesBooking {
  id: string;
  status: SeriesBookingStatus;
  /** ISO weekday, 1 = Monday to 7 = Sunday, in Beirut time. */
  weekday: number;
  as: 'passenger' | 'driver';
  pickupLabel: string;
  pickupOffsetS: number;
  endedAt: string | null;
  endedReason: string | null;
  series: {
    id: string;
    direction: TripDirection;
    campus: { id: string; code: string; name: string };
    /** The local time of day the series departs, "HH:MM". */
    localDepartureTime: string;
    tz: string;
    status: SeriesBookingStatus;
    pausedUntil: string | null;
    endsOn: string | null;
  };
  /** The other side: the driver for the passenger, the passenger for the driver; null when they are gone. */
  member: SeriesBookingMember | null;
  upcoming: SeriesBookingWeek[];
}

export interface SeriesBookingEnded {
  seriesBookingId: string;
  endedAt: string;
  endedReason: string;
}

export interface WeeklyCancelTerms extends CancelTerms {
  weekly: { seriesBookingId: string; weekday: number };
}

export interface WeeklyBookingCancelled extends BookingCancelled {
  /** The weekly seat ended with this booking. */
  weekly: true;
}

const instant = z.iso.datetime({ offset: true });
const text = z.string().min(1);
const weekday = z.number().int().min(1).max(7);
const seriesStatus = z.enum(SERIES_BOOKING_STATUSES);

const seriesBooking = z.object({
  id: z.uuid(),
  status: seriesStatus,
  weekday,
  as: z.enum(['passenger', 'driver']),
  pickup_label: text,
  pickup_offset_s: z.number().int(),
  ended_at: instant.nullable(),
  ended_reason: text.nullable(),
  series: z.object({
    id: z.uuid(),
    direction: z.enum(TRIP_DIRECTIONS),
    campus: z.object({ id: z.uuid(), code: text, name: text }),
    local_departure_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    tz: text,
    status: seriesStatus,
    paused_until: z.string().nullable(),
    ends_on: z.string().nullable(),
  }),
  member: z
    .object({ user_id: z.uuid(), first_name: text, last_name: text, verified: z.boolean() })
    .nullable(),
  upcoming: z
    .array(
      z.object({
        trip_id: z.uuid(),
        booking_id: z.uuid(),
        departure_at: instant,
        booking_status: z.enum(['confirmed', 'boarded']),
      }),
    )
    .max(8),
});

export function parseSeriesBooking(answer: unknown): SeriesBooking | null {
  const parsed = seriesBooking.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  // The three facts that go together: an ended seat has its end, and only an ended seat.
  if ((d.status === 'ended') !== (d.ended_at !== null)) return null;
  return {
    id: d.id,
    status: d.status,
    weekday: d.weekday,
    as: d.as,
    pickupLabel: d.pickup_label,
    pickupOffsetS: d.pickup_offset_s,
    endedAt: d.ended_at,
    endedReason: d.ended_reason,
    series: {
      id: d.series.id,
      direction: d.series.direction,
      campus: d.series.campus,
      localDepartureTime: d.series.local_departure_time,
      tz: d.series.tz,
      status: d.series.status,
      pausedUntil: d.series.paused_until,
      endsOn: d.series.ends_on,
    },
    member:
      d.member === null
        ? null
        : {
            userId: d.member.user_id,
            firstName: d.member.first_name,
            lastName: d.member.last_name,
            verified: d.member.verified,
          },
    upcoming: d.upcoming.map((w) => ({
      tripId: w.trip_id,
      bookingId: w.booking_id,
      departsAt: w.departure_at,
      bookingStatus: w.booking_status,
    })),
  };
}

const seriesBookingEnded = z.object({
  series_booking_id: z.uuid(),
  status: z.literal('ended'),
  ended_at: instant,
  ended_reason: text,
});

export function parseSeriesBookingEnded(answer: unknown): SeriesBookingEnded | null {
  const parsed = seriesBookingEnded.safeParse(answer);
  return parsed.success
    ? {
        seriesBookingId: parsed.data.series_booking_id,
        endedAt: parsed.data.ended_at,
        endedReason: parsed.data.ended_reason,
      }
    : null;
}

const weeklyPart = z.object({
  weekly: z.object({ series_booking_id: z.uuid(), weekday }),
});

export function parseWeeklyCancelTerms(answer: unknown): WeeklyCancelTerms | null {
  const terms = parseCancelTerms(answer);
  const weekly = weeklyPart.safeParse(answer);
  return terms !== null && weekly.success
    ? {
        ...terms,
        weekly: {
          seriesBookingId: weekly.data.weekly.series_booking_id,
          weekday: weekly.data.weekly.weekday,
        },
      }
    : null;
}

export function parseWeeklyBookingCancelled(answer: unknown): WeeklyBookingCancelled | null {
  const cancelled = parseBookingCancelled(answer);
  const flag = z.object({ weekly: z.literal(true) }).safeParse(answer);
  return cancelled !== null && flag.success ? { ...cancelled, weekly: true } : null;
}
