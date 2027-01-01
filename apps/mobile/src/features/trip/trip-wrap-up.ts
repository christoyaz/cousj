// M40's view model (05 M40, S0-116; B38, B38c): from get_trip_wrap_up's answer, the title (the server's arrival
// instant, in Beirut time) and one line for each seat. Pure: no clock, no server. The minutes late are the server's
// (`bookings.late_by_s`, rounded up); whether a late-arrival mark stands is the server's too, never recomputed here
// (the 5-minute grace is a server setting). The mark is the driver's: a passenger reads the minutes after the
// promise, not the mark, except that it is contested while the driver's contest is open (and never the driver's text). The driver sees every rider by full name and the mark (CLAUDE.md); a passenger reads only
// their own seat, which carries no name.
import type { TripWrapUp, WrapUpBooking } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import type { TripContest } from '@cousj/schemas';
import { formatTime } from '../../lib/time';
import { contestOffer, lateContestOffer, type ContestOffer } from './contest';

export type WrapUpViewer = 'driver' | 'passenger';

/** How a line reads: `ok` (teal check), `late` (red clock), `bad` (a no-show), `neutral` (plain). */
export type LineTone = 'ok' | 'late' | 'bad' | 'neutral';

export interface WrapUpLine {
  key: string;
  params?: { n: number };
  tone: LineTone;
}

export interface WrapUpSeat {
  bookingId: string;
  /** The driver's view only: the full name and the ✓ Verified mark. */
  rider: { name: string; verified: boolean } | null;
  line: WrapUpLine;
  /** The contest (M41) the viewer may open on this seat now; null when none. */
  contest: ContestOffer | null;
  /** The contest the viewer opened that is still under review on this seat, to take back; null when none. */
  withdraw: { disputeId: string } | null;
}

export interface WrapUpView {
  title: {
    key: string;
    params: { campus?: string; time?: string };
    /** The same with the campus's name, for a screen reader, where the shown one has its code. */
    spoken?: { campus?: string; time?: string };
  };
  seats: WrapUpSeat[];
}

export interface WrapUpContext {
  viewer: WrapUpViewer;
  /** The trip's campus, short name. */
  campus: string;
  /** Its code ("CST"), for the title. */
  campusCode?: string;
  direction: 'to_campus' | 'from_campus';
  /** The clock a contest window is checked against; the view is pure, so the caller gives it. */
  now: Date;
  /** Bookings whose contest this phone sent and the server accepted: shown under review whatever the read says. */
  contested?: readonly string[];
  /** The driver's late-arrival contest was sent from this phone and accepted: the mark reads as under review. */
  lateContested?: boolean;
  /**
   * The trip's open and withdrawn contests the viewer can read (getTripContests); not read yet or none: no withdrawal
   * is offered, and a contest link stays (the server refuses a repeat).
   */
  contests?: readonly TripContest[];
}

const TITLE = tk('wrapup.title');
const TITLE_FROM = tk('wrapup.title.from');
const TITLE_NO_TIME = tk('wrapup.title.noTime');
const TITLE_FROM_NO_TIME = tk('wrapup.title.from.noTime');
const TITLE_ABSENT = tk('wrapup.title.absent');
const TITLE_DRIVER_MARK = tk('wrapup.title.driverMark');
const TITLE_UNDER_WAY = tk('wrapup.title.underWay');

const DROPPED = tk('wrapup.seat.dropped');
const ON_TIME = tk('wrapup.seat.onTime');
const LATE_MARK = tk('wrapup.late.mark');
const LATE_DRIVER = tk('wrapup.late.driver');
const LATE_RIDER = tk('wrapup.late.rider');
const LATE_REVIEW = tk('wrapup.late.review');
const LATE_RIDER_REVIEW = tk('wrapup.late.riderReview');
const NO_SHOW = {
  driver: tk('wrapup.seat.noShow.driver'),
  passenger: tk('wrapup.seat.noShow.rider'),
};
const DRIVER_NO_SHOW = {
  driver: tk('wrapup.seat.driverNoShow.driver'),
  passenger: tk('wrapup.seat.driverNoShow.rider'),
};
const REVIEW = tk('wrapup.seat.review');
const BOARDED = tk('wrapup.seat.boarded');
const WAITING = tk('wrapup.seat.waiting');

/**
 * A seat measured up to this many minutes late with no mark standing is on time (05 M40 "≤ 300 s nothing", 03 §3.10:
 * the server's grace is 300 s at the least, and it rounds the minutes up, so 5 is exactly 300 s).
 */
const GRACE_MINUTES = 5;

