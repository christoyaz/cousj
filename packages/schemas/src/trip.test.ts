// B28's three answers (03 §4.2, §4.1; 02 §7.1; 05 M20, M21, M26, M38): publish_trip's, get_trip's for the
// driver and record_consent's. Each fixture is the jsonb the migration builds (20261128170000_b28_review_fixes,
// 20261128220000_b31_request_reads, 20261128090000_b24a_first_run). A parser answers null on a malformed answer,
// keeps only the keys the screens use, and never takes one trip, purpose or relation for another.
import { describe, expect, it } from 'vitest';
import { parseConsentRecord, parseDriverTrip, parsePublishedTrip } from './trip.ts';

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const CAMPUS = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const DRIVER = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';

describe('parsePublishedTrip', () => {
  const answer = {
    series_id: null,
    trip_ids: [TRIP],
    first_departure_at: '2026-12-16T05:30:00+00:00',
  };

  it('reads a one-off publish: no series, the one trip and its departure', () => {
    expect(parsePublishedTrip(answer)).toEqual({
      seriesId: null,
      tripIds: [TRIP],
      firstDepartureAt: '2026-12-16T05:30:00+00:00',
    });
  });

  it('is null when the answer names no trip, a trip that is not an id, or no departure', () => {
    for (const bad of [
      null,
      [],
      { ...answer, trip_ids: [] },
      { ...answer, trip_ids: ['trip-1'] },
      { ...answer, first_departure_at: 'tomorrow' },
      { ...answer, series_id: 'series-1' },
      { trip_ids: [TRIP], first_departure_at: answer.first_departure_at },
      // A one-off publish has its one trip and its departure.
      { ...answer, first_departure_at: null },
      { ...answer, trip_ids: [TRIP, DRIVER] },
      // A departure with no trip, or a trip with no departure, is not an answer of the server.
      { series_id: CAMPUS, trip_ids: [], first_departure_at: answer.first_departure_at },
      { series_id: CAMPUS, trip_ids: [TRIP], first_departure_at: null },
      // One trip per date: the same trip twice is not an answer.
      { series_id: CAMPUS, trip_ids: [TRIP, TRIP], first_departure_at: answer.first_departure_at },
    ]) {
      expect(parsePublishedTrip(bad)).toBeNull();
    }
  });

  // B29 P3b: a weekly repeat names its series; its trips are the dates inside the horizon, which may be none.
  it('reads a weekly publish: the series, its trips and the first departure', () => {
    expect(
      parsePublishedTrip({
        series_id: CAMPUS,
        trip_ids: [TRIP, DRIVER],
        first_departure_at: '2026-12-21T05:25:00+00:00',
      }),
    ).toEqual({
      seriesId: CAMPUS,
      tripIds: [TRIP, DRIVER],
      firstDepartureAt: '2026-12-21T05:25:00+00:00',
    });
  });

  it('reads a series that starts later: no trip yet and no first departure', () => {
    expect(
      parsePublishedTrip({ series_id: CAMPUS, trip_ids: [], first_departure_at: null }),
    ).toEqual({ seriesId: CAMPUS, tripIds: [], firstDepartureAt: null });
  });
});

describe('parseConsentRecord', () => {
  it('reads the purpose, the action and whether a row was added', () => {
    const answer = { purpose: 'live_location', action: 'grant', recorded: true };
    expect(parseConsentRecord(answer, 'live_location', 'grant')).toEqual(answer);
    // A grant already on record is a no-op that still confirms the grant (03 §4.1).
    expect(parseConsentRecord({ ...answer, recorded: false }, 'live_location', 'grant')).toEqual({
      ...answer,
      recorded: false,
    });
  });

  it('is null for another purpose or action than the one sent, or a malformed answer', () => {
    const answer = { purpose: 'live_location', action: 'grant', recorded: true };
    expect(
      parseConsentRecord({ ...answer, purpose: 'notifications' }, 'live_location', 'grant'),
    ).toBeNull();
    expect(
      parseConsentRecord({ ...answer, action: 'withdraw' }, 'live_location', 'grant'),
    ).toBeNull();
    expect(parseConsentRecord({ ...answer, recorded: 'yes' }, 'live_location', 'grant')).toBeNull();
    expect(parseConsentRecord(null, 'live_location', 'grant')).toBeNull();
  });
});

