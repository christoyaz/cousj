// Asks a built routing graph the golden routes (04 §3.1) before it is sent anywhere, and reports its size on disk and
// in memory. It serves `<out>/current` with the image that serves it on the host, on 127.0.0.1 only, and checks:
// each golden route's distance, and for every campus of the design list that it lies within route.max_snap_m of a
// road and has a route from the first golden start. It also answers every route of the golden file (04 §3.9),
// prints its distance and fails when one is more than its tolerance off the recorded distance. Usage: node tools/osrm/check.ts [--out <folder>]
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { repoRoot } from '../checks/lib/repo.ts';
import type { Route, RoutesFile } from '../golden/routes.ts';
import { campusPoints } from '../tiles/build.ts';
import { DEFAULT_OUT, OSRM_IMAGE, type Fetch } from './build.ts';

const CST = '35.5620,33.8660';

/** 04 §3.1: the recorded Kaslik pair ± 10 %; Dora's start was not recorded, so its band is wider. */
export const GOLDEN = [
  { name: 'Kaslik exit → CST', from: '35.6195,33.9790', to: CST, minKm: 18.3, maxKm: 22.3 },
  { name: 'Dora → CST', from: '35.5575,33.8975', to: CST, minKm: 8, maxKm: 11 },
] as const;

/** The default of the setting route.max_snap_m. */
export const MAX_SNAP_M = 500;

const CONTAINER = 'cousj-osrm-check';
const PORT = 5055;

/** The host's cap on the server (compose `osrm.mem_limit`): the check runs under the same one. */
export const MEMORY_LIMIT = '512m';

/** The load after the golden routes: routes and full 61-point tables (the refine's largest), a few at a time. */
export const LOAD_REQUESTS = 400;
const LOAD_AT_ONCE = 8;
const TABLE_POINTS = 61;

interface Answer {
  code?: string;
  routes?: { distance: number }[];
  waypoints?: { distance: number }[];
}

export async function checkGraph(
  base: string,
  campuses: readonly { code: string; lat: number; lon: number }[],
  fetch: Fetch,
): Promise<{ problems: string[]; lines: string[] }> {
  const problems: string[] = [];
  const lines: string[] = [];
  const ask = async (path: string): Promise<Answer> =>
    (await (await fetch(`${base}${path}`)).json()) as Answer;
  const routeKm = async (from: string, to: string): Promise<number | undefined> => {
    const answer = await ask(`/route/v1/driving/${from};${to}?overview=false`);
    const metres = answer.code === 'Ok' ? answer.routes?.[0]?.distance : undefined;
    return metres === undefined ? undefined : metres / 1000;
  };

  for (const { name, from, to, minKm, maxKm } of GOLDEN) {
    const km = await routeKm(from, to);
    const line = `${name}: ${km === undefined ? 'no route' : `${km.toFixed(1)} km`}`;
    lines.push(line);
    if (km === undefined || km < minKm || km > maxKm)
      problems.push(`${line} (expected ${String(minKm)} to ${String(maxKm)} km)`);
  }
  for (const { code, lat, lon } of campuses) {
    const point = `${String(lon)},${String(lat)}`;
    const snap = (await ask(`/nearest/v1/driving/${point}`)).waypoints?.[0]?.distance;
    if (snap === undefined || snap > MAX_SNAP_M) {
      problems.push(`${code}: ${snap === undefined ? 'no' : `${snap.toFixed(0)} m from a`} road`);
      continue;
    }
    const km = await routeKm(GOLDEN[0].from, point);
    if (km === undefined) problems.push(`${code}: no route`);
    else lines.push(`${code}: ${km.toFixed(1)} km from Kaslik, ${snap.toFixed(0)} m from a road`);
  }
  return { problems, lines };
}

const docker = (args: string[]): string =>
  execFileSync('docker', args, { encoding: 'utf8' }).trim();

/** `docker run` of the server as the host runs it (compose file, 04 §3.9): same command, same memory limit. */
export function serveArgs(out: string): string[] {
  return [
    'run',
    '--detach',
    '--name',
    CONTAINER,
    '--memory',
    MEMORY_LIMIT,
    '--memory-swap',
    MEMORY_LIMIT,
    '--publish',
    `127.0.0.1:${String(PORT)}:5000`,
    '--mount',
    `type=bind,source=${out},target=/data,readonly`,
    OSRM_IMAGE,
    'osrm-routed',
    '--algorithm',
    'mld',
    '--max-table-size',
    '100',
    '--max-viaroute-size',
    '10',
    '--verbosity',
    'ERROR',
    '/data/current/lebanon.osrm',
  ];
}

/** The routes of the golden file. Read as data: its generator is not loaded by a build with no packages installed. */
export function routeFile(): Route[] {
  const path = join(repoRoot, 'packages/test-fixtures/golden/routes.json');
  return (JSON.parse(readFileSync(path, 'utf8')) as RoutesFile).routes;
}

