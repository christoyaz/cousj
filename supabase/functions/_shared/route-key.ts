// private.route_cache's key (02 §6.2.4; 04 §3.3.5): the profile, the stops in order at 5 decimals and the OSRM
// dataset version, hashed, so the key shows no coordinate. OSRM's routes are free-flow, so no time of day is in it.
// Shared by trip-quote (read) and the demo seed (write).
import type { LngLat } from './geo.ts';

export async function routeKey(stops: LngLat[], datasetVersion: string): Promise<string> {
  const text = JSON.stringify([
    'driving',
    stops.map(([lng, lat]) => [lng.toFixed(5), lat.toFixed(5)]),
    datasetVersion,
  ]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
