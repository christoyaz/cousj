// `deploy.sh mapdata tiles <yyyymmdd> <sha256>` (B15; design 01 §9.3; RD): the monthly map files reach the host as one
// tar on standard input over the deploy key, so no registry, token or login lives on the host. These tests run the
// real script with bash against a scratch host folder, with a hand-made tar writer so a hostile entry (a link, a
// device, `../`) can be built without root. What they guard: only the exact set of names a tiles build writes is
// ever installed; a wrong digest, a size over the cap, a link, a device, an absolute or `..` name, a missing,
// extra or duplicate member and a bad archive header each refuse before anything is touched; a good set is
// swapped in without a gap for the archive; no value of the environment file is ever printed.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { settingsFor } from '../tiles/build.ts';
import { read, repoRoot } from './lib/repo.ts';

// Every test of this file starts shell scripts (deploy.sh mapdata), so each gets 30 s, not Vitest's 5 s: CI's unit job failed on
// 22 Dec when one took over 5 s on a loaded runner. Only the limit grows; no assertion, wait or retry is added.
vi.setConfig({ testTimeout: 30_000 });

const DEPLOY = join(repoRoot, 'infra/scripts/deploy.sh');
const DATE = '20261217';
const SECRET = 'fictitious-test-value-0123456789abcdef';
const FONTS = ['Noto Sans Regular', 'Noto Sans Italic', 'Noto Sans Bold'];
const SPRITES = ['ofm.json', 'ofm.png', 'ofm@2x.json', 'ofm@2x.png'];
const RANGES = Array.from({ length: 256 }, (_, i) => `${String(i * 256)}-${String(i * 256 + 255)}`);

interface Entry {
  name: string;
  /** '0' file, '5' directory, '2' symlink, '1' hard link, '3' character device, '6' fifo. */
  type?: string;
  body?: Buffer | string;
  link?: string;
  /** Extended (PAX) header records written before the entry, as a tar writer does for a sparse file. */
  pax?: Record<string, string>;
}

/** One 512-byte ustar header and the padded body of an entry (enough of the format for the script's reader). */
function tarEntry({ name, type = '0', body = '', link = '', pax }: Entry): Buffer {
  if (pax) {
    const records = Buffer.concat(
      Object.entries(pax).map(([key, value]) => {
        const rest = ` ${key}=${value}\n`;
        let length = Buffer.byteLength(rest) + 1;
        while (Buffer.byteLength(`${String(length)}${rest}`) !== length) length += 1;
        return Buffer.from(`${String(length)}${rest}`);
      }),
    );
    return Buffer.concat([
      tarEntry({ name: 'PaxHeader/x', type: 'x', body: records }),
      tarEntry({ name, type, body, link }),
    ]);
  }
  const data = Buffer.from(body);
  const header = Buffer.alloc(512);
  header.write(name, 0, 100, 'utf8');
  header.write('0000644\0', 100);
  header.write('0000000\0', 108);
  header.write('0000000\0', 116);
  header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124);
  header.write('00000000000\0', 136);
  header.write('        ', 148);
  header.write(type, 156);
  header.write(link, 157, 100, 'utf8');
  header.write('ustar\0', 257);
  header.write('00', 263);
  const sum = [...header].reduce((a, b) => a + b, 0);
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  const pad = Buffer.alloc((512 - (data.length % 512)) % 512);
  return Buffer.concat([header, data, pad]);
}

const tar = (entries: Entry[]): Buffer =>
  Buffer.concat([...entries.map(tarEntry), Buffer.alloc(1024)]);

const pmtiles = (extra = ''): Buffer =>
  Buffer.concat([Buffer.from('PMTiles\x03'), Buffer.from(extra)]);

/** The members a tiles build writes (tools/tiles/build.ts), without its `sources/` cache. */
function goodEntries(date = DATE, tag = 'new'): Entry[] {
  return [
    { name: `lebanon-${date}.pmtiles`, body: pmtiles(tag) },
    { name: 'fonts/', type: '5' },
    ...FONTS.flatMap((font) => [
      { name: `fonts/${font}/`, type: '5' },
      ...RANGES.map((range) => ({
        name: `fonts/${font}/${range}.pbf`,
        body: `${tag}:${font}:${range}`,
      })),
    ]),
    { name: 'sprites/', type: '5' },
    { name: 'sprites/ofm_f384/', type: '5' },
    ...SPRITES.map((file) => ({ name: `sprites/ofm_f384/${file}`, body: `${tag}:${file}` })),
  ];
}

const sha256 = (data: Buffer): string => createHash('sha256').update(data).digest('hex');

interface Host {
  root: string;
  data: string;
  tiles: string;
  run: (
    request: string,
    input?: Buffer,
    env?: Record<string, string>,
  ) => { status: number | null; out: string };
}

