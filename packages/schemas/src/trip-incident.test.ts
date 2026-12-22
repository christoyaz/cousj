import { describe, expect, it } from 'vitest';
import {
  CONTEST_SUBJECTS,
  LATE_CONTEST_REASON_CODES,
  parseContestOpened,
  parseContestWithdrawn,
  parseTripInterrupted,
} from './trip-incident.ts';

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const OTHER = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const DISPUTE = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';

// The answers as 20261216007000_b38_no_shows.sql and 20261216008000_b38_arrival.sql build them.
describe('parseTripInterrupted (interrupt_trip)', () => {
  it('reads the trip, its status and the seats cancelled or sent to staff', () => {
    expect(
      parseTripInterrupted({
        trip_id: TRIP,
        status: 'cancelled',
        cancelled_booking_ids: [BOOKING],
        disputed_booking_ids: [OTHER],
      }),
    ).toEqual({
      tripId: TRIP,
      status: 'cancelled',
      cancelledBookingIds: [BOOKING],
      disputedBookingIds: [OTHER],
    });
  });

  it('is null when malformed', () => {
    const good = {
      trip_id: TRIP,
      status: 'cancelled',
      cancelled_booking_ids: [],
      disputed_booking_ids: [],
    };
    expect(parseTripInterrupted({ ...good, status: 'x' })).toBeNull();
    expect(parseTripInterrupted({ ...good, trip_id: 3 })).toBeNull();
    expect(parseTripInterrupted({ ...good, cancelled_booking_ids: null })).toBeNull();
    expect(parseTripInterrupted([])).toBeNull();
  });
});

describe('parseContestOpened (open_contest)', () => {
  it('reads the dispute, the booking and the disputed status', () => {
    expect(
      parseContestOpened({ dispute_id: DISPUTE, booking_id: BOOKING, status: 'disputed' }),
    ).toEqual({ disputeId: DISPUTE, bookingId: BOOKING, status: 'disputed' });
  });

  it('is null when malformed', () => {
    expect(
      parseContestOpened({ dispute_id: DISPUTE, booking_id: BOOKING, status: 'open' }),
    ).toBeNull();
    expect(parseContestOpened({ dispute_id: DISPUTE, status: 'disputed' })).toBeNull();
    expect(parseContestOpened('disputed')).toBeNull();
  });
});

describe('parseContestWithdrawn (withdraw_contest)', () => {
  it('reads the dispute and the booking status it went back to, or null', () => {
    expect(
      parseContestWithdrawn({
        dispute_id: DISPUTE,
        status: 'withdrawn',
        booking_status: 'no_show',
      }),
    ).toEqual({ disputeId: DISPUTE, status: 'withdrawn', bookingStatus: 'no_show' });
    expect(
      parseContestWithdrawn({ dispute_id: DISPUTE, status: 'withdrawn', booking_status: null })
        ?.bookingStatus,
    ).toBeNull();
  });

  it('is null when malformed', () => {
    expect(
      parseContestWithdrawn({ dispute_id: DISPUTE, status: 'decided', booking_status: null }),
    ).toBeNull();
    expect(
      parseContestWithdrawn({ dispute_id: DISPUTE, status: 'withdrawn', booking_status: 'x' }),
    ).toBeNull();
    expect(parseContestWithdrawn({ status: 'withdrawn', booking_status: null })).toBeNull();
  });
});

describe('contest subjects and reasons (03 §3.12, B38c part 2b-1)', () => {
  it('takes the late-arrival subject with its own four reasons', () => {
    expect(CONTEST_SUBJECTS).toEqual(['passenger_no_show', 'driver_no_show', 'late_arrival']);
    expect(LATE_CONTEST_REASON_CODES).toEqual([
      'accident_or_emergency',
      'road_closure',
      'police_check',
      'other',
    ]);
  });
});
