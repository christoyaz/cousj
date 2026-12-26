import { describe, expect, it } from 'vitest';
import { parseRideRequest, parseRideRequestList } from './ride-requests.ts';

const REQUEST = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const CAMPUS = '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e';
const MEMBER = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';

/** private.request_trip's JSON (20261128220000_b31_request_reads.sql), to a campus. */
const trip = {
  id: TRIP,
  status: 'scheduled',
  direction: 'to_campus',
  campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
  departure_at: '2026-12-18T05:20:00+00:00',
  latest_arrival_at: '2026-12-18T05:55:00+00:00',
  seats_left: 2,
  route_version: 1,
  edit_seq: 0,
};

/** private.person's JSON, as the server builds it. */
const person = { id: MEMBER, first_name: 'Maya', last_name: 'Khoury', verified: true };

/** One row of list_ride_requests('to_answer'). */
const row = {
  id: REQUEST,
  kind: 'request',
  status: 'pending',
  role: 'driver',
  created_at: '2026-12-17T04:00:00+00:00',
  expires_at: '2026-12-17T04:15:00+00:00',
  decided_at: null,
  closed_reason: null,
  note: 'I wait by the pharmacy.',
  pickup_label: 'Dbayeh, highway exit',
  other_member: person,
  trip,
};

/** get_ride_request's answer for the same request. */
const detail = {
  id: REQUEST,
  kind: 'request',
  status: 'pending',
  scope: 'occurrence',
  created_at: '2026-12-17T04:00:00+00:00',
  expires_at: '2026-12-17T04:15:00+00:00',
  decided_at: null,
  closed_reason: null,
  note: null,
  pickup: { label: 'Dbayeh, highway exit', point: { lat: 33.94, lng: 35.59 } },
  other_member: person,
  trip,
};

/** The same member and trip as the schema maps them. */
const memberOut = { id: MEMBER, firstName: 'Maya', lastName: 'Khoury', verified: true };
const tripOut = {
  id: TRIP,
  status: 'scheduled',
  direction: 'to_campus',
  campus: { id: CAMPUS, code: 'CST', shortName: 'CST Mar Roukoz' },
  departureAt: '2026-12-18T05:20:00+00:00',
  latestArrivalAt: '2026-12-18T05:55:00+00:00',
  seatsLeft: 2,
  routeVersion: 1,
  editSeq: 0,
};

const closed = {
  ...row,
  status: 'declined',
  decided_at: '2026-12-17T04:05:00+00:00',
  other_member: person,
};

