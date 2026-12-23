// The trip-day map's time chips (07 §5.3, §6.4). The driver's passenger stops carry the rider's short name,
// "Maya K. · 07:44" (S0-34); the booked passenger sees "You · 07:41" and the campus's time, never another
// rider. Pure; the words come from the screen.
import type { DriverTrip, PassengerTrip } from '@cousj/api-client';
import { formatTime } from '../../lib/time';
import type { MapChip } from '../../map/chip-layers';

export interface DayChipWords {
  rider: (name: string, time: string) => string;
  you: (time: string) => string;
  campusBy: (time: string) => string;
}

type Trip = DriverTrip | PassengerTrip;
type Stop = Trip['stops'][number];

/** "Maya K.": only on the map's chips and the stop list, after acceptance. */
export function shortName(first: string, last: string): string {
  const [initial] = Array.from(last);
  return initial === undefined ? first : `${first} ${initial}.`;
}

function chip(stop: Stop | undefined, text: (time: string) => string): MapChip[] {
  if (stop === undefined || stop.point === null || stop.point === undefined) return [];
  if (stop.etaAt === null) return [];
  const { lat, lng } = stop.point;
  return [{ at: { lat, lng }, text: text(formatTime(new Date(stop.etaAt))) }];
}

/** "CST by 07:55", on the way to the campus. */
function campusChip(trip: Trip, words: DayChipWords): MapChip[] {
  if (trip.direction !== 'to_campus' || trip.latestArrivalAt === null) return [];
  const point = trip.stops.find((s) => s.kind === 'destination')?.point;
  if (point === null || point === undefined) return [];
  const text = words.campusBy(formatTime(new Date(trip.latestArrivalAt)));
  return [{ at: { lat: point.lat, lng: point.lng }, text }];
}

export function driverDayChips(trip: DriverTrip, words: DayChipWords): MapChip[] {
  const stops = trip.stops.filter((s) => s.kind === 'pickup' || s.kind === 'dropoff');
  return [
    ...stops.flatMap((stop) => {
      // A seat names its pickup stop; a drop-off stays a time.
      const rider =
        stop.kind === 'pickup'
          ? trip.seats.find((seat) => seat.pickupSeq === stop.seq)?.rider
          : undefined;
      return chip(stop, (time) =>
        rider === undefined || rider === null
          ? time
          : words.rider(shortName(rider.firstName, rider.lastName), time),
      );
    }),
    ...campusChip(trip, words),
  ];
}

export function passengerDayChips(trip: PassengerTrip, words: DayChipWords): MapChip[] {
  const mine = trip.stops.find(
    (s) => (s.kind === 'pickup' || s.kind === 'dropoff') && s.label === trip.myBooking.pickupLabel,
  );
  return [...chip(mine, words.you), ...campusChip(trip, words)];
}
