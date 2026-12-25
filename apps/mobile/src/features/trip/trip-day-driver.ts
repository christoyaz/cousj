// The driver's trip day as M36 reads it (05 M36 as amended by S0-113; 03 §4.7): from get_trip's stops and seats, the
// next stop with its two buttons, the stops after it, the campus and what the bar offers. Pure: the clock is the
// caller's `now`, and the instants the buttons open at are the server's (`hereOpensAt`, `absentOpensAt`), never
// computed here, so the server stays the one to refuse a tap that is too early (`too_early`).
import type { DriverTrip, TripStop } from '@cousj/api-client';

type DriverTripSeat = DriverTrip['seats'][number];

/** A stop of the day as a row. `n` is the pickup's number among the trip's pickups (1 first); null for others. */
export interface DayStop {
  seq: number;
  kind: TripStop['kind'];
  label: string;
  at: Date | null;
  n: number | null;
}

/**
 * A button's state: `waiting` (not open yet), `ready`, `done` (« I'm here » was signalled) or `none` (no seat to
 * act on: a stop to drop off, a seat that is no longer waiting).
 */
export type DayButton = 'waiting' | 'ready' | 'done' | 'none';

export interface NextStop {
  stop: DayStop;
  /** The seat the two buttons act on; null when there is none. */
  bookingId: string | null;
  /** Who that seat is for: the full name and the mark (CLAUDE.md); null with no seat or when the server shows none. */
  rider: { name: string; verified: boolean } | null;
  here: DayButton;
  /**
   * The code field and « Board by code » are offered: with « I'm here », from the same instant, for a seat still
   * waiting (03 BK-5: the server refuses a code before the pickup − 15 min), and for a seat the passenger marked on
   * board while the server's `codeState` for it is still `open` (it then takes the driver's code, and only a seat
   * boarded by code earns the passenger the mark, DL-19).
   */
  code: boolean;
  /** The server closed the code for this seat (five wrong codes, or the driver boarded it without): « Picked up without code ». */
  codeLocked: boolean;
  /**
   * The seat is one the passenger boarded and only the code is left: the driver may leave it (« Not now »), since
   * nothing else is owed there and the next stop must not wait for a code nobody types.
   */
  codeSkippable: boolean;
  absent: DayButton;
  /** When « Absent » opens, for its "Absent · 07:46" label. */
  absentOpensAt: Date | null;
}

/**
 * What the ActionBar offers: Start trip (`start`), the same with no live seat to start for (`start_blocked`), Start
 * trip on a trip the clock already started (`start_running`, with Navigate and Arrived kept), Navigate (`navigate`,
 * with Arrived) or nothing (`over`).
 */
export type DayBar = 'start' | 'start_blocked' | 'start_running' | 'navigate' | 'over';

export interface DriverDay {
  next: NextStop | null;
  /** The stops after the next one, in route order. */
  later: DayStop[];
  /** The trip's campus (its end to a campus, its start from one). */
  campus: DayStop | null;
  bar: DayBar;
  /** Arrived is open: from the departure time. */
  arrived: boolean;
  /** False from a campus with no live seat: the server opens no new session then (03 §3.16, 08 L-5). */
  shareable: boolean;
}

const LIVE: ReadonlySet<DriverTripSeat['status']> = new Set(['confirmed', 'boarded']);
const OPEN: ReadonlySet<DriverTrip['status']> = new Set(['boarding', 'in_progress']);
const BEFORE_START: ReadonlySet<DriverTrip['status']> = new Set(['scheduled', 'boarding']);

function row(stop: TripStop, n: number | null): DayStop {
  return {
    seq: stop.seq,
    kind: stop.kind,
    label: stop.label,
    at: stop.etaAt === null ? null : new Date(stop.etaAt),
    n,
  };
}

/**
 * A seat that still needs the driver at its pickup: waiting (« I'm here » comes first, « Absent » follows from the
 * pickup + 5 min, DL-1, so a reached seat stays until it boards or is marked absent), or the passenger says the
 * driver missed it.
 */
const needsDriver = (seat: DriverTripSeat): boolean =>
  seat.status === 'confirmed' || seat.status === 'driver_no_show';

/**
 * `skipped` are the booked seats the driver left with « Not now »: a seat the passenger boarded, with its code still
 * open, holds its stop in the peek (so the code can be typed) until the code is used, locked or skipped.
 */
