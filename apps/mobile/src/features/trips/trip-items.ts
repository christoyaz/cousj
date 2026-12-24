// M12's rows from list_my_trips (05 M12; 07 §5.7; B36 part 4b). Each row's state is its 07 §5.7 row: a driven
// trip by the trip's state, a seat by the booking's ("Changed · review" while the driver's last change is not yet
// kept, 05 M12). The driver's full name shows on a seat (S0-34); a seat whose driver the server hides (a sanction;
// a block is already left out by the server) is left out, as PassengerTrip shows no page for it. A seat to a
// campus carries its pickup times while its stop is live; a cancelled one shows its departure instead.
import type { MyTrip } from '@cousj/api-client';
import type { TripsItem, TripsStatus } from './screens/TripsList';

type Driving = Extract<MyTrip, { side: 'driving' }>;
type Riding = Extract<MyTrip, { side: 'riding' }>;

const DRIVING: Record<Driving['status'], TripsStatus> = {
  scheduled: 'open',
  boarding: 'boarding',
  in_progress: 'on_the_way',
  arrived: 'arrived',
  completed: 'completed',
  cancelled: 'cancelled',
  lapsed: 'lapsed',
};

const RIDING: Record<Riding['status'], TripsStatus> = {
  confirmed: 'confirmed',
  boarded: 'on_board',
  completed: 'completed',
  no_show: 'absent',
  driver_no_show: 'driver_absent',
  disputed: 'under_review',
  cancelled_by_passenger: 'you_cancelled',
  cancelled_by_driver: 'cancelled_by_driver',
  cancelled_by_system: 'cancelled',
};

/** The trip still runs for this member: it stays in Upcoming after its departure. */
function isLive(row: MyTrip): boolean {
  return row.side === 'driving'
    ? row.status === 'scheduled' || row.status === 'boarding' || row.status === 'in_progress'
    : (row.status === 'confirmed' || row.status === 'boarded') &&
        (row.tripStatus === 'scheduled' ||
          row.tripStatus === 'boarding' ||
          row.tripStatus === 'in_progress');
}

export function toTripsItem(row: MyTrip): TripsItem | null {
  const base = {
    id: row.tripId,
    departsAt: new Date(row.departsAt),
    campus: { shortName: row.campus.shortName },
    weekly: row.weekly,
  };
  if (row.side === 'driving') {
    return {
      ...base,
      status: DRIVING[row.status],
      side: 'driving',
      direction: row.direction,
      passengers: row.passengers,
      seatsLeft: row.seatsLeft,
    };
  }
  if (row.driver === null) return null;
  const status: TripsStatus =
    row.status === 'confirmed' && row.changed ? 'changed' : RIDING[row.status];
  const why = row.cancelReason === undefined ? {} : { cancelReason: row.cancelReason };
  const driver = {
    name: `${row.driver.firstName} ${row.driver.lastName}`,
    verified: row.driver.verified,
  };
  if (row.direction === 'to_campus' && row.pickupEtaAt !== null) {
    return {
      ...base,
      status,
      side: 'riding',
      driver,
      ...why,
      direction: 'to_campus',
      pickupEtaAt: new Date(row.pickupEtaAt),
      ...(row.promisedPickupAt === null
        ? {}
        : { promisedPickupAt: new Date(row.promisedPickupAt) }),
    };
  }
  return { ...base, ...why, status, side: 'riding', driver, direction: row.direction };
}

/** Upcoming (soonest first, with the trips still running from the past range) and Past (latest first). */
export function splitMyTrips(
  upcomingRows: readonly MyTrip[],
  pastRows: readonly MyTrip[],
): { upcoming: TripsItem[]; past: TripsItem[] } {
  const items = (rows: readonly MyTrip[]) =>
    rows.map(toTripsItem).filter((item): item is TripsItem => item !== null);
  const running = pastRows.filter(isLive);
  return {
    upcoming: items([...running, ...upcomingRows]),
    past: items(pastRows.filter((row) => !isLive(row))).reverse(),
  };
}
