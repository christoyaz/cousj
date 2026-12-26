import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';
import type { RoutesFile } from '../golden/routes.ts';
import { campusPoints } from '../tiles/build.ts';
import {
  checkGraph,
  COORDINATE_LINE,
  GOLDEN,
  LOAD_REQUESTS,
  loadGraph,
  logLeaks,
  MAX_SNAP_M,
  MEMORY_LIMIT,
  percentile95,
  routeDistances,
  checkAll,
  routeFile,
  serveArgs,
  shownLog,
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

  it('asks every one of the 12, from its own start to its own end, and prints each distance', async () => {
    const asked: string[] = [];
    const { lines } = await routeDistances(BASE, routes, (url) => {
      asked.push(url);
      return answering(() => 12.34)(url);
    });
    const file = JSON.parse(
      readFileSync(join(repoRoot, 'packages/test-fixtures/golden/routes.json'), 'utf8'),
    ) as RoutesFile;
    expect(routes).toHaveLength(12);
    expect(asked).toEqual(
      file.routes.map(
        (r) =>
          `${BASE}/route/v1/driving/${String(r.from.lon)},${String(r.from.lat)};${String(r.to.lon)},${String(r.to.lat)}?overview=false`,
      ),
    );
    expect(lines).toEqual(file.routes.map((r) => `${r.id}: 12.3 km`));
  });

  it('says so where the graph has no route', async () => {
    const { lines } = await routeDistances(
      BASE,
      routes,
      answering(() => -1),
    );
    expect(lines).toContain('golden-dora-cst: no route');
    expect(lines).toHaveLength(12);
  });

  it('says so where the server gives no answer, and asks the rest', async () => {
    const { lines } = await routeDistances(BASE, routes, (url) =>
      url.includes('35.5575') || url.includes('35.6195')
        ? Promise.reject(new Error('socket hang up'))
        : answering(() => 1)(url),
    );
    expect(lines).toContain('golden-kaslik-exit-cst: no answer');
    expect(lines).toHaveLength(12);
  });

  // 09 §4.7: a recorded distance holds within 10 %, or the build fails and no graph is sent.
  const one = (expected_km: number | null): (typeof routes)[number][] => [
    { ...(routes[0] as (typeof routes)[number]), id: 'r', expected_km, tolerance_pct: 10 },
  ];

  it.each([18, 20, 22])('accepts %d km where 20 km is recorded', async (km) => {
    const { problems } = await routeDistances(
      BASE,
      one(20),
      answering(() => km),
    );
    expect(problems).toEqual([]);
  });

  it.each([17.99, 22.01])('refuses %d km where 20 km is recorded', async (km) => {
    const { problems } = await routeDistances(
      BASE,
      one(20),
      answering(() => km),
    );
    expect(problems).toEqual([`r: ${km.toFixed(1)} km, recorded 20 km (±10 %)`]);
  });

  it('refuses no route and no answer where a distance is recorded', async () => {
    expect(
      (
        await routeDistances(
          BASE,
          one(20),
          answering(() => -1),
        )
      ).problems,
    ).toEqual(['r: no route, recorded 20 km (±10 %)']);
    expect(
      (await routeDistances(BASE, one(20), () => Promise.reject(new Error('down')))).problems,
    ).toEqual(['r: no answer, recorded 20 km (±10 %)']);
  });

  it('fails the whole run on a drifted golden file route', async () => {
    const run = (expected: number) =>
      checkAll(
        BASE,
        [],
        one(expected),
        answering(() => 20),
        () => '',
      );
    const drifted = 'r: 20.0 km, recorded 40 km (±10 %)';
    expect((await run(40)).problems).toContain(drifted);
    expect((await run(20)).problems.filter((p) => p.startsWith('r: '))).toEqual([]);
    expect((await run(20)).lines).toContain('r: 20.0 km');
  });

  it('has main() run every check over the whole golden file', () => {
    const source = readFileSync(join(repoRoot, 'tools/osrm/check.ts'), 'utf8');
    const main = source.slice(source.indexOf('async function main'));
    expect(main).toMatch(/checkAll\(\s*base,\s*campusPoints\(\),\s*routeFile\(\),/u);
  });

  it('only prints a route with no recorded distance', async () => {
    expect(
      (
        await routeDistances(
          BASE,
          one(null),
          answering(() => -1),
        )
      ).problems,
    ).toEqual([]);
  });
});

