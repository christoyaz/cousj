// The demo's saved routes (design 04 §3.3.5; B15): the demo reset asks the route server for every pair of a public
// place and a campus, both ways, and pins them in private.route_cache under trip-quote's own key.
import { describe, expect, it } from 'vitest';
import { routeKey } from '../../supabase/functions/_shared/route-key.ts';
import { OsrmError } from '../../supabase/functions/_shared/osrm.ts';
import { demoRoutesSql, type RouteInput, type RouteServer } from './demo-routes.ts';
import { read } from './../checks/lib/repo.ts';

const PLACE: [number, number] = [35.6, 33.9];
const FAR: [number, number] = [35.7, 33.95];
const CAMPUS: [number, number] = [35.51, 33.86];
const OTHER: [number, number] = [35.58, 33.85];

const input = (over: Partial<RouteInput> = {}): RouteInput => ({
  version: '20261226',
  max_snap_m: 500,
  tolerance_m: 10,
  pairs: [{ place: PLACE, campus: CAMPUS }],
  ...over,
});

function server(over: Partial<RouteServer> = {}): RouteServer & { snaps: number } {
  const stub = {
    snaps: 0,
    nearest: async () => {
      stub.snaps += 1;
      return 12;
    },
    route: async (points: [number, number][]) => ({
      distanceM: 5000,
      durationS: 600,
      legs: [{ distanceM: 5000, durationS: 600 }],
      line: points,
    }),
    ...over,
  };
  return stub;
}

describe('demoRoutesSql', () => {
  it('pins both directions of a pair under the key trip-quote reads', async () => {
    const out = await demoRoutesSql(input(), server());
    expect(out.saved).toBe(2);
    expect(out.skipped).toBe(0);
    expect(out.sql).toContain(await routeKey([PLACE, CAMPUS], '20261226'));
    expect(out.sql).toContain(await routeKey([CAMPUS, PLACE], '20261226'));
    expect(out.sql).toContain(
      `'{"type":"LineString","coordinates":[[35.6,33.9],[35.51,33.86]]}'), 4326)::extensions.geography, 5000, 600, '[{"distance_m":5000,"duration_s":600}]'::jsonb, 'osrm', true)`,
    );
  });

  it('replaces the pinned rows of the last load in one transaction, and leaves a member-made row to be read', async () => {
    const { sql } = await demoRoutesSql(input(), server());
    expect(sql.startsWith('-- CoUSJ saved demo routes')).toBe(true);
    const lines = sql.trimEnd().split('\n');
    expect(lines[1]).toBe('begin;');
    expect(lines[2]).toBe('delete from private.route_cache where pinned;');
    expect(lines.at(-1)).toBe('commit;');
    expect(sql).toContain('on conflict (key) do update set');
    expect(sql).toContain('pinned = true');
  });

  it('refuses a place further than route.max_snap_m from a road, and asks about each place once', async () => {
    const osrm = server({ nearest: async (point) => (point[0] === FAR[0] ? 501 : 500) });
    const out = await demoRoutesSql(
      input({
        pairs: [
          { place: PLACE, campus: CAMPUS },
          { place: FAR, campus: CAMPUS },
        ],
      }),
      osrm,
    );
    expect(out.saved).toBe(2);
    expect(out.skipped).toBe(2);
    expect(out.sql).not.toContain('35.7');
    const counting = server();
    await demoRoutesSql(
      input({
        pairs: [
          { place: PLACE, campus: CAMPUS },
          { place: PLACE, campus: OTHER },
        ],
      }),
      counting,
    );
    expect(counting.snaps).toBe(1);
  });

  it('leaves out a pair with no road between its ends', async () => {
    const out = await demoRoutesSql(
      input({
        pairs: [
          { place: PLACE, campus: CAMPUS },
          { place: PLACE, campus: OTHER },
        ],
      }),
      server({
        route: async (points) => {
          if (points.some((p) => p[0] === OTHER[0])) throw new OsrmError('no_route');
          return {
            distanceM: 1,
            durationS: 1,
            legs: [{ distanceM: 1, durationS: 1 }],
            line: points,
          };
        },
      }),
    );
    expect(out.saved).toBe(2);
    expect(out.skipped).toBe(2);
  });

  it('writes nothing when the route server does not answer, or when no route at all could be saved', async () => {
    const down = server({
      route: async () => {
        throw new OsrmError('unavailable');
      },
    });
    await expect(demoRoutesSql(input(), down)).rejects.toThrow('osrm: unavailable');
    await expect(demoRoutesSql(input(), server({ nearest: async () => 9999 }))).rejects.toThrow(
      /no route could be saved/,
    );
  });

  it('writes nothing without a routing dataset', async () => {
    for (const version of ['unset', '', 'a b']) {
      const out = await demoRoutesSql(input({ version }), server());
      expect(out.saved).toBe(0);
      expect(out.sql).toBe('-- CoUSJ saved demo routes: none, no routing dataset is recorded\n');
    }
  });

  it('reads public places and campuses only, never a member point', () => {
    const query = read('tools/seed/demo-routes.sql');
    expect(query).toContain('public.places');
    expect(query).toContain('public.campuses');
    expect(query).toContain("kind <> 'campus_gate'");
    expect(query).not.toMatch(/home|pickup|trips|profiles|requests/);
  });
});
