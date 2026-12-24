// M12's rows from list_my_trips (05 M12; 07 §5.7; B36 part 4b): each row takes its state from 07 §5.7's table, a
// trip still running stays in Upcoming even once its departure has passed, Past shows the latest first, and a
// seat whose driver the server hides is left out (as across a block).
import type { MyTrip } from '@cousj/api-client';
import { splitMyTrips, toTripsItem } from '../trip-items';

const CAMPUS = {
  id: '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e',
  code: 'CST',
  shortName: 'CST Mar Roukoz',
};

function drive(over: Partial<Extract<MyTrip, { side: 'driving' }>> = {}): MyTrip {
  return {
    side: 'driving',
    tripId: 'a0000000-0000-4000-8000-000000000001',
    departsAt: '2026-12-16T05:20:00+00:00',
    latestArrivalAt: '2026-12-16T05:55:00+00:00',
    direction: 'to_campus',
    campus: CAMPUS,
    tripStatus: 'scheduled',
    weekly: false,
    status: 'scheduled',
    passengers: 1,
    seatsLeft: 2,
    seatsTotal: 3,
    pendingRequests: 0,
    ...over,
  };
}

function ride(over: Partial<Extract<MyTrip, { side: 'riding' }>> = {}): MyTrip {
  return {
    side: 'riding',
    tripId: 'b0000000-0000-4000-8000-000000000002',
    bookingId: 'c0000000-0000-4000-8000-000000000003',
    departsAt: '2026-12-16T05:20:00+00:00',
    latestArrivalAt: '2026-12-16T05:55:00+00:00',
    direction: 'to_campus',
    campus: CAMPUS,
    tripStatus: 'scheduled',
    weekly: false,
    status: 'confirmed',
    changed: false,
    driver: {
      id: 'd0000000-0000-4000-8000-000000000004',
      firstName: 'Karim',
      lastName: 'Haddad',
      verified: true,
    },
    pickupEtaAt: '2026-12-16T05:31:00+00:00',
    promisedPickupAt: '2026-12-16T05:33:00+00:00',
    ...over,
  };
}

describe('toTripsItem', () => {
  it('reads a driven trip with its counts', () => {
    expect(toTripsItem(drive())).toEqual({
      id: 'a0000000-0000-4000-8000-000000000001',
      departsAt: new Date('2026-12-16T05:20:00+00:00'),
      campus: { shortName: 'CST Mar Roukoz' },
      status: 'open',
      weekly: false,
      side: 'driving',
      direction: 'to_campus',
      passengers: 1,
      seatsLeft: 2,
    });
  });

  it('reads a seat with the driver full name and the pickup times', () => {
    expect(toTripsItem(ride())).toEqual({
      id: 'b0000000-0000-4000-8000-000000000002',
      departsAt: new Date('2026-12-16T05:20:00+00:00'),
      campus: { shortName: 'CST Mar Roukoz' },
      status: 'confirmed',
      weekly: false,
      side: 'riding',
      direction: 'to_campus',
      driver: { name: 'Karim Haddad', verified: true },
      pickupEtaAt: new Date('2026-12-16T05:31:00+00:00'),
      promisedPickupAt: new Date('2026-12-16T05:33:00+00:00'),
    });
  });

  it('gives each state its 07 §5.7 row', () => {
    const driving = (tripStatus: MyTrip['tripStatus']) =>
      toTripsItem(drive({ tripStatus, status: tripStatus }))?.status;
    expect(driving('boarding')).toBe('boarding');
    expect(driving('in_progress')).toBe('on_the_way');
    expect(driving('arrived')).toBe('arrived');
    expect(driving('completed')).toBe('completed');
    expect(driving('cancelled')).toBe('cancelled');
    expect(driving('lapsed')).toBe('lapsed');
    const riding = (status: Extract<MyTrip, { side: 'riding' }>['status'], changed = false) =>
      toTripsItem(ride({ status, changed }))?.status;
    expect(riding('confirmed', true)).toBe('changed');
    expect(riding('boarded')).toBe('on_board');
    expect(riding('completed')).toBe('completed');
    expect(riding('no_show')).toBe('absent');
    expect(riding('driver_no_show')).toBe('driver_absent');
    expect(riding('disputed')).toBe('under_review');
    expect(riding('cancelled_by_passenger')).toBe('you_cancelled');
    expect(riding('cancelled_by_driver')).toBe('cancelled_by_driver');
    expect(riding('cancelled_by_system')).toBe('cancelled');
  });

  it('reads a seat from a campus without pickup times, and leaves out a hidden driver', () => {
    const from = toTripsItem(
      ride({ direction: 'from_campus', latestArrivalAt: null, pickupEtaAt: null }),
    );
    expect(from).toMatchObject({ side: 'riding', direction: 'from_campus' });
    expect(from).not.toHaveProperty('pickupEtaAt');
    expect(toTripsItem(ride({ driver: null }))).toBeNull();
    // A cancelled seat has no pickup stop left: its row shows the departure.
    const cancelled = toTripsItem(
      ride({ status: 'cancelled_by_driver', pickupEtaAt: null, promisedPickupAt: null }),
    );
    expect(cancelled).toMatchObject({ side: 'riding', direction: 'to_campus' });
    expect(cancelled).not.toHaveProperty('pickupEtaAt');
  });
});

describe('splitMyTrips', () => {
  it('keeps a running trip in Upcoming and puts the latest past trip first', () => {
    const running = drive({
      tripId: 'a0000000-0000-4000-8000-00000000000a',
      tripStatus: 'in_progress',
      status: 'in_progress',
    });
    const older = drive({
      tripId: 'a0000000-0000-4000-8000-00000000000b',
      departsAt: '2026-12-10T05:20:00+00:00',
      tripStatus: 'completed',
      status: 'completed',
    });
    const newer = ride({
      tripId: 'a0000000-0000-4000-8000-00000000000c',
      departsAt: '2026-12-12T05:20:00+00:00',
      status: 'completed',
      tripStatus: 'completed',
    });
    const soon = drive({
      tripId: 'a0000000-0000-4000-8000-00000000000d',
      departsAt: '2026-12-17T05:20:00+00:00',
    });
    const { upcoming, past } = splitMyTrips([soon], [older, newer, running]);
    expect(upcoming.map((i) => i.id)).toEqual([running.tripId, soon.tripId]);
    expect(past.map((i) => i.id)).toEqual([newer.tripId, older.tripId]);
  });
});

describe('toTripsItem: why the driver cancelled (05 M12)', () => {
  it('carries the reason on a seat the driver cancelled', () => {
    expect(
      toTripsItem(ride({ status: 'cancelled_by_driver', cancelReason: 'car_problem' })),
    ).toMatchObject({ status: 'cancelled_by_driver', cancelReason: 'car_problem' });
  });
});
