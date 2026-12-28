import { describe, expect, it } from 'vitest';
import {
  parseRequesterTrip,
  parseRideRequestAccepted,
  parseRideRequestCreated,
  parseRideRequestDeclined,
  parseRideRequestWithdrawn,
} from './ride-request.ts';

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const CAMPUS = '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e';
const DRIVER = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const REQUEST = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';

/** get_trip's requester page as 20261128220000_b31_request_reads.sql builds it, to a campus, area mode. */
const requester = {
  relation: 'requester',
  id: TRIP,
  status: 'scheduled',
  is_full: false,
  direction: 'to_campus',
  campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
  departure_at: '2026-12-16T05:20:00+00:00',
  latest_arrival_at: '2026-12-16T05:55:00+00:00',
  seats_left: 2,
  edit_seq: 0,
  route_version: 1,
  notes: null,
  route: 'wyzmEssnyE_@?',
  driver: { id: DRIVER, first_name: 'Maya', last_name: 'Khoury', verified: true },
  ends: [
    { kind: 'origin', label: 'Jounieh, Kaslik', point: { lat: 33.98, lng: 35.62 } },
    { kind: 'destination', label: 'CST Mar Roukoz', point: { lat: 33.87, lng: 35.56 } },
  ],
  stops: [
    {
      kind: 'pickup',
      centre: { lat: 33.95, lng: 35.6 },
      radius_m: 500,
      count: 1,
      locality: 'Zouk Mosbeh',
    },
  ],
  my_request: {
    id: REQUEST,
    status: 'pending',
    pickup_label: 'Dbayeh, highway exit',
    pickup: { lat: 33.94, lng: 35.59 },
    note: 'I wait by the pharmacy.',
    expires_at: '2026-12-16T05:05:00+00:00',
  },
  est_pickup_eta_at: '2026-12-16T05:31:00+00:00',
};

const fromCampus = {
  ...requester,
  direction: 'from_campus',
  latest_arrival_at: null,
  est_pickup_eta_at: null,
  stops: [{ kind: 'dropoff', point: { lat: 33.95, lng: 35.6 }, locality: null }],
};

