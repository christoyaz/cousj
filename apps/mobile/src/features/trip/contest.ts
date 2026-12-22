// M41's rules (05 M41, S0-116; 03 §3.12; B38): who may contest which mark from the wrap-up, and the words of each
// subject's reasons. A passenger contests their own « Absent » mark (`passenger_no_show`); a driver contests the
// passenger's "driver didn't come" report (`driver_no_show`). The server refuses `late_arrival` and `payment` as
// `not_available` until B38c part 2b and X6, so they are not offered here. Pure: no clock of its own, no server.
import type { WrapUpBooking } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import type { ContestReasonCode, ContestSubject } from '@cousj/schemas';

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

/** M41's reasons (05 M41 Reasons): the same four codes for both subjects, worded for the side that contests. */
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
} as const satisfies Record<ContestSubject, Record<ContestReasonCode, string>>;
