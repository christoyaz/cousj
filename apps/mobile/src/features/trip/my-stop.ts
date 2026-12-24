// Which of a trip's stops is the booked passenger's own (B38, B38b). get_trip names the stops and the seat's pickup
// label, not the stop's number.
import type { PassengerTrip } from '@cousj/api-client';

type Stop = PassengerTrip['stops'][number];

export function myStop(trip: Pick<PassengerTrip, 'stops' | 'myBooking'>): {
  mine: Stop | undefined;
  /** The route position, only of a stop surely mine: a live time of any other is never taken. */
  mySeq: number | undefined;
} {
  const named = trip.stops.filter(
    (s) => (s.kind === 'pickup' || s.kind === 'dropoff') && s.label === trip.myBooking.pickupLabel,
  );
  // two stops can share a name (the nearest place): my promised time then tells mine apart
  const promisedMine = named.filter((s) => s.promisedAt === trip.myBooking.promisedAt);
  const mine = named.length > 1 ? (promisedMine[0] ?? named[0]) : named[0];
  const mySeq = named.length === 1 || promisedMine.length === 1 ? mine?.seq : undefined;
  return { mine, mySeq };
}
