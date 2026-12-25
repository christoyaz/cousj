// What M20's small map draws (05 M20 "a small map of the route before any passenger"; B28): the quote's route as
// one piece, the driver's start on a trip to the campus, and the campus. No stop is drawn: no passenger is on the
// trip yet. A route that does not decode is left out, never drawn wrong. Pure.
import { decodePolyline } from '../../lib/polyline';
import type { TripMapData } from '../../map';
import type { PublishForm } from './form';

export interface PublishMapInput {
  direction: PublishForm['direction'];
  /** The driver's own point (the form's). */
  place: { lat: number; lng: number } | null;
  /** The quote's route as an encoded polyline, or null when none came. */
  route: string | null;
  /** The chosen campus's code and point; undefined until its point is read. */
  campus: { code: string; at: { lat: number; lng: number } } | undefined;
}

/** The map's data, or null while the campus has no point or the form no start. */
export function publishRouteMap({
  direction,
  place,
  route,
  campus,
}: PublishMapInput): TripMapData | null {
  if (campus === undefined || place === null) return null;
  const points = route === null ? null : decodePolyline(route);
  return {
    parts: points === null ? [] : [points],
    // RouteMap marks the driver's start only on a trip to the campus (a trip from it starts at the campus).
    ...(direction === 'to_campus' ? { departure: { lat: place.lat, lng: place.lng } } : {}),
    stops: [],
    campus: { at: { lat: campus.at.lat, lng: campus.at.lng }, code: campus.code },
  };
}
