// What M26's and M23's map draws (05 §4.9, M26, M23; 08 V-4, V-9; JD1), as plain data for TripRouteMap. Pure.
// The driver sees every stop that has a point, numbered. A pending request or a prospect sees the route, the
// start, the campus and their own pin only: another rider's stop is an area (V-9) and RouteMap draws none. A
// route piece that does not decode is left out, never drawn wrong.
import type { OtherRoute } from './other-layers';
import type { DriverTrip, PassengerTrip, RequesterTrip, SearchTrip } from '@cousj/api-client';
import { decodePolyline } from '../lib/polyline';
import type { LatLng } from './CousjMap';
import type { RouteStop, TripCampus } from './route-layers';

export interface TripMapData {
  /** The route, each piece drawn as its own line; empty while it is not known. */
  parts: readonly (readonly LatLng[])[];
  /** The driver's start; only on a trip to the campus. */
  departure?: LatLng;
  /** Numbered stops the viewer may see exactly (the driver's own trip only). */
  stops: readonly RouteStop[];
  /** The viewer's own pickup or drop-off pin. */
  myStop?: LatLng;
  /** Search results only: the other drivers. */
  others?: readonly OtherRoute[];
  campus: TripCampus;
}

type Direction = 'to_campus' | 'from_campus';
type Point = { lat: number; lng: number } | null | undefined;

const at = (point: Point): LatLng | undefined =>
  point === null || point === undefined ? undefined : { lat: point.lat, lng: point.lng };

function decoded(texts: readonly string[]): LatLng[][] {
  return texts.flatMap((text) => {
    const points = decodePolyline(text);
    return points === null ? [] : [points];
  });
}

/** The end of the trip that is the campus: its destination to the campus, its origin from it. */
const campusKind = (direction: Direction) => (direction === 'to_campus' ? 'destination' : 'origin');

function build(
  direction: Direction,
  code: string,
  campusAt: LatLng | undefined,
  rest: Omit<TripMapData, 'campus' | 'departure'> & { start: LatLng | undefined },
): TripMapData | null {
  if (campusAt === undefined) return null;
  const { start, ...data } = rest;
  return {
    ...data,
    ...(direction === 'to_campus' && start !== undefined ? { departure: start } : {}),
    campus: { at: campusAt, code },
  };
}

/** The driver's page: the exact route and stops (V-4). Null while the campus has no point. */
export function driverTripMap(trip: DriverTrip): TripMapData | null {
  const point = (kind: DriverTrip['stops'][number]['kind']) =>
    at(trip.stops.find((s) => s.kind === kind)?.point);
  const stops = trip.stops
    .filter((s) => s.kind === 'pickup' || s.kind === 'dropoff')
    .flatMap((s, index) => {
      const here = at(s.point);
      return here === undefined ? [] : [{ at: here, n: index + 1 }];
    });
  return build(trip.direction, trip.campus.code, point(campusKind(trip.direction)), {
    parts: trip.route === null ? [] : decoded([trip.route]),
    stops,
    start: point('origin'),
  });
}

/** A pending request's page: the route, the ends, my own pin; the other riders' stops are left out. */
export function requesterTripMap(page: RequesterTrip): TripMapData | null {
  const point = (kind: 'origin' | 'destination') =>
    at(page.ends.find((e) => e.kind === kind)?.point);
  const mine = at(page.myRequest.pickup);
  return build(page.direction, page.campus.code, point(campusKind(page.direction)), {
    parts: decoded(page.routeParts),
    stops: [],
    start: point('origin'),
    ...(mine === undefined ? {} : { myStop: mine }),
  });
}

/**
 * A booked passenger's page: the route, the start and the campus. The numbered stops and the viewer's own pin wait
 * (the page names no stop as the viewer's own), so no rider's stop is drawn.
 */
export function bookedTripMap(page: PassengerTrip): TripMapData | null {
  const point = (kind: PassengerTrip['stops'][number]['kind']) =>
    at(page.stops.find((s) => s.kind === kind)?.point);
  return build(page.direction, page.campus.code, point(campusKind(page.direction)), {
    parts: page.route === null ? [] : decoded([page.route]),
    stops: [],
    start: point('origin'),
  });
}

/**
 * M23's rows, or one row for a prospect on M26: the selected row's route and start, my searched point, and the
 * campus (any row tells it, else `campusPoint`, so the map stays with no match: S0-94). With nothing selected, only
 * those two. Null when neither gives the campus.
 */
export function searchTripMap(
  trips: readonly SearchTrip[],
  selectedTripId: string | null,
  code: string,
  mine: LatLng,
  chipOf: (trip: SearchTrip) => string | undefined = () => undefined,
  campusPoint?: LatLng,
): TripMapData | null {
  const end = (trip: SearchTrip, kind: 'origin' | 'destination') =>
    at(trip.stops.flatMap((s) => (s.type === 'end' && s.kind === kind ? [s.point] : []))[0]);
  const selected = trips.find((t) => t.tripId === selectedTripId);
  const campusAt =
    trips.map((t) => end(t, campusKind(t.direction))).find((point) => point !== undefined) ??
    campusPoint;
  // The other drivers: their line and a circle at their end away from the campus (07 §5.3), with their chip.
  const others = trips.flatMap((trip) => {
    if (trip === selected) return [];
    const at = end(trip, trip.direction === 'to_campus' ? 'origin' : 'destination');
    const text = chipOf(trip);
    if (at === undefined) return [];
    return [{ at, parts: decoded(trip.routeParts), ...(text === undefined ? {} : { text }) }];
  });
  const map = build(selected?.direction ?? trips[0]?.direction ?? 'to_campus', code, campusAt, {
    parts: selected === undefined ? [] : decoded(selected.routeParts),
    stops: [],
    myStop: { lat: mine.lat, lng: mine.lng },
    start: selected === undefined ? undefined : end(selected, 'origin'),
  });
  return map === null || others.length === 0 ? map : { ...map, others };
}
