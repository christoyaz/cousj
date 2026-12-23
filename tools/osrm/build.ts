// Builds the self-hosted routing graph (B15; design 01 §9.1, 04 §3.1): Geofabrik's Lebanon extract (the whole
// country, so every campus) through osrm-extract (car profile), osrm-partition and osrm-customize, in the same image
// that serves it. `osrm-routed --trial` loads the result once before it replaces `<out>/current`, so a broken build
// never takes the place of a good one. The extract is checked against Geofabrik's MD5 file (same origin: it catches
// corruption, not a forged host); its URL is the one the map tiles use (tools/tiles/sources.json).
// Usage: node tools/osrm/build.ts [--out <folder>]   (default .osrm/ at the repository root; needs Docker)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { repoRoot } from '../checks/lib/repo.ts';
import { md5Of, pbfDate, readSources, type Fetch, type Sources } from '../tiles/build.ts';

export type { Fetch };

/** OSRM 26.9.0 on Debian, amd64 and arm64 (ADR 0024); the same line as infra/compose/images.lock. */
export const OSRM_IMAGE =
  'ghcr.io/project-osrm/osrm-backend:v26.9.0-debian@sha256:8a1b1bc938412f15f9b5b32d794c4ec6bf4a85dfbbabfa0a014b70b187edb53b';
export const DEFAULT_OUT = '.osrm';

/**
 * `docker run` for one OSRM program: by digest, one bind mount, no network (the extract is already there), a fixed
 * argument list (no shell). `user` keeps the files owned by the caller on Linux.
 */
export function dockerArgs(folder: string, program: string[], user: string | undefined): string[] {
  // --mount splits its value on commas, so a comma in the folder would add mount options of its own.
  if (folder.includes(','))
    throw new Error(`the output folder ${folder} holds a comma, which --mount cannot take`);
  return [
    'run',
    '--rm',
    '--network',
    'none',
    ...(user === undefined ? [] : ['--user', user]),
    '--mount',
    `type=bind,source=${folder},target=/data`,
    OSRM_IMAGE,
    ...program,
  ];
}

export interface BuildOptions {
  out: string;
  osm: Sources['osm'];
  fetch: Fetch;
  /** Runs `docker` with these arguments. */
  run: (args: string[]) => void;
}

async function download(fetch: Fetch, url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${String(response.status)}`);
  return response;
}

/** Downloads and checks the extract, builds the graph beside the current one and swaps it in. */
export async function buildGraph(options: BuildOptions): Promise<{ date: string; folder: string }> {
  const { out, osm, fetch, run } = options;

  const response = await download(fetch, osm.url);
  const pbf = new Uint8Array(await response.arrayBuffer());
  const md5 = md5Of(await (await download(fetch, osm.md5)).text());
  if (createHash('md5').update(pbf).digest('hex') !== md5)
    throw new Error('lebanon-latest.osm.pbf fails its MD5 check');
  const date = pbfDate(response.headers.get('last-modified'));

  const work = join(out, 'work');
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  // OSRM names its files after the input: lebanon.osm.pbf gives lebanon.osrm.*.
  writeFileSync(join(work, 'lebanon.osm.pbf'), pbf);
  const user =
    process.getuid === undefined || process.getgid === undefined
      ? undefined
      : `${String(process.getuid())}:${String(process.getgid())}`;
  for (const program of [
    ['osrm-extract', '-p', '/opt/car.lua', '/data/lebanon.osm.pbf'],
    ['osrm-partition', '/data/lebanon.osrm'],
    ['osrm-customize', '/data/lebanon.osrm'],
    // --trial takes an optional value: written bare before the path, it swallows the path.
    ['osrm-routed', '--algorithm', 'mld', '--trial=yes', '/data/lebanon.osrm'],
  ])
    run(dockerArgs(work, program, user));
  rmSync(join(work, 'lebanon.osm.pbf'));
  writeFileSync(join(work, 'dataset.txt'), `${date}\n`);

  const folder = join(out, 'current');
  rmSync(folder, { recursive: true, force: true });
  renameSync(work, folder);
  return { date, folder };
}

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const at = process.argv.indexOf('--out');
  const value = at < 0 ? undefined : process.argv[at + 1];
  if (at >= 0 && (value === undefined || value.startsWith('--')))
    throw new Error('--out needs a value');
  const out = value === undefined ? join(repoRoot, DEFAULT_OUT) : resolve(value);
  const { date, folder } = await buildGraph({
    out,
    osm: readSources().osm,
    fetch: (url) => fetch(url),
    run: (args) => {
      execFileSync('docker', args, { stdio: 'inherit' });
    },
  });
  console.log(`osrm:build: the graph of ${date} is in ${folder}`);
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
