// The Navigate hand-off (04 §4.4; B38): the URLs that give a trip's remaining stops to Google Maps, Waze or
// any Android map app. We build no turn-by-turn navigation ourselves. Pure: nothing here opens a URL, reads
// a position or logs.
// - Only coordinates leave the phone, never a stop's label (a member's name stays in the app; 04 §4.4.2):
//   the label is for our own sheet ("Waze, next stop: {label}"), and the geo: intent's label is the fixed
//   "Next stop".
// - Coordinates are written to 5 decimals (about 1 m), the precision 04 §4.4.2 gives.
// - The query is encoded by hand, so "," is %2C and "|" is %7C whatever the JS engine's URLSearchParams
//   does (04 §4.4.2's sketch used URLSearchParams; the result is the same string).

/** A stop of the trip, in route order (from `get_navigation_stops`, 03 §4.7). */
export type NavStop = { lat: number; lng: number; label: string };

/** Google's documented limits: 3 waypoints in a mobile browser, 9 otherwise (04 §4.4.1). */
const MAX_WAYPOINTS = { browser: 3, app: 9 } as const;

function coordinate(stop: NavStop): string {
  const { lat, lng } = stop;
  const valid =
    Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (!valid) throw new Error('invalid_stop');
  return `${lat.toFixed(5)},${lng.toFixed(5)}`;
}

/**
 * Google Maps' universal directions URL with every remaining stop it can take: the last stop is the
 * destination and the ones before it are waypoints, in order. A list longer than the limit is cut after the
 * limit, never in the middle, so no stop is skipped: `covers` says how many stops the URL holds, and the
 * sheet asks the driver to tap Navigate again for the rest.
 */
export function googleMapsUrl(
  remaining: readonly NavStop[],
  browserOnly: boolean,
): { url: string; covers: number } {
  if (remaining.length === 0) throw new Error('no_stops');
  const max = browserOnly ? MAX_WAYPOINTS.browser : MAX_WAYPOINTS.app;
  const points = remaining.slice(0, max + 1).map(coordinate);
  const destination = points[points.length - 1] ?? '';
  const params: [string, string][] = [
    ['api', '1'],
    ['destination', destination],
    ['travelmode', 'driving'],
    ['dir_action', 'navigate'],
  ];
  if (points.length > 1) params.push(['waypoints', points.slice(0, -1).join('|')]);
  const query = params.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
  return { url: `https://www.google.com/maps/dir/?${query}`, covers: points.length };
}

/** Waze takes one point: the next stop, and it starts navigating at once. */
export function wazeUrl(next: NavStop): string {
  return `https://waze.com/ul?ll=${encodeURIComponent(coordinate(next))}&navigate=yes&utm_source=cousj`;
}

/** Android's standard geo: intent, for any installed map app (Android only; 04 §4.4). */
export function geoIntentUrl(next: NavStop): string {
  return `geo:0,0?q=${coordinate(next)}(Next%20stop)`;
}

/**
 * Google Maps with its traffic layer, centred on the trip's campus (05 M36). Only ever a campus: a public place, so
 * no member's stop or position goes to Google.
 */
export function campusTrafficUrl(campus: { lat: number; lng: number }): string {
  const center = encodeURIComponent(`${campus.lat.toFixed(5)},${campus.lng.toFixed(5)}`);
  return `https://www.google.com/maps/@?api=1&map_action=map&center=${center}&zoom=12&layer=traffic`;
}