function lateLine(
  late: NonNullable<WrapUpBooking['late']>,
  viewer: WrapUpViewer,
  contested: boolean,
): WrapUpLine {
  if (!late.mark && late.minutes <= GRACE_MINUTES) return { key: ON_TIME, tone: 'ok' };
  const params = { n: late.minutes };
  if (viewer === 'passenger') {
    // The mark is the driver's, and so is the contest's text: the passenger only learns that it is contested.
    // Once decided, the mark either stands (the plain line) or is voided (the read leaves the mark out).
    if (late.mark && late.markStatus === 'disputed')
      return { key: LATE_RIDER_REVIEW, params, tone: 'late' };
    return { key: LATE_RIDER, params, tone: late.mark ? 'late' : 'neutral' };
  }
  if (late.mark && (contested || late.markStatus === 'disputed')) {
    return { key: LATE_REVIEW, params, tone: 'late' };
  }
  return late.mark
    ? { key: LATE_MARK, params, tone: 'late' }
    : { key: LATE_DRIVER, params, tone: 'neutral' };
}

function seatLine(seat: WrapUpBooking, viewer: WrapUpViewer, lateContested: boolean): WrapUpLine {
  switch (seat.status) {
    case 'completed':
      return seat.late === null
        ? { key: DROPPED, tone: 'ok' }
        : lateLine(seat.late, viewer, lateContested);
    case 'no_show':
      return { key: NO_SHOW[viewer], tone: 'bad' };
    case 'driver_no_show':
      return { key: DRIVER_NO_SHOW[viewer], tone: 'bad' };
    case 'disputed':
      return { key: REVIEW, tone: 'neutral' };
    case 'boarded':
      return { key: BOARDED, tone: 'neutral' };
    default:
      return { key: WAITING, tone: 'neutral' };
  }
}

/** The withdrawal of the viewer's own contest on a seat that reads "under review"; the late-arrival one sits on one seat. */
function withdrawOffer(
  seat: WrapUpBooking,
  review: boolean,
  lateSeat: string | null,
  viewer: WrapUpViewer,
  contests: readonly TripContest[],
): { disputeId: string } | null {
  // A withdrawn contest is closed for good: the seat offers neither its withdrawal nor a new contest.
  const own = (c: TripContest) =>
    c.openedRole === viewer &&
    c.subject !== 'other' &&
    c.status === 'open' &&
    !contests.some((x) => x.disputeId === c.disputeId && x.status === 'withdrawn');
  const found = review
    ? contests.find((c) => own(c) && c.bookingId === seat.bookingId && c.subject !== 'late_arrival')
    : lateSeat === seat.bookingId
      ? contests.find((c) => own(c) && c.bookingId === null && c.subject === 'late_arrival')
      : undefined;
  return found === undefined ? null : { disputeId: found.disputeId };
}

