// The offline trip card's data (05 §9.3; review-log X7-6; B96): which of the member's trips get one, and M70's
// fields of each. Names and place labels only: no point, no route and no other member's id is kept.
import type { DriverTrip, MyTrip, PassengerTrip } from '@cousj/api-client';
import { z } from 'zod';

/** A card is made for a booked trip leaving within this, and kept this long after it leaves. */
export const CARD_HOURS_MS = 24 * 3600 * 1000;

const text = z.string();
const base = {
  tripId: text,
  direction: z.enum(['to_campus', 'from_campus']),
  campus: text,
  departsAt: text,
  latestArrivalAt: text.nullable(),
  savedAt: text,
};
const riderShape = z.strictObject({
  ...base,
  side: z.literal('riding'),
  driverName: text.nullable(),
  pickupLabel: text,
  pickupAt: text.nullable(),
  promisedAt: text.nullable(),
});
const driverShape = z.strictObject({
  ...base,
  side: z.literal('driving'),
  passengers: z.array(
    z.strictObject({ name: text, pickupLabel: text.nullable(), pickupAt: text.nullable() }),
  ),
});
export const offlineCard = z.discriminatedUnion('side', [riderShape, driverShape]);
export type OfflineCard = z.infer<typeof offlineCard>;
export type RiderCard = z.infer<typeof riderShape>;
export type DriverCard = z.infer<typeof driverShape>;

export const OVER: readonly string[] = ['arrived', 'completed', 'cancelled', 'lapsed'];

/** My live seats and my trips with someone booked, leaving within 24 h (or left less than 24 h ago and not over). */
export function bookedSoon(rows: readonly MyTrip[], now: Date): MyTrip[] {
  return rows.filter((row) => {
    const away = Date.parse(row.departsAt) - now.getTime();
    if (away > CARD_HOURS_MS || away < -CARD_HOURS_MS || OVER.includes(row.tripStatus))
      return false;
    if (row.side === 'riding') return row.status === 'confirmed' || row.status === 'boarded';
    return row.passengers > 0;
  });
}

const fields = (row: MyTrip, now: Date) => ({
  tripId: row.tripId,
  direction: row.direction,
  campus: row.campus.shortName,
  departsAt: row.departsAt,
  latestArrivalAt: row.latestArrivalAt,
  savedAt: now.toISOString(),
});

const fullName = (person: { firstName: string; lastName: string }) =>
  `${person.firstName} ${person.lastName}`;

export function riderCard(row: MyTrip, trip: PassengerTrip, now: Date): RiderCard {
  return {
    ...fields(row, now),
    side: 'riding',
    driverName: driverNameOf(trip),
    pickupLabel: trip.myBooking.pickupLabel,
    pickupAt: trip.myBooking.plannedEtaAt,
    promisedAt: trip.myBooking.promisedAt,
  };
}

/** The booked riders in pick-up order, as the driver's card lists them. */
export function passengersOf(trip: DriverTrip): DriverCard['passengers'] {
  const order = (seq: number | null) => seq ?? Number.MAX_SAFE_INTEGER;
  return trip.seats
    .filter((seat) => seat.status === 'confirmed' || seat.status === 'boarded')
    .sort((a, b) => order(a.pickupSeq) - order(b.pickupSeq))
    .flatMap((seat) => {
      // The server hides some riders (a block, a sanction): no name, no line.
      if (seat.rider === null) return [];
      const stop = trip.stops.find((s) => s.seq === seat.pickupSeq);
      return [
        {
          name: fullName(seat.rider),
          pickupLabel: stop?.label ?? null,
          pickupAt: stop?.etaAt ?? null,
        },
      ];
    });
}

export function driverCard(row: MyTrip, trip: DriverTrip, now: Date): DriverCard {
  return { ...fields(row, now), side: 'driving', passengers: passengersOf(trip) };
}

/** The driver a passenger's page names. */
export const driverNameOf = (trip: PassengerTrip): string | null =>
  trip.driver === null ? null : fullName(trip.driver);
