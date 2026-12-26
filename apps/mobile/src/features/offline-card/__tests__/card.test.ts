// B96 (05 §9.3; review-log X7-6): which trips get an offline card and what it holds. M70's fields only: no point,
// no route, no id of another member.
import type { DriverTrip, MyTrip, PassengerTrip } from '@cousj/api-client';
import { bookedSoon, driverCard, riderCard } from '../card';

const NOW = new Date('2026-12-21T04:00:00Z');
const base = {
  departsAt: '2026-12-21T05:20:00+00:00',
  latestArrivalAt: '2026-12-21T05:55:00+00:00',
  direction: 'to_campus' as const,
  campus: { id: 'c1', code: 'CXA', shortName: 'CXA North Hill' },
  tripStatus: 'scheduled' as const,
  weekly: false,
};
const riding = (tripId: string, over: Partial<MyTrip> = {}): MyTrip =>
  ({
    ...base,
    tripId,
    side: 'riding',
    bookingId: 'b1',
    status: 'confirmed',
    changed: false,
    driver: { id: 'd1', firstName: 'Maya', lastName: 'Khoury', verified: true },
    pickupEtaAt: null,
    promisedPickupAt: null,
    ...over,
  }) as MyTrip;
const driving = (tripId: string, over: Partial<MyTrip> = {}): MyTrip =>
  ({
    ...base,
    tripId,
    side: 'driving',
    status: 'scheduled',
    passengers: 1,
    seatsLeft: 2,
    seatsTotal: 3,
    pendingRequests: 0,
    ...over,
  }) as MyTrip;

describe('bookedSoon', () => {
  it('takes my live seats and my trips with passengers that leave within 24 hours', () => {
    const rows = [
      riding('seat'),
      riding('boarded', { status: 'boarded' }),
      riding('cancelled', { status: 'cancelled_by_driver' }),
      riding('later', { departsAt: '2026-12-22T04:00:01+00:00' }),
      riding('gone', { departsAt: '2026-12-20T03:59:00+00:00' }),
      riding('arrived', { tripStatus: 'completed' }),
      driving('there', { tripStatus: 'arrived' }),
      driving('mine'),
      driving('empty', { passengers: 0 }),
      driving('off', { status: 'cancelled', tripStatus: 'cancelled' }),
    ];
    expect(bookedSoon(rows, NOW).map((row) => row.tripId)).toEqual(['seat', 'boarded', 'mine']);
  });
});

describe('the card', () => {
  it("a passenger's has the pickup, the promise and the driver's full name, and no point or id", () => {
    const trip = {
      relation: 'passenger',
      id: 't1',
      driver: { id: 'd1', firstName: 'Maya', lastName: 'Khoury', verified: true },
      route: 'abc',
      myBooking: {
        id: 'b1',
        status: 'confirmed',
        pickupLabel: 'Sodeco square',
        plannedEtaAt: '2026-12-21T05:30:00+00:00',
        promisedAt: '2026-12-21T05:35:00+00:00',
      },
    } as unknown as PassengerTrip;
    const card = riderCard(riding('t1'), trip, NOW);
    expect(card).toEqual({
      side: 'riding',
      tripId: 't1',
      direction: 'to_campus',
      campus: 'CXA North Hill',
      departsAt: base.departsAt,
      latestArrivalAt: base.latestArrivalAt,
      savedAt: NOW.toISOString(),
      driverName: 'Maya Khoury',
      pickupLabel: 'Sodeco square',
      pickupAt: '2026-12-21T05:30:00+00:00',
      promisedAt: '2026-12-21T05:35:00+00:00',
    });
    expect(riderCard(riding('t1'), { ...trip, driver: null }, NOW).driverName).toBeNull();
  });

  it("a driver's has each booked passenger's full name, pickup and time, in pickup order", () => {
    const person = (firstName: string) => ({
      id: 'x',
      firstName,
      lastName: 'Saab',
      verified: false,
    });
    const stop = (seq: number, label: string, etaAt: string) => ({
      seq,
      kind: 'pickup',
      label,
      point: { lat: 33.9, lng: 35.5 },
      etaAt,
      promisedAt: null,
      status: 'pending',
    });
    const seat = (pickupSeq: number | null, name: string | null, status = 'confirmed') => ({
      bookingId: `b${String(pickupSeq)}`,
      status,
      pickupSeq,
      rider: name === null ? null : person(name),
    });
    const trip = {
      relation: 'driver',
      id: 't2',
      stops: [stop(1, 'Jal el Dib', 'T1'), stop(2, 'Antelias', 'T2')],
      seats: [
        seat(2, 'Rami'),
        seat(1, 'Karim'),
        seat(1, null),
        seat(2, 'Absent', 'no_show'),
        seat(null, 'Nostop'),
      ],
    } as unknown as DriverTrip;
    const card = driverCard(driving('t2'), trip, NOW);
    expect(card.passengers).toEqual([
      { name: 'Karim Saab', pickupLabel: 'Jal el Dib', pickupAt: 'T1' },
      { name: 'Rami Saab', pickupLabel: 'Antelias', pickupAt: 'T2' },
      { name: 'Nostop Saab', pickupLabel: null, pickupAt: null },
    ]);
    expect(JSON.stringify(card)).not.toMatch(/33\.9|"id"|"x"/);
  });
});
