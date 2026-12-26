// B36's answers (05 M12, M30, M31, M32): each parser keeps the keys the screens use, refuses a malformed answer
// (null, or undefined for a change, whose null means "no change") and never computes terms of its own.
import { describe, expect, it } from 'vitest';
import {
  parseBookingCancelled,
  parsePassengerRemoved,
  parseCancelTerms,
  parseMyTrips,
  parseSeriesEnded,
  parseTripCancelled,
  parseSeriesUpdated,
  parseTripSeries,
  parseTripChange,
  parseTripChangeAcknowledged,
  parseTripUpdated,
} from '../index.ts';

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const CAMPUS = '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e';
const DRIVER = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';

const campus = { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' };
const driving = {
  side: 'driving',
  trip_id: TRIP,
  booking_id: null,
  departs_at: '2026-12-16T05:20:00+00:00',
  latest_arrival_at: '2026-12-16T05:55:00+00:00',
  direction: 'to_campus',
  campus,
  status: 'scheduled',
  trip_status: 'scheduled',
  passengers: 2,
  seats_left: 1,
  seats_total: 3,
  pending_requests: 1,
  weekly: false,
  changed: false,
  cancel_reason_code: null,
  late_cancel: null,
  driver: null,
  pickup_eta_at: null,
  promised_pickup_at: null,
};
const riding = {
  ...driving,
  side: 'riding',
  booking_id: BOOKING,
  status: 'confirmed',
  passengers: null,
  seats_left: null,
  seats_total: null,
  pending_requests: null,
  changed: true,
  driver: { id: DRIVER, first_name: 'Karim', last_name: 'Haddad', verified: true, faculty: 'x' },
  pickup_eta_at: '2026-12-16T05:31:00+00:00',
  promised_pickup_at: '2026-12-16T05:33:00+00:00',
};

describe('parseMyTrips', () => {
  it('reads a driving and a riding row, and drops the keys the screens do not use', () => {
    const rows = parseMyTrips([driving, riding]);
    expect(rows).toEqual([
      {
        side: 'driving',
        tripId: TRIP,
        departsAt: driving.departs_at,
        latestArrivalAt: driving.latest_arrival_at,
        direction: 'to_campus',
        campus: { id: CAMPUS, code: 'CST', shortName: 'CST Mar Roukoz' },
        tripStatus: 'scheduled',
        weekly: false,
        status: 'scheduled',
        passengers: 2,
        seatsLeft: 1,
        seatsTotal: 3,
        pendingRequests: 1,
      },
      {
        side: 'riding',
        tripId: TRIP,
        bookingId: BOOKING,
        departsAt: driving.departs_at,
        latestArrivalAt: driving.latest_arrival_at,
        direction: 'to_campus',
        campus: { id: CAMPUS, code: 'CST', shortName: 'CST Mar Roukoz' },
        tripStatus: 'scheduled',
        weekly: false,
        status: 'confirmed',
        changed: true,
        driver: { id: DRIVER, firstName: 'Karim', lastName: 'Haddad', verified: true },
        pickupEtaAt: riding.pickup_eta_at,
        promisedPickupAt: riding.promised_pickup_at,
      },
    ]);
  });

  it('reads an empty list and a hidden driver', () => {
    expect(parseMyTrips([])).toEqual([]);
    expect(parseMyTrips([{ ...riding, driver: null }])?.[0]).toMatchObject({ driver: null });
  });

  it('refuses a malformed answer', () => {
    expect(parseMyTrips(null)).toBeNull();
    expect(parseMyTrips({})).toBeNull();
    expect(parseMyTrips([{ ...driving, side: 'other' }])).toBeNull();
    expect(parseMyTrips([{ ...riding, booking_id: null }])).toBeNull();
    expect(parseMyTrips([{ ...riding, status: 'gone' }])).toBeNull();
    // trips_promise_chk: a promise to the campus, none from it.
    expect(parseMyTrips([{ ...driving, direction: 'from_campus' }])).toBeNull();
    expect(parseMyTrips([{ ...driving, latest_arrival_at: null }])).toBeNull();
    // More seats than the car has.
    expect(parseMyTrips([{ ...driving, seats_left: 2 }])).toBeNull();
    expect(parseMyTrips([{ ...driving, departs_at: '2026-12-16 05:20' }])).toBeNull();
  });
});

const terms = {
  free: false,
  reason: 'late',
  counts_as_late: true,
  fee_pct: null,
  fee_minor: null,
  reason_required: true,
  passengers_affected: 2,
};

describe('parseCancelTerms', () => {
  it('reads the server terms as they are', () => {
    expect(parseCancelTerms(terms)).toEqual({
      free: false,
      reason: 'late',
      countsAsLate: true,
      feeMinor: null,
      reasonRequired: true,
      passengersAffected: 2,
    });
    const passenger = {
      ...terms,
      free: true,
      reason: 'trip_edited',
      counts_as_late: false,
      reason_required: false,
      passengers_affected: null,
    };
    expect(parseCancelTerms(passenger)).toMatchObject({ free: true, reason: 'trip_edited' });
  });

  it('refuses terms whose flags disagree', () => {
    expect(parseCancelTerms({ ...terms, free: true })).toBeNull();
    expect(parseCancelTerms({ ...terms, counts_as_late: false })).toBeNull();
    expect(
      parseCancelTerms({ ...terms, reason: 'window', free: true, counts_as_late: false }),
    ).toBeNull();
    expect(parseCancelTerms({ ...terms, reason: 'soon' })).toBeNull();
    expect(parseCancelTerms(null)).toBeNull();
  });
});

describe('the cancel and edit answers', () => {
  it('reads cancel_booking', () => {
    const answer = {
      booking_id: BOOKING,
      status: 'cancelled_by_passenger',
      late: true,
      fee_minor: null,
      refund_minor: null,
    };
    expect(parseBookingCancelled(answer)).toEqual({ bookingId: BOOKING, late: true });
    expect(parseBookingCancelled({ ...answer, status: 'confirmed' })).toBeNull();
  });

  it('reads remove_passenger, and only a removal by the driver', () => {
    const answer = { booking_id: BOOKING, status: 'cancelled_by_driver', late: false };
    expect(parsePassengerRemoved(answer)).toEqual({ bookingId: BOOKING, late: false });
    expect(parsePassengerRemoved({ ...answer, status: 'cancelled_by_passenger' })).toBeNull();
    expect(parsePassengerRemoved({ ...answer, late: 'no' })).toBeNull();
    expect(parsePassengerRemoved({ ...answer, booking_id: 'not-a-uuid' })).toBeNull();
    expect(parsePassengerRemoved({ ...answer, booking_id: null })).toBeNull();
    expect(parsePassengerRemoved({ ...answer, late: null })).toBeNull();
    expect(
      parsePassengerRemoved({ booking_id: BOOKING, status: 'cancelled_by_driver' }),
    ).toBeNull();
    expect(parsePassengerRemoved(null)).toBeNull();
    // Keys the client does not read are dropped, not passed on.
    expect(parsePassengerRemoved({ ...answer, fee_minor: 500 })).toEqual({
      bookingId: BOOKING,
      late: false,
    });
  });

  it('reads cancel_trip', () => {
    const answer = { cancelled_trip_ids: [TRIP], late: false, refunded_bookings: 2 };
    expect(parseTripCancelled(answer)).toEqual({
      tripIds: [TRIP],
      late: false,
      refundedBookings: 2,
    });
    expect(parseTripCancelled({ ...answer, cancelled_trip_ids: [] })).toBeNull();
  });

  it('reads update_trip', () => {
    const answer = { trip_ids: [TRIP], edit_seq: 3, notified: 2 };
    expect(parseTripUpdated(answer)).toEqual({ tripIds: [TRIP], editSeq: 3, notified: 2 });
    expect(parseTripUpdated({ ...answer, edit_seq: 0 })).toBeNull();
  });

  it('reads acknowledge_trip_change', () => {
    expect(parseTripChangeAcknowledged({ booking_id: BOOKING, edit_seq_seen: 3 })).toEqual({
      bookingId: BOOKING,
      editSeqSeen: 3,
    });
    expect(parseTripChangeAcknowledged({ booking_id: 'x', edit_seq_seen: 3 })).toBeNull();
  });
});

const change = {
  change_id: 7,
  edit_seq: 3,
  created_at: '2026-12-15T18:00:00+00:00',
  acknowledged: false,
  fields: [
    { name: 'departure_at', old: '2026-12-16T05:20:00+00:00', new: '2026-12-16T05:30:00+00:00' },
    { name: 'home_pin_moved_m', old: null, new: 420 },
    { name: 'seats_total', old: 3, new: 2 },
  ],
  new_pickup_eta_at: '2026-12-16T05:41:00+00:00',
};

describe('parseTripChange', () => {
  it('reads the last change with its fields', () => {
    expect(parseTripChange(change)).toEqual({
      changeId: 7,
      editSeq: 3,
      createdAt: change.created_at,
      acknowledged: false,
      fields: change.fields,
      newPickupEtaAt: change.new_pickup_eta_at,
    });
  });

  it('reads no change as null, and leaves out a field it does not know', () => {
    expect(parseTripChange(null)).toBeNull();
    const later = {
      ...change,
      fields: [...change.fields, { name: 'instant_booking', old: false, new: true }],
    };
    expect(parseTripChange(later)?.fields).toHaveLength(3);
  });

  it('keeps a change of the car alone, so it is not read as changed back', () => {
    const car = [{ name: 'vehicle_id', old: 'c5700000-0000-4000-8000-000000000001', new: null }];
    expect(parseTripChange({ ...change, fields: car })?.fields).toEqual(car);
  });

  it('keeps a change of the cost share choice alone, so it is not read as changed back', () => {
    const choice = [
      { name: 'price_cap_minor', old: null, new: 300 },
      { name: 'price_mode', old: 'auto', new: 'lowered' },
    ];
    expect(parseTripChange({ ...change, fields: choice })?.fields).toEqual(choice);
  });

  it('reads a change whose merged fields all came back to their old value as an empty list', () => {
    expect(parseTripChange({ ...change, fields: [] })?.fields).toEqual([]);
  });

  it('refuses a malformed change', () => {
    expect(parseTripChange({})).toBeUndefined();
    const bad = { ...change, fields: [{ name: 'seats_total', old: 3, new: 'two' }] };
    expect(parseTripChange(bad)).toBeUndefined();
    const raw = { ...change, fields: [{ name: 'departure_at', old: null, new: 'tomorrow' }] };
    expect(parseTripChange(raw)).toBeUndefined();
  });
});

describe('the weekly series (B29)', () => {
  const series = {
    id: TRIP,
    weekdays: [1],
    status: 'active',
    edit_seq: 3,
    local_departure_time: '07:30:00',
    local_latest_arrival_time: null,
    seats_total: 3,
    notes: null,
  };

  it('reads a weekly trip and a one-off from the one row', () => {
    expect(parseTripSeries([{ series }])).toEqual({
      series: {
        id: TRIP,
        weekdays: [1],
        status: 'active',
        editSeq: 3,
        departureTime: '07:30',
        latestArrivalTime: null,
        seatsTotal: 3,
        notes: null,
        vehicleId: null,
      },
    });
    const car = 'c5700000-0000-4000-8000-000000000001';
    expect(parseTripSeries([{ series: { ...series, vehicle_id: car } }])?.series?.vehicleId).toBe(
      car,
    );
    expect(parseTripSeries([{ series: null }])).toEqual({ series: null });
  });

  it('refuses no row, two rows and an unknown status', () => {
    expect(parseTripSeries([])).toBeNull();
    expect(parseTripSeries([{ series }, { series }])).toBeNull();
    expect(parseTripSeries([{ series: { ...series, status: 'deleted' } }])).toBeNull();
  });

  it('reads an ended series with the trips it cancelled, which may be none', () => {
    const answer = {
      series_id: TRIP,
      status: 'ended',
      cancelled_trip_ids: [],
      late: false,
      refunded_bookings: 0,
    };
    expect(parseSeriesEnded(answer)).toEqual({
      seriesId: TRIP,
      tripIds: [],
      late: false,
      refundedBookings: 0,
    });
    expect(parseSeriesEnded({ ...answer, status: 'active' })).toBeNull();
  });
});

// 05 M12: "cancelled occurrences stay visible for 24 h with the reason".
describe('parseMyTrips: why the driver cancelled', () => {
  const seat = (status: string, code: string | null) =>
    parseMyTrips([{ ...riding, status, cancel_reason_code: code }])?.[0];

  it.each(['car_problem', 'illness', 'emergency', 'schedule_change', 'holiday'])(
    "keeps %s on a seat the driver's cancel ended",
    (code) => {
      expect(seat('cancelled_by_driver', code)).toMatchObject({ cancelReason: code });
    },
  );

  // "other" says nothing, and is also what a block or a sanction reads as (02 §7.1).
  it.each([
    ['cancelled_by_driver', 'other'],
    ['cancelled_by_driver', 'some_new_code'],
    ['cancelled_by_driver', null],
    ['cancelled_by_passenger', 'illness'],
    ['cancelled_by_system', 'emergency'],
    ['confirmed', null],
  ])('has no reason on %s with %s', (status, code) => {
    const row = seat(status, code);
    expect(row).toBeDefined();
    expect(row).not.toHaveProperty('cancelReason');
  });
});

describe('parseSeriesUpdated', () => {
  const done = { series_id: TRIP, edit_seq: 4, made_trip_ids: [TRIP] };

  it('reads the series and its new version', () => {
    expect(parseSeriesUpdated(done)).toEqual({ seriesId: TRIP, editSeq: 4 });
  });

  it('refuses another shape', () => {
    expect(parseSeriesUpdated({ ...done, edit_seq: '4' })).toBeNull();
    expect(parseSeriesUpdated(null)).toBeNull();
  });
});
