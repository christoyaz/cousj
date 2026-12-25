import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';
import type { RoutesFile } from '../golden/routes.ts';
import { campusPoints } from '../tiles/build.ts';
import {
  checkGraph,
  checkRouteFile,
  GOLDEN,
  LOAD_REQUESTS,
  loadGraph,
  MAX_SNAP_M,
  MEMORY_LIMIT,
  percentile95,
  routeFile,
  serveArgs,
} from './check.ts';

const BASE = 'http://127.0.0.1:5055';
const CAMPUSES = campusPoints();

interface Answers {
  km?: (url: string) => number | undefined;
  snapM?: (url: string) => number;
}

/** A fake osrm-routed: every golden route at the middle of its band, every campus on a road, unless told. */
function osrm(answers: Answers = {}): (url: string) => Promise<Response> {
  return (url) => {
    if (url.includes('/nearest/'))
      return Promise.resolve(
        Response.json({ code: 'Ok', waypoints: [{ distance: answers.snapM?.(url) ?? 12 }] }),
      );
    const golden = GOLDEN.find((g) => url.endsWith(`/${g.from};${g.to}?overview=false`));
    const km = answers.km?.(url) ?? (golden ? (golden.minKm + golden.maxKm) / 2 : 30);
    return Promise.resolve(
      km < 0
        ? Response.json({ code: 'NoRoute' }, { status: 400 })
        : Response.json({ code: 'Ok', routes: [{ distance: km * 1000 }] }),
    );
  };
}