describe('parseRideRequestList', () => {
  it('maps a row of the to-answer box', () => {
    expect(parseRideRequestList([row])).toEqual([
      {
        id: REQUEST,
        kind: 'request',
        status: 'pending',
        role: 'driver',
        createdAt: '2026-12-17T04:00:00+00:00',
        expiresAt: '2026-12-17T04:15:00+00:00',
        decidedAt: null,
        closedReason: null,
        note: 'I wait by the pharmacy.',
        pickupLabel: 'Dbayeh, highway exit',
        otherMember: memberOut,
        trip: tripOut,
      },
    ]);
  });

  it('keeps the server order and accepts an empty box', () => {
    const second = { ...row, id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e' };
    expect(parseRideRequestList([row, second])?.map((r) => r.id)).toEqual([REQUEST, second.id]);
    expect(parseRideRequestList([])).toEqual([]);
  });

  it('parses a closed row of the history, from a campus, with a reason', () => {
    const fromCampus = {
      ...closed,
      status: 'cancelled',
      closed_reason: 'blocked',
      trip: { ...trip, direction: 'from_campus', latest_arrival_at: null },
    };
    const [parsed] = parseRideRequestList([fromCampus]) ?? [];
    expect(parsed?.status).toBe('cancelled');
    expect(parsed?.closedReason).toBe('blocked');
    expect(parsed?.decidedAt).toBe('2026-12-17T04:05:00+00:00');
    expect(parsed?.trip.latestArrivalAt).toBeNull();
  });

  it('keeps a hidden member as null, as the server hides them', () => {
    const [parsed] = parseRideRequestList([{ ...row, other_member: null }]) ?? [];
    expect(parsed?.otherMember).toBeNull();
  });

  it('drops keys it does not know, a role, a faculty, an e-mail, a price included', () => {
    const noisy = {
      ...row,
      price_seen_minor: 5000,
      other_member: { ...person, role: 'student', faculty: 'FGM', email: 'maya@usj.test' },
      trip: { ...trip, driver_id: MEMBER },
    };
    const parsed = parseRideRequestList([noisy]);
    expect(JSON.stringify(parsed)).not.toMatch(/student|FGM|usj\.test|5000|driver_id/);
    expect(parsed?.[0]?.otherMember).toEqual(memberOut);
  });

  it.each([
    ['null', null],
    ['an object', { rows: [row] }],
    ['a row that is not an object', [1]],
    ['an unknown kind', [{ ...row, kind: 'offer' }]],
    ['an unknown role', [{ ...row, role: 'admin' }]],
    ['a bad instant', [{ ...row, expires_at: 'tomorrow' }]],
    ['an empty pickup label', [{ ...row, pickup_label: '' }]],
    ['a missing trip', [{ ...row, trip: undefined }]],
    ['a member with a blank name', [{ ...row, other_member: { ...person, first_name: '' } }]],
    [
      'a member without the verified mark',
      [{ ...row, other_member: { ...person, verified: 'yes' } }],
    ],
    ['a pending row already decided', [{ ...row, decided_at: '2026-12-17T04:05:00+00:00' }]],
    ['a closed row with no decision time', [{ ...closed, decided_at: null }]],
    ['a to-campus trip with no promise', [{ ...row, trip: { ...trip, latest_arrival_at: null } }]],
    [
      'a from-campus trip with a promise',
      [{ ...row, trip: { ...trip, direction: 'from_campus' } }],
    ],
    ['more than the 50 rows a box holds', Array.from({ length: 51 }, () => row)],
  ])('refuses %s', (_name, answer) => {
    expect(parseRideRequestList(answer)).toBeNull();
  });
});

describe('parseRideRequest', () => {
  it('maps the request of M29 with its pickup point', () => {
    expect(parseRideRequest(detail)).toEqual({
      id: REQUEST,
      kind: 'request',
      status: 'pending',
      scope: 'occurrence',
      createdAt: '2026-12-17T04:00:00+00:00',
      expiresAt: '2026-12-17T04:15:00+00:00',
      decidedAt: null,
      closedReason: null,
      note: null,
      pickup: { label: 'Dbayeh, highway exit', point: { lat: 33.94, lng: 35.59 } },
      otherMember: memberOut,
      trip: tripOut,
    });
  });

  it('keeps a pickup with no stored point, and a weekly scope', () => {
    const parsed = parseRideRequest({
      ...detail,
      scope: 'weekly',
      pickup: { label: 'Dbayeh', point: null },
    });
    expect(parsed?.pickup.point).toBeNull();
    expect(parsed?.scope).toBe('weekly');
  });

  it('shows no member for a closed request older than the history, or a hidden one', () => {
    const old = {
      ...detail,
      status: 'accepted',
      decided_at: '2026-12-01T04:05:00+00:00',
      other_member: null,
    };
    expect(parseRideRequest(old)?.otherMember).toBeNull();
    expect(parseRideRequest(old)?.status).toBe('accepted');
  });

  it('drops keys it does not know', () => {
    const parsed = parseRideRequest({
      ...detail,
      passenger_id: MEMBER,
      driver_id: MEMBER,
      pickup: { ...detail.pickup, accuracy: 3 },
      other_member: { ...person, role: 'teacher', faculty: 'FGM' },
    });
    expect(JSON.stringify(parsed)).not.toMatch(/passenger_id|driver_id|teacher|FGM|accuracy/);
  });

  it.each([
    ['null', null],
    ['an array', [detail]],
    ['a missing pickup', { ...detail, pickup: undefined }],
    ['a pickup with no label', { ...detail, pickup: { point: null } }],
    [
      'a pickup point out of range',
      { ...detail, pickup: { label: 'x', point: { lat: 91, lng: 0 } } },
    ],
    ['an unknown scope', { ...detail, scope: 'daily' }],
    ['an unknown status', { ...detail, status: 'open' }],
    ['a bad expiry', { ...detail, expires_at: 'soon' }],
    ['a pending request already decided', { ...detail, decided_at: '2026-12-17T04:05:00+00:00' }],
    ['a closed request with no decision time', { ...detail, status: 'expired', decided_at: null }],
    ['a trip with a bad campus', { ...detail, trip: { ...trip, campus: { id: 'x' } } }],
  ])('refuses %s', (_name, answer) => {
    expect(parseRideRequest(answer)).toBeNull();
  });
});

// B76 (X4): a pending request's other member also carries the counts and the grouped average.
describe('ride requests: ratings and reliability', () => {
  const rated = {
    ...person,
    reliability: { late_cancellations: 1, no_shows: 0, late_arrivals: 2 },
    rating: { average: 4.5, count: 6 },
  };
  const out = {
    ...memberOut,
    reliability: { lateCancellations: 1, noShows: 0, lateArrivals: 2 },
    rating: { average: 4.5, count: 6 },
  };

  it('reads them on a row and on one request', () => {
    expect(parseRideRequestList([{ ...row, other_member: rated }])?.[0]?.otherMember).toEqual(out);
    expect(parseRideRequest({ ...detail, other_member: rated })?.otherMember).toEqual(out);
  });

  it('refuses counts that are no counts', () => {
    const bad = { ...rated, reliability: { ...rated.reliability, no_shows: -1 } };
    expect(parseRideRequest({ ...detail, other_member: bad })).toBeNull();
  });
});