/** A scratch host: COUSJ_ROOT with an environment file (fictitious values), and a stub docker that records calls. */
function host(): Host {
  const root = mkdtempSync(join(tmpdir(), 'cousj-mapdata-'));
  const data = join(root, 'data');
  const stubs = join(root, 'stubs');
  mkdirSync(stubs);
  writeFileSync(
    join(stubs, 'docker'),
    `#!/usr/bin/env bash\necho "docker $*" >> "${root}/docker.log"\nexit 1\n`,
    {
      mode: 0o755,
    },
  );
  writeFileSync(
    join(root, '.env'),
    [
      'APP_ENV=staging',
      'PUBLIC_HOST_MODE=subdomains',
      'PUBLIC_BASE_DOMAIN=cousj-staging.duckdns.org',
      `COUSJ_DATA_DIR=${data}`,
      `INTERNAL_FUNCTIONS_SECRET=${SECRET}`,
      '',
    ].join('\n'),
  );
  return {
    root,
    data,
    tiles: join(data, 'tiles'),
    run: (request, input, env = {}) => {
      const result = spawnSync('bash', [DEPLOY], {
        input,
        env: {
          ...process.env,
          PATH: `${stubs}:${process.env['PATH'] ?? ''}`,
          COUSJ_ROOT: root,
          SSH_ORIGINAL_COMMAND: request,
          ...env,
        },
        maxBuffer: 64 * 1024 * 1024,
      });
      return {
        status: result.status,
        out: `${result.stdout.toString()}${result.stderr.toString()}`,
      };
    },
  };
}

const ask = (date = DATE, digest = ''): string => `mapdata tiles ${date} ${digest}`;

function tree(dir: string, base = dir): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? [`${join(dir, entry.name).slice(base.length)}/`, ...tree(join(dir, entry.name), base)]
      : [join(dir, entry.name).slice(base.length)],
  );
}