/** One line per route of the file: its id and distance. A route off its recorded distance, or with no answer, is a problem. */
export async function routeDistances(
  base: string,
  routes: readonly Route[],
  fetch: Fetch,
): Promise<{ lines: string[]; problems: string[] }> {
  const lines: string[] = [];
  const problems: string[] = [];
  for (const { id, from, to, expected_km, tolerance_pct } of routes) {
    const pair = `${String(from.lon)},${String(from.lat)};${String(to.lon)},${String(to.lat)}`;
    let distance: string;
    let km: number | undefined;
    try {
      const answer = (await (
        await fetch(`${base}/route/v1/driving/${pair}?overview=false`)
      ).json()) as Answer;
      const metres = answer.code === 'Ok' ? answer.routes?.[0]?.distance : undefined;
      km = metres === undefined ? undefined : metres / 1000;
      distance = km === undefined ? 'no route' : `${km.toFixed(1)} km`;
    } catch {
      distance = 'no answer';
    }
    lines.push(`${id}: ${distance}`);
    if (expected_km === null) continue;
    // 09 §4.7. A graph that fails here is not sent.
    const slack = (expected_km * tolerance_pct) / 100;
    if (km === undefined || Math.abs(km - expected_km) > slack + 1e-9)
      problems.push(
        `${id}: ${distance}, recorded ${String(expected_km)} km (±${String(tolerance_pct)} %)`,
      );
  }
  return { lines, problems };
}

export function percentile95(times: readonly number[]): number {
  const sorted = [...times].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1] ?? 0;
}

/** The i-th point of the load: along the coast and inland of the golden routes, the same on every run. */
function loadPoint(i: number): string {
  const lat = 33.84 + ((i * 37) % 200) / 1000;
  const lng = 35.5 + ((i * 53) % 150) / 1000;
  return `${lng.toFixed(5)},${lat.toFixed(5)}`;
}

/** Every third request is a table of 61 points, the others routes of two or three. */
function loadPath(i: number): string {
  const points = (n: number): string =>
    Array.from({ length: n }, (_, k) => loadPoint(i * 7 + k)).join(';');
  return i % 3 === 0
    ? `/table/v1/driving/${points(TABLE_POINTS)}?annotations=duration,distance`
    : `/route/v1/driving/${points(2 + (i % 2))}?overview=full`;
}

export async function loadGraph(
  base: string,
  fetch: Fetch,
): Promise<{ problems: string[]; lines: string[] }> {
  const times = { route: [] as number[], table: [] as number[] };
  const failures = new Map<string, number>();
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < LOAD_REQUESTS) {
      const path = loadPath(next++);
      const start = performance.now();
      let code: string;
      try {
        code = ((await (await fetch(`${base}${path}`)).json()) as Answer).code ?? 'no code';
      } catch {
        code = 'no answer';
      }
      if (code !== 'Ok') failures.set(code, (failures.get(code) ?? 0) + 1);
      else times[path.startsWith('/table/') ? 'table' : 'route'].push(performance.now() - start);
    }
  };
  await Promise.all(Array.from({ length: LOAD_AT_ONCE }, worker));
  const failed = [...failures.values()].reduce((a, b) => a + b, 0);
  const byCode = [...failures].map(([code, n]) => `${code} ${String(n)}`).sort();
  const p95 = (t: readonly number[]): string =>
    t.length === 0 ? 'none answered' : `${percentile95(t).toFixed(0)} ms`;
  return {
    problems:
      failed === 0
        ? []
        : [
            `load: ${String(failed)} of ${String(LOAD_REQUESTS)} requests failed (${byCode.join(', ')})`,
          ],
    lines: [
      `Load: ${String(LOAD_REQUESTS)} requests, ${String(LOAD_AT_ONCE)} at a time`,
      `route p95: ${p95(times.route)}`,
      `table (${String(TABLE_POINTS)} points) p95: ${p95(times.table)}`,
    ],
  };
}

/** The container's highest memory use so far, file cache included (cgroup v2); unknown where it is not told. */
function peakMemory(): string {
  try {
    const bytes = Number(docker(['exec', CONTAINER, 'cat', '/sys/fs/cgroup/memory.peak']));
    return `${(bytes / 1048576).toFixed(0)} MiB`;
  } catch {
    return 'unknown';
  }
}

/** infra/scripts/log-scan.sh's pattern for a coordinate (its test holds the two equal). */
export const COORDINATE_LINE = String.raw`(^|[^a-z_])(lat|lng)=|(^|[^0-9.:]|[^0-9]:)3[3-6]\.[0-9]{4,}([^0-9a-z%]|$)`;
/** A request line carries coordinates whatever their length. */
const REQUEST_LINE = /\/(route|table|nearest|match|trip|tile)\/v1\//;

const namesPlace = (line: string): boolean =>
  new RegExp(COORDINATE_LINE, 'i').test(line) || REQUEST_LINE.test(line);

