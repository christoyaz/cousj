// The live pickup time of a booked passenger on the way to the campus (B38b; 05 §4.3 Pickup range: planned from the
// route before Start trip, live after it). Undefined while there is none to show: the planned time then stands. The
// live car is watched only while the screen is in view, the driver has started and the seat may watch (05 §8).
import type { PassengerTrip } from '@cousj/api-client';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useLiveCar } from '../live/useLiveCar';
import { myStop } from './my-stop';
import { passengerDay } from './trip-day-passenger';

export function useLivePickupAt(trip: PassengerTrip | null, now: Date): Date | undefined {
  const [inView, setInView] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setInView(true);
      return () => setInView(false);
    }, []),
  );
  const watching =
    inView &&
    trip !== null &&
    trip.direction === 'to_campus' &&
    passengerDay(trip, now).status === 'live' &&
    // not once on board: the pickup is behind, and the trip day draws no pickup range either
    trip.myBooking.status === 'confirmed';
  const car = useLiveCar(trip?.id ?? '', watching, trip);
  if (!watching) return undefined;
  const { mySeq } = myStop(trip);
  const at = car?.eta?.stops.find((s) => s.seq === mySeq)?.at;
  return at === undefined ? undefined : new Date(at);
}
