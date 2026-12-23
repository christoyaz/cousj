import { describe, expect, it } from 'vitest';
import {
  CONTEST_SUBJECTS,
  LATE_CONTEST_REASON_CODES,
  parseContestOpened,
  parseContestWithdrawn,
  parseTripContests,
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

describe("parseTripContests (the viewer's own reads of open disputes)", () => {
  const TRIP_ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
  const row = (extra: Record<string, unknown> = {}) => ({
    id: DISPUTE,
    trip_id: TRIP_ID,
    booking_id: BOOKING,
    subject: 'passenger_no_show',
    opened_role: 'passenger',
    status: 'open',
    ...extra,
  });

  it('keeps the contests a member opened, by booking or for the trip (a late arrival has no booking)', () => {
    expect(
      parseTripContests(
        [
          row(),
          row({ id: OTHER, booking_id: null, subject: 'late_arrival', opened_role: 'driver' }),
        ],
        TRIP_ID,
      ),
    ).toEqual([
      {
        disputeId: DISPUTE,
        bookingId: BOOKING,
        subject: 'passenger_no_show',
        openedRole: 'passenger',
        status: 'open',
      },
      {
        disputeId: OTHER,
        bookingId: null,
        subject: 'late_arrival',
        openedRole: 'driver',
        status: 'open',
      },
    ]);
    expect(parseTripContests([], TRIP_ID)).toEqual([]);
  });

  it('keeps a withdrawn contest (it ends the right to contest that mark) and leaves out a decided one', () => {
    const kept = parseTripContests([row({ status: 'withdrawn' })], TRIP_ID);
    expect(kept?.map((c) => c.status)).toEqual(['withdrawn']);
    expect(parseTripContests([row({ status: 'decided' })], TRIP_ID)).toEqual([]);
  });

  it("keeps what is not a member's contest (a system dispute, another subject) only while it is open, as 'other'", () => {
    const kept = parseTripContests(
      [
        row({ opened_role: 'system', subject: 'conflicting_no_show' }),
        row({ subject: 'payment' }),
        row({ opened_role: 'system', subject: 'conflicting_no_show', status: 'withdrawn' }),
        row({ opened_role: 'system', subject: 'conflicting_no_show', status: 'decided' }),
        row(),
      ],
      TRIP_ID,
    );
    expect(kept?.map((c) => [c.subject, c.openedRole, c.status])).toEqual([
      ['other', 'system', 'open'],
      ['other', 'system', 'open'],
      ['passenger_no_show', 'passenger', 'open'],
    ]);
  });

  it('is null when malformed: not a list, a bad id, a missing field', () => {
    expect(parseTripContests({}, TRIP_ID)).toBeNull();
    expect(parseTripContests([row({ id: 'x' })], TRIP_ID)).toBeNull();
    expect(parseTripContests([row({ trip_id: OTHER })], TRIP_ID)).toBeNull(); // another trip's row
    expect(parseTripContests([{ id: DISPUTE }], TRIP_ID)).toBeNull();
  });
});
