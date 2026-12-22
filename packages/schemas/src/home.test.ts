import { describe, expect, it } from 'vitest';
import { parseHome } from './home.ts';

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const CAMPUS = '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e';
const DRIVER = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const attention = { requests_to_answer: 2, invites: 0, trip_changes: 1 };
const campus = { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' };

/** A riding row of list_my_trips, as 20261215190000_b36_my_trips.sql builds it, to a campus. */
const riding = {
  side: 'riding',
  trip_id: TRIP,
  booking_id: BOOKING,
  departs_at: '2026-12-16T05:20:00+00:00',
  latest_arrival_at: '2026-12-16T05:55:00+00:00',
  direction: 'to_campus',
  campus,
  status: 'confirmed',
  trip_status: 'scheduled',
  passengers: null,
  seats_left: null,
  seats_total: null,
  pending_requests: null,
  weekly: false,
  changed: true,
  cancel_reason_code: null,
  late_cancel: null,
  driver: { id: DRIVER, first_name: 'Maya', last_name: 'Khoury', verified: true },
  pickup_eta_at: '2026-12-16T05:41:00+00:00',
  promised_pickup_at: '2026-12-16T05:42:00+00:00',
};

/** A driving row, from a campus. */
const driving = {
  ...riding,
  side: 'driving',
  booking_id: null,
  latest_arrival_at: null,
  direction: 'from_campus',
  status: 'scheduled',
  passengers: 2,
  seats_left: 1,
  seats_total: 3,
  pending_requests: 1,
  changed: false,
  driver: null,
  pickup_eta_at: null,
  promised_pickup_at: null,
};

describe('parseHome (get_home, 05 M11)', () => {
  it('reads the first name, a held seat and the counts; unknown keys are dropped', () => {
    expect(
      parseHome({
        first_name: 'Rana',
        next_occurrence: { ...riding, badge: 'student', pickup_point: { lat: 1, lng: 2 } },
        attention: { ...attention, contests_to_answer: 3 },
      }),
    ).toEqual({
      firstName: 'Rana',
      next: {
        side: 'riding',
        tripId: TRIP,
        bookingId: BOOKING,
        departsAt: '2026-12-16T05:20:00+00:00',
        latestArrivalAt: '2026-12-16T05:55:00+00:00',
        direction: 'to_campus',
        campus: { id: CAMPUS, code: 'CST', shortName: 'CST Mar Roukoz' },
        status: 'confirmed',
        tripStatus: 'scheduled',
        passengers: null,
        seatsLeft: null,
        changed: true,
        driver: { id: DRIVER, firstName: 'Maya', lastName: 'Khoury', verified: true },
        pickupEtaAt: '2026-12-16T05:41:00+00:00',
        promisedPickupAt: '2026-12-16T05:42:00+00:00',
        driverStartedAt: null,
      },
      attention: { requestsToAnswer: 2, invites: 0, tripChanges: 1 },
    });
  });

  it('reads a trip the caller drives, and no next occurrence', () => {
    const home = parseHome({ first_name: 'Karim', next_occurrence: driving, attention });
    expect(home?.next).toMatchObject({
      side: 'driving',
      passengers: 2,
      seatsLeft: 1,
      driver: null,
    });
    expect(parseHome({ first_name: 'Karim', next_occurrence: null, attention })?.next).toBeNull();
  });

  it("reads the driver's Start trip tap (driver_started_at, B38a) on a seat and on a trip driven; absent or null is null", () => {
    const at = '2026-12-16T05:19:30+00:00';
    const read = (row: object) =>
      parseHome({ first_name: 'Rana', next_occurrence: row, attention })?.next?.driverStartedAt;
    expect(read({ ...riding, driver_started_at: at })).toBe(at);
    expect(read({ ...driving, driver_started_at: at })).toBe(at);
    expect(read({ ...riding, driver_started_at: null })).toBeNull();
    expect(read(riding)).toBeNull();
  });

  it('refuses a driver_started_at that is not an instant', () => {
    expect(
      parseHome({
        first_name: 'Rana',
        next_occurrence: { ...riding, driver_started_at: 'yesterday' },
        attention,
      }),
    ).toBeNull();
  });

  it('keeps a seat whose driver the server hides (a block or a sanction): driver null', () => {
    expect(
      parseHome({ first_name: 'Rana', next_occurrence: { ...riding, driver: null }, attention })
        ?.next?.driver,
    ).toBeNull();
  });

  it('refuses a malformed answer', () => {
    const bad = [
      null,
      { first_name: 'Rana', next_occurrence: null },
      { first_name: '', next_occurrence: null, attention },
      { first_name: 'Rana', next_occurrence: null, attention: { ...attention, invites: -1 } },
      { first_name: 'Rana', next_occurrence: { ...riding, side: 'passenger' }, attention },
      { first_name: 'Rana', next_occurrence: { ...riding, trip_id: 'x' }, attention },
      // trips_promise_chk: to a campus there is a promise, from it none.
      { first_name: 'Rana', next_occurrence: { ...riding, latest_arrival_at: null }, attention },
      {
        first_name: 'Rana',
        next_occurrence: { ...driving, latest_arrival_at: riding.latest_arrival_at },
        attention,
      },
      // A seat names its booking; a driven trip has none.
      { first_name: 'Rana', next_occurrence: { ...riding, booking_id: null }, attention },
      { first_name: 'Karim', next_occurrence: { ...driving, booking_id: BOOKING }, attention },
    ];
    for (const answer of bad) expect(parseHome(answer)).toBeNull();
  });
});