describe('deploy.sh mapdata: a good tiles set', () => {
  it('installs the archive, fonts and sprites, and prints the setting to change, never a value', () => {
    const h = host();
    const archive = tar(goodEntries());
    const { status, out } = h.run(ask(DATE, sha256(archive)), archive);
    expect(out).toContain(`lebanon-${DATE}.pmtiles`);
    expect(status).toBe(0);
    expect(
      readFileSync(join(h.tiles, `lebanon-${DATE}.pmtiles`))
        .subarray(0, 8)
        .toString('latin1'),
    ).toBe('PMTiles\x03');
    expect(readFileSync(join(h.tiles, 'fonts/Noto Sans Bold/65280-65535.pbf'), 'utf8')).toBe(
      'new:Noto Sans Bold:65280-65535',
    );
    expect(readdirSync(join(h.tiles, 'fonts')).sort()).toEqual([...FONTS].sort());
    expect(readdirSync(join(h.tiles, 'sprites/ofm_f384')).sort()).toEqual([...SPRITES].sort());
    // Caddy runs as another user: files are world-readable, folders world-traversable, nothing is writable by others.
    expect(statSync(join(h.tiles, `lebanon-${DATE}.pmtiles`)).mode & 0o777).toBe(0o644);
    expect(statSync(join(h.tiles, 'fonts')).mode & 0o777).toBe(0o755);
    // The app draws a map only once all three addresses are set (the settings are the console's to change), so the
    // script prints each one, as tools/tiles/build.ts writes them.
    const settings = settingsFor('https://tiles.cousj-staging.duckdns.org', DATE);
    for (const key of ['map.tiles_url', 'map.glyphs_url', 'map.sprite_url'])
      expect(out).toMatch(new RegExp(`${key} = ${String(settings[key]).replaceAll('.', '\\.')}\n`));
    // The tiles address ends the log: map-data.yml's summary points the operator at the log's end for it.
    expect(out.trimEnd().split('\n').at(-1)).toContain(
      `map.tiles_url = ${String(settings['map.tiles_url'])}`,
    );
    expect(out).not.toContain(SECRET);
    expect(readFileSync(join(h.root, 'mapdata.log'), 'utf8')).toMatch(
      new RegExp(`^\\S+ tiles ${DATE} ${sha256(archive)} ${String(archive.length)}\\n$`),
    );
    // Nothing is left in the staging folder, and the stack was never touched.
    expect(readdirSync(h.data).filter((name) => name.startsWith('.mapdata'))).toEqual([]);
    expect(existsSync(join(h.root, 'docker.log'))).toBe(false);
  });

  it('keeps this archive and the one the previous run installed, and replaces fonts and sprites', () => {
    const h = host();
    for (const date of ['20261117', '20261217', '20270117']) {
      const archive = tar(goodEntries(date, date));
      expect(h.run(ask(date, sha256(archive)), archive).status).toBe(0);
    }
    expect(
      readdirSync(h.tiles)
        .filter((name) => name.endsWith('.pmtiles'))
        .sort(),
    ).toEqual(['lebanon-20261217.pmtiles', 'lebanon-20270117.pmtiles']);
    expect(readFileSync(join(h.tiles, 'sprites/ofm_f384/ofm.json'), 'utf8')).toBe(
      '20270117:ofm.json',
    );
    // no .old or .new leftovers beside the served folders
    expect(readdirSync(h.tiles).sort()).toEqual([
      'fonts',
      'lebanon-20261217.pmtiles',
      'lebanon-20270117.pmtiles',
      'sprites',
    ]);
  });

  it('never deletes the archive the previous run installed, even when an older date arrives', () => {
    const h = host();
    for (const date of ['20261101', '20261201', '20261015']) {
      const archive = tar(goodEntries(date, date));
      expect(h.run(ask(date, sha256(archive)), archive).status).toBe(0);
    }
    // The setting may still name 20261201: it stays with the new one; the middle date of the three goes.
    expect(
      readdirSync(h.tiles)
        .filter((name) => name.endsWith('.pmtiles'))
        .sort(),
    ).toEqual(['lebanon-20261015.pmtiles', 'lebanon-20261201.pmtiles']);
  });

  it('refuses the same date when the archive is the same but the glyphs or sprites differ', () => {
    const h = host();
    const first = tar(goodEntries('20270117', 'first'));
    expect(h.run(ask('20270117', sha256(first)), first).status).toBe(0);
    // Same archive bytes (the disk comparison would accept them), another sprite body: only the log can refuse it.
    const changed = tar(
      goodEntries('20270117', 'first').map((entry) =>
        entry.name === 'sprites/ofm_f384/ofm.json' ? { ...entry, body: 'changed sprite' } : entry,
      ),
    );
    const before = tree(h.tiles);
    const { status, out } = h.run(ask('20270117', sha256(changed)), changed);
    expect(status).toBe(1);
    expect(out).toContain('other bytes');
    expect(tree(h.tiles)).toEqual(before);
    expect(readFileSync(join(h.tiles, 'sprites/ofm_f384/ofm.json'), 'utf8')).toBe('first:ofm.json');
  });

  it('keeps the previous archive when the date just installed is sent again with the same bytes', () => {
    const h = host();
    for (const date of ['20261101', '20261201']) {
      const archive = tar(goodEntries(date, date));
      expect(h.run(ask(date, sha256(archive)), archive).status).toBe(0);
    }
    // The setting may still name 20261101: a re-run of 20261201 (a flaky workflow step) must not delete it.
    const again = tar(goodEntries('20261201', '20261201'));
    expect(h.run(ask('20261201', sha256(again)), again).status).toBe(0);
    expect(
      readdirSync(h.tiles)
        .filter((name) => name.endsWith('.pmtiles'))
        .sort(),
    ).toEqual(['lebanon-20261101.pmtiles', 'lebanon-20261201.pmtiles']);
  });

  it('refuses a date whose archive is already on disk with other bytes, even with no log line', () => {
    const h = host();
    const first = tar(goodEntries('20261201', 'first'));
    expect(h.run(ask('20261201', sha256(first)), first).status).toBe(0);
    rmSync(join(h.root, 'mapdata.log'));
    const other = tar(goodEntries('20261201', 'other'));
    const before = tree(h.tiles);
    const { status, out } = h.run(ask('20261201', sha256(other)), other);
    expect(status).toBe(1);
    expect(out).toContain('other bytes');
    expect(tree(h.tiles)).toEqual(before);
    expect(readFileSync(join(h.tiles, 'fonts/Noto Sans Bold/0-255.pbf'), 'utf8')).toBe(
      'first:Noto Sans Bold:0-255',
    );
  });

  it('refuses a size cap that is not a plain number', () => {
    const h = host();
    const archive = tar(goodEntries());
    const { status, out } = h.run(ask(DATE, sha256(archive)), archive, {
      COUSJ_MAPDATA_MAX_BYTES: 'a[$(touch pwned)]',
    });
    expect(status).toBe(1);
    expect(out).toContain('plain number');
    expect(existsSync(join(h.tiles, `lebanon-${DATE}.pmtiles`))).toBe(false);
  });

  it('keeps the newest other archive when the log is lost or an older date is sent again', () => {
    const lost = host();
    for (const date of ['20261101', '20261201']) {
      const archive = tar(goodEntries(date, date));
      expect(lost.run(ask(date, sha256(archive)), archive).status).toBe(0);
    }
    rmSync(join(lost.root, 'mapdata.log'));
    const next = tar(goodEntries('20270101', 'next'));
    expect(lost.run(ask('20270101', sha256(next)), next).status).toBe(0);
    expect(readdirSync(lost.tiles).filter((name) => name.endsWith('.pmtiles'))).toContain(
      'lebanon-20261201.pmtiles',
    );

    const repaired = host();
    for (const date of ['20261101', '20261201', '20261101', '20270101']) {
      const archive = tar(goodEntries(date, date));
      expect(repaired.run(ask(date, sha256(archive)), archive).status).toBe(0);
    }
    expect(readdirSync(repaired.tiles).filter((name) => name.endsWith('.pmtiles'))).toContain(
      'lebanon-20261201.pmtiles',
    );
  });

  it('refuses a size cap with a leading zero (bash would read it as octal)', () => {
    const h = host();
    const archive = tar(goodEntries());
    const { status, out } = h.run(ask(DATE, sha256(archive)), archive, {
      COUSJ_MAPDATA_MAX_BYTES: '0999999',
    });
    expect(status).toBe(1);
    expect(out).toContain('plain number');
  });

  it('runs again for the same date with the same bytes, and refuses the same date with other bytes', () => {
    const h = host();
    const first = tar(goodEntries('20270117', 'first'));
    expect(h.run(ask('20270117', sha256(first)), first).status).toBe(0);
    expect(h.run(ask('20270117', sha256(first)), first).status).toBe(0);
    const other = tar(goodEntries('20270117', 'other'));
    const before = tree(h.tiles);
    const { status, out } = h.run(ask('20270117', sha256(other)), other);
    expect(status).toBe(1);
    expect(out).toContain('other bytes');
    expect(tree(h.tiles)).toEqual(before);
    expect(readFileSync(join(h.tiles, 'fonts/Noto Sans Regular/0-255.pbf'), 'utf8')).toBe(
      'first:Noto Sans Regular:0-255',
    );
  });
});

