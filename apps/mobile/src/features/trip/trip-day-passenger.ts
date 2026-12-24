// The booked passenger's trip day as M36 reads it (05 M36 "Shows", "Passenger actions", §4.3 Pickup range and Ride
// status; 03 §4.7): the pickup range and the promise, the ride status line, the three buttons (I'm on board, Driver
// didn't come, I've arrived), the pinned action and whether the quick replies show. Pure: the clock is the caller's
// `now`. The instants a button opens at are the server's (`driverReportOpensAt`) or the trip's own (the departure),
// never a rule re-computed here, so the server stays the one to refuse a tap that is too early (`too_early`).
const MINUTE = 60_000;
/** Trip day opens at T−60: the ride status line and the quick replies start there (05 M36 Opens). */
const OPENS_BEFORE_MIN = 60;

/** The part of get_trip's passenger page this view reads. */
export interface PassengerDayTrip {
  status:
    'scheduled' | 'boarding' | 'in_progress' | 'arrived' | 'completed' | 'cancelled' | 'lapsed';
  direction: 'to_campus' | 'from_campus';
  departureAt: string;
  latestArrivalAt: string | null;
  /** The driver's own Start trip tap (S0-58, T-START-1): the clock can start a trip the driver has not tapped. */
  driverStartedAt: string | null;
  myBooking: {
    id: string;
    status:
      | 'confirmed'
      | 'boarded'
      | 'completed'
      | 'no_show'
      | 'driver_no_show'
      | 'disputed'
      | 'cancelled';
    pickupLabel: string;
    plannedEtaAt: string | null;
    promisedAt: string | null;
    atPickupAt: string | null;
    boardedAt: string | null;
    driverReportOpensAt: string | null;
  };
}

/** A button's state: `waiting` (not open yet), `ready`, `done` (it was tapped or its work is over) or `none`. */
export type PassengerButton = 'waiting' | 'ready' | 'done' | 'none';

/**
 * The instants the pickup range is made from (`pickupRange` in lib/time: the later of the two, ± 2 min, 05 §4.3
 * Pickup range). The card draws the range; planned from the route until the live car replaces it.
 */
export interface PickupTimes {
  etaAt: Date;
  promisedAt?: Date;
}

/**
 * The status line (05 §4.3 Ride status): none before trip day, `pending` from T−60 until the driver's Start trip tap, `live` once the
 * driver has started the trip ("On the way · live"; the live states belong to the live car), `over` once the trip has ended.
 */
export type PassengerStatus = 'none' | 'pending' | 'live' | 'over';

/** What the pinned bar shows: I've arrived once it is open, else Message the driver; Close when the ride is over. */
export type PassengerBar = 'arrived' | 'message' | 'over';

export interface PassengerDay {
  /** Before my pickup on a trip to the campus: what the card's "Pickup" range is made from. */
  pickup: PickupTimes | null;
  /** The driver's fixed promise ("Arrives by" / "by 07:55"): to a campus only. */
  arrivesBy: Date | null;
  /** From a campus: "Leaves CST 17:30". */
  leaves: Date | null;
  status: PassengerStatus;
  boarded: PassengerButton;
  /** « Driver didn't come »: waiting until `driverReportOpensAt`; done once the report is in. */
  driverNoShow: PassengerButton;
  driverNoShowOpensAt: Date | null;
  /** « I've arrived »: from the departure while the trip runs. */
  arrived: PassengerButton;
  bar: PassengerBar;
  /** The chips show from T−60 until the ride is over. */
  quickReplies: boolean;
  /** My pickup code is read (get_pickup_code answers for a confirmed or boarded seat): while the ride is not over. */
  code: boolean;
}

const ENDED = new Set<PassengerDayTrip['status']>(['arrived', 'completed', 'cancelled', 'lapsed']);
const RUNNING = new Set<PassengerDayTrip['status']>(['boarding', 'in_progress']);

const at = (iso: string | null): Date | null => (iso === null ? null : new Date(iso));

export function passengerDay(trip: PassengerDayTrip, now: Date): PassengerDay {
  const seat = trip.myBooking;
  const departure = new Date(trip.departureAt);
  const toCampus = trip.direction === 'to_campus';
  const ended = ENDED.has(trip.status) || seat.status === 'completed';
  const waiting = seat.status === 'confirmed';
  const picked = seat.status === 'boarded' || seat.boardedAt !== null;
  const running = RUNNING.has(trip.status);

  const planned = at(seat.plannedEtaAt);
  const promised = at(seat.promisedAt);
  const etaAt = planned ?? promised;
  const pickup: PickupTimes | null =
    toCampus && waiting && !ended && etaAt !== null
      ? { etaAt, ...(promised === null ? {} : { promisedAt: promised }) }
      : null;

  const opensAt = at(seat.driverReportOpensAt);
  const departed = now.getTime() >= departure.getTime();
  const noShow: PassengerButton =
    seat.status === 'driver_no_show'
      ? 'done'
      : !waiting || ended || opensAt === null || !running
        ? 'none'
        : now.getTime() >= opensAt.getTime()
          ? 'ready'
          : 'waiting';
  const arrived: PassengerButton =
    seat.status === 'completed'
      ? 'done'
      : (waiting || picked) && trip.status === 'in_progress'
        ? departed
          ? 'ready'
          : 'waiting'
        : 'none';

  // `live` is the driver's own Start trip tap (`driverStartedAt`), never the trip's state: the clock moves a trip to
  // in_progress at the departure with no tap, and until the tap there is no live session to show (05 §4.3 Ride status).
  // Only a seat that is still riding watches the car (04 §5.1): a seat marked absent, reported or under review has
  // no live line.
  const riding = seat.status === 'confirmed' || seat.status === 'boarded';
  const status: PassengerStatus = ended
    ? 'over'
    : trip.driverStartedAt !== null && trip.status === 'in_progress'
      ? riding
        ? 'live'
        : 'none'
      : now.getTime() >= departure.getTime() - OPENS_BEFORE_MIN * MINUTE
        ? 'pending'
        : 'none';

  return {
    pickup,
    arrivesBy: toCampus ? at(trip.latestArrivalAt) : null,
    leaves: toCampus ? null : departure,
    status,
    boarded: seat.status === 'boarded' ? 'done' : waiting && running ? 'ready' : 'none',
    driverNoShow: noShow,
    driverNoShowOpensAt: opensAt,
    arrived,
    bar: ended ? 'over' : arrived === 'ready' ? 'arrived' : 'message',
    code: !ended && (waiting || seat.status === 'boarded'),
    quickReplies: !ended && now.getTime() >= departure.getTime() - OPENS_BEFORE_MIN * MINUTE,
  };
}
