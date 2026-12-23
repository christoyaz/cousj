import { describe, expect, it } from 'vitest';
import { parseNavigationStops, parseTripWrapUp } from './trip-day-reads.ts';

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const OTHER = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const MEMBER = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';

// The answers as 20261217050000_b38_trip_day_reads.sql builds them.
describe('parseNavigationStops (get_navigation_stops)', () => {
  const answer = {
    trip_id: TRIP,
    direction: 'to_campus',
    stops: [
      { seq: 1, kind: 'pickup', label: 'Dbayeh, highway exit', lat: 33.94, lng: 35.59 },
      { seq: 2, kind: 'dropoff', label: 'Antelias', lat: 33.91, lng: 35.58 },
      { seq: null, kind: 'campus', label: 'CST Mar Roukoz', lat: 33.87, lng: 35.56 },
    ],
  };

  it('reads the pending stops in the server order, with the campus last and no seq', () => {
    expect(parseNavigationStops(answer)).toEqual({
      tripId: TRIP,
      direction: 'to_campus',
      stops: [
        { seq: 1, kind: 'pickup', label: 'Dbayeh, highway exit', lat: 33.94, lng: 35.59 },
        { seq: 2, kind: 'dropoff', label: 'Antelias', lat: 33.91, lng: 35.58 },
        { seq: null, kind: 'campus', label: 'CST Mar Roukoz', lat: 33.87, lng: 35.56 },
      ],
    });
  });

  it("reads a from-campus trip's destination and an empty list", () => {
    expect(
      parseNavigationStops({
        trip_id: TRIP,
        direction: 'from_campus',
        stops: [{ seq: 3, kind: 'destination', label: 'Jounieh', lat: 33.98, lng: 35.62 }],
      })?.stops[0]?.kind,
    ).toBe('destination');
    expect(
      parseNavigationStops({ trip_id: TRIP, direction: 'from_campus', stops: [] })?.stops,
    ).toEqual([]);
  });

  it('is null for a malformed answer, and keeps nothing of it', () => {
    const stop = answer.stops[0];
    expect(parseNavigationStops(null)).toBeNull();
    expect(parseNavigationStops({ ...answer, direction: 'sideways' })).toBeNull();
    expect(parseNavigationStops({ ...answer, trip_id: 'x' })).toBeNull();
    expect(parseNavigationStops({ ...answer, stops: undefined })).toBeNull();
    expect(parseNavigationStops({ ...answer, stops: [{ ...stop, kind: 'origin' }] })).toBeNull();
    expect(parseNavigationStops({ ...answer, stops: [{ ...stop, lat: 91 }] })).toBeNull();
    expect(parseNavigationStops({ ...answer, stops: [{ ...stop, lng: -181 }] })).toBeNull();
    expect(parseNavigationStops({ ...answer, stops: [{ ...stop, label: '' }] })).toBeNull();
    expect(parseNavigationStops({ ...answer, stops: [{ ...stop, lat: null }] })).toBeNull();
  });
});