describe('deploy.sh mapdata: every refusal happens before the served folder changes', () => {
  /** A host that already serves an older set, to prove a refusal leaves it exactly as it was. */
  function served(): { h: Host; before: string[] } {
    const h = host();
    const first = tar(goodEntries('20261117', 'old'));
    expect(h.run(ask('20261117', sha256(first)), first).status).toBe(0);
    return { h, before: tree(h.tiles) };
  }
  const refused = (name: string, archive: Buffer, message: RegExp, date = DATE): void => {
    it(name, () => {
      const { h, before } = served();
      const { status, out } = h.run(ask(date, sha256(archive)), archive);
      expect(status).toBe(1);
      expect(out).toMatch(message);
      expect(tree(h.tiles)).toEqual(before);
      expect(readFileSync(join(h.tiles, 'fonts/Noto Sans Bold/0-255.pbf'), 'utf8')).toBe(
        'old:Noto Sans Bold:0-255',
      );
      expect(readdirSync(h.data).filter((entry) => entry.startsWith('.mapdata'))).toEqual([]);
      expect(out).not.toContain(SECRET);
    });
  };
  const without = (name: string): Entry[] => goodEntries().filter((entry) => entry.name !== name);
  const instead = (name: string, entry: Entry): Entry[] =>
    goodEntries().map((e) => (e.name === name ? entry : e));

  it('refuses an environment file outside the strict subset, and changes nothing', () => {
    const { h, before } = served();
    writeFileSync(join(h.root, '.env'), `${readFileSync(join(h.root, '.env'), 'utf8')}X = y\n`);
    const archive = tar(goodEntries());
    const { status, out } = h.run(ask(DATE, sha256(archive)), archive);
    expect(status).toBe(1);
    expect(out).toContain('strict subset');
    expect(tree(h.tiles)).toEqual(before);
    expect(out).not.toContain(SECRET);
  });

  it('refuses an archive whose digest is not the one asked for', () => {
    const { h, before } = served();
    const archive = tar(goodEntries());
    const { status, out } = h.run(ask(DATE, sha256(Buffer.from('other'))), archive);
    expect(status).toBe(1);
    expect(out).toContain('digest');
    expect(tree(h.tiles)).toEqual(before);
  });

  it('refuses more bytes than the cap, whatever the digest says', () => {
    const { h, before } = served();
    const archive = tar(goodEntries());
    const { status, out } = h.run(ask(DATE, sha256(archive)), archive, {
      COUSJ_MAPDATA_MAX_BYTES: String(archive.length - 1),
    });
    expect(status).toBe(1);
    expect(out).toContain('larger than');
    expect(tree(h.tiles)).toEqual(before);
  });

  refused(
    'refuses a symbolic link',
    tar(
      instead('sprites/ofm_f384/ofm.png', {
        name: 'sprites/ofm_f384/ofm.png',
        type: '2',
        link: '/etc/shadow',
      }),
    ),
    /not a plain file or folder/,
  );
  refused(
    'refuses a hard link',
    tar(
      instead('sprites/ofm_f384/ofm.png', {
        name: 'sprites/ofm_f384/ofm.png',
        type: '1',
        link: 'fonts/x',
      }),
    ),
    /not a plain file or folder/,
  );
  refused(
    'refuses a device and a fifo',
    tar(instead('sprites/ofm_f384/ofm.png', { name: 'sprites/ofm_f384/ofm.png', type: '3' })),
    /not a plain file or folder/,
  );
  refused(
    'refuses a fifo entry',
    tar(instead('sprites/ofm_f384/ofm.png', { name: 'sprites/ofm_f384/ofm.png', type: '6' })),
    /not a plain file or folder/,
  );
  refused(
    'refuses a name that climbs out with ..',
    tar([...goodEntries(), { name: 'fonts/../../../etc/cron.d/x', body: 'x' }]),
    /not a name of a tiles build/,
  );
  refused(
    'refuses an absolute name',
    tar([...goodEntries(), { name: '/etc/cron.d/x', body: 'x' }]),
    /not a name of a tiles build/,
  );
  refused(
    'refuses a name a tiles build never writes (the sources cache, a stray file)',
    tar([...goodEntries(), { name: 'sources/lebanon.osm.pbf', body: 'x' }]),
    /not a name of a tiles build/,
  );
  refused(
    'refuses a PAX sparse member that claims 2 GB for the archive',
    tar([
      ...without(`lebanon-${DATE}.pmtiles`),
      {
        // sparse format 1.0: the data area opens with the map (one 8-byte piece at offset 0), then the bytes.
        name: 'GNUSparseFile.0/x',
        pax: {
          'GNU.sparse.major': '1',
          'GNU.sparse.minor': '0',
          'GNU.sparse.name': `lebanon-${DATE}.pmtiles`,
          'GNU.sparse.realsize': String(2 * 1024 ** 3),
        },
        body: Buffer.concat([
          Buffer.from('1\n0\n8\n'.padEnd(512, '\0'), 'latin1'),
          Buffer.from('PMTiles\x03'),
        ]),
      },
    ]),
    /sparse member is not accepted/,
  );
  refused(
    'refuses a member twice',
    tar([...goodEntries(), { name: 'sprites/ofm_f384/ofm.json', body: 'again' }]),
    /twice/,
  );
  refused(
    'refuses a set with a glyph missing',
    tar(without('fonts/Noto Sans Italic/256-511.pbf')),
    /incomplete/,
  );
  refused('refuses a set with no archive', tar(without(`lebanon-${DATE}.pmtiles`)), /incomplete/);
  refused(
    'refuses an archive named for another date',
    tar(goodEntries('20261216')),
    /not a name of a tiles build/,
  );
  refused(
    'refuses an archive that is not PMTiles version 3',
    tar(instead(`lebanon-${DATE}.pmtiles`, { name: `lebanon-${DATE}.pmtiles`, body: 'not a map' })),
    /PMTiles/,
  );
  refused(
    'refuses a compressed tar (a bomb needs no compression to be read)',
    Buffer.from(spawnSync('gzip', ['-c'], { input: tar(goodEntries()) }).stdout),
    /not a tar archive/,
  );
  refused(
    'refuses a tar cut off inside a member',
    tar(goodEntries()).subarray(0, 700),
    /not a tar archive|incomplete/,
  );
  refused('refuses garbage', Buffer.from('this is not a tar archive\n'), /not a tar archive/);
  refused('refuses an empty input', Buffer.alloc(0), /not a tar archive/);

  it('refuses a request that is not "mapdata tiles <yyyymmdd> <sha256>", before reading anything', () => {
    for (const request of [
      'mapdata',
      'mapdata tiles',
      `mapdata tiles ${DATE}`,
      `mapdata osrm ${DATE} ${'a'.repeat(64)}`,
      `mapdata tiles 2026121 ${'a'.repeat(64)}`,
      `mapdata tiles 20261340 ${'a'.repeat(64)}`,
      `mapdata tiles ${DATE} ${'A'.repeat(64)}`,
      `mapdata tiles ${DATE} ${'a'.repeat(63)}`,
      `mapdata tiles ${DATE} ${'a'.repeat(64)} extra`,
      `mapdata tiles ${DATE} ${'a'.repeat(64)}; rm -rf /`,
      `mapdata  tiles ${DATE} ${'a'.repeat(64)}`,
    ]) {
      const h = host();
      const { status, out } = h.run(request, tar(goodEntries()));
      expect(status, request).toBe(1);
      expect(out, request).toContain('usage: deploy.sh');
      expect(existsSync(h.data), request).toBe(false);
    }
  });

  it('refuses to run while a deploy holds the lock', async () => {
    const h = host();
    mkdirSync(h.root, { recursive: true });
    const holder = spawn(
      'bash',
      ['-c', `exec 9>"${join(h.root, 'deploy.lock')}"; flock 9; echo held; sleep 20`],
      {
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    );
    try {
      await new Promise<void>((resolve) => {
        holder.stdout.once('data', () => {
          resolve();
        });
      });
      const archive = tar(goodEntries());
      const { status, out } = h.run(ask(DATE, sha256(archive)), archive);
      expect(status).toBe(1);
      expect(out).toContain('another deploy is running');
      expect(existsSync(h.tiles)).toBe(false);
    } finally {
      holder.kill();
    }
  });
});

describe('deploy.sh mapdata: the lists match the tiles build, and the script stays small and plain', () => {
  const script = read('infra/scripts/deploy.sh');
  // Only the mapdata function: another change converts the older python3 call of the Realtime limits (RK).
  const start = script.indexOf('mapdata_main() {');
  const body = start < 0 ? '' : script.slice(start, script.indexOf('\n}\n', start) + 3);

  it('names exactly the font stacks and sprite files that tools/tiles/sources.json pins', () => {
    const sources = JSON.parse(read('tools/tiles/sources.json')) as {
      glyphs: { fontstacks: string[] };
      sprite: { files: Record<string, string>; folder: string };
    };
    expect([...sources.glyphs.fontstacks].sort()).toEqual([...FONTS].sort());
    expect(Object.keys(sources.sprite.files).sort()).toEqual([...SPRITES].sort());
    for (const font of sources.glyphs.fontstacks) expect(body).toContain(font);
    for (const file of Object.keys(sources.sprite.files)) expect(body).toContain(file);
    expect(body).toContain(sources.sprite.folder);
  });

  it('runs every python3 in isolated mode, and never extracts with tar', () => {
    const calls = body
      .split('\n')
      .filter((line) => /\bpython3\b/.test(line) && !line.trim().startsWith('#'));
    expect(calls.length).toBeGreaterThan(0);
    for (const line of calls) expect(line).toMatch(/python3 -I\b/);
    expect(body).not.toMatch(/\btar\s+-?x/);
  });

  it('takes no credential and opens no connection: no curl, wget, docker login or token name', () => {
    expect(body.length).toBeGreaterThan(500);
    expect(body).not.toMatch(/\b(curl|wget|ssh|scp|docker|oras|crane)\b/);
    expect(body).not.toMatch(/TOKEN|PASSWORD|SECRET/);
  });
});

// `deploy.sh mapdata graph <yyyymmdd> <sha256>` (B15; design 01 §9.1): the OSRM graph, built off the host, reaches it
// the same way. Same guards as the tiles; then the routing service starts on it, or the previous graph stays.
const GRAPH_FILES = [
  'cell_metrics',
  'cells',
  'cnbg',
  'cnbg_to_ebg',
  'datasource_names',
  'ebg',
  'ebg_nodes',
  'edges',
  'enw',
  'fileIndex',
  'geometry',
  'icd',
  'maneuver_overrides',
  'mldgr',
  'names',
  'nbg_nodes',
  'partition',
  'properties',
  'ramIndex',
  'restrictions',
  'timestamp',
  'tld',
  'tls',
  'turn_duration_penalties',
  'turn_penalties_index',
  'turn_weight_penalties',
].map((ext) => `lebanon.osrm.${ext}`);

const graph = (date: string, tag = 'g'): Entry[] => [
  ...GRAPH_FILES.map((name) => ({ name, body: `${tag}:${name}` })),
  { name: 'dataset.txt', body: `${date}\n` },
];
const askGraph = (date: string, archive: Buffer): string =>
  `mapdata graph ${date} ${sha256(archive)}`;

/** A host with a deployed release; docker succeeds, answers the route check, and logs the profile and stdin. */
function routingHost(
  routeAnswer = '{"code":"Ok"}',
): Host & { log: () => string; stub: (answer: string, failOn?: string) => void } {
  const h = host();
  const release = join(h.root, 'releases', 'abc');
  mkdirSync(join(release, 'infra/compose'), { recursive: true });
  writeFileSync(join(release, 'infra/compose/docker-compose.cousj.yml'), 'services:\n  osrm:\n');
  symlinkSync(release, join(h.root, 'current'));
  writeFileSync(
    join(h.root, '.env'),
    `${readFileSync(join(h.root, '.env'), 'utf8')}COMPOSE_PROFILES=core,edge\n`,
  );
  const stub = (answer: string, failOn = 'nothing-fails'): void => {
    writeFileSync(
      join(h.root, 'stubs', 'docker'),
      `#!/usr/bin/env bash
echo "docker profiles=\${COMPOSE_PROFILES:-} url=\${OSRM_URL:-} $*" >> "${h.root}/docker.log"
case "$*" in
  *"${failOn}"*) exit 1 ;;
  *"exec -T osrm"*) echo '${answer}' ;;
  *psql*) cat >> "${h.root}/docker.log" ;;
esac
`,
      { mode: 0o755 },
    );
  };
  stub(routeAnswer);
  return { ...h, stub, log: () => readFileSync(join(h.root, 'docker.log'), 'utf8') };
}

describe('deploy.sh mapdata graph', () => {
  const send = (h: Host, date: string, entries = graph(date)) => {
    const archive = tar(entries);
    return h.run(askGraph(date, archive), archive);
  };
  const current = (h: Host): string => readlinkSync(join(h.data, 'osrm', 'current'));

  it('installs the graph, starts routing on it, checks a route and records the dataset', () => {
    const h = routingHost();
    const { status, out } = send(h, '20261222');
    expect(out).toContain('graph 20261222 installed');
    expect(status).toBe(0);
    expect(current(h)).toBe('20261222');
    expect(readFileSync(join(h.data, 'osrm/current/lebanon.osrm.mldgr'), 'utf8')).toBe(
      'g:lebanon.osrm.mldgr',
    );
    expect(statSync(join(h.data, 'osrm/20261222')).mode & 0o777).toBe(0o755);
    const log = h.log();
    expect(log).toMatch(
      /profiles=core,edge,routing url=http:\/\/osrm:5000 .*up -d --wait --force-recreate --no-deps osrm/,
    );
    expect(log).toMatch(/up -d --wait --no-deps functions/);
    expect(log).toContain('route.osrm_dataset_version');
    // 08 §13.4: the change is audited like a console save, the date in ISO form (8 digits read as a phone).
    expect(log).toContain('-v date=20261222 -v iso=2026-12-22');
    expect(log).toContain("private.audit(null, 'settings.update', 'setting', key,");
    expect(log).toContain('version = s.version + 1');
    // An old value the audit check refuses (saved by hand in the console) is logged as withheld.
    expect(log).toContain("case when private.diff_ok(to_jsonb(was)) then was else 'withheld' end");
    expect(readFileSync(join(h.root, 'mapdata.log'), 'utf8')).toMatch(
      / graph 20261222 [0-9a-f]{64} \d+\n$/,
    );
    expect(out).not.toContain(SECRET);
  });

  it('keeps the current and the previous graph only', () => {
    const h = routingHost();
    for (const date of ['20261022', '20261122', '20261222']) expect(send(h, date).status).toBe(0);
    expect(readdirSync(join(h.data, 'osrm')).sort()).toEqual(['20261122', '20261222', 'current']);
  });

  it('puts the previous graph back when no route comes from the new one', () => {
    const h = routingHost();
    expect(send(h, '20261122').status).toBe(0);
    writeFileSync(
      join(h.root, 'stubs', 'docker'),
      readFileSync(join(h.root, 'stubs', 'docker'), 'utf8').replace(
        '"code":"Ok"',
        '"code":"NoRoute"',
      ),
    );
    const { status, out } = send(h, '20261222');
    expect(status).toBe(1);
    expect(out).toContain('previous graph');
    expect(current(h)).toBe('20261122');
    expect(existsSync(join(h.data, 'osrm/20261222'))).toBe(false);
    expect(readFileSync(join(h.root, 'mapdata.log'), 'utf8')).not.toContain('20261222');
  });

  it('leaves routing off when the very first graph gives no route', () => {
    const h = routingHost('{"code":"NoRoute"}');
    expect(send(h, '20261222').status).toBe(1);
    expect(existsSync(join(h.data, 'osrm/current'))).toBe(false);
    expect(h.log()).toMatch(/--profile routing rm -sf osrm/);
  });

  it.each([
    ['a missing file', graph('20261222').slice(1), /incomplete/],
    [
      'a stray file',
      [...graph('20261222'), { name: 'lebanon.osm.pbf', body: 'x' }],
      /not a name of a graph/,
    ],
    [
      'a link',
      [
        ...graph('20261222').slice(1),
        { name: GRAPH_FILES[0] ?? '', type: '2', link: '/etc/shadow' },
      ],
      /not a plain file/,
    ],
    ['another date inside', graph('20261221'), /dataset\.txt/],
  ])('refuses %s before anything changes', (_, entries, message) => {
    const h = routingHost();
    const { status, out } = send(h, '20261222', entries);
    expect(status).toBe(1);
    expect(out).toMatch(message);
    expect(existsSync(join(h.data, 'osrm/current'))).toBe(false);
    expect(existsSync(join(h.root, 'docker.log'))).toBe(false);
  });

  it('refuses a release with no routing service, before anything changes', () => {
    const h = routingHost();
    writeFileSync(
      join(h.root, 'releases/abc/infra/compose/docker-compose.cousj.yml'),
      'services:\n',
    );
    const { status, out } = send(h, '20261222');
    expect(status).toBe(1);
    expect(out).toContain('no routing service');
    expect(existsSync(join(h.data, 'osrm'))).toBe(false);
  });

  it('keeps the older graph when the current date is sent again', () => {
    const h = routingHost();
    for (const date of ['20261122', '20261222', '20261222']) expect(send(h, date).status).toBe(0);
    expect(readdirSync(join(h.data, 'osrm')).sort()).toEqual(['20261122', '20261222', 'current']);
  });

  it.each(['no-deps functions', 'psql'])(
    'puts the previous graph back when the step "%s" fails',
    (step) => {
      const h = routingHost();
      expect(send(h, '20261122').status).toBe(0);
      h.stub('{"code":"Ok"}', step);
      const { status, out } = send(h, '20261222');
      expect(status).toBe(1);
      expect(out).toContain('previous graph was put back');
      expect(current(h)).toBe('20261122');
      expect(existsSync(join(h.data, 'osrm/20261222'))).toBe(false);
    },
  );

  it('goes back to the last recorded graph after a run that died with a new one linked', () => {
    const h = routingHost();
    expect(send(h, '20261122').status).toBe(0);
    // What a run killed between the link and the route check leaves behind.
    mkdirSync(join(h.data, 'osrm/20261222'));
    for (const { name, body } of graph('20261222'))
      writeFileSync(join(h.data, 'osrm/20261222', name), body ?? '');
    rmSync(join(h.data, 'osrm/current'));
    symlinkSync('20261222', join(h.data, 'osrm/current'));
    h.stub('{"code":"NoRoute"}');
    const { status, out } = send(h, '20261222');
    expect(status).toBe(1);
    expect(out).toContain('previous graph was put back');
    expect(current(h)).toBe('20261122');
    expect(existsSync(join(h.data, 'osrm/20261222'))).toBe(false);
  });

  it('leaves a recorded graph serving when sending it again fails', () => {
    const h = routingHost();
    expect(send(h, '20261222').status).toBe(0);
    h.stub('{"code":"Ok"}', 'no-deps functions');
    const { status, out } = send(h, '20261222');
    expect(status).toBe(1);
    expect(out).toContain('stays');
    expect(current(h)).toBe('20261222');
    expect(existsSync(join(h.data, 'osrm/20261222/dataset.txt'))).toBe(true);
  });

  it('refuses a wrong digest, too large a stream and a member twice', () => {
    const h = routingHost();
    const archive = tar(graph('20261222'));
    const wrong = h.run(`mapdata graph 20261222 ${'a'.repeat(64)}`, archive);
    expect(wrong.out).toContain('digest');
    const large = h.run(askGraph('20261222', archive), archive, { COUSJ_GRAPH_MAX_BYTES: '100' });
    expect(large.out).toContain('larger than');
    const twice = send(h, '20261222', [...graph('20261222'), { name: 'dataset.txt', body: 'x' }]);
    expect(twice.out).toContain('twice');
    expect([wrong.status, large.status, twice.status]).toEqual([1, 1, 1]);
    expect(existsSync(join(h.data, 'osrm/current'))).toBe(false);
  });
});

// The first deploy of this change is run by the deploy.sh already on the host, which installs the new pair for the
// next one: the release must need nothing new from the host, and must behave as before while there is no graph.
describe('mapdata graph: the deploy that brings it in', () => {
  it('adds no host file and no unit beyond the names the installed scripts already allow', () => {
    const lists = read('infra/scripts/lib/host-install.sh');
    const names = (list: string): string[] =>
      (new RegExp(`^${list}=\\(([^)]*)\\)`, 'm').exec(lists)?.[1] ?? '').split(' ');
    expect(readdirSync(join(repoRoot, 'infra/scripts/lib')).sort()).toEqual(
      [...names('HOST_LIBS'), ...names('HOST_LIBS_CHECKOUT')].sort(),
    );
    expect(names('HOST_LIBS')).toEqual(['common.sh', 'host-install.sh', 'backup.sh']);
    expect(names('HOST_UNIT_NAMES')).toEqual([
      'cousj-dns-update',
      'cousj-backup',
      'cousj-restore-drill',
    ]);
  });

  it('turns routing on only once a graph is on the host', () => {
    const h = routingHost();
    const compose = (): void => {
      const result = spawnSync(
        'bash',
        [
          '-c',
          '. "$1"; compose "$2" ps',
          'x',
          join(repoRoot, 'infra/scripts/lib/common.sh'),
          h.root,
        ],
        {
          env: {
            ...process.env,
            PATH: `${join(h.root, 'stubs')}:${process.env['PATH'] ?? ''}`,
            COUSJ_ROOT: h.root,
          },
        },
      );
      expect(result.status).toBe(0);
    };
    compose();
    expect(h.log()).toMatch(/^docker profiles= url= compose /);
    mkdirSync(join(h.data, 'osrm/current'), { recursive: true });
    writeFileSync(join(h.data, 'osrm/current/dataset.txt'), '20261222\n');
    compose();
    expect(h.log()).toMatch(/\ndocker profiles=core,edge,routing url=http:\/\/osrm:5000 compose /);
  });
});