/** A container log as the job may print it (its log is public): without the lines that name a place. */
export function shownLog(log: string): string {
  const all = log.split('\n').filter((line) => line !== '');
  const kept = all.filter((line) => !namesPlace(line));
  const withheld = all.length - kept.length;
  if (withheld > 0) kept.push(`(${String(withheld)} line(s) withheld: they name a place)`);
  return kept.join('\n');
}

/**
 * PT-LOG-01 (design 08 §19.2, 04 PV-2): after the checks and the load, the server is asked what it refuses, with
 * coordinates, and its whole log is searched. It catches request logging left on; it cannot make the server throw,
 * so the level that keeps a thrown request out of the log is held by the tests of the command line.
 */
export async function logLeaks(
  base: string,
  fetch: Fetch,
  logs: () => string,
): Promise<{ problems: string[]; lines: string[] }> {
  const refused = [
    // Open sea: no road to start from. Then a request the server cannot parse.
    `${base}/route/v1/driving/34.512345,33.912345;35.562012,33.866012`,
    `${base}/route/v1/driving/35.562012,33.866012;oops?overview=false`,
  ];
  const problems: string[] = [];
  try {
    for (const url of refused) await (await fetch(url)).text();
  } catch {
    problems.push('log: the server did not answer');
  }
  const all = logs()
    .split('\n')
    .filter((line) => line !== '');
  const leaked = all.filter(namesPlace).length;
  if (leaked > 0)
    problems.push(
      `log: ${String(leaked)} line(s) of the server hold a coordinate or a request path`,
    );
  return {
    problems,
    lines: [`Server log: ${String(all.length)} line(s), ${String(leaked)} with a coordinate`],
  };
}

/** Everything the container wrote, both streams: `docker()` above returns standard output only. */
function containerLog(): string {
  const run = spawnSync('docker', ['logs', CONTAINER], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (run.status !== 0) throw new Error('docker logs failed');
  return `${run.stdout}\n${run.stderr}`;
}

/** Waits until the server answers: a large graph takes a few seconds to load. */
async function ready(base: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      await fetch(`${base}/nearest/v1/driving/${CST}`);
      return;
    } catch {
      await sleep(1000);
    }
  }
  throw new Error('osrm-routed did not answer within 60 s');
}

/** Every check of the running server, joined: any problem of any of them fails the build, so nothing is sent. */
export async function checkAll(
  base: string,
  campuses: Parameters<typeof checkGraph>[1],
  routes: readonly Route[],
  fetch: Fetch,
  logs: () => string,
): Promise<{ lines: string[]; problems: string[] }> {
  const golden = await checkGraph(base, campuses, fetch);
  const file = await routeDistances(base, routes, fetch);
  const load = await loadGraph(base, fetch);
  const leaks = await logLeaks(base, fetch, logs);
  const parts = [golden, file, load, leaks];
  return {
    lines: parts.flatMap((p) => p.lines),
    problems: parts.flatMap((p) => p.problems),
  };
}

async function main(): Promise<void> {
  const at = process.argv.indexOf('--out');
  const value = at < 0 ? undefined : process.argv[at + 1];
  const out = value === undefined ? join(repoRoot, DEFAULT_OUT) : resolve(value);
  const folder = join(out, 'current');
  const bytes = readdirSync(folder)
    .filter((f) => f.startsWith('lebanon.osrm.') || f === 'dataset.txt')
    .reduce((sum, f) => sum + statSync(join(folder, f)).size, 0);
  const base = `http://127.0.0.1:${String(PORT)}`;
  docker(serveArgs(out));
  try {
    await ready(base);
    const { lines: results, problems } = await checkAll(
      base,
      campusPoints(),
      routeFile(),
      (url) => fetch(url),
      containerLog,
    );
    const memory = docker(['stats', '--no-stream', '--format', '{{.MemUsage}}', CONTAINER]);
    const report = [
      `Graph on disk: ${(bytes / 1048576).toFixed(0)} MiB`,
      `Server memory after the checks: ${memory}`,
      `Server memory, highest (file cache included, which the kernel can take back): ${peakMemory()}`,
      ...results,
      ...problems.map((p) => `FAILED ${p}`),
    ].join('\n');
    console.log(report);
    const summary = process.env['GITHUB_STEP_SUMMARY'];
    if (summary !== undefined)
      appendFileSync(summary, `### Routing graph\n\n\`\`\`\n${report}\n\`\`\`\n`);
    if (problems.length > 0) {
      process.exitCode = 1;
      // A server killed at its cap during the load fails requests without stopping this script: say so.
      const state = 'killed at the memory cap: {{.State.OOMKilled}}, exit code {{.State.ExitCode}}';
      console.log(docker(['inspect', '--format', state, CONTAINER]));
      console.log(shownLog(containerLog()));
    }
  } catch (error) {
    // A server that never answered, or died under the checks (an out-of-memory kill): its log says why.
    console.log(shownLog(containerLog()));
    throw error;
  } finally {
    docker(['rm', '--force', CONTAINER]);
  }
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
