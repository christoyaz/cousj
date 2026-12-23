// B38's incident answers (03 §4.7, §3.12; 05 M41, M50), as 20261216007000_b38_no_shows.sql and
// 20261216008000_b38_arrival.sql build them: interrupt_trip, open_contest and withdraw_contest. A malformed answer is
// null and keeps nothing the server sent.
import { z } from 'zod';
import { BOOKING_STATUSES, type BookingStatus } from './my-trips.ts';
import { TRIP_STATUSES, type TripStatus } from './trip.ts';

/** Why a driver ends a running trip (03 §4.7 interrupt_trip; 05 M50): the server takes these four. */
export const INTERRUPT_REASONS = ['breakdown', 'accident', 'emergency', 'other'] as const;
export type InterruptReason = (typeof INTERRUPT_REASONS)[number];

/**
 * The contest subjects the server takes (03 §3.12): a passenger contests a `passenger_no_show`, a driver a
 * `driver_no_show` or, since B38c part 2b-1, the trip's `late_arrival` mark. `payment` (X6) is refused as
 * `not_available` until its step lands, so the app does not offer it yet.
 */
export const CONTEST_SUBJECTS = ['passenger_no_show', 'driver_no_show', 'late_arrival'] as const;
export type ContestSubject = (typeof CONTEST_SUBJECTS)[number];

/** M41's reasons for the two no-show subjects (03 §3.12; the server refuses any other code). */
export const CONTEST_REASON_CODES = [
  'i_was_there',
  'other_side_absent',
  'app_or_gps_error',
  'other',
] as const;

/** M41's reasons for the late-arrival subject (05 M41; the server refuses the no-show codes for it). */
export const LATE_CONTEST_REASON_CODES = [
  'accident_or_emergency',
  'road_closure',
  'police_check',
  'other',
] as const;
export type ContestReasonCode =
  (typeof CONTEST_REASON_CODES)[number] | (typeof LATE_CONTEST_REASON_CODES)[number];

const seatIds = z.array(z.uuid()).max(8);
const bookingStatus = z.enum(BOOKING_STATUSES);

const tripInterrupted = z.object({
  trip_id: z.uuid(),
  status: z.enum(TRIP_STATUSES),
  cancelled_booking_ids: seatIds,
  disputed_booking_ids: seatIds,
});

/** interrupt_trip's answer: the trip, its status, the seats cancelled (reason `other`) and sent to staff. */
export interface TripInterrupted {
  tripId: string;
  status: TripStatus;
  cancelledBookingIds: string[];
  disputedBookingIds: string[];
}

export function parseTripInterrupted(answer: unknown): TripInterrupted | null {
  const parsed = tripInterrupted.safeParse(answer);
  if (!parsed.success) return null;
  const t = parsed.data;
  return {
    tripId: t.trip_id,
    status: t.status,
    cancelledBookingIds: t.cancelled_booking_ids,
    disputedBookingIds: t.disputed_booking_ids,
  };
}

const contestOpened = z.object({
  dispute_id: z.uuid(),
  booking_id: z.uuid(),
  status: z.literal('disputed'),
});

/** open_contest's answer: the dispute it opened and the booking it froze. */
export interface ContestOpened {
  disputeId: string;
  bookingId: string;
  status: 'disputed';
}

export function parseContestOpened(answer: unknown): ContestOpened | null {
  const parsed = contestOpened.safeParse(answer);
  if (!parsed.success) return null;
  return {
    disputeId: parsed.data.dispute_id,
    bookingId: parsed.data.booking_id,
    status: parsed.data.status,
  };
}

const contestWithdrawn = z.object({
  dispute_id: z.uuid(),
  status: z.literal('withdrawn'),
  booking_status: bookingStatus.nullable(),
});

/** withdraw_contest's answer: the booking's state after it went back (null when it was no longer disputed). */
export interface ContestWithdrawn {
  disputeId: string;
  status: 'withdrawn';
  bookingStatus: BookingStatus | null;
}

export function parseContestWithdrawn(answer: unknown): ContestWithdrawn | null {
  const parsed = contestWithdrawn.safeParse(answer);
  if (!parsed.success) return null;
  return {
    disputeId: parsed.data.dispute_id,
    status: parsed.data.status,
    bookingStatus: parsed.data.booking_status,
  };
}

/** A contest (open or withdrawn) the member may read (the disputes table, 02 §6.8.2), as the wrap-up needs it. */
export interface TripContest {
  disputeId: string;
  /** The seat of a no-show contest; null for the trip's late-arrival contest. */
  bookingId: string | null;
  /** 'other' is a dispute that is not a member's contest (a system one): it only tells the seat is still under review. */
  subject: ContestSubject | 'other';
  /** Which side opened it: only that member may withdraw it. 'system' is a dispute the server opened. */
  openedRole: 'driver' | 'passenger' | 'system';
  /** 'withdrawn' ends the right to contest that mark: the server allows one contest per mark, ever. */
  status: 'open' | 'withdrawn';
}

const disputeRow = z.object({
  id: z.uuid(),
  trip_id: z.uuid(),
  booking_id: z.uuid().nullable(),
  subject: z.string(),
  opened_role: z.string(),
  status: z.string(),
});

/**
 * The rows of `select id,trip_id,booking_id,subject,opened_role,status from disputes where trip_id = … and status in ('open','withdrawn')`.
 * A row that is not a member's contest (a system dispute, another subject) is kept only while it is open, as subject
 * 'other': the seat is still under review for it, whatever happened to a contest of the member's. A decided row is left
 * out; a malformed row, or one of another trip, makes the whole answer a fault (null), never a shorter list.
 */
export function parseTripContests(rows: unknown, tripId: string): TripContest[] | null {
  if (!Array.isArray(rows)) return null;
  const found: TripContest[] = [];
  for (const item of rows) {
    const parsed = disputeRow.safeParse(item);
    if (!parsed.success || parsed.data.trip_id.toLowerCase() !== tripId.toLowerCase()) return null;
    const { id, booking_id: bookingId, subject, opened_role: openedRole, status } = parsed.data;
    if (status !== 'open' && status !== 'withdrawn') continue;
    if (isContestSubject(subject) && (openedRole === 'driver' || openedRole === 'passenger')) {
      found.push({ disputeId: id, bookingId, subject, openedRole, status });
    } else if (status === 'open') {
      found.push({ disputeId: id, bookingId, subject: 'other', openedRole: 'system', status });
    }
  }
  return found;
}

function isContestSubject(value: string): value is ContestSubject {
  return (CONTEST_SUBJECTS as readonly string[]).includes(value);
}
