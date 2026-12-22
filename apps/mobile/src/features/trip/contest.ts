// M41's rules (05 M41, S0-116; 03 §3.12; B38): who may contest which mark from the wrap-up, and the words of each
// subject's reasons. A passenger contests their own « Absent » mark (`passenger_no_show`); a driver contests the
// passenger's "driver didn't come" report (`driver_no_show`), and, for the trip's one late-arrival mark, the driver
// contests `late_arrival` (B38c part 2b-1; the mark is the trip's, so the offer sits on one seat). The server refuses
// `payment` as `not_available` until X6, so it is not offered here. Pure: no clock of its own, no server.
import type { WrapUpBooking } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import {
  CONTEST_REASON_CODES,
  LATE_CONTEST_REASON_CODES,
  type ContestReasonCode,
  type ContestSubject,
} from '@cousj/schemas';

/** A contest the viewer may open on a seat: the booking, the subject, and when its window closes. */
export interface ContestOffer {
  bookingId: string;
  subject: ContestSubject;
  /** The mark's `contest_until`, an instant. */
  until: string;
}

/**
 * The contest the viewer may open on this seat now, or null. The mark must be the viewer's own (the marked side
 * contests), still pending, and its window (server instant) not over; the server decides again when Send is pressed.
 */
export function contestOffer(
  seat: WrapUpBooking,
  viewer: 'driver' | 'passenger',
  now: Date,
): ContestOffer | null {
  const mark = seat.noShow;
  if (mark === null || mark.status !== 'pending' || mark.contestUntil === null) return null;
  if (new Date(mark.contestUntil).getTime() <= now.getTime()) return null;
  if (viewer === 'passenger' && seat.status === 'no_show' && mark.by === 'passenger') {
    return { bookingId: seat.bookingId, subject: 'passenger_no_show', until: mark.contestUntil };
  }
  if (viewer === 'driver' && seat.status === 'driver_no_show' && mark.by === 'driver') {
    return { bookingId: seat.bookingId, subject: 'driver_no_show', until: mark.contestUntil };
  }
  return null;
}

/**
 * The driver's contest of the trip's late-arrival mark, or null: the first measured seat that carries a mark still
 * `pending` inside its window. The mark belongs to the trip, so one link is offered, on that seat (the server takes
 * any seat of the trip as the booking). Nothing for a passenger, nor once the mark is under review or confirmed.
 */
export function lateContestOffer(
  seats: readonly WrapUpBooking[],
  viewer: 'driver' | 'passenger',
  now: Date,
): ContestOffer | null {
  if (viewer !== 'driver') return null;
  for (const seat of seats) {
    const late = seat.late;
    if (
      late === null ||
      !late.mark ||
      late.markStatus !== 'pending' ||
      late.contestUntil === null
    ) {
      continue;
    }
    if (new Date(late.contestUntil).getTime() <= now.getTime()) continue;
    return { bookingId: seat.bookingId, subject: 'late_arrival', until: late.contestUntil };
  }
  return null;
}

/**
 * M41's reasons (05 M41 Reasons): the same four codes for both no-show subjects, worded for the side that
 * contests; late_arrival has its own four.
 */
export const CONTEST_REASON_KEYS = {
  passenger_no_show: {
    i_was_there: tk('contest.reason.passenger.i_was_there'),
    other_side_absent: tk('contest.reason.passenger.other_side_absent'),
    app_or_gps_error: tk('contest.reason.app_or_gps_error'),
    other: tk('contest.reason.other'),
  },
  driver_no_show: {
    i_was_there: tk('contest.reason.driver.i_was_there'),
    other_side_absent: tk('contest.reason.driver.other_side_absent'),
    app_or_gps_error: tk('contest.reason.app_or_gps_error'),
    other: tk('contest.reason.other'),
  },
  late_arrival: {
    accident_or_emergency: tk('contest.late.reason.accident'),
    road_closure: tk('contest.late.reason.roadClosure'),
    police_check: tk('contest.late.reason.policeCheck'),
    other: tk('contest.reason.other'),
  },
} as const satisfies {
  passenger_no_show: Record<(typeof CONTEST_REASON_CODES)[number], string>;
  driver_no_show: Record<(typeof CONTEST_REASON_CODES)[number], string>;
  late_arrival: Record<(typeof LATE_CONTEST_REASON_CODES)[number], string>;
};

/** The reasons each subject offers, in the order the design draws them. */
export const CONTEST_REASONS: Record<ContestSubject, readonly ContestReasonCode[]> = {
  passenger_no_show: CONTEST_REASON_CODES,
  driver_no_show: CONTEST_REASON_CODES,
  late_arrival: LATE_CONTEST_REASON_CODES,
};

/** The reason's words for a subject; a code the subject does not take reads as "Other" (never offered). */
export function contestReasonKey(subject: ContestSubject, code: ContestReasonCode): string {
  const keys: Record<string, string> = CONTEST_REASON_KEYS[subject];
  return keys[code] ?? CONTEST_REASON_KEYS.late_arrival.other;
}
