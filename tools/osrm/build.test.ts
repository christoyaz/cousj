// The routing graph (B15; design 01 §9.1, 04 §3.1): the build tool and the services that serve its output.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { read } from '../checks/lib/repo.ts';
import { buildGraph, dockerArgs, OSRM_IMAGE, type Fetch } from './build.ts';

const PBF = new TextEncoder().encode('a small extract');
const MD5 = createHash('md5').update(PBF).digest('hex');
const OSM = {
  url: 'https://x.test/l.osm.pbf',
  md5: 'https://x.test/l.osm.pbf.md5',
  licence: 'ODbL',
};

const fetcher =
  (md5 = MD5): Fetch =>
  (url) =>
    Promise.resolve(
      url.endsWith('.md5')
        ? new Response(`${md5}  l.osm.pbf\n`)
        : new Response(PBF, { headers: { 'last-modified': 'Tue, 22 Dec 2026 21:21:00 GMT' } }),
    );

let out: string;
beforeEach(() => {
  out = mkdtempSync(join(tmpdir(), 'osrm-'));
});
afterEach(() => {
  rmSync(out, { recursive: true, force: true });
});

/** A stand-in for docker: records the program run and writes what osrm-extract would. */
function docker(fail?: string) {
  const ran: string[] = [];
  const commands: string[][] = [];
  const run = (args: string[]): void => {
    const program = args[args.indexOf(OSRM_IMAGE) + 1] ?? '';
    ran.push(program);
    commands.push(args.slice(args.indexOf(OSRM_IMAGE) + 1));
    if (program === fail) throw new Error(`${program} failed`);
    const source = /source=([^,]+),/.exec(args.join(' '))?.[1] ?? '';
    if (program === 'osrm-extract') writeFileSync(join(source, 'lebanon.osrm.properties'), 'x');
  };
  return { ran, commands, run };
}

describe('the build', () => {
  it('checks the extract, runs extract, partition, customize and a trial load, then makes it current', async () => {
    const { ran, run } = docker();
    const { date, folder } = await buildGraph({ out, osm: OSM, fetch: fetcher(), run });
    expect(date).toBe('20261222');
    expect(folder).toBe(join(out, 'current'));
    expect(ran).toEqual(['osrm-extract', 'osrm-partition', 'osrm-customize', 'osrm-routed']);
    expect(readFileSync(join(folder, 'dataset.txt'), 'utf8')).toBe('20261222\n');
    expect(existsSync(join(folder, 'lebanon.osrm.properties'))).toBe(true);
    // The extract is an input, not part of the graph that is served and sent.
    expect(existsSync(join(folder, 'lebanon.osm.pbf'))).toBe(false);
  });

  it('gives each program its full argument list', async () => {
    const { commands, run } = docker();
    await buildGraph({ out, osm: OSM, fetch: fetcher(), run });
    expect(commands).toEqual([
      ['osrm-extract', '-p', '/opt/car.lua', '/data/lebanon.osm.pbf'],
      ['osrm-partition', '/data/lebanon.osrm'],
      ['osrm-customize', '/data/lebanon.osrm'],
      // --trial takes an optional value, so written bare before the path it swallows the path.
      ['osrm-routed', '--algorithm', 'mld', '--trial=yes', '/data/lebanon.osrm'],
    ]);
  });

  it('refuses an extract that fails its MD5 check, before docker runs', async () => {
    const { ran, run } = docker();
    await expect(
      buildGraph({ out, osm: OSM, fetch: fetcher('0'.repeat(32)), run }),
    ).rejects.toThrow('MD5');
    expect(ran).toEqual([]);
  });

  it('keeps the current graph when a step fails', async () => {
    mkdirSync(join(out, 'current'));
    writeFileSync(join(out, 'current', 'dataset.txt'), '20261101\n');
    const { run } = docker('osrm-customize');
    await expect(buildGraph({ out, osm: OSM, fetch: fetcher(), run })).rejects.toThrow('customize');
    expect(readFileSync(join(out, 'current', 'dataset.txt'), 'utf8')).toBe('20261101\n');
  });

  it('runs the image by digest with one bind mount and no network', () => {
    const args = dockerArgs('/w', ['osrm-partition', '/data/lebanon.osrm'], '1000:1000');
    expect(args).toEqual([
      'run',
      '--rm',
      '--network',
      'none',
      '--user',
      '1000:1000',
      '--mount',
      'type=bind,source=/w,target=/data',
      OSRM_IMAGE,
      'osrm-partition',
      '/data/lebanon.osrm',
    ]);
    expect(() => dockerArgs('/a,b', ['osrm-partition'], undefined)).toThrow('comma');
  });
});

interface Service {
  image: string;
  profiles?: string[];
  ports?: unknown[];
  command: string[];
  volumes: unknown[];
  mem_limit?: string;
  environment?: Record<string, string>;
}
const services = (file: string): Record<string, Service> =>
  (parse(read(file), { merge: true, logLevel: 'error' }) as { services: Record<string, Service> })
    .services;

describe.each([
  ['infra/compose/docker-compose.cousj.yml', '${COUSJ_DATA_DIR:?}/osrm:/data:ro,z'],
  [
    'infra/compose/docker-compose.dev.yml',
    // Docker would make a missing .osrm/ as root, and the build could then not write into it.
    {
      type: 'bind',
      source: '../../.osrm',
      target: '/data',
      read_only: true,
      bind: { create_host_path: false },
    },
  ],
])('the service of %s', (file, volume) => {
  it('has a memory limit: the host has no swap', () => {
    // Under design 04 §3.1's budget, and tighter since 24 Dec; the dev stack has none, so only the host file is held to it.
    if (file.endsWith('cousj.yml')) expect(services(file)['osrm']?.mem_limit).toBe('512m');
  });

  it('serves the current graph privately, quietly, from the locked image', () => {
    const osrm = services(file)['osrm'];
    expect(osrm?.image).toBe(OSRM_IMAGE);
    expect(read('infra/compose/images.lock').split('\n')).toContain(OSRM_IMAGE);
    // Off until the graph is on the host: a service without data would stop `up --wait`.
    expect(osrm?.profiles).toEqual(['routing']);
    // Never published: every OSRM URL carries coordinates (04 PV-2).
    expect(osrm?.ports).toBeUndefined();
    expect(osrm?.command).toEqual([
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
    ]);
    expect(osrm?.volumes).toEqual([volume]);
  });
});

it('the functions get OSRM_URL from the host file, empty until routing runs', () => {
  expect(
    services('infra/compose/docker-compose.cousj.yml')['functions']?.environment,
  ).toMatchObject({ OSRM_URL: '${OSRM_URL:-}' });
});
