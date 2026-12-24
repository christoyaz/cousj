// B37 part 4's parsers (03 §3.6 SB-4, §4.6; 05 M34): what the app reads of a standing weekly seat and of its weekly cancel.
import { describe, expect, it } from 'vitest';
import {
  parseSeriesBooking,
  parseSeriesBookingEnded,
  parseWeeklyBookingCancelled,
  parseWeeklyCancelTerms,
} from '../index.ts';

const SEAT = '3b7a1c2d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const SERIES = '5c8b2d3e-6f70-4b8c-9d8e-0f1a2b3c4d5e';
const CAMPUS = '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e';
const DRIVER = '1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a';
const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';

const seat = () => ({
  id: SEAT,
  status: 'active',
  weekday: 1,
  as: 'passenger',
  pickup_label: 'Zouk Mosbeh',
  pickup_offset_s: 300,
  ended_at: null,
  ended_reason: null,
  series: {
    id: SERIES,
    direction: 'to_campus',
    campus: { id: CAMPUS, code: 'CST', name: 'Campus of Sciences and Technologies' },
    local_departure_time: '07:30',
    tz: 'Asia/Beirut',
    status: 'active',
    paused_until: null,
    ends_on: null,
  },
  member: { user_id: DRIVER, first_name: 'Karim', last_name: 'Haddad', verified: true },
  upcoming: [
    {
      trip_id: TRIP,
      booking_id: BOOKING,
      departure_at: '2026-12-28T05:30:00+00:00',
      booking_status: 'confirmed',
    },
  ],
});

describe('parseSeriesBooking', () => {
  it('keeps what the screen shows', () => {
    expect(parseSeriesBooking(seat())).toEqual({
      id: SEAT,
      status: 'active',
      weekday: 1,
      as: 'passenger',
      pickupLabel: 'Zouk Mosbeh',
      pickupOffsetS: 300,
      endedAt: null,
      endedReason: null,
      series: {
        id: SERIES,
        direction: 'to_campus',
        campus: { id: CAMPUS, code: 'CST', name: 'Campus of Sciences and Technologies' },
        localDepartureTime: '07:30',
        tz: 'Asia/Beirut',
        status: 'active',
        pausedUntil: null,
        endsOn: null,
      },
      member: { userId: DRIVER, firstName: 'Karim', lastName: 'Haddad', verified: true },
      upcoming: [
        {
          tripId: TRIP,
          bookingId: BOOKING,
          departsAt: '2026-12-28T05:30:00+00:00',
          bookingStatus: 'confirmed',
        },
      ],
    });
  });

  it('reads an ended seat with its reason, and a seat whose other side is gone', () => {
    const ended = parseSeriesBooking({
      ...seat(),
      status: 'ended',
      ended_at: '2026-12-24T07:00:00+00:00',
      ended_reason: 'ended_by_driver',
      member: null,
      upcoming: [],
    });
    expect(ended).toMatchObject({
      status: 'ended',
      endedReason: 'ended_by_driver',
      member: null,
      upcoming: [],
    });
  });

  it('refuses an ended seat with no end, a live one with an end, a bad weekday, time or ninth week', () => {
    expect(parseSeriesBooking({ ...seat(), status: 'ended' })).toBeNull();
    expect(parseSeriesBooking({ ...seat(), ended_at: '2026-12-24T07:00:00+00:00' })).toBeNull();
    expect(parseSeriesBooking({ ...seat(), weekday: 0 })).toBeNull();
    expect(parseSeriesBooking({ ...seat(), weekday: 8 })).toBeNull();
    expect(
      parseSeriesBooking({ ...seat(), series: { ...seat().series, local_departure_time: '7:30' } }),
    ).toBeNull();
    const week = seat().upcoming[0];
    expect(
      parseSeriesBooking({ ...seat(), upcoming: Array.from({ length: 9 }, () => week) }),
    ).toBeNull();
    expect(parseSeriesBooking({ ...seat(), as: 'admin' })).toBeNull();
    expect(
      parseSeriesBooking({ ...seat(), member: { ...seat().member, verified: '2026-01-01' } }),
    ).toBeNull();
    expect(parseSeriesBooking(null)).toBeNull();
    expect(parseSeriesBooking('x')).toBeNull();
  });

  it('keeps nothing the server added', () => {
    const parsed = parseSeriesBooking({
      ...seat(),
      member: { ...seat().member, badge: 'student' },
    });
    expect(JSON.stringify(parsed)).not.toContain('badge');
  });
});

describe('parseSeriesBookingEnded', () => {
  const ended = {
    series_booking_id: SEAT,
    status: 'ended',
    ended_at: '2026-12-24T07:00:00+00:00',
    ended_reason: 'ended_by_passenger',
  };
  it('reads the end', () => {
    expect(parseSeriesBookingEnded(ended)).toEqual({
      seriesBookingId: SEAT,
      endedAt: '2026-12-24T07:00:00+00:00',
      endedReason: 'ended_by_passenger',
    });
  });
  it('refuses a seat that is not ended or has no time', () => {
    expect(parseSeriesBookingEnded({ ...ended, status: 'active' })).toBeNull();
    expect(parseSeriesBookingEnded({ ...ended, ended_at: null })).toBeNull();
    expect(parseSeriesBookingEnded(undefined)).toBeNull();
  });
});

describe('the weekly cancel', () => {
  const terms = {
    free: true,
    reason: 'window',
    counts_as_late: false,
    fee_pct: null,
    fee_minor: null,
    reason_required: false,
    passengers_affected: null,
    weekly: { series_booking_id: SEAT, weekday: 1 },
  };
  it('reads the terms with the seat they would end', () => {
    expect(parseWeeklyCancelTerms(terms)).toEqual({
      free: true,
      reason: 'window',
      countsAsLate: false,
      feeMinor: null,
      reasonRequired: false,
      passengersAffected: null,
      weekly: { seriesBookingId: SEAT, weekday: 1 },
    });
  });
  it('refuses terms with no seat, or the occurrence terms', () => {
    expect(parseWeeklyCancelTerms({ ...terms, weekly: null })).toBeNull();
    expect(parseWeeklyCancelTerms({ ...terms, weekly: undefined })).toBeNull();
    expect(
      parseWeeklyCancelTerms({ ...terms, weekly: { series_booking_id: SEAT, weekday: 9 } }),
    ).toBeNull();
    expect(parseWeeklyCancelTerms({ ...terms, free: false })).toBeNull();
  });
  it('reads a cancel that ended the seat, and not one that did not', () => {
    const done = {
      booking_id: BOOKING,
      status: 'cancelled_by_passenger',
      late: false,
      weekly: true,
    };
    expect(parseWeeklyBookingCancelled(done)).toEqual({
      bookingId: BOOKING,
      late: false,
      weekly: true,
    });
    expect(parseWeeklyBookingCancelled({ ...done, weekly: undefined })).toBeNull();
    expect(parseWeeklyBookingCancelled({ ...done, weekly: false })).toBeNull();
    expect(parseWeeklyBookingCancelled({ ...done, status: 'cancelled_by_driver' })).toBeNull();
  });
});
