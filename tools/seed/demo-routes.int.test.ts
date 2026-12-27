// The demo's saved routes against the running local stack (pnpm int:test): the pairs the query finds, and the SQL the
// generator writes, read back by trip-quote's own call. Everything is rolled back. The route server is a stand-in.
import { describe, expect, it } from 'vitest';
import { routeKey } from '../../supabase/functions/_shared/route-key.ts';
import { read } from '../checks/lib/repo.ts';
import { psql } from '../security/db.ts';
import { demoRoutesSql, type RouteInput } from './demo-routes.ts';

const server = {
  nearest: () => Promise.resolve(1),
  route: (points: [number, number][]) =>
    Promise.resolve({
      distance: 4321,
      duration: 321,
      legs: [{ distance: 4321, duration: 321 }],
      line: points,
    }),
};

describe("the demo's saved routes on a real database", () => {
  it('finds pairs of places and campuses, pins them, and trip-quote reads them', async () => {
    const found = JSON.parse(psql(read('tools/seed/demo-routes.sql')).trim()) as RouteInput;
    expect(found.version).toBe('unset');
    expect(found.max_snap_m).toBeGreaterThan(0);
    expect(found.tolerance_m).toBeGreaterThanOrEqual(0);
    expect(found.pairs.length).toBeGreaterThan(100);
    const out = await demoRoutesSql({ ...found, version: '20261226' }, server);
    expect(out.saved).toBe(found.pairs.length * 2);
    const [first] = found.pairs;
    if (first === undefined) throw new Error('no pair');
    const { place, campus } = first;
    const key = await routeKey([place, campus], '20261226');
    const body = out.sql.replace('\nbegin;\n', '\n').replace(/\ncommit;\n$/, '\n');
    // Twice: a second load replaces the first one's rows.
    const got = psql(`begin;
set local role postgres;
${body}
${body}
select count(*) from private.route_cache where pinned;
select svc.read_route('${key}') ->> 'distance_m';
rollback;`)
      .trim()
      .split('\n');
    expect(got).toEqual([String(out.saved), '4321']);
  });
});
