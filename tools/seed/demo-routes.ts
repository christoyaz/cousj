// The demo's saved routes (design 04 §3.3.5; B15): reads demo-routes.sql's row on standard input, asks the route
// server for each pair in both directions, and prints the SQL that pins them in private.route_cache under the key
// trip-quote reads by. infra/scripts/demo-reset.sh runs it in a container that reaches the route server only for this.
// A saved route is served without the snap check, so a place further than route.max_snap_m from a road is left out.
// It prints nothing but the SQL; an error says no coordinate.
import { simplify, type LngLat } from '../../supabase/functions/_shared/geo.ts';
import { OsrmError, osrmClient, type Osrm } from '../../supabase/functions/_shared/osrm.ts';
import { routeKey } from '../../supabase/functions/_shared/route-key.ts';

export interface RouteInput {
  version: string;
  max_snap_m: number;
  tolerance_m: number;
  pairs: { place: LngLat; campus: LngLat }[];
}
export type RouteServer = Pick<Osrm, 'nearest' | 'route'>;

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
  const rows: string[] = [];
  let skipped = 0;
  for (const { place, campus } of input.pairs) {
    let snap = snaps.get(place.join());
    if (snap === undefined) {
      try {
        snap = await server.nearest(place);
      } catch (error) {
        if (!(error instanceof OsrmError && error.kind === 'no_route')) throw error;
        snap = Infinity;
      }
      snaps.set(place.join(), snap);
    }
    for (const ends of [
      [place, campus],
      [campus, place],
    ]) {
      if (snap > input.max_snap_m) {
        skipped += 1;
        continue;
      }
      try {
        const route = await server.route(ends);
        const line = { type: 'LineString', coordinates: simplify(route.line, input.tolerance_m) };
        const legs = route.legs.map((l) => ({ distance_m: l.distanceM, duration_s: l.durationS }));
        rows.push(
          `('${await routeKey(ends, input.version)}', extensions.st_setsrid(extensions.st_geomfromgeojson(${text(line)}), 4326)::extensions.geography, ${String(route.distanceM)}, ${String(route.durationS)}, ${text(legs)}::jsonb, 'osrm', true)`,
        );
      } catch (error) {
        if (!(error instanceof OsrmError && error.kind === 'no_route')) throw error;
        skipped += 1;
      }
    }
  }
  if (rows.length === 0) throw new Error('demo routes: no route could be saved');
  const sql = `${HEADER}
begin;
delete from private.route_cache where pinned;
insert into private.route_cache (key, route_line, distance_m, duration_s, legs, source, pinned) values
${rows.join(',\n')}
on conflict (key) do update set route_line = excluded.route_line, distance_m = excluded.distance_m,
  duration_s = excluded.duration_s, legs = excluded.legs, source = excluded.source, computed_at = now(), pinned = true;
commit;
`;
  return { sql, saved: rows.length, skipped };
}

/* v8 ignore start -- the command line; demoRoutesSql is tested above. */
if (import.meta.main) {
  const url = process.argv[2];
  if (url === undefined)
    throw new Error('usage: demo-routes.ts <route server origin> < input.json');
  let body = '';
  for await (const chunk of process.stdin) body += String(chunk);
  const out = await demoRoutesSql(
    JSON.parse(body) as RouteInput,
    osrmClient({ url, timeoutMs: 5_000 }),
  );
  process.stdout.write(out.sql);
  process.stderr.write(
    `demo routes: ${String(out.saved)} to save, ${String(out.skipped)} left out\n`,
  );
}
/* v8 ignore stop */
