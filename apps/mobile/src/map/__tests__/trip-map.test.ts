// The map data of M26 and M23 (05 §4.9, M26, M23; 08 V-9; JD1): what each viewer's map draws, from the trip the
// screen already holds. Pure. A rider's stop other than the viewer's own is never a marker before acceptance.
import type { DriverTrip, PassengerTrip, RequesterTrip, SearchTrip } from '@cousj/api-client';
import { decodePolyline } from '../../lib/polyline';
import { bookedTripMap, driverTripMap, requesterTripMap, searchTripMap } from '../trip-map';

const KASLIK = { lat: 33.9822, lng: 35.6178 };
const CST = { lat: 33.8653, lng: 35.5632 };
const MINE = { lat: 33.96512, lng: 35.61234 };
const OTHER = { lat: 33.91, lng: 35.59 };
// Two pieces of one route, as B33 part 2d cuts it around a rider's circle.
const PART_A = 'wyzmEssnyE_@?';
const PART_B = '_p~iF~ps|U_ulLnnqC';

const end = (kind: 'origin' | 'destination', point: { lat: number; lng: number } | null) => ({
  kind,
  label: kind,
  point,
});

const requester = (over: Partial<RequesterTrip> = {}): RequesterTrip =>
  ({
    relation: 'requester',
    direction: 'to_campus',
    campus: { id: 'c', code: 'CST', shortName: 'CST Mar Roukoz' },
    routeParts: [PART_A, PART_B],
    ends: [end('origin', KASLIK), end('destination', CST)],
    stops: [
      { type: 'area', kind: 'pickup', centre: OTHER, radiusM: 500, count: 1, locality: null },
      { type: 'point', kind: 'pickup', point: OTHER, locality: null },
    ],
    myRequest: { id: 'r', pickupLabel: 'Zouk', pickup: MINE, note: null, expiresAt: 'x' },
    ...over,
  }) as unknown as RequesterTrip;

const driver = (over: Partial<DriverTrip> = {}): DriverTrip =>
  ({
    relation: 'driver',
    direction: 'to_campus',
    campus: { id: 'c', code: 'CST', shortName: 'CST Mar Roukoz' },
    route: PART_A,
    stops: [
      { seq: 0, kind: 'origin', label: 'Home', point: KASLIK },
      { seq: 1, kind: 'pickup', label: 'A', point: OTHER },
      { seq: 2, kind: 'pickup', label: 'B', point: null },
      { seq: 3, kind: 'destination', label: 'CST', point: CST },
    ],
    ...over,
  }) as unknown as DriverTrip;

const search = (over: Partial<SearchTrip> = {}): SearchTrip =>
  ({
    tripId: 't1',
    direction: 'to_campus',
    routeParts: [PART_A],
    stops: [
      { type: 'end', seq: 0, kind: 'origin', label: 'x', point: KASLIK },
      { type: 'area', kind: 'pickup', centre: OTHER, radiusM: 500, count: 1, locality: null },
      { type: 'end', seq: 9, kind: 'destination', label: 'y', point: CST },
    ],
    ...over,
  }) as unknown as SearchTrip;

describe('driverTripMap (the driver sees exact stops, 08 V-4)', () => {
  it('draws the route, the start, the numbered pickups that have a point, and the campus', () => {
    const map = driverTripMap(driver());
    expect(map?.parts).toEqual([decodePolyline(PART_A)]);
    expect(map?.departure).toEqual(KASLIK);
    expect(map?.stops).toEqual([{ at: OTHER, n: 1 }]);
    expect(map?.campus).toEqual({ at: CST, code: 'CST' });
  });

  it('a trip from the campus has no start marker; its campus is the origin', () => {
    const stops = [
      { seq: 0, kind: 'origin', label: 'CST', point: CST },
      { seq: 1, kind: 'dropoff', label: 'A', point: OTHER },
    ];
    const map = driverTripMap(driver({ direction: 'from_campus', stops } as Partial<DriverTrip>));
    expect(map?.departure).toBeUndefined();
    expect(map?.campus.at).toEqual(CST);
    expect(map?.stops).toEqual([{ at: OTHER, n: 1 }]);
  });

  it('draws no line before the route is known or when it does not decode; no map with no campus point', () => {
    expect(driverTripMap(driver({ route: null }))?.parts).toEqual([]);
    expect(driverTripMap(driver({ route: '!!!' }))?.parts).toEqual([]);
    const stops = [{ seq: 0, kind: 'origin', label: 'H', point: KASLIK }];
    expect(driverTripMap(driver({ stops } as Partial<DriverTrip>))).toBeNull();
  });
});

