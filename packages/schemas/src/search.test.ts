// B30's two search reads (02 §7.1; 03 §4.4 as built; 04 §2.5; 08 V-9): search_trips' ranked rows and
// get_my_recent_campuses' list, as 20261128180000_b30_search_trips.sql and 20261128190000_b30_stop_view.sql build
// them. A malformed answer is null. A row keeps the server's order and carries no driver id; a pickup or drop-off
// is an area or a point, never both, so the map can never draw a passenger's exact point from an area row.
import { describe, expect, it } from 'vitest';
import { parseRecentCampuses, parseSearchAnswer, parseSearchTrips } from '../index.ts';

const tripId = '30000000-0000-4000-8000-000000000001';
const otherTripId = '30000000-0000-4000-8000-000000000002';
const campusId = '0d000000-0000-4000-8000-000000000001';

// A to-campus row in the default `area` mode, with a fictitious driver persona.
const toRow = {
  trip_id: tripId,
  route_version: 1,
  direction: 'to_campus',
  campus_id: campusId,
  departure_at: '2026-12-14T07:20:00+02:00',
  latest_arrival_at: '2026-12-14T08:00:00+02:00',
  seats_left: 2,
  home_label: 'Jounieh – Kaslik',
  route: 'wyzmEssnyE_@?',
  driver: { first_name: 'Maya', last_name: 'Khoury', verified: true },
  est_detour_s: 214,
  time_delta_s: -600,
  route_fraction: 0.4213,
  est_pickup_eta_at: '2026-12-14T07:35:00+02:00',
  stops: [
    { seq: 0, kind: 'origin', label: 'Jounieh – Kaslik', point: { lat: 33.979, lng: 35.6195 } },
    {
      kind: 'pickup',
      centre: { lat: 33.956335, lng: 35.6044 },
      radius_m: 500,
      count: 2,
      locality: 'Zouk Mosbeh',
    },
    { seq: 2, kind: 'destination', label: 'CST Mar Roukoz', point: { lat: 33.8712, lng: 35.5634 } },
  ],
};

// A from-campus row in the `snapped` mode: no promise, no pickup estimate.
const fromRow = {
  ...toRow,
  trip_id: otherTripId,
  direction: 'from_campus',
  latest_arrival_at: null,
  est_pickup_eta_at: null,
  driver: { first_name: 'Karim', last_name: 'Haddad', verified: false },
  stops: [
    { seq: 0, kind: 'origin', label: 'CST Mar Roukoz', point: { lat: 33.8712, lng: 35.5634 } },
    { kind: 'dropoff', point: { lat: 33.9555, lng: 35.6052 }, locality: null },
    {
      seq: 2,
      kind: 'destination',
      label: 'Jounieh – Kaslik',
      point: { lat: 33.979, lng: 35.6195 },
    },
  ],
};

const parsedTo = {
  tripId,
  routeVersion: 1,
  direction: 'to_campus',
  campusId,
  departureAt: '2026-12-14T07:20:00+02:00',
  latestArrivalAt: '2026-12-14T08:00:00+02:00',
  seatsLeft: 2,
  homeLabel: 'Jounieh – Kaslik',
  seriesWeekdays: null,
  routeParts: ['wyzmEssnyE_@?'],
  driver: { firstName: 'Maya', lastName: 'Khoury', verified: true },
  estDetourS: 214,
  timeDeltaS: -600,
  routeFraction: 0.4213,
  estPickupEtaAt: '2026-12-14T07:35:00+02:00',
  stops: [
    {
      type: 'end',
      seq: 0,
      kind: 'origin',
      label: 'Jounieh – Kaslik',
      point: { lat: 33.979, lng: 35.6195 },
    },
    {
      type: 'area',
      kind: 'pickup',
      centre: { lat: 33.956335, lng: 35.6044 },
      radiusM: 500,
      count: 2,
      locality: 'Zouk Mosbeh',
    },
    {
      type: 'end',
      seq: 2,
      kind: 'destination',
      label: 'CST Mar Roukoz',
      point: { lat: 33.8712, lng: 35.5634 },
    },
  ],
};

