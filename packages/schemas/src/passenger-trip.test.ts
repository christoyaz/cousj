import { describe, expect, it } from 'vitest';
import { parsePassengerTrip } from './passenger-trip.ts';

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const CAMPUS = '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e';
const DRIVER = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const RIDER = '5d6e7f8a-9b0c-4d1e-8f2a-3b4c5d6e7f8a';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';

/** get_trip's passenger page as 20261217100000_b38_get_trip_day_state.sql builds it, to a campus. */
const passenger = {
  relation: 'passenger',
  id: TRIP,
  status: 'scheduled',
  is_full: false,
  direction: 'to_campus',
  campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
  departure_at: '2026-12-21T05:20:00+00:00',
  latest_arrival_at: '2026-12-21T06:10:00+00:00',
  seats_left: 2,
  edit_seq: 1,
  route_version: 2,
  notes: 'Grey Kia',
  boarding_at: null,
  started_at: null,
  arrived_at: null,
  route: 'wyzmEssnyE_@?',
  driver: { id: DRIVER, first_name: 'Karim', last_name: 'Haddad', verified: true },
  stops: [
    {
      seq: 1,
      kind: 'pickup',
      label: 'Zouk Mosbeh roundabout',
      point: { lat: 33.9532, lng: 35.6106 },
      eta_at: '2026-12-21T05:40:00+00:00',
      promised_at: '2026-12-21T05:45:00+00:00',
      status: 'pending',
      rider: { id: RIDER, first_name: 'Maya', last_name: 'Khoury', verified: false },
    },
  ],
  co_riders: [{ id: RIDER, first_name: 'Maya', last_name: 'Khoury', verified: false }],
  my_booking: {
    id: BOOKING,
    status: 'confirmed',
    pickup_label: 'Zouk Mosbeh roundabout',
    planned_eta_at: '2026-12-21T05:40:00+00:00',
    promised_at: '2026-12-21T05:45:00+00:00',
    changed: false,
    at_pickup_at: null,
    boarded_at: null,
    driver_report_opens_at: '2026-12-21T06:00:00+00:00',
  },
};

describe('parsePassengerTrip', () => {
  it("reads the weekdays of the trip's own series, null when none or not sent (B29), refuses a bad day", () => {
    expect(parsePassengerTrip({ ...passenger, series_weekdays: [2, 4] })?.seriesWeekdays).toEqual([
      2, 4,
    ]);
    expect(parsePassengerTrip({ ...passenger, series_weekdays: null })?.seriesWeekdays).toBeNull();
    expect(parsePassengerTrip(passenger)?.seriesWeekdays).toBeNull();
    expect(parsePassengerTrip({ ...passenger, series_weekdays: [8] })).toBeNull();
  });

  it('reads the booked passenger page: the route, the stops with their riders, the co-riders and the seat (08 V-4)', () => {
    expect(parsePassengerTrip(passenger)).toEqual({
      relation: 'passenger',
      id: TRIP,
      status: 'scheduled',
      isFull: false,
      direction: 'to_campus',
      campus: { id: CAMPUS, code: 'CST', shortName: 'CST Mar Roukoz' },
      departureAt: '2026-12-21T05:20:00+00:00',
      latestArrivalAt: '2026-12-21T06:10:00+00:00',
      seatsLeft: 2,
      editSeq: 1,
      routeVersion: 2,
      notes: 'Grey Kia',
      seriesWeekdays: null,
      boardingAt: null,
      startedAt: null,
      arrivedAt: null,
      driverStartedAt: null,
      route: 'wyzmEssnyE_@?',
      driver: { id: DRIVER, firstName: 'Karim', lastName: 'Haddad', verified: true },
      stops: [
        {
          seq: 1,
          kind: 'pickup',
          label: 'Zouk Mosbeh roundabout',
          point: { lat: 33.9532, lng: 35.6106 },
          etaAt: '2026-12-21T05:40:00+00:00',
          promisedAt: '2026-12-21T05:45:00+00:00',
          status: 'pending',
          rider: { id: RIDER, firstName: 'Maya', lastName: 'Khoury', verified: false },
        },
      ],
      coRiders: [{ id: RIDER, firstName: 'Maya', lastName: 'Khoury', verified: false }],
      myBooking: {
        id: BOOKING,
        status: 'confirmed',
        pickupLabel: 'Zouk Mosbeh roundabout',
        plannedEtaAt: '2026-12-21T05:40:00+00:00',
        promisedAt: '2026-12-21T05:45:00+00:00',
        changed: false,
        atPickupAt: null,
        boardedAt: null,
        driverReportOpensAt: '2026-12-21T06:00:00+00:00',
      },
    });
  });

  it('drops a key the screens do not use, such as a role or an e-mail', () => {
    const page = parsePassengerTrip({
      ...passenger,
      role: 'student',
      driver: { ...passenger.driver, email: 'karim@example.test', role: 'staff' },
    });
    expect(JSON.stringify(page)).not.toMatch(/student|staff|example\.test/);
  });

  it('reads a trip from a campus, a hidden driver and the trip-day marks', () => {
    const page = parsePassengerTrip({
      ...passenger,
      direction: 'from_campus',
      latest_arrival_at: null,
      driver: null,
      boarding_at: '2026-12-21T05:25:00+00:00',
      driver_started_at: '2026-12-21T05:26:00+00:00',
      route: null,
      my_booking: {
        ...passenger.my_booking,
        status: 'boarded',
        boarded_at: '2026-12-21T05:41:00+00:00',
      },
    });
    expect(page).toMatchObject({
      direction: 'from_campus',
      latestArrivalAt: null,
      driver: null,
      boardingAt: '2026-12-21T05:25:00+00:00',
      driverStartedAt: '2026-12-21T05:26:00+00:00',
      route: null,
      myBooking: { status: 'boarded', boardedAt: '2026-12-21T05:41:00+00:00' },
    });
  });

  it.each([
    ['null', null],
    ['another relation', { ...passenger, relation: 'requester' }],
    ['no booking', { ...passenger, my_booking: undefined }],
    [
      'a cancelled seat',
      { ...passenger, my_booking: { ...passenger.my_booking, status: 'cancelled' } },
    ],
    ['a promise on a trip from the campus', { ...passenger, direction: 'from_campus' }],
    ['no promise on a trip to the campus', { ...passenger, latest_arrival_at: null }],
  ])('refuses %s', (_name, answer) => {
    expect(parsePassengerTrip(answer)).toBeNull();
  });
});