describe('parseDriverTrip', () => {
  const stops = [
    {
      seq: 0,
      kind: 'origin',
      label: 'Zouk Mosbeh',
      point: { lat: 33.95, lng: 35.62 },
      eta_at: '2026-12-16T05:30:00+00:00',
      promised_at: null,
      status: 'pending',
    },
    {
      seq: 1,
      kind: 'destination',
      label: 'CST Mar Roukoz',
      point: { lat: 33.87, lng: 35.56 },
      eta_at: '2026-12-16T05:52:00+00:00',
      promised_at: null,
      status: 'pending',
    },
  ];
  const answer = {
    relation: 'driver',
    id: TRIP,
    status: 'scheduled',
    is_full: false,
    direction: 'to_campus',
    campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
    departure_at: '2026-12-16T05:30:00+00:00',
    latest_arrival_at: '2026-12-16T05:55:00+00:00',
    planned_arrival_at: '2026-12-16T05:52:00+00:00',
    seats_total: 3,
    seats_left: 3,
    edit_seq: 1,
    route_version: 0,
    route_status: 'ready',
    notes: null,
    route: '_p~iF~ps|U_ulLnnqC',
    driver: { id: DRIVER, first_name: 'Maya', last_name: 'Khoury', verified: false },
    stops,
    co_riders: [],
    pending_requests_count: 0,
  };

  it("reads the driver's own trip page", () => {
    expect(parseDriverTrip(answer)).toEqual({
      relation: 'driver',
      id: TRIP,
      status: 'scheduled',
      isFull: false,
      direction: 'to_campus',
      campus: { id: CAMPUS, code: 'CST', shortName: 'CST Mar Roukoz' },
      departureAt: '2026-12-16T05:30:00+00:00',
      latestArrivalAt: '2026-12-16T05:55:00+00:00',
      plannedArrivalAt: '2026-12-16T05:52:00+00:00',
      seatsTotal: 3,
      seatsLeft: 3,
      editSeq: 1,
      routeVersion: 0,
      routeStatus: 'ready',
      notes: null,
      route: '_p~iF~ps|U_ulLnnqC',
      driver: { id: DRIVER, firstName: 'Maya', lastName: 'Khoury', verified: false },
      stops: [
        {
          seq: 0,
          kind: 'origin',
          label: 'Zouk Mosbeh',
          point: { lat: 33.95, lng: 35.62 },
          etaAt: '2026-12-16T05:30:00+00:00',
          promisedAt: null,
          status: 'pending',
        },
        {
          seq: 1,
          kind: 'destination',
          label: 'CST Mar Roukoz',
          point: { lat: 33.87, lng: 35.56 },
          etaAt: '2026-12-16T05:52:00+00:00',
          promisedAt: null,
          status: 'pending',
        },
      ],
      pendingRequestsCount: 0,
      boardingAt: null,
      startedAt: null,
      driverStartedAt: null,
      arrivedAt: null,
      seats: [],
    });
  });

  // B38 (get_trip's trip-day state, 20261217090000): the clock marks and one entry per seat.
  const BOOKING = '3d1f6a1e-0000-4000-8000-000000000001';
  const RIDER = '3d1f6a1e-0000-4000-8000-0000000000a1';
  const seatAnswer = {
    booking_id: BOOKING,
    status: 'confirmed',
    pickup_seq: 1,
    at_pickup_at: null,
    boarded_at: null,
    here_opens_at: '2026-12-16T05:26:00+00:00',
    absent_opens_at: '2026-12-16T05:46:00+00:00',
  };

  it("reads the trip day's clock marks and each seat", () => {
    const parsed = parseDriverTrip({
      ...answer,
      boarding_at: '2026-12-16T05:15:00+00:00',
      started_at: '2026-12-16T05:31:00+00:00',
      arrived_at: null,
      seats: [
        seatAnswer,
        {
          ...seatAnswer,
          booking_id: '3d1f6a1e-0000-4000-8000-000000000002',
          status: 'no_show',
          pickup_seq: null,
          at_pickup_at: '2026-12-16T05:41:00+00:00',
          rider: { id: RIDER, first_name: 'Maya', last_name: 'Khoury', verified: true },
        },
      ],
    });
    expect(parsed).toMatchObject({
      boardingAt: '2026-12-16T05:15:00+00:00',
      startedAt: '2026-12-16T05:31:00+00:00',
      arrivedAt: null,
    });
    expect(parsed?.seats).toEqual([
      {
        bookingId: BOOKING,
        status: 'confirmed',
        pickupSeq: 1,
        atPickupAt: null,
        boardedAt: null,
        hereOpensAt: '2026-12-16T05:26:00+00:00',
        absentOpensAt: '2026-12-16T05:46:00+00:00',
        codeState: null,
        rider: null,
      },
      {
        bookingId: '3d1f6a1e-0000-4000-8000-000000000002',
        status: 'no_show',
        pickupSeq: null,
        atPickupAt: '2026-12-16T05:41:00+00:00',
        boardedAt: null,
        hereOpensAt: '2026-12-16T05:26:00+00:00',
        absentOpensAt: '2026-12-16T05:46:00+00:00',
        codeState: null,
        rider: { id: RIDER, firstName: 'Maya', lastName: 'Khoury', verified: true },
      },
    ]);
  });

  it("reads a seat's pickup-code state, and none from an older server or on a seat that is not live", () => {
    const read = (c: unknown) =>
      parseDriverTrip({ ...answer, seats: [{ ...seatAnswer, code_state: c }] })?.seats[0]
        ?.codeState;
    expect(read('open')).toBe('open');
    expect(read('used')).toBe('used');
    expect(read('locked')).toBe('locked');
    expect(read(null)).toBeNull();
    expect(parseDriverTrip({ ...answer, seats: [seatAnswer] })?.seats[0]?.codeState).toBeNull();
    // Only the state reaches the app: never a code, however the server is read.
    const keys = Object.keys(
      parseDriverTrip({ ...answer, seats: [{ ...seatAnswer, code_state: 'open', code: '4821' }] })
        ?.seats[0] ?? {},
    );
    expect(keys).not.toContain('code');
  });

  it("reads a seat's rider as the person fields, null across a block, and drops any other key of it", () => {
    const rider = { id: RIDER, first_name: 'Maya', last_name: 'Khoury', verified: false };
    const read = (r: unknown) =>
      parseDriverTrip({ ...answer, seats: [{ ...seatAnswer, rider: r }] })?.seats[0]?.rider;
    expect(read(rider)).toEqual({
      id: RIDER,
      firstName: 'Maya',
      lastName: 'Khoury',
      verified: false,
    });
    expect(read(null)).toBeNull();
    // An older server sends no key: no rider, and the seat still reads.
    expect(parseDriverTrip({ ...answer, seats: [seatAnswer] })?.seats[0]?.rider).toBeNull();
    // Nothing beyond the four person fields reaches the app, whatever the server sends.
    expect(read({ ...rider, email: 'maya@demo.usj.test', badge: 'student' })).toEqual({
      id: RIDER,
      firstName: 'Maya',
      lastName: 'Khoury',
      verified: false,
    });
    for (const bad of [
      { ...rider, id: 'maya' },
      { ...rider, first_name: '' },
      { ...rider, last_name: undefined },
      { ...rider, verified: 'yes' },
      'Maya Khoury',
      [],
    ]) {
      expect(parseDriverTrip({ ...answer, seats: [{ ...seatAnswer, rider: bad }] })).toBeNull();
    }
  });

  it("reads the driver's Start trip tap (driver_started_at); absent or null is null", () => {
    const at = '2026-12-16T05:32:00+00:00';
    expect(parseDriverTrip({ ...answer, driver_started_at: at })?.driverStartedAt).toBe(at);
    expect(parseDriverTrip({ ...answer, driver_started_at: null })?.driverStartedAt).toBeNull();
    expect(parseDriverTrip(answer)?.driverStartedAt).toBeNull();
    expect(parseDriverTrip({ ...answer, driver_started_at: 'soon' })).toBeNull();
  });

  it('is null for a malformed trip-day key, and drops a seat key the screens do not use', () => {
    for (const bad of [
      { ...answer, boarding_at: 'soon' },
      { ...answer, started_at: 7 },
      { ...answer, seats: [{ ...seatAnswer, status: 'flying' }] },
      { ...answer, seats: [{ ...seatAnswer, booking_id: 'b1' }] },
      { ...answer, seats: [{ ...seatAnswer, here_opens_at: null }] },
      { ...answer, seats: [{ ...seatAnswer, absent_opens_at: undefined }] },
      { ...answer, seats: [{ ...seatAnswer, pickup_seq: -1 }] },
      { ...answer, seats: [{ ...seatAnswer, code_state: 'maybe' }] },
      { ...answer, seats: 'one' },
    ]) {
      expect(parseDriverTrip(bad)).toBeNull();
    }
    const parsed = parseDriverTrip({
      ...answer,
      seats: [{ ...seatAnswer, lat: 1, lng: 2, passenger_id: BOOKING }],
    });
    expect(Object.keys(parsed?.seats[0] ?? {})).toEqual([
      'bookingId',
      'status',
      'pickupSeq',
      'atPickupAt',
      'boardedAt',
      'hereOpensAt',
      'absentOpensAt',
      'codeState',
      'rider',
    ]);
  });

  it('reads a trip from the campus, with no promise and no route yet', () => {
    const parsed = parseDriverTrip({
      ...answer,
      direction: 'from_campus',
      latest_arrival_at: null,
      planned_arrival_at: null,
      route: null,
      route_status: 'estimated',
      notes: 'Blue car',
    });
    expect(parsed).toMatchObject({
      direction: 'from_campus',
      latestArrivalAt: null,
      plannedArrivalAt: null,
      route: null,
      routeStatus: 'estimated',
      notes: 'Blue car',
    });
  });

  it('reads instants with microseconds or another offset, as Postgres may write them', () => {
    const parsed = parseDriverTrip({
      ...answer,
      departure_at: '2026-12-16T07:30:00.123456+02:00',
      stops: [{ ...stops[0], eta_at: '2026-12-16T05:30:00.5+00:00' }],
    });
    expect(parsed?.departureAt).toBe('2026-12-16T07:30:00.123456+02:00');
    expect(parsed?.stops[0]?.etaAt).toBe('2026-12-16T05:30:00.5+00:00');
  });

  it('drops the keys the screens do not use', () => {
    const parsed = parseDriverTrip({ ...answer, home_pin: { lat: 1, lng: 2 }, role: 'student' });
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed ?? {})).not.toContain('home_pin');
    expect(Object.keys(parsed ?? {})).not.toContain('role');
    expect(Object.keys(parsed ?? {})).not.toContain('co_riders');
  });

  it("is null for another relation's answer or a malformed one", () => {
    for (const bad of [
      null,
      [],
      { ...answer, relation: 'requester' },
      { ...answer, relation: undefined },
      { ...answer, id: 'trip-1' },
      { ...answer, status: 'flying' },
      { ...answer, direction: 'campus_to_campus' },
      { ...answer, seats_total: 5 },
      { ...answer, seats_left: -1 },
      { ...answer, seats_left: 4 },
      { ...answer, departure_at: 'soon' },
      // A trip to the campus always carries its promise, and one from it never does (trips_promise_chk).
      { ...answer, latest_arrival_at: null },
      { ...answer, direction: 'from_campus' },
      { ...answer, campus: { id: CAMPUS, code: 'CST' } },
      { ...answer, driver: { ...answer.driver, verified: 'yes' } },
      { ...answer, stops: [{ ...stops[0], kind: 'campus' }] },
      { ...answer, stops: [{ ...stops[0], point: { lat: 'north', lng: 35 } }] },
      { ...answer, pending_requests_count: -1 },
    ]) {
      expect(parseDriverTrip(bad)).toBeNull();
    }
  });
});
