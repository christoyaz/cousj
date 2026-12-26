// B75: list_pending_ratings' and submit_rating's answers (03 §4.8; 05 M48). Fictitious people only.
import { describe, expect, it } from 'vitest';
import { parsePendingRatings, parseRatingSubmitted, parseRatingSummary } from '../index.ts';

const row = {
  booking_id: '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c',
  trip_id: '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e',
  ratee_role: 'driver',
  other: {
    user_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
    first_name: 'Karim',
    last_name: 'Haddad',
    verified: true,
  },
  direction: 'to_campus',
  campus_code: 'CST',
  departure_at: '2026-12-21T05:30:00+00:00',
  completed_at: '2026-12-21T06:05:00+00:00',
  window_closes_at: '2026-12-28T06:05:00+00:00',
};

describe('parsePendingRatings', () => {
  it('reads each ride still to rate', () => {
    expect(parsePendingRatings([row])).toEqual([
      {
        bookingId: row.booking_id,
        tripId: row.trip_id,
        rateeRole: 'driver',
        other: { userId: row.other.user_id, name: 'Karim Haddad', verified: true },
        direction: 'to_campus',
        campusCode: 'CST',
        departureAt: row.departure_at,
      },
    ]);
    expect(parsePendingRatings([])).toEqual([]);
  });

  it('refuses a malformed row', () => {
    expect(parsePendingRatings(null)).toBeNull();
    expect(parsePendingRatings([{ ...row, ratee_role: 'admin' }])).toBeNull();
    expect(parsePendingRatings([{ ...row, other: undefined }])).toBeNull();
  });
});

describe('parseRatingSubmitted', () => {
  it('reads whether both sides have rated and whether a private report is offered', () => {
    expect(parseRatingSubmitted({ revealed: false, offer_report: true })).toEqual({
      revealed: false,
      offerReport: true,
    });
    expect(parseRatingSubmitted({ revealed: true })).toBeNull();
  });
});

describe('parseRatingSummary', () => {
  const answer = {
    average: 4.5,
    count: 3,
    min_for_average: 3,
    tags: { punctual: 2 },
    reliability: { late_cancellations: 1, no_shows: 0, late_arrivals: 2 },
  };

  it('reads the summary', () => {
    expect(parseRatingSummary(answer)).toEqual({
      on: true,
      average: 4.5,
      count: 3,
      minForAverage: 3,
      tags: { punctual: 2 },
      reliability: { lateCancellations: 1, noShows: 0, lateArrivals: 2 },
    });
  });

  it('reads a summary with no average yet', () => {
    expect(parseRatingSummary({ ...answer, average: null, count: 2 })).toMatchObject({
      average: null,
      count: 2,
    });
  });

  it('a null answer says the extra is off, a malformed one is a fault', () => {
    expect(parseRatingSummary(null)).toEqual({ on: false });
    expect(parseRatingSummary({ ...answer, count: -1 })).toBeNull();
    expect(parseRatingSummary({ ...answer, tags: { rude: 1 } })).toBeNull();
  });
});