describe('parseRequesterTrip', () => {
  it('reads the requester page to a campus, with its own request and the others as areas', () => {
    expect(parseRequesterTrip(requester)).toEqual({
      relation: 'requester',
      id: TRIP,
      status: 'scheduled',
      isFull: false,
      direction: 'to_campus',
      campus: { id: CAMPUS, code: 'CST', shortName: 'CST Mar Roukoz' },
      departureAt: '2026-12-16T05:20:00+00:00',
      latestArrivalAt: '2026-12-16T05:55:00+00:00',
      seatsLeft: 2,
      editSeq: 0,
      routeVersion: 1,
      notes: null,
      seriesWeekdays: null,
      routeParts: ['wyzmEssnyE_@?'],
      driver: { id: DRIVER, firstName: 'Maya', lastName: 'Khoury', verified: true },
      ends: [
        { kind: 'origin', label: 'Jounieh, Kaslik', point: { lat: 33.98, lng: 35.62 } },
        { kind: 'destination', label: 'CST Mar Roukoz', point: { lat: 33.87, lng: 35.56 } },
      ],
      stops: [
        {
          type: 'area',
          kind: 'pickup',
          centre: { lat: 33.95, lng: 35.6 },
          radiusM: 500,
          count: 1,
          locality: 'Zouk Mosbeh',
        },
      ],
      myRequest: {
        id: REQUEST,
        pickupLabel: 'Dbayeh, highway exit',
        pickup: { lat: 33.94, lng: 35.59 },
        note: 'I wait by the pharmacy.',
        expiresAt: '2026-12-16T05:05:00+00:00',
      },
      estPickupEtaAt: '2026-12-16T05:31:00+00:00',
    });
  });

  it("reads the weekdays of the trip's own series, null when none or not sent (B29), refuses a bad day", () => {
    expect(parseRequesterTrip({ ...requester, series_weekdays: [1, 5] })?.seriesWeekdays).toEqual([
      1, 5,
    ]);
    expect(parseRequesterTrip({ ...requester, series_weekdays: null })?.seriesWeekdays).toBeNull();
    expect(parseRequesterTrip(requester)?.seriesWeekdays).toBeNull();
    expect(parseRequesterTrip({ ...requester, series_weekdays: [0] })).toBeNull();
  });

  it('reads a page from a campus with a point stop, and one with no route, no other rider and no note', () => {
    const from = parseRequesterTrip(fromCampus);
    expect(from?.direction).toBe('from_campus');
    expect(from?.stops).toEqual([
      { type: 'point', kind: 'dropoff', point: { lat: 33.95, lng: 35.6 }, locality: null },
    ]);
    const bare = parseRequesterTrip({
      ...requester,
      route: null,
      stops: [],
      est_pickup_eta_at: null,
      my_request: { ...requester.my_request, note: null, pickup: null },
    });
    expect(bare?.routeParts).toEqual([]);
    expect(bare?.stops).toEqual([]);
    expect(bare?.myRequest.note).toBeNull();
    expect(bare?.myRequest.pickup).toBeNull();
  });

  it('reads the cut route as its parts (B33 part 2d), and refuses both forms or neither', () => {
    const cut = Object.fromEntries(Object.entries(requester).filter(([key]) => key !== 'route'));
    expect(parseRequesterTrip({ ...cut, route_parts: ['wyzmEs', 'snyE_@?'] })?.routeParts).toEqual([
      'wyzmEs',
      'snyE_@?',
    ]);
    expect(parseRequesterTrip(cut)).toBeNull();
    expect(parseRequesterTrip({ ...requester, route_parts: ['wyzmEs'] })).toBeNull();
    expect(parseRequesterTrip({ ...cut, route_parts: [''] })).toBeNull();
  });

  it('shows no driver when the server hides them (a block or a sanction)', () => {
    expect(parseRequesterTrip({ ...requester, driver: null })?.driver).toBeNull();
  });

  it('keeps no role, faculty, home pin or owner, even if the server sent one', () => {
    const trip = parseRequesterTrip({
      ...requester,
      role: 'student',
      driver: { ...requester.driver, faculty: 'ESIB', role: 'teacher' },
      ends: requester.ends.map((end) => ({ ...end, owner: DRIVER })),
      my_request: { ...requester.my_request, passenger_id: DRIVER },
    });
    expect(trip).not.toBeNull();
    expect(JSON.stringify(trip)).not.toMatch(/role|faculty|owner|passenger_id|teacher|student/);
  });

  it("refuses the driver's page, another relation, or a stop with a real point and an area", () => {
    expect(parseRequesterTrip({ ...requester, relation: 'driver' })).toBeNull();
    expect(parseRequesterTrip({ ...requester, relation: 'passenger' })).toBeNull();
    expect(
      parseRequesterTrip({
        ...requester,
        stops: [{ ...requester.stops[0], point: { lat: 33.95, lng: 35.6 } }],
      }),
    ).toBeNull();
  });

  it('refuses ends out of order, a missing end, or a stop that is an end', () => {
    expect(parseRequesterTrip({ ...requester, ends: [...requester.ends].reverse() })).toBeNull();
    expect(parseRequesterTrip({ ...requester, ends: [requester.ends[0]] })).toBeNull();
    expect(
      parseRequesterTrip({ ...requester, stops: [{ ...requester.ends[0], seq: 0 }] }),
    ).toBeNull();
  });

  it('refuses times that do not fit the direction, and a request that is not pending', () => {
    expect(parseRequesterTrip({ ...requester, latest_arrival_at: null })).toBeNull();
    expect(
      parseRequesterTrip({ ...fromCampus, est_pickup_eta_at: '2026-12-16T05:31:00+00:00' }),
    ).toBeNull();
    expect(
      parseRequesterTrip({
        ...requester,
        my_request: { ...requester.my_request, status: 'accepted' },
      }),
    ).toBeNull();
  });

  it('refuses ids that are not uuids, negative seats, and times without their offset', () => {
    expect(parseRequesterTrip({ ...requester, id: 'trip-1' })).toBeNull();
    expect(parseRequesterTrip({ ...requester, seats_left: -1 })).toBeNull();
    expect(parseRequesterTrip({ ...requester, departure_at: '2026-12-16T05:20:00' })).toBeNull();
    expect(parseRequesterTrip(null)).toBeNull();
  });
});

describe('parseRideRequestCreated', () => {
  it('reads the new request, its expiry and no price', () => {
    expect(
      parseRideRequestCreated({
        request_id: REQUEST,
        expires_at: '2026-12-16T05:05:00+00:00',
        price_seen_minor: null,
      }),
    ).toEqual({ requestId: REQUEST, expiresAt: '2026-12-16T05:05:00+00:00', priceSeenMinor: null });
  });

  it('refuses a missing id, a bad expiry or a negative or fractional price', () => {
    expect(parseRideRequestCreated({ expires_at: '2026-12-16T05:05:00+00:00' })).toBeNull();
    expect(
      parseRideRequestCreated({ request_id: REQUEST, expires_at: 'soon', price_seen_minor: null }),
    ).toBeNull();
    expect(
      parseRideRequestCreated({
        request_id: REQUEST,
        expires_at: '2026-12-16T05:05:00+00:00',
        price_seen_minor: -1,
      }),
    ).toBeNull();
    expect(
      parseRideRequestCreated({
        request_id: REQUEST,
        expires_at: '2026-12-16T05:05:00+00:00',
        price_seen_minor: 1.5,
      }),
    ).toBeNull();
  });
});

