// When Home's next ride offers Open trip day (05 M11, S0-86; B38): from 60 minutes before the departure, and
// for as long as the seat or the trip is live. The server enforces the rest (Start trip opens at T−15, 03 §4.7);
// this only decides whether the button is drawn. A cancelled or finished seat or trip, and a departure that cannot
// be read, draw none.
import type { HomeOccurrence } from '@cousj/api-client';

/** T−60, the status line's and the button's start (05 M11). */
export const OPEN_TRIP_DAY_LEAD_MS = 60 * 60_000;

const LIVE_SEAT = new Set<HomeOccurrence['status']>(['confirmed', 'boarded']);
const LIVE_TRIP = new Set<HomeOccurrence['tripStatus']>([
  'scheduled',
  'boarding',
  'in_progress',
  'arrived',
]);

export function opensTripDay(
  next: Pick<HomeOccurrence, 'side' | 'status' | 'tripStatus' | 'departsAt'>,
  now: Date,
): boolean {
  const departs = new Date(next.departsAt).getTime();
  if (Number.isNaN(departs)) return false;
  if (!LIVE_TRIP.has(next.tripStatus)) return false;
  // A driver's own `status` is the trip's; a passenger's is the booking's.
  if (next.side === 'riding' && !LIVE_SEAT.has(next.status)) return false;
  return now.getTime() >= departs - OPEN_TRIP_DAY_LEAD_MS;
}

/**
 * The ride status line on a booked seat's card (05 M11 S0-86, §4.3): none before T−60; from T−60 "Ride hasn't started
 * yet" until the driver's own Start trip tap (`driverStartedAt`, never the trip's state: the clock can start a trip the
 * driver has not tapped), then "On the way · live". The driver's own card has none, and neither has an ended trip.
 */
export type RideStatusLine = 'none' | 'pending' | 'live';

export function rideStatusLine(
  next: Pick<HomeOccurrence, 'side' | 'status' | 'tripStatus' | 'departsAt' | 'driverStartedAt'>,
  now: Date,
): RideStatusLine {
  if (next.side !== 'riding' || next.tripStatus === 'arrived') return 'none';
  if (!opensTripDay(next, now)) return 'none';
  return next.driverStartedAt === null ? 'pending' : 'live';
}
