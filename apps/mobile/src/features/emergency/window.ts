// When the trip pages offer Emergency (05 M26, M36): from 60 minutes before departure to the wrap-up. 'trip'
// opens M50 with the trip, so it can be shared; 'plain' opens it for the calls only, where get_trip_share_card
// would refuse (the trip has arrived, or the seat is no longer confirmed or boarded).
import type { SeatStatus, TripStatus } from '@cousj/schemas';

const BEFORE_MS = 60 * 60 * 1000;

export function emergencyEntry(
  trip: { status: TripStatus; departureAt: string },
  now: Date,
  seat?: SeatStatus,
): 'hidden' | 'trip' | 'plain' {
  if (trip.status === 'arrived') return 'plain';
  const running = trip.status === 'boarding' || trip.status === 'in_progress';
  const soon =
    trip.status === 'scheduled' && now.getTime() >= Date.parse(trip.departureAt) - BEFORE_MS;
  if (!running && !soon) return 'hidden';
  return seat === undefined || seat === 'confirmed' || seat === 'boarded' ? 'trip' : 'plain';
}