describe('parseSearchTrips', () => {
  it("reads the weekdays of the trip's own series, null for a one-off trip or a server that sends none (B29)", () => {
    expect(
      parseSearchTrips([{ ...toRow, series_weekdays: [1, 3, 5] }])?.[0]?.seriesWeekdays,
    ).toEqual([1, 3, 5]);
    expect(parseSearchTrips([{ ...toRow, series_weekdays: null }])?.[0]?.seriesWeekdays).toBeNull();
    expect(parseSearchTrips([toRow])?.[0]?.seriesWeekdays).toBeNull();
  });

  it('refuses weekdays that are not 1 to 7, or empty (a malformed answer is null)', () => {
    for (const bad of [[0], [8], [], [1.5], ['1']]) {
      expect(parseSearchTrips([{ ...toRow, series_weekdays: bad }])).toBeNull();
    }
  });

  it('reads a to-campus row in the area mode', () => {
    expect(parseSearchTrips([toRow])).toEqual([parsedTo]);
  });

  it('reads a from-campus row with a snapped or exact point, and keeps the server order', () => {
    const rows = parseSearchTrips([fromRow, toRow]);
    expect(rows?.map((r) => r.tripId)).toEqual([otherTripId, tripId]);
    expect(rows?.[0]).toMatchObject({
      direction: 'from_campus',
      latestArrivalAt: null,
      estPickupEtaAt: null,
      driver: { firstName: 'Karim', lastName: 'Haddad', verified: false },
    });
    expect(rows?.[0]?.stops[1]).toEqual({
      type: 'point',
      kind: 'dropoff',
      point: { lat: 33.9555, lng: 35.6052 },
      locality: null,
    });
  });

  it('reads no result as an empty list', () => {
    expect(parseSearchTrips([])).toEqual([]);
  });

  it('reads a to-campus row whose trip has no route duration (no pickup estimate)', () => {
    expect(
      parseSearchTrips([{ ...toRow, est_pickup_eta_at: null }])?.[0]?.estPickupEtaAt,
    ).toBeNull();
  });

  it('reads an end with no point, as the column allows', () => {
    const stops = [{ ...toRow.stops[0], point: null }, toRow.stops[1], toRow.stops[2]];
    expect(parseSearchTrips([{ ...toRow, stops }])?.[0]?.stops[0]).toMatchObject({ point: null });
  });

  it('keeps no driver id, role, faculty or date about the mark, even if the server sent one', () => {
    const answer = [
      {
        ...toRow,
        driver_id: '5b000000-0000-4000-8000-000000000001',
        driver: {
          ...toRow.driver,
          id: '5b000000-0000-4000-8000-000000000001',
          role: 'student',
          faculty: 'FTEST',
          verified_at: '2026-11-20T10:00:00+02:00',
        },
      },
    ];
    const text = JSON.stringify(parseSearchTrips(answer));
    for (const dropped of [
      '5b000000',
      'student',
      'FTEST',
      '2026-11-20',
      'driver_id',
      'role',
      'faculty',
    ]) {
      expect(text).not.toContain(dropped);
    }
  });

  it('refuses a pickup or drop-off that carries both an area and a point', () => {
    const leaky = { ...toRow.stops[1], point: { lat: 33.9561, lng: 35.6044 } };
    expect(
      parseSearchTrips([{ ...toRow, stops: [toRow.stops[0], leaky, toRow.stops[2]] }]),
    ).toBeNull();
  });

  it('refuses a pickup or drop-off with an owner, a label, a seq or a time', () => {
    for (const extra of [
      { user_id: '5b000000-0000-4000-8000-000000000001' },
      { label: 'Home' },
      { seq: 1 },
      { eta_at: '2026-12-14T07:35:00+02:00' },
    ]) {
      const stop = { ...toRow.stops[1], ...extra };
      expect(
        parseSearchTrips([{ ...toRow, stops: [toRow.stops[0], stop, toRow.stops[2]] }]),
      ).toBeNull();
    }
  });

  it('refuses stops that do not run from the origin to the destination', () => {
    const [origin, area, destination] = toRow.stops;
    for (const stops of [
      [],
      [origin],
      [area, origin, destination],
      [origin, destination, area],
      [destination, origin],
      [origin, { ...origin, seq: 1 }, destination],
    ]) {
      expect(parseSearchTrips([{ ...toRow, stops }])).toBeNull();
    }
  });

  it('refuses an area that is not a circle a stop is in', () => {
    for (const bad of [{ radius_m: 0 }, { radius_m: 12.5 }, { count: 0 }, { count: 1.5 }]) {
      const stop = { ...toRow.stops[1], ...bad };
      expect(
        parseSearchTrips([{ ...toRow, stops: [toRow.stops[0], stop, toRow.stops[2]] }]),
      ).toBeNull();
    }
  });

  it('refuses a coordinate outside the sphere', () => {
    for (const point of [
      { lat: 91, lng: 35.6 },
      { lat: 33.9, lng: 181 },
      { lat: '33.9', lng: 35.6 },
    ]) {
      const stop = { ...toRow.stops[0], point };
      expect(
        parseSearchTrips([{ ...toRow, stops: [stop, toRow.stops[1], toRow.stops[2]] }]),
      ).toBeNull();
    }
  });

  it('refuses a row whose times do not fit its direction', () => {
    expect(parseSearchTrips([{ ...toRow, latest_arrival_at: null }])).toBeNull();
    expect(
      parseSearchTrips([{ ...fromRow, latest_arrival_at: '2026-12-14T08:00:00+02:00' }]),
    ).toBeNull();
    expect(
      parseSearchTrips([{ ...fromRow, est_pickup_eta_at: '2026-12-14T07:35:00+02:00' }]),
    ).toBeNull();
  });

  it('refuses a full trip, a negative detour, a fraction off the route or an unknown direction', () => {
    expect(parseSearchTrips([{ ...toRow, seats_left: 0 }])).toBeNull();
    expect(parseSearchTrips([{ ...toRow, est_detour_s: -1 }])).toBeNull();
    expect(parseSearchTrips([{ ...toRow, route_fraction: 1.01 }])).toBeNull();
    expect(parseSearchTrips([{ ...toRow, direction: 'campus_to_campus' }])).toBeNull();
  });

  it('refuses a trip or campus id that is not a uuid, an empty route or a time without its offset', () => {
    expect(parseSearchTrips([{ ...toRow, trip_id: 'trip-1' }])).toBeNull();
    expect(parseSearchTrips([{ ...toRow, campus_id: 'CST' }])).toBeNull();
    expect(parseSearchTrips([{ ...toRow, route: '' }])).toBeNull();
    expect(parseSearchTrips([{ ...toRow, departure_at: '2026-12-14T07:20:00' }])).toBeNull();
  });

  /** The row as B33 part 2d sends it: no `route` key. */
  function withoutRoute(row: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'route'));
  }

  // B33 part 2d (doc item 19 (f), the route cut) replaces `route` with `route_parts`: the line minus each rider's
  // stop circle, one or more encoded polylines in the trip's order. Until it lands the server sends `route`.
  it('reads the cut route as its parts, in order, and the whole route as one part', () => {
    const cutRow = withoutRoute(toRow);
    const cut = parseSearchTrips([{ ...cutRow, route_parts: ['wyzmEs', 'snyE_@?'] }]);
    expect(cut?.[0]?.routeParts).toEqual(['wyzmEs', 'snyE_@?']);
    expect(parseSearchTrips([toRow])?.[0]?.routeParts).toEqual(['wyzmEssnyE_@?']);
  });

  it('refuses a row with no route, both forms, no part or an empty part', () => {
    const cutRow = withoutRoute(toRow);
    expect(parseSearchTrips([cutRow])).toBeNull();
    expect(parseSearchTrips([{ ...toRow, route_parts: ['wyzmEs'] }])).toBeNull();
    expect(parseSearchTrips([{ ...cutRow, route_parts: [] }])).toBeNull();
    expect(parseSearchTrips([{ ...cutRow, route_parts: ['wyzmEs', ''] }])).toBeNull();
    expect(parseSearchTrips([{ ...cutRow, route_parts: 'wyzmEs' }])).toBeNull();
  });

  it('refuses more than 20 rows (08 V-1) and the same trip twice', () => {
    const many = Array.from({ length: 21 }, (_, i) => ({
      ...toRow,
      trip_id: `30000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    }));
    expect(parseSearchTrips(many.slice(0, 20))).toHaveLength(20);
    expect(parseSearchTrips(many)).toBeNull();
    expect(parseSearchTrips([toRow, toRow])).toBeNull();
  });

  it('refuses an answer that is not a list', () => {
    for (const answer of [null, undefined, 'x', { results: [toRow] }, toRow]) {
      expect(parseSearchTrips(answer)).toBeNull();
    }
  });
});

describe('the refined fields and parseSearchAnswer (B30 part 2; 04 §2.5)', () => {
  const refinedFields = { detour_s: 240, detour_min_display: 4, breaks_promise: false };

  it('reads the refined detour, its minutes and the promise flag when the row carries them, none when it does not', () => {
    const [refined] = parseSearchTrips([{ ...toRow, ...refinedFields }]) ?? [];
    expect(refined).toMatchObject({ detourS: 240, detourMinDisplay: 4, breaksPromise: false });
    const [plain] = parseSearchTrips([toRow]) ?? [];
    expect(plain).toEqual(parsedTo);
    expect('detourS' in (plain ?? {})).toBe(false);
  });

  it('refuses a row with only some of the three, or a negative or fractional number', () => {
    for (const bad of [
      { detour_s: 240 },
      { detour_s: 240, detour_min_display: 4 },
      { ...refinedFields, detour_s: -1 },
      { ...refinedFields, detour_min_display: 1.5 },
      { ...refinedFields, breaks_promise: 'no' },
    ])
      expect(parseSearchTrips([{ ...toRow, ...bad }])).toBeNull();
  });

  it('reads the function answer: its mode and the rows in the server order', () => {
    const answer = parseSearchAnswer({
      mode: 'refined',
      results: [{ ...fromRow }, { ...toRow, ...refinedFields }],
    });
    expect(answer?.mode).toBe('refined');
    expect(answer?.trips.map((t) => t.tripId)).toEqual([fromRow.trip_id, tripId]);
    expect(parseSearchAnswer({ mode: 'estimates_only', results: [] })).toEqual({
      mode: 'estimates_only',
      trips: [],
    });
  });

  it('refuses an answer of another shape, mode or rows', () => {
    for (const bad of [
      null,
      [],
      { results: [] },
      { mode: 'exact', results: [] },
      { mode: 'refined' },
      { mode: 'refined', results: 'x' },
      { mode: 'refined', results: [{ ...toRow, stops: [] }] },
      { mode: 'refined', results: [], extra: 1 },
    ])
      expect(parseSearchAnswer(bad)).toBeNull();
  });
});

describe('parseRecentCampuses', () => {
  const second = '0d000000-0000-4000-8000-000000000002';

  it('reads up to three campuses, newest first, in the server order', () => {
    expect(
      parseRecentCampuses([
        { campus_id: second, last_chosen_at: '2026-12-08T09:00:00+02:00' },
        { campus_id: campusId, last_chosen_at: '2026-12-01T09:00:00+02:00' },
      ]),
    ).toEqual([
      { campusId: second, lastChosenAt: '2026-12-08T09:00:00+02:00' },
      { campusId, lastChosenAt: '2026-12-01T09:00:00+02:00' },
    ]);
    expect(parseRecentCampuses([])).toEqual([]);
  });

  it('refuses more than three, the same campus twice, or a malformed row', () => {
    const row = (id: string) => ({ campus_id: id, last_chosen_at: '2026-12-08T09:00:00+02:00' });
    expect(
      parseRecentCampuses([
        row(campusId),
        row(second),
        row('0d000000-0000-4000-8000-000000000003'),
        row('0d000000-0000-4000-8000-000000000004'),
      ]),
    ).toBeNull();
    expect(parseRecentCampuses([row(campusId), row(campusId)])).toBeNull();
    expect(
      parseRecentCampuses([{ campus_id: 'CST', last_chosen_at: '2026-12-08T09:00:00+02:00' }]),
    ).toBeNull();
    expect(parseRecentCampuses([{ campus_id: campusId, last_chosen_at: 'yesterday' }])).toBeNull();
    expect(parseRecentCampuses(null)).toBeNull();
  });
});

// B76 (X4): a prospect's card is built from the row, so the driver carries the counts and the grouped average.
describe('search rows: ratings and reliability', () => {
  it('reads them on the driver', () => {
    const driver = {
      ...toRow.driver,
      reliability: { late_cancellations: 0, no_shows: 1, late_arrivals: 0 },
      rating: null,
    };
    expect(parseSearchTrips([{ ...toRow, driver }])?.[0]?.driver).toEqual({
      ...parsedTo.driver,
      reliability: { lateCancellations: 0, noShows: 1, lateArrivals: 0 },
      rating: null,
    });
  });
});