// PT-LOG-01 (design 08 §19.2, 04 PV-2): every OSRM URL carries coordinates, so the router must write none of them.
describe('the routing log holds no coordinate', () => {
  const compose = (file: string) =>
    (
      parse(readFileSync(join(repoRoot, 'infra/compose', file), 'utf8')) as {
        services: { osrm: { command: string[]; ports?: unknown } };
      }
    ).services.osrm;

  it.each(['docker-compose.cousj.yml', 'docker-compose.dev.yml'])(
    'runs the router at errors only, since its warnings name the request, and publishes no port (%s)',
    (file) => {
      const { command, ports } = compose(file);
      expect(command[command.indexOf('--verbosity') + 1]).toBe('ERROR');
      expect(command.filter((arg) => arg === '--verbosity')).toHaveLength(1);
      expect(ports).toBeUndefined();
    },
  );

  it("counts a line by the host's own nightly pattern for coordinates", () => {
    const scan = readFileSync(join(repoRoot, 'infra/scripts/log-scan.sh'), 'utf8');
    expect(scan).toContain(`'${COORDINATE_LINE}'`);
  });

  const quiet = () => Promise.resolve(Response.json({ code: 'NoRoute' }, { status: 400 }));

  it('asks the router for what it refuses too, then reads its log', async () => {
    const asked: string[] = [];
    let readAfter = -1;
    await logLeaks(
      BASE,
      (url) => {
        asked.push(url);
        return quiet();
      },
      () => {
        readAfter = asked.length;
        return '';
      },
    );
    expect(asked.length).toBeGreaterThanOrEqual(2);
    expect(asked.every((url) => /3[34]\.\d{4}/.test(url))).toBe(true);
    expect(readAfter).toBe(asked.length);
  });

  it('still reads the log when the server has died, and says it did not answer', async () => {
    const dead = () => Promise.reject(new TypeError('fetch failed'));
    const { problems } = await logLeaks(BASE, dead, () => '');
    expect(problems).toEqual(['log: the server did not answer']);
  });

  it('shows a failed server log without the lines that name a place', () => {
    const shown = shownLog('killed\n200 /route/v1/driving/35.6,33.9;35.5,33.8\nLAT=33.9\n');
    expect(shown).toContain('killed');
    expect(shown).not.toContain('33.');
    expect(shown).toContain('2 line(s) withheld');
  });

  // The job log is public: the container's own output reaches it only through shownLog.
  it('prints the container log no other way', () => {
    const source = readFileSync(join(repoRoot, 'tools/osrm/check.ts'), 'utf8');
    expect(source).not.toContain("docker(['logs'");
    expect(source.match(/console\.log\(shownLog\(containerLog\(\)\)\)/g)).toHaveLength(2);
  });

  it('passes a log of warnings that name no place', async () => {
    const log = () => '[warn] Loading took 3.2104 s\n[info] version v26.9.0\n';
    expect((await logLeaks(BASE, quiet, log)).problems).toEqual([]);
  });

  it.each([
    [
      'a request line',
      '25-12-2026 10:00:00 127.0.0.1 - - 200 /route/v1/driving/35.6,33.9;35.5,33.8',
    ],
    ['a request line with short numbers', '200 /table/v1/driving/35.6,33.9;35.5,33.8'],
    ['a bare coordinate', '[warn] no segment near 35.561234,33.866012'],
    ['a named one', '[error] LAT=33.9'],
  ])('fails on %s, and does not repeat it', async (_name, line) => {
    const { problems, lines } = await logLeaks(BASE, quiet, () => `ok\n${line}\n`);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('1 line');
    expect([...problems, ...lines].join('\n')).not.toContain('33.');
  });
});