export function wrapUpView(wrapUp: TripWrapUp, context: WrapUpContext): WrapUpView {
  const {
    viewer,
    campus,
    campusCode,
    direction,
    now,
    contested = [],
    lateContested = false,
    contests = [],
  } = context;
  // One contest per mark, ever (the server refuses a second after a withdrawal): no contest link on such a mark.
  const withdrawnIds = new Set(
    contests.filter((c) => c.status === 'withdrawn').map((c) => c.disputeId),
  );
  const withdrawn = new Set(
    contests
      .filter((c) => c.status === 'withdrawn' && c.subject !== 'late_arrival')
      .map((c) => c.bookingId),
  );
  // Another dispute still open on the seat (a system one after a conflicting report) keeps it under review.
  const stillOpen = new Set(
    contests
      .filter((c) => c.status === 'open' && !withdrawnIds.has(c.disputeId))
      .map((c) => c.bookingId),
  );
  const closed = (id: string) => withdrawn.has(id) && !stillOpen.has(id);
  const lateWithdrawn = contests.some(
    (c) => c.status === 'withdrawn' && c.subject === 'late_arrival',
  );
  // A withdrawn contest is over whatever else the phone remembers: "sent from this phone" no longer holds, and a
  // result read before the withdrawal still says "under review", which the server no longer does (the mark is back
  // as it was: the side that marked tells which status).
  // A decision read since (the mark confirmed or voided, 03 §3.12) outranks what this phone remembers sending.
  const decided = (id: string) => {
    const status = wrapUp.bookings.find((seat) => seat.bookingId === id)?.noShow?.status;
    return status === 'confirmed' || status === 'voided';
  };
  const lateDecided = wrapUp.bookings.some((seat) => seat.late?.markStatus === 'confirmed');
  const sentHere = (id: string) => contested.includes(id) && !closed(id) && !decided(id);
  const lateSent = lateContested && !lateWithdrawn && !lateDecided;
  const seats = wrapUp.bookings.map((seat): WrapUpBooking => {
    let out = seat;
    if (out.status === 'disputed' && closed(out.bookingId)) {
      out = { ...out, status: out.noShow?.by === 'driver' ? 'driver_no_show' : 'no_show' };
    }
    if (lateWithdrawn && out.late?.markStatus === 'disputed') {
      out = { ...out, late: { ...out.late, markStatus: 'pending' } };
    }
    return out;
  });
  // The first seat whose late-arrival mark is under review carries the one withdrawal of the driver's late contest.
  const lateSeat =
    viewer === 'driver'
      ? (seats.find((s) => s.late?.mark === true && s.late.markStatus === 'disputed')?.bookingId ??
        null)
      : null;
  const lateOffer = lateSent || lateWithdrawn ? null : lateContestOffer(seats, viewer, now);
  const to = direction === 'to_campus';
  const time = wrapUp.arrivedAt === null ? null : formatTime(new Date(wrapUp.arrivedAt));
  // A trip from a campus ends at a passenger's drop-off, not at the campus: the title does not name it.
  // Mid-trip nothing has arrived. The side that was MARKED reads it: a passenger marked absent (« Marked as absent »),
  // a driver reported by a passenger (« A passenger says you didn't come »); a mark under review that the viewer
  // gave, or any other seat, gets the neutral title, and a passenger dropped off the usual one without a time.
  // An interrupted trip (cancelled) never arrived: its marked seats read as mid-trip ones.
  // The viewer's side of a mark reads the same on an interrupted trip; the neutral « still under way » title and the
  // driver's outcome-only list are for a running trip only: an interrupted one also answers the seats that completed.
  const running = wrapUp.tripStatus === 'in_progress';
  const underWay = running || wrapUp.tripStatus === 'cancelled';
  const outcome = (seat: WrapUpBooking) =>
    seat.status === 'no_show' || seat.status === 'driver_no_show' || seat.status === 'disputed';
  const marked = seats.filter(outcome);
  const title =
    underWay && viewer === 'passenger' && marked.some((seat) => seat.noShow?.by === 'passenger')
      ? { key: TITLE_ABSENT, params: {} }
      : underWay && viewer === 'driver' && marked.some((seat) => seat.noShow?.by === 'driver')
        ? { key: TITLE_DRIVER_MARK, params: {} }
        : running && marked.length > 0
          ? { key: TITLE_UNDER_WAY, params: {} }
          : // interrupted after a seat completed (TR-7): no arrival at the campus to claim
            wrapUp.tripStatus === 'cancelled'
            ? { key: TITLE_FROM_NO_TIME, params: {} }
            : time === null
              ? to
                ? { key: TITLE_NO_TIME, params: { campus } }
                : { key: TITLE_FROM_NO_TIME, params: {} }
              : to
                ? { key: TITLE, params: { campus, time } }
                : { key: TITLE_FROM, params: { time } };
  return {
    title:
      campusCode === undefined || !('campus' in title.params)
        ? title
        : {
            key: title.key,
            params: { ...title.params, campus: campusCode },
            spoken: title.params,
          },
    // the driver's sheet mid-trip lists the seats that have an outcome, not the riders still ahead
    seats: (running && viewer === 'driver' ? seats.filter(outcome) : seats).map((seat) => ({
      bookingId: seat.bookingId,
      rider:
        viewer === 'driver' && seat.rider !== null
          ? {
              name: `${seat.rider.firstName} ${seat.rider.lastName}`,
              verified: seat.rider.verified,
            }
          : null,
      // A contest sent from this phone reads as under review at once, even if the read after it is slow or fails.
      line: sentHere(seat.bookingId)
        ? { key: REVIEW, tone: 'neutral' }
        : seatLine(seat, viewer, lateSent),
      contest:
        contested.includes(seat.bookingId) || withdrawn.has(seat.bookingId)
          ? null
          : (contestOffer(seat, viewer, now) ??
            (lateOffer?.bookingId === seat.bookingId ? lateOffer : null)),
      withdraw: withdrawOffer(seat, seat.status === 'disputed', lateSeat, viewer, contests),
    })),
  };
}

/**
 * A passenger's seat the page can tell carries a mark to contest or follow: absent, or under review. On an interrupted
 * trip only « absent »: the interruption also disputes seats (no mark, nothing to read), and the page cannot tell
 * those from a contested mark, so it asks only where the mark is certain (the server answers a marked seat, or one that completed, on an interrupted trip).
 */
export const passengerSeatMarked = (tripStatus: string, seat: string): boolean =>
  seat === 'no_show' || (seat === 'disputed' && tripStatus !== 'cancelled');

/** The same for the driver's seats: « Driver didn't come » waiting, or under review (not on an interrupted trip). */
export const driverSeatMarked = (tripStatus: string, seat: string): boolean =>
  seat === 'driver_no_show' || (seat === 'disputed' && tripStatus !== 'cancelled');
