// The demo's saved routes (design 04 §3.3.5; B15): the demo reset asks the route server for every pair of a public
// place and a campus, both ways, and pins them in private.route_cache under trip-quote's own key.
import { describe, expect, it } from 'vitest';
import { routeKey } from '../../supabase/functions/_shared/route-key.ts';
import { demoRoutesSql, routeServer, type RouteInput, type RouteServer } from './demo-routes.ts';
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

type Asked = [number, number][];
const found = (line: Asked, distance = 5000, duration = 600) =>
  Promise.resolve({ distance, duration, legs: [{ distance, duration }], line });

function server(over: Partial<RouteServer> = {}): RouteServer & { snaps: number } {
  const stub = {
    snaps: 0,
    nearest: (): Promise<number | null> => {
      stub.snaps += 1;
      return Promise.resolve(12);
    },
    route: (points: Asked) => found(points),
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
    const osrm = server({ nearest: (point) => Promise.resolve(point[0] === FAR[0] ? 501 : 500) });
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

  it('names a key once when two places share a point', async () => {
    const pair = { place: PLACE, campus: CAMPUS };
    const out = await demoRoutesSql(input({ pairs: [pair, pair] }), server());
    expect(out.saved).toBe(2);
    expect(out.sql.split(await routeKey([PLACE, CAMPUS], '20261226'))).toHaveLength(2);
  });

  it('stores whole metres and seconds rounded as trip-quote does, and the line simplified', async () => {
    const onTheWay: [number, number] = [35.555, 33.88];
    const out = await demoRoutesSql(
      input(),
      server({
        route: () =>
          Promise.resolve({
            distance: 5000.6,
            duration: 600.2,
            legs: [{ distance: 5000.6, duration: 600.2 }],
            line: [PLACE, onTheWay, CAMPUS],
          }),
      }),
    );
    expect(out.sql).toContain(`5001, 601, '[{"distance_m":5001,"duration_s":601}]'`);
    expect(out.sql).not.toContain('35.555');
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
        route: (points) =>
          points.some((p) => p[0] === OTHER[0]) ? Promise.resolve(null) : found(points, 1, 1),
      }),
    );
    expect(out.saved).toBe(2);
    expect(out.skipped).toBe(2);
  });

  it('writes nothing when the route server does not answer, or when no route at all could be saved', async () => {
    const down = server({ route: () => Promise.reject(new Error('down')) });
    await expect(demoRoutesSql(input(), down)).rejects.toThrow('down');
    await expect(
      demoRoutesSql(input(), server({ nearest: () => Promise.resolve(9999) })),
    ).rejects.toThrow(/no route could be saved/);
    await expect(
      demoRoutesSql(input(), server({ nearest: () => Promise.resolve(null) })),
    ).rejects.toThrow(/no route could be saved/);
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

describe('routeServer', () => {
  const answers = (status: number, body: unknown, asked: string[] = []): typeof fetch =>
    ((url: string) => {
      asked.push(url);
      return Promise.resolve(new Response(JSON.stringify(body), { status }));
    }) as unknown as typeof fetch;

  it('asks for the nearest road and for the route with its whole line', async () => {
    const asked: string[] = [];
    const near = routeServer(
      'http://osrm:5000',
      answers(200, { code: 'Ok', waypoints: [{ distance: 7.4 }] }, asked),
    );
    expect(await near.nearest(PLACE)).toBe(7.4);
    const route = {
      distance: 1.5,
      duration: 2.5,
      legs: [{ distance: 1.5, duration: 2.5 }],
      geometry: { coordinates: [PLACE, CAMPUS] },
    };
    const drive = routeServer(
      'http://osrm:5000',
      answers(200, { code: 'Ok', routes: [route] }, asked),
    );
    expect(await drive.route([PLACE, CAMPUS])).toEqual({
      distance: 1.5,
      duration: 2.5,
      legs: route.legs,
      line: [PLACE, CAMPUS],
    });
    expect(asked).toEqual([
      'http://osrm:5000/nearest/v1/driving/35.6,33.9?number=1',
      'http://osrm:5000/route/v1/driving/35.6,33.9;35.51,33.86?overview=full&geometries=geojson',
    ]);
  });

  it('tries a lost connection once more, and only once', async () => {
    let calls = 0;
    const flaky = (failures: number): typeof fetch =>
      (() => {
        calls += 1;
        if (calls <= failures) return Promise.reject(new TypeError('closed'));
        return Promise.resolve(
          new Response(JSON.stringify({ code: 'Ok', waypoints: [{ distance: 1 }] })),
        );
      }) as typeof fetch;
    expect(await routeServer('http://osrm:5000', flaky(1)).nearest(PLACE)).toBe(1);
    calls = 0;
    await expect(routeServer('http://osrm:5000', flaky(2)).nearest(PLACE)).rejects.toThrow(
      'closed',
    );
    expect(calls).toBe(2);
  });

  it('answers null when no road fits, and fails without naming a point otherwise', async () => {
    const none = routeServer('http://osrm:5000', answers(400, { code: 'NoRoute' }));
    expect(await none.route([PLACE, CAMPUS])).toBeNull();
    for (const [status, body] of [
      [500, { code: 'Ok' }],
      [200, { code: 'InvalidUrl' }],
    ] as const) {
      const bad = routeServer('http://osrm:5000', answers(status, body));
      await expect(bad.nearest(PLACE)).rejects.toThrow(/^demo routes: the route server failed$/);
    }
  });
});