describe('parseRideRequestWithdrawn', () => {
  it('reads a withdrawal, and a request the expiry closed first (#202)', () => {
    expect(parseRideRequestWithdrawn({ request_id: REQUEST, status: 'withdrawn' })).toEqual({
      requestId: REQUEST,
      status: 'withdrawn',
    });
    expect(parseRideRequestWithdrawn({ request_id: REQUEST, status: 'expired' })).toEqual({
      requestId: REQUEST,
      status: 'expired',
    });
  });

  it('refuses any other outcome', () => {
    expect(parseRideRequestWithdrawn({ request_id: REQUEST, status: 'accepted' })).toBeNull();
    expect(parseRideRequestWithdrawn({ status: 'withdrawn' })).toBeNull();
  });
});

describe('parseRideRequestAccepted', () => {
  const BOOKING = '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d';

  it('reads the three outcomes of accept_ride_request (20261128234000_b33_accept.sql)', () => {
    expect(
      parseRideRequestAccepted({
        outcome: 'accepted',
        booking_id: BOOKING,
        price_locked_minor: null,
      }),
    ).toEqual({ outcome: 'accepted', bookingId: BOOKING, priceLockedMinor: null });
    expect(parseRideRequestAccepted({ outcome: 'expired' })).toEqual({ outcome: 'expired' });
    expect(parseRideRequestAccepted({ outcome: 'unavailable' })).toEqual({
      outcome: 'unavailable',
    });
  });

  it("reads an invite's stale answer as an outcome (03 DL-13; 20261221100000_b32_invite_respond.sql)", () => {
    expect(parseRideRequestAccepted({ outcome: 'invite_stale' })).toEqual({
      outcome: 'invite_stale',
    });
  });

  it('reads a short test wallet as an outcome (03 §3.4; X6)', () => {
    expect(parseRideRequestAccepted({ outcome: 'insufficient_funds' })).toEqual({
      outcome: 'insufficient_funds',
    });
  });

  it('keeps a locked price as integer minor units (X3), never a fraction or a negative', () => {
    const accepted = { outcome: 'accepted', booking_id: BOOKING };
    expect(parseRideRequestAccepted({ ...accepted, price_locked_minor: 4500 })).toEqual({
      outcome: 'accepted',
      bookingId: BOOKING,
      priceLockedMinor: 4500,
    });
    expect(parseRideRequestAccepted({ ...accepted, price_locked_minor: 4.5 })).toBeNull();
    expect(parseRideRequestAccepted({ ...accepted, price_locked_minor: -1 })).toBeNull();
  });

  it('drops unknown keys and refuses a malformed answer', () => {
    expect(
      parseRideRequestAccepted({ outcome: 'expired', passenger_id: REQUEST, role: 'driver' }),
    ).toEqual({ outcome: 'expired' });
    expect(parseRideRequestAccepted({ outcome: 'accepted' })).toBeNull();
    expect(parseRideRequestAccepted({ outcome: 'accepted', booking_id: 'nope' })).toBeNull();
    expect(parseRideRequestAccepted({ outcome: 'declined' })).toBeNull();
    expect(parseRideRequestAccepted(null)).toBeNull();
    expect(parseRideRequestAccepted('accepted')).toBeNull();
  });
});

describe('parseRideRequestDeclined', () => {
  it('reads the three statuses of decline_ride_request (20261128235000_b33_decline.sql)', () => {
    for (const status of ['declined', 'expired', 'cancelled'] as const) {
      expect(parseRideRequestDeclined({ request_id: REQUEST, status })).toEqual({
        requestId: REQUEST,
        status,
      });
    }
  });

  it('drops unknown keys and refuses a malformed answer', () => {
    expect(
      parseRideRequestDeclined({ request_id: REQUEST, status: 'declined', passenger_id: DRIVER }),
    ).toEqual({ requestId: REQUEST, status: 'declined' });
    expect(parseRideRequestDeclined({ request_id: REQUEST, status: 'accepted' })).toBeNull();
    expect(parseRideRequestDeclined({ request_id: 'nope', status: 'declined' })).toBeNull();
    expect(parseRideRequestDeclined({ status: 'declined' })).toBeNull();
    expect(parseRideRequestDeclined(undefined)).toBeNull();
  });
});
