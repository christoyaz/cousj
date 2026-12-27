// The demo's saved routes (design 04 §3.3.5; B15): reads demo-routes.sql's row on standard input, asks the route
// server for each pair in both directions, and prints the SQL that pins them in private.route_cache under the key
// trip-quote reads by. infra/scripts/demo-reset.sh runs it in a container that reaches the route server only for this.
// A saved route is served without the snap check, so a place further than route.max_snap_m from a road is left out.
// It prints nothing but the SQL; an error says no coordinate.
import { simplify, type LngLat } from '../../supabase/functions/_shared/geo.ts';
import { routeKey } from '../../supabase/functions/_shared/route-key.ts';

export interface RouteInput {
  version: string;
  max_snap_m: number;
  tolerance_m: number;
  pairs: { place: LngLat; campus: LngLat }[];
}
export interface Route {
  distance: number;
  duration: number;
  legs: { distance: number; duration: number }[];
  line: LngLat[];
}
/** The route server's two calls. null is its answer "no road fits"; any other fault throws. */
export interface RouteServer {
  nearest(point: LngLat): Promise<number | null>;
  route(points: LngLat[]): Promise<Route | null>;
}

// The server's codes for "no road fits".
const NO_ROAD = new Set(['NoRoute', 'NoSegment']);

export function routeServer(origin: string, get: typeof fetch = fetch): RouteServer {
  const ask = async <T>(path: string): Promise<T | null> => {
    // One retry when the connection itself fails: the server closes it after some hundreds of requests.
    const send = () => get(`${origin}${path}`, { signal: AbortSignal.timeout(5_000) });
    const response = await send().catch(send);
    const body = (await response.json()) as { code?: string };
    if (body.code !== undefined && NO_ROAD.has(body.code)) return null;
    // Never the path: it holds the points.
    if (!response.ok || body.code !== 'Ok') throw new Error('demo routes: the route server failed');
    return body as T;
  };
  const coords = (points: LngLat[]): string => points.map((p) => p.join()).join(';');
  return {
    async nearest(point) {
      const body = await ask<{ waypoints: [{ distance: number }] }>(
        `/nearest/v1/driving/${coords([point])}?number=1`,
      );
      return body === null ? null : body.waypoints[0].distance;
    },
    async route(points) {
      const body = await ask<{
        routes: [Omit<Route, 'line'> & { geometry: { coordinates: LngLat[] } }];
      }>(`/route/v1/driving/${coords(points)}?overview=full&geometries=geojson`);
      if (body === null) return null;
      const { distance, duration, legs, geometry } = body.routes[0];
      return { distance, duration, legs, line: geometry.coordinates };
    },
  };
}

const HEADER = '-- CoUSJ saved demo routes';
// trip-quote's own rule: no other value is ever looked up.
const DATASET = /^[A-Za-z0-9._:-]{1,64}$/;

const text = (value: unknown): string => `'${JSON.stringify(value).replaceAll("'", "''")}'`;

export async function demoRoutesSql(
  input: RouteInput,
  server: RouteServer,
): Promise<{ sql: string; saved: number; skipped: number }> {
  if (input.version === 'unset' || !DATASET.test(input.version)) {
    return { sql: `${HEADER}: none, no routing dataset is recorded\n`, saved: 0, skipped: 0 };
  }
  const snaps = new Map<string, number>();
  // By key: two places at one point are one saved route, and the insert may name a key only once.
  const rows = new Map<string, string>();
  let skipped = 0;
  for (const { place, campus } of input.pairs) {
    let snap = snaps.get(place.join());
    if (snap === undefined) {
      snap = (await server.nearest(place)) ?? Infinity;
      snaps.set(place.join(), snap);
    }
    for (const ends of [
      [place, campus],
      [campus, place],
    ]) {
      const route = snap > input.max_snap_m ? null : await server.route(ends);
      if (route === null) {
        skipped += 1;
        continue;
      }
      // Rounded as trip-quote rounds a fresh answer: whole metres, seconds rounded up.
      const distance = Math.round(route.distance);
      const duration = Math.ceil(route.duration);
      const line = { type: 'LineString', coordinates: simplify(route.line, input.tolerance_m) };
      const legs = route.legs.map((l) => ({
        distance_m: Math.round(l.distance),
        duration_s: Math.ceil(l.duration),
      }));
      const key = await routeKey(ends, input.version);
      rows.set(
        key,
        `('${key}', extensions.st_setsrid(extensions.st_geomfromgeojson(${text(line)}), 4326)::extensions.geography, ${String(distance)}, ${String(duration)}, ${text(legs)}::jsonb, 'osrm', true)`,
      );
    }
  }
  if (rows.size === 0) throw new Error('demo routes: no route could be saved');
  const sql = `${HEADER}
begin;
delete from private.route_cache where pinned;
insert into private.route_cache (key, route_line, distance_m, duration_s, legs, source, pinned) values
${[...rows.values()].join(',\n')}
on conflict (key) do update set route_line = excluded.route_line, distance_m = excluded.distance_m,
  duration_s = excluded.duration_s, legs = excluded.legs, source = excluded.source, computed_at = now(), pinned = true;
commit;
`;
  return { sql, saved: rows.size, skipped };
}

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const origin = process.argv[2];
  if (origin === undefined)
    throw new Error('usage: demo-routes.ts <route server origin> < in.json');
  let body = '';
  for await (const chunk of process.stdin) body += String(chunk);
  const out = await demoRoutesSql(JSON.parse(body) as RouteInput, routeServer(origin));
  process.stdout.write(out.sql);
  process.stderr.write(
    `demo routes: ${String(out.saved)} to save, ${String(out.skipped)} left out\n`,
  );
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