describe('requesterTripMap (a pending request: V-9, one own pin)', () => {
  it('draws each piece as its own line, the start, my pin and the campus, and no other rider', () => {
    const map = requesterTripMap(requester());
    expect(map?.parts).toEqual([decodePolyline(PART_A), decodePolyline(PART_B)]);
    expect(map?.departure).toEqual(KASLIK);
    expect(map?.myStop).toEqual(MINE);
    expect(map?.campus).toEqual({ at: CST, code: 'CST' });
    expect(map?.stops).toEqual([]);
    expect(JSON.stringify(map)).not.toContain(String(OTHER.lat));
  });

  it('a trip from the campus has no start marker; with no campus point there is no map', () => {
    const ends = [end('origin', CST), end('destination', KASLIK)];
    const from = requesterTripMap(requester({ direction: 'from_campus', ends } as never));
    expect(from?.departure).toBeUndefined();
    expect(from?.campus.at).toEqual(CST);
    const noCampus = [end('origin', KASLIK), end('destination', null)];
    expect(requesterTripMap(requester({ ends: noCampus } as never))).toBeNull();
  });
});

describe('bookedTripMap (a seat: the route, the start and the campus; no rider stop yet)', () => {
  it('draws no stop, even though the booked page carries exact ones', () => {
    const stops = [
      { seq: 0, kind: 'origin', point: KASLIK },
      { seq: 1, kind: 'pickup', point: OTHER },
      { seq: 2, kind: 'destination', point: CST },
    ];
    const page = { direction: 'to_campus', campus: { code: 'CST' }, route: PART_A, stops };
    const map = bookedTripMap(page as unknown as PassengerTrip);
    expect(map).toMatchObject({ departure: KASLIK, campus: { at: CST, code: 'CST' }, stops: [] });
    expect(map?.parts).toEqual([decodePolyline(PART_A)]);
    expect(JSON.stringify(map)).not.toContain(String(OTHER.lat));
  });
});

describe('searchTripMap (M23 and a prospect on M26)', () => {
  it('draws my point and the campus when no row names it, from the campus point (M23, S0-94)', () => {
    expect(searchTripMap([], null, 'CST', MINE, undefined, CST)).toEqual({
      parts: [],
      stops: [],
      myStop: MINE,
      campus: { at: CST, code: 'CST' },
    });
  });

  it('draws the selected line with my searched point and the campus, and no other rider', () => {
    const map = searchTripMap([search()], 't1', 'CST', MINE);
    expect(map?.parts).toEqual([decodePolyline(PART_A)]);
    expect(map?.departure).toEqual(KASLIK);
    expect(map?.myStop).toEqual(MINE);
    expect(map?.campus).toEqual({ at: CST, code: 'CST' });
    expect(map?.stops).toEqual([]);
    expect(JSON.stringify(map)).not.toContain(String(OTHER.lat));
  });

  it("gives each other row its grey line, its driver's start and its chip (07 §5.3)", () => {
    const other = search({ tripId: 't2' });
    const map = searchTripMap([search(), other], 't1', 'CST', MINE, (t) => `chip ${t.tripId}`);
    expect(map?.others).toEqual([{ at: KASLIK, parts: [decodePolyline(PART_A)], text: 'chip t2' }]);
  });

  it("puts another row's circle at the far end from the campus, with no chip for no time", () => {
    const home = search({
      tripId: 't2',
      direction: 'from_campus',
      stops: [
        { type: 'end', ...end('origin', CST) },
        { type: 'end', ...end('destination', OTHER) },
      ] as unknown as SearchTrip['stops'],
    });
    const map = searchTripMap([search(), home], 't1', 'CST', MINE, () => undefined);
    expect(map?.others).toEqual([{ at: OTHER, parts: [decodePolyline(PART_A)] }]);
  });

  it('with nothing selected, only the campus and my point; the campus comes from any row', () => {
    const map = searchTripMap([search()], null, 'CST', MINE);
    expect(map?.parts).toEqual([]);
    expect(map?.departure).toBeUndefined();
    const bare = search({ tripId: 't0', stops: [] });
    expect(searchTripMap([bare, search()], 't0', 'CST', MINE)?.campus.at).toEqual(CST);
    expect(searchTripMap([bare], 't0', 'CST', MINE)).toBeNull();
    expect(searchTripMap([], null, 'CST', MINE)).toBeNull();
  });
});