describe('the golden routes (04 §3.1)', () => {
  it('holds Kaslik exit → CST within 10 % of 20.3 km and Dora → CST at 8 to 11 km', () => {
    expect(GOLDEN.map((g) => [g.name, g.from, g.to, g.minKm, g.maxKm])).toEqual([
      ['Kaslik exit → CST', '35.6195,33.9790', '35.5620,33.8660', 18.3, 22.3],
      ['Dora → CST', '35.5575,33.8975', '35.5620,33.8660', 8, 11],
    ]);
    expect(MAX_SNAP_M).toBe(500);
  });

  it('passes a graph that answers them and reaches every campus of the design list', async () => {
    const asked: string[] = [];
    const fake = osrm();
    const { problems, lines } = await checkGraph(BASE, CAMPUSES, (url) => {
      asked.push(url);
      return fake(url);
    });
    expect(problems).toEqual([]);
    expect(asked.filter((u) => u.includes('/nearest/'))).toHaveLength(CAMPUSES.length);
    for (const c of CAMPUSES) {
      expect(asked).toContain(`${BASE}/nearest/v1/driving/${String(c.lon)},${String(c.lat)}`);
      expect(lines.some((l) => l.startsWith(`${c.code}: `))).toBe(true);
    }
  });

  it.each([
    ['too short', 18.2],
    ['too long', 22.4],
    ['missing', -1],
  ])('refuses a golden route that is %s', async (_name, km) => {
    const { problems } = await checkGraph(
      BASE,
      CAMPUSES,
      osrm({ km: (url) => (url.includes('35.6195,33.9790;35.5620,33.8660') ? km : undefined) }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('Kaslik exit → CST');
  });

  it('refuses a campus farther than 500 m from a road, or with no route to it', async () => {
    const [first, second] = CAMPUSES;
    const at = (c: typeof first): string => `${String(c?.lon)},${String(c?.lat)}`;
    const { problems } = await checkGraph(
      BASE,
      CAMPUSES,
      osrm({
        snapM: (url) => (url.endsWith(at(first)) ? 501 : 500),
        km: (url) => (url.includes(`;${at(second)}?`) ? -1 : undefined),
      }),
    );
    expect(problems).toHaveLength(2);
    expect(problems.join('\n')).toContain(`${first?.code ?? ''}: 501 m from a road`);
    expect(problems.join('\n')).toContain(`${second?.code ?? ''}: no route`);
  });
});

describe('the server it measures', () => {
  it("is the host's: the same command and memory limit, on the loopback address only", () => {
    const compose = parse(
      readFileSync(join(repoRoot, 'infra/compose/docker-compose.cousj.yml'), 'utf8'),
    ) as { services: { osrm: { command: string[]; mem_limit: string; image: string } } };
    const { command, mem_limit, image } = compose.services.osrm;
    const args = serveArgs('/tmp/out');
    expect(args.slice(args.indexOf(image) + 1)).toEqual(command.map(String));
    expect(args[args.indexOf('--memory') + 1]).toBe(mem_limit);
    // The host has no swap, so the check gets none either.
    expect(args[args.indexOf('--memory-swap') + 1]).toBe(mem_limit);
    expect(args[args.indexOf('--publish') + 1]).toMatch(/^127\.0\.0\.1:/);
  });
});

describe('the load on the server (04 §3.1: route p95 < 500 ms, /table p95 < 100 ms)', () => {
  it('holds the server to 512 MiB, here and on the host', () => {
    expect(MEMORY_LIMIT).toBe('512m');
    expect(serveArgs('/tmp/out')).toContain(MEMORY_LIMIT);
  });

  it('asks some hundreds of routes and 61-point tables, several at a time', async () => {
    const asked: string[] = [];
    let open = 0;
    let most = 0;
    const { problems, lines } = await loadGraph(BASE, async (url) => {
      asked.push(url);
      most = Math.max(most, (open += 1));
      await Promise.resolve();
      open -= 1;
      return Response.json({ code: 'Ok' });
    });
    expect(problems).toEqual([]);
    expect(asked).toHaveLength(LOAD_REQUESTS);
    expect(LOAD_REQUESTS).toBeGreaterThanOrEqual(300);
    expect(most).toBeGreaterThan(1);
    const tables = asked.filter((u) => u.includes('/table/'));
    const routes = asked.filter((u) => u.includes('/route/'));
    expect(tables.length).toBeGreaterThan(50);
    expect(routes.length).toBeGreaterThan(50);
    expect(tables[0]?.split('/driving/')[1]?.split('?')[0]?.split(';')).toHaveLength(61);
    expect(new Set(asked).size).toBeGreaterThan(LOAD_REQUESTS / 2);
    expect(lines.join('\n')).toMatch(/route p95: \d+ ms/);
    expect(lines.join('\n')).toMatch(/table \(61 points\) p95: \d+ ms/);
  });

  it('counts an answer that is not Ok, or none, as a failure', async () => {
    let n = 0;
    const { problems } = await loadGraph(BASE, () => {
      n += 1;
      if (n === 1) return Promise.reject(new Error('gone'));
      return Promise.resolve(Response.json({ code: n === 2 ? 'TooBig' : 'Ok' }));
    });
    expect(problems).toEqual([
      `load: 2 of ${String(LOAD_REQUESTS)} requests failed (TooBig 1, no answer 1)`,
    ]);
  });

  it('times only the answered requests: a dead server does not look fast', async () => {
    const { lines } = await loadGraph(BASE, () => Promise.reject(new Error('gone')));
    expect(lines).toContain('route p95: none answered');
    expect(lines).toContain('table (61 points) p95: none answered');
  });

  it('takes the 95th of a hundred', () => {
    expect(percentile95(Array.from({ length: 100 }, (_, i) => 100 - i))).toBe(95);
    expect(percentile95([7])).toBe(7);
    expect(percentile95([])).toBe(0);
  });
});

describe('the routes of packages/test-fixtures/golden/routes.json', () => {
  const routes = routeFile();
  const answering =
    (km: (url: string) => number): ((url: string) => Promise<Response>) =>
    (url) =>
      Promise.resolve(
        km(url) < 0
          ? Response.json({ code: 'NoRoute' }, { status: 400 })
          : Response.json({ code: 'Ok', routes: [{ distance: km(url) * 1000 }] }),
      );
  const recorded = routes.filter((r) => r.expected_km !== null);
  const near = (url: string): number =>
    recorded.find((r) => url.includes(`/${String(r.from.lon)},${String(r.from.lat)};`))
      ?.expected_km ?? 12.34;

  it('asks every one of the 12, from its own start to its own end, and prints each distance', async () => {
    const asked: string[] = [];
    const { problems, lines } = await checkRouteFile(BASE, routes, (url) => {
      asked.push(url);
      return answering(near)(url);
    });
    const file = JSON.parse(
      readFileSync(join(repoRoot, 'packages/test-fixtures/golden/routes.json'), 'utf8'),
    ) as RoutesFile;
    expect(routes).toEqual(file.routes);
    expect(routes).toHaveLength(12);
    expect(problems).toEqual([]);
    expect(asked).toEqual(
      file.routes.map(
        (r) =>
          `${BASE}/route/v1/driving/${String(r.from.lon)},${String(r.from.lat)};${String(r.to.lon)},${String(r.to.lat)}?overview=false`,
      ),
    );
    expect(lines).toContain('golden-jounieh-centre-cst: 12.3 km');
    expect(lines).toHaveLength(12);
  });

  it('fails a route the graph does not have', async () => {
    const { problems } = await checkRouteFile(
      BASE,
      routes,
      answering(() => -1),
    );
    expect(problems).toContain('golden-dora-cst: no route');
    expect(problems).toHaveLength(12);
  });

  it.each([
    ['holds', 22.3, []],
    ['fails', 22.4, ['golden-kaslik-exit-cst: 22.4 km (expected 20.3 km within 10 %)']],
    ['fails', 18.2, ['golden-kaslik-exit-cst: 18.2 km (expected 20.3 km within 10 %)']],
  ])('%s a recorded distance answered with %s km', async (_, km, expected) => {
    const { problems } = await checkRouteFile(
      BASE,
      recorded,
      answering(() => km),
    );
    expect(problems).toEqual(expected);
  });
});