export function driverDay(
  trip: DriverTrip,
  now: Date,
  skipped: ReadonlySet<string> = new Set(),
): DriverDay {
  const ordered = [...trip.stops].sort((a, b) => a.seq - b.seq);
  let pickups = 0;
  // From a campus everyone boards at the campus (03: the pickup time is the departure), so the campus stop is the
  // pickup point of every seat; the server stores a seat's stop on its drop-off there, and those stops are only
  // to drop off at.
  const fromCampus = trip.direction === 'from_campus';
  const isPickup = (s: TripStop) => s.kind === 'pickup' || (fromCampus && s.kind === 'origin');
  const people = ordered
    .filter((s) => isPickup(s) || s.kind === 'dropoff')
    .map((s) => ({
      stop: s,
      row: row(s, s.kind === 'pickup' ? (pickups += 1) : null),
    }))
    .filter(({ stop }) => stop.status === 'pending');
  // No call marks a pickup stop done before the arrival, so progress comes from the seats: a stop is left behind
  // once none of its seats needs the driver (on board, absent, cancelled). With no seat data (an older
  // server) the stop's own status is all there is.
  const originSeq = ordered.find((s) => s.kind === 'origin')?.seq;
  const seatsAt = (seq: number) =>
    fromCampus
      ? seq === originSeq
        ? // a seat that reported the driver was released: it leaves with its stop to a campus, here it is only left out
          trip.seats.filter((s) => s.status !== 'driver_no_show')
        : []
      : trip.seats.filter((s) => s.pickupSeq === seq);
  // At a stop shared by two seats, the one not reached yet comes first.
  // A seat the passenger boarded still waits for the driver's code while it is open (and not left with « Not now »).
  const codeOnly = (s: DriverTripSeat) =>
    s.status === 'boarded' && s.codeState === 'open' && !skipped.has(s.bookingId);
  const waiting = (seq: number) =>
    seatsAt(seq).find((s) => s.status === 'confirmed' && s.atPickupAt === null) ??
    seatsAt(seq).find(needsDriver) ??
    seatsAt(seq).find(codeOnly);
  // The campus of a trip from it shows only while a seat still needs the driver there, never as a stop with no one.
  const actionable = people.filter(({ stop }) =>
    stop.kind === 'origin'
      ? waiting(stop.seq) !== undefined
      : stop.kind !== 'pickup' || seatsAt(stop.seq).length === 0 || waiting(stop.seq),
  );
  const first = actionable[0];
  const seat = first === undefined || !isPickup(first.stop) ? undefined : waiting(first.stop.seq);
  const campusStop = ordered.find((s) =>
    trip.direction === 'to_campus' ? s.kind === 'destination' : s.kind === 'origin',
  );
  const open = OPEN.has(trip.status);
  const button = (opensAt: string): DayButton =>
    open && now.getTime() >= new Date(opensAt).getTime() ? 'ready' : 'waiting';
  const here: DayButton =
    seat === undefined || seat.status !== 'confirmed'
      ? 'none'
      : seat.atPickupAt !== null
        ? 'done'
        : button(seat.hereOpensAt);
  const next: NextStop | null =
    first === undefined
      ? null
      : {
          stop: first.row,
          bookingId: seat?.bookingId ?? null,
          rider:
            seat?.rider == null
              ? null
              : {
                  name: `${seat.rider.firstName} ${seat.rider.lastName}`,
                  verified: seat.rider.verified,
                },
          here,
          code:
            open &&
            seat !== undefined &&
            (here === 'ready' || here === 'done' || (seat.status === 'boarded' && codeOnly(seat))),
          codeLocked: seat?.codeState === 'locked',
          codeSkippable: seat !== undefined && seat.status === 'boarded',
          // A boarded seat has no « Absent »: the passenger is in the car (a driver's « Absent » there is a contest).
          absent:
            seat === undefined || seat.status === 'boarded' ? 'none' : button(seat.absentOpensAt),
          absentOpensAt: seat === undefined ? null : new Date(seat.absentOpensAt),
        };
  const live = trip.seats.some((s) => LIVE.has(s.status));
  const bar: DayBar = BEFORE_START.has(trip.status)
    ? live
      ? 'start'
      : 'start_blocked'
    : trip.status === 'in_progress'
      ? trip.driverStartedAt === null
        ? 'start_running'
        : 'navigate'
      : 'over';
  return {
    next,
    later: actionable.filter((p) => p !== first).map((p) => p.row),
    campus: campusStop === undefined ? null : row(campusStop, null),
    bar,
    arrived: trip.status === 'in_progress' && now.getTime() >= new Date(trip.departureAt).getTime(),
    shareable: !fromCampus || live,
  };
}