describe('parseTripWrapUp (get_trip_wrap_up)', () => {
  const person = { id: MEMBER, first_name: 'Maya', last_name: 'Khoury', verified: true };
  const seat = {
    booking_id: BOOKING,
    status: 'completed',
    arrival: { at: '2026-12-18T05:58:00+00:00', source: 'driver_tap' },
    late: null,
    no_show: null,
    rider: person,
  };
  const answer = {
    trip_id: TRIP,
    trip_status: 'arrived',
    arrived_at: '2026-12-18T05:58:00+00:00',
    bookings: [seat],
  };

  it("reads the driver's wrap-up: each seat with its arrival, no late mark yet and its rider", () => {
    expect(parseTripWrapUp(answer)).toEqual({
      tripId: TRIP,
      tripStatus: 'arrived',
      arrivedAt: '2026-12-18T05:58:00+00:00',
      bookings: [
        {
          bookingId: BOOKING,
          status: 'completed',
          arrival: { at: '2026-12-18T05:58:00+00:00', source: 'driver_tap' },
          late: null,
          noShow: null,
          rider: { id: MEMBER, firstName: 'Maya', lastName: 'Khoury', verified: true },
        },
      ],
    });
  });

  it("reads a passenger's wrap-up: no rider key, an unfinished seat, a no-show mark", () => {
    // A passenger's seat carries no rider key at all (JSON drops an undefined one).
    const own = JSON.parse(JSON.stringify({ ...seat, rider: undefined })) as Record<
      string,
      unknown
    >;
    const parsed = parseTripWrapUp({
      ...answer,
      trip_status: 'in_progress',
      arrived_at: null,
      bookings: [
        {
          ...own,
          status: 'no_show',
          arrival: null,
          no_show: {
            by: 'driver',
            at: '2026-12-18T05:40:00+00:00',
            contest_until: '2026-12-19T05:40:00+00:00',
            status: 'pending',
          },
        },
      ],
    });
    expect(parsed?.arrivedAt).toBeNull();
    expect(parsed?.bookings[0]).toEqual({
      bookingId: BOOKING,
      status: 'no_show',
      arrival: null,
      late: null,
      noShow: {
        by: 'driver',
        at: '2026-12-18T05:40:00+00:00',
        contestUntil: '2026-12-19T05:40:00+00:00',
        status: 'pending',
      },
      rider: null,
    });
  });

  it("reads B38c's late shape when the server fills it", () => {
    const parsed = parseTripWrapUp({
      ...answer,
      bookings: [
        {
          ...seat,
          late: {
            minutes: 12,
            mark: true,
            mark_status: 'pending',
            contest_until: '2026-12-19T06:00:00+00:00',
          },
        },
      ],
    });
    expect(parsed?.bookings[0]?.late).toEqual({
      minutes: 12,
      mark: true,
      markStatus: 'pending',
      contestUntil: '2026-12-19T06:00:00+00:00',
    });
  });

  it("reads the mark's state (B38c part 2b-1), and null when it is absent or there is no mark", () => {
    const read = (late: object) =>
      parseTripWrapUp({ ...answer, bookings: [{ ...seat, late }] })?.bookings[0]?.late?.markStatus;
    const base = { minutes: 3, mark: false, contest_until: null };
    expect(read({ ...base, mark: true, mark_status: 'disputed' })).toBe('disputed');
    expect(read({ ...base, mark: true, mark_status: 'confirmed' })).toBe('confirmed');
    expect(read({ ...base, mark_status: null })).toBeNull();
    expect(read(base)).toBeNull();
  });

  it('is null when the mark state is not one the server has', () => {
    const late = { minutes: 3, mark: true, mark_status: 'voided', contest_until: null };
    expect(parseTripWrapUp({ ...answer, bookings: [{ ...seat, late }] })).toBeNull();
  });

  it('is null for a malformed answer', () => {
    expect(parseTripWrapUp(undefined)).toBeNull();
    expect(parseTripWrapUp({ ...answer, trip_status: 'flying' })).toBeNull();
    expect(parseTripWrapUp({ ...answer, arrived_at: 'soon' })).toBeNull();
    expect(parseTripWrapUp({ ...answer, bookings: [{ ...seat, status: 'gone' }] })).toBeNull();
    expect(parseTripWrapUp({ ...answer, bookings: [{ ...seat, booking_id: 'x' }] })).toBeNull();
    expect(
      parseTripWrapUp({
        ...answer,
        bookings: [{ ...seat, arrival: { at: seat.arrival.at, source: 'admin' } }],
      }),
    ).toBeNull();
    // B38c: the geofence is a source of the arrival since report_arrival takes it.
    expect(
      parseTripWrapUp({
        ...answer,
        bookings: [{ ...seat, arrival: { at: seat.arrival.at, source: 'geofence' } }],
      }),
    ).not.toBeNull();
    expect(
      parseTripWrapUp({
        ...answer,
        bookings: [{ ...seat, no_show: { by: 'staff', at: seat.arrival.at } }],
      }),
    ).toBeNull();
    expect(
      parseTripWrapUp({
        ...answer,
        bookings: [{ ...seat, late: { minutes: -1, mark: false, contest_until: null } }],
      }),
    ).toBeNull();
    // One seat appears once.
    expect(parseTripWrapUp({ ...answer, bookings: [seat, seat] })).toBeNull();
    expect(
      parseTripWrapUp({ ...answer, bookings: [seat, { ...seat, booking_id: OTHER }] }),
    ).not.toBeNull();
  });
});
