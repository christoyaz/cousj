// The live pickup time for Home's Next ride (B38b; 05 M11, §8: `live:` for Home's Next ride). get_home does not say
// which stop is mine, so while a booked ride to the campus is under way the trip is read as its own page reads it,
// and its topic is followed: a change of riders numbers the stops again.
import type { Home } from '@cousj/api-client';
import { useLivePickupAt } from '../trip/useLivePickupAt';
import { useTrip } from '../trip/useTrip';
import { useTripTopic } from '../trip/useTripTopic';

export function useNextPickupAt(next: Home['next'], now: Date): Date | undefined {
  const riding =
    next !== null &&
    next.side === 'riding' &&
    next.direction === 'to_campus' &&
    next.driverStartedAt !== null &&
    (next.status === 'confirmed' || next.status === 'boarded');
  const tripId = riding ? next.tripId : '';
  const { query, refetch, stale } = useTrip(tripId, { keepOnFailure: true });
  useTripTopic(tripId, refetch, riding);
  // a kept older page may number the stops as they were: its time could be another rider's
  const page =
    riding && !stale && query.status === 'ready' && query.trip.relation === 'passenger'
      ? query.trip
      : null;
  return useLivePickupAt(page, now);
}
