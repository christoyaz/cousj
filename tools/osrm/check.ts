// Asks a built routing graph the golden routes (04 §3.1) before it is sent anywhere, and reports its size on disk and
// in memory. It serves `<out>/current` with the image that serves it on the host, on 127.0.0.1 only, and checks:
// each golden route's distance, and for every campus of the design list that it lies within route.max_snap_m of a
// road and has a route from the first golden start. Usage: node tools/osrm/check.ts [--out <folder>]
import { execFileSync } from 'node:child_process';
import { appendFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { repoRoot } from '../checks/lib/repo.ts';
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
    '1536m',
    '--memory-swap',
    '1536m',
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
    'WARNING',
    '/data/current/lebanon.osrm',
  ];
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
    const { problems, lines } = await checkGraph(base, campusPoints(), (url) => fetch(url));
    const memory = docker(['stats', '--no-stream', '--format', '{{.MemUsage}}', CONTAINER]);
    const report = [
      `Graph on disk: ${(bytes / 1048576).toFixed(0)} MiB`,
      `Server memory after the checks: ${memory}`,
      ...lines,
      ...problems.map((p) => `FAILED ${p}`),
    ].join('\n');
    console.log(report);
    const summary = process.env['GITHUB_STEP_SUMMARY'];
    if (summary !== undefined)
      appendFileSync(summary, `### Routing graph\n\n\`\`\`\n${report}\n\`\`\`\n`);
    if (problems.length > 0) process.exitCode = 1;
  } catch (error) {
    // A server that never answered, or died under the checks (an out-of-memory kill): its log says why.
    console.log(docker(['logs', CONTAINER]));
    throw error;
  } finally {
    docker(['rm', '--force', CONTAINER]);
  }
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
