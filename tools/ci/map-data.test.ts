// map-data (B15, RD part 2; design 01 §9.3; ADR 0016 amendment): once a month a GitHub runner builds the map files
// (tools/tiles/build.ts) and sends them to the staging host as one tar over the deploy key
// (`deploy.sh mapdata tiles <yyyymmdd> <sha256>`). The build runs repository code, so it runs in a job with no
// environment, no secret and a read-only token; the job that holds the staging key runs no repository code and no
// third-party action: it takes the tar from the build job's artifact, checks it against the digest the build job
// reported, and sends it. The `staging` environment's branch rule (main only) is the real control; the `if` keeps
// a copy of this file on another branch from building at all.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const FILE = fileURLToPath(new URL('../../.github/workflows/map-data.yml', import.meta.url));
const DEPLOY_SH = fileURLToPath(new URL('../../infra/scripts/deploy.sh', import.meta.url));
const DATE = '20261218';
const FONTS = ['Noto Sans Regular', 'Noto Sans Italic', 'Noto Sans Bold'];
const SPRITES = ['ofm.json', 'ofm.png', 'ofm@2x.json', 'ofm@2x.png'];
const RANGES = Array.from({ length: 256 }, (_, i) => `${String(i * 256)}-${String(i * 256 + 255)}`);

interface Step {
  name?: string;
  id?: string;
  uses?: string;
  with?: Record<string, string | number | boolean>;
  run?: string;
  env?: Record<string, string>;
}
interface Job {
  if?: string;
  needs?: string | string[];
  environment?: string;
  permissions?: Record<string, string>;
  'timeout-minutes'?: number;
  outputs?: Record<string, string>;
  steps: Step[];
}
interface Workflow {
  on: Record<string, { cron?: string }[] | null>;
  permissions: Record<string, string>;
  concurrency: { group: string; 'cancel-in-progress': boolean };
  jobs: Record<string, Job>;
}

const text = (): string => readFileSync(FILE, 'utf8');
const workflow = (): Workflow => parse(text()) as Workflow;
const job = (name: 'build' | 'send'): Job => {
  const found = workflow().jobs[name];
  expect(found).toBeDefined();
  return found as Job;
};
const step = (name: 'build' | 'send', id: string): Step => {
  const found = job(name).steps.find((s) => s.id === id);
  expect(found).toBeDefined();
  return found as Step;
};
const flat = (s: string | undefined): string => (s ?? '').replace(/\s+/g, ' ');
const sha256 = (data: Buffer): string => createHash('sha256').update(data).digest('hex');

describe('when it runs', () => {
  it('is a monthly schedule and a manual dispatch with no input, nothing else', () => {
    const on = workflow().on;
    expect(Object.keys(on).sort()).toEqual(['schedule', 'workflow_dispatch']);
    const cron = on['schedule']?.[0]?.cron ?? '';
    // minute hour day-of-month * *: one day of the month, a fixed time (UTC)
    expect(cron).toMatch(/^\d{1,2} \d{1,2} \d{1,2} \* \*$/);
    expect(on['schedule']).toHaveLength(1);
    expect(on['workflow_dispatch'] ?? {}).toEqual({});
  });

  it('runs on main only, in this repository, once the student has turned the staging host on', () => {
    for (const name of ['build', 'send'] as const) {
      expect(flat(job(name).if)).toContain("github.repository == 'christoyaz/cousj'");
      expect(flat(job(name).if)).toContain("github.ref == 'refs/heads/main'");
      expect(flat(job(name).if)).toMatch(/^vars\.STAGING_DEPLOY == 'on' && /);
    }
  });

  it("has its own concurrency group and never cancels a run halfway (the host's flock refuses a second one)", () => {
    expect(workflow().concurrency).toEqual({ group: 'map-data', 'cancel-in-progress': false });
  });

  it('needs no zizmor suppression: no workflow_run, pull_request_target or repository_dispatch trigger', () => {
    expect(text()).not.toMatch(
      /workflow_run|pull_request_target|repository_dispatch|zizmor: ignore/,
    );
  });
});

describe('the build job: repository code, and no secret', () => {
  it('holds no environment and no secret, and only reads the repository', () => {
    expect(workflow().permissions).toEqual({});
    expect(job('build').environment).toBeUndefined();
    expect(job('build').permissions).toEqual({ contents: 'read' });
    expect(job('build')['timeout-minutes']).toBeLessThanOrEqual(90);
    const body = JSON.stringify(job('build'));
    expect(body).not.toMatch(/secrets\./);
    expect(body).not.toMatch(/STAGING_(SSH_KEY|HOST|KNOWN_HOSTS)/);
  });

  it('checks out without keeping the token, and every action is pinned to a commit', () => {
    const uses = job('build').steps.filter((s) => s.uses !== undefined);
    expect(uses.length).toBeGreaterThanOrEqual(3);
    for (const s of uses) expect(s.uses).toMatch(/^[\w-]+\/[\w-]+@[0-9a-f]{40}$/);
    const checkout = uses.find((s) => s.uses?.startsWith('actions/checkout@'));
    expect(checkout?.with?.['persist-credentials']).toBe(false);
  });

  it('builds with the repository tool and puts the tar in a one-day-or-so artifact', () => {
    const built = job('build').steps.find((s) => (s.run ?? '').includes('tools/tiles/build.ts'));
    expect(built?.run).toMatch(/node tools\/tiles\/build\.ts --out "?\$?[\w{}./]*\.tiles"?/);
    const upload = job('build').steps.find((s) => s.uses?.startsWith('actions/upload-artifact@'));
    expect(upload?.with?.['name']).toBe('map-tiles');
    expect(upload?.with?.['path']).toBe('tiles.tar');
    expect(upload?.with?.['if-no-files-found']).toBe('error');
    expect(Number(upload?.with?.['retention-days'])).toBeLessThanOrEqual(7);
  });

  it('reports the date and the digest of the tar as job outputs', () => {
    expect(job('build').outputs).toEqual({
      date: '${{ steps.pack.outputs.date }}',
      sha256: '${{ steps.pack.outputs.sha256 }}',
    });
  });

  it('passes nothing through an expression into a script line', () => {
    for (const name of ['build', 'send'] as const)
      for (const s of job(name).steps) expect(s.run ?? '').not.toMatch(/\$\{\{/);
  });
});

describe('the send job: the staging key, and no repository code', () => {
  it('waits for the build, holds the staging environment and may read artifacts of this run only', () => {
    expect(job('send').needs).toBe('build');
    expect(job('send').environment).toBe('staging');
    expect(job('send').permissions).toEqual({ actions: 'read' });
    expect(job('send')['timeout-minutes']).toBeLessThanOrEqual(30);
  });

  it('runs no repository code and no third-party action', () => {
    for (const s of job('send').steps) expect(s.uses).toBeUndefined();
    expect(JSON.stringify(job('send'))).not.toMatch(/actions\/checkout|node tools|pnpm|npm /);
  });

  it('keeps the staging secrets to the one step that sends', () => {
    for (const s of job('send').steps) {
      const secrets = Object.values(s.env ?? {}).filter((v) => v.includes('secrets.'));
      if (s.id === 'send')
        expect(s.env).toMatchObject({
          STAGING_SSH_KEY: '${{ secrets.STAGING_SSH_KEY }}',
          STAGING_HOST: '${{ secrets.STAGING_HOST }}',
          STAGING_KNOWN_HOSTS: '${{ secrets.STAGING_KNOWN_HOSTS }}',
        });
      else expect(secrets).toEqual([]);
    }
  });

  it('checks the host key it was given, removes the key file, and never silences ssh', () => {
    const run = step('send', 'send').run ?? '';
    expect(run).toContain('-o StrictHostKeyChecking=yes');
    expect(run).toContain('-o UserKnownHostsFile="$dir/known_hosts"');
    expect(run).toContain('-o BatchMode=yes');
    expect(run).toMatch(/trap 'rm -rf "\$dir"' EXIT/);
    expect(run).toContain('umask 077');
    expect(run).toMatch(/"deploy@\$STAGING_HOST" "mapdata tiles \$DATE \$DIGEST" < tiles\.tar/);
    expect(run).not.toMatch(/ -q\b|LogLevel=(QUIET|FATAL)|>\s*\/dev\/null/);
  });

  it("takes the build job's date and digest through the environment, not into the script text", () => {
    expect(step('send', 'send').env).toMatchObject({
      DATE: '${{ needs.build.outputs.date }}',
      DIGEST: '${{ needs.build.outputs.sha256 }}',
    });
  });
});

/** The pack step run for real (GNU tar), over a fake tiles folder shaped like a tiles build's output. */
function fakeTiles(dir: string, extra: (tiles: string) => void = () => undefined): void {
  const tiles = join(dir, '.tiles');
  mkdirSync(join(tiles, 'sprites/ofm_f384'), { recursive: true });
  mkdirSync(join(tiles, 'sources'), { recursive: true });
  mkdirSync(join(tiles, 'tmp'), { recursive: true });
  writeFileSync(
    join(tiles, `lebanon-${DATE}.pmtiles`),
    Buffer.concat([Buffer.from('PMTiles\x03'), Buffer.from('x')]),
  );
  writeFileSync(join(tiles, 'sources', `lebanon-${DATE}.osm.pbf`), 'not served');
  writeFileSync(join(tiles, 'tmp', 'scratch'), 'not served');
  for (const font of FONTS) {
    mkdirSync(join(tiles, 'fonts', font), { recursive: true });
    for (const range of RANGES)
      writeFileSync(join(tiles, 'fonts', font, `${range}.pbf`), `${font}${range}`);
  }
  for (const file of SPRITES) writeFileSync(join(tiles, 'sprites/ofm_f384', file), file);
  extra(tiles);
}

function pack(dir: string, stubs = ''): { status: number | null; out: string; outputs: string } {
  const outputs = join(dir, 'github-output');
  writeFileSync(outputs, '');
  const result = spawnSync('bash', ['-c', step('build', 'pack').run ?? ''], {
    cwd: dir,
    encoding: 'utf8',
    env: { PATH: `${stubs}:${process.env['PATH'] ?? ''}`, GITHUB_OUTPUT: outputs },
  });
  return {
    status: result.status,
    out: `${result.stdout}${result.stderr}`,
    outputs: readFileSync(outputs, 'utf8'),
  };
}

describe('the pack step (run for real, with GNU tar)', () => {
  it('writes one tar of the archive, fonts and sprites, never sources/ or tmp/, and reports date and digest', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-map-pack-'));
    fakeTiles(dir);
    const { status, outputs } = pack(dir);
    expect(status).toBe(0);
    const tarBytes = readFileSync(join(dir, 'tiles.tar'));
    expect(outputs).toBe(`date=${DATE}\nsha256=${sha256(tarBytes)}\n`);
    const names = spawnSync('tar', ['-tf', join(dir, 'tiles.tar')], { encoding: 'utf8' })
      .stdout.split('\n')
      .filter(Boolean);
    expect(names.filter((n) => n.startsWith('sources') || n.startsWith('tmp'))).toEqual([]);
    expect(names).toContain(`lebanon-${DATE}.pmtiles`);
    expect(names.filter((n) => n.endsWith('.pbf'))).toHaveLength(3 * 256);
    expect(names.filter((n) => /^sprites\/ofm_f384\/ofm/.test(n))).toHaveLength(4);
    const ownership = spawnSync('tar', ['-tvf', join(dir, 'tiles.tar')], {
      encoding: 'utf8',
    }).stdout;
    expect(ownership).toMatch(/ 0\/0 /);
    expect(ownership).not.toMatch(/runner|ubuntu|root/);
  });

  it('is accepted by the real deploy.sh mapdata (the host reads exactly what the workflow writes)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-map-host-'));
    fakeTiles(dir);
    expect(pack(dir).status).toBe(0);
    const tarBytes = readFileSync(join(dir, 'tiles.tar'));
    const root = join(dir, 'host');
    const data = join(root, 'data');
    mkdirSync(root, { recursive: true });
    writeFileSync(
      join(root, '.env'),
      [
        'APP_ENV=staging',
        'PUBLIC_HOST_MODE=subdomains',
        'PUBLIC_BASE_DOMAIN=cousj-staging.duckdns.org',
        `COUSJ_DATA_DIR=${data}`,
        '',
      ].join('\n'),
    );
    const result = spawnSync('bash', [DEPLOY_SH], {
      input: tarBytes,
      env: {
        ...process.env,
        COUSJ_ROOT: root,
        SSH_ORIGINAL_COMMAND: `mapdata tiles ${DATE} ${sha256(tarBytes)}`,
      },
      maxBuffer: 64 * 1024 * 1024,
    });
    const out = `${result.stdout.toString()}${result.stderr.toString()}`;
    expect(out).toContain(`tiles ${DATE} installed`);
    expect(result.status).toBe(0);
    expect(readdirSync(join(data, 'tiles')).sort()).toEqual([
      'fonts',
      `lebanon-${DATE}.pmtiles`,
      'sprites',
    ]);
  });

  it.each([
    [
      'no archive',
      (t: string) => {
        rmSync(join(t, `lebanon-${DATE}.pmtiles`));
      },
    ],
    [
      'two archives',
      (t: string) => {
        writeFileSync(join(t, 'lebanon-20261101.pmtiles'), 'PMTiles\x03');
      },
    ],
    [
      'an archive with a bad name',
      (t: string) => {
        writeFileSync(join(t, 'lebanon-1.pmtiles'), 'x');
      },
    ],
  ])('refuses %s before it writes a tar', (_name, change) => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-map-bad-'));
    fakeTiles(dir, change);
    const { status, out, outputs } = pack(dir);
    expect(status).toBe(1);
    expect(out).toContain('exactly one lebanon-<yyyymmdd>.pmtiles');
    expect(outputs).toBe('');
    expect(readdirSync(dir)).not.toContain('tiles.tar');
  });

  it("refuses a tar one byte over the host's 256 MiB cap, so the failure shows here and not after the upload", () => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-map-cap-'));
    fakeTiles(dir);
    const stubs = join(dir, 'stubs');
    mkdirSync(stubs);
    const run = (size: number): ReturnType<typeof pack> => {
      writeFileSync(join(stubs, 'stat'), `#!/usr/bin/env bash\necho ${String(size)}\n`, {
        mode: 0o755,
      });
      return pack(dir, stubs);
    };
    const over = run(268435457);
    expect(over.status).toBe(1);
    expect(over.out).toContain("over the host's 256 MiB cap");
    expect(over.outputs).toBe('');
    expect(run(268435456).status).toBe(0);
  });
});

/** The fetch and send steps run for real, with stub gh, unzip stays real and a stub ssh that records the stdin. */
function runSend(
  dir: string,
  digest: string,
  date = DATE,
  sshExit = '0',
): { status: number | null; out: string } {
  const stubs = join(dir, 'stubs');
  mkdirSync(stubs, { recursive: true });
  // gh: the artifact list answers one id; the zip endpoint writes the zip made by the test.
  writeFileSync(
    join(stubs, 'gh'),
    `#!/usr/bin/env bash
case "$*" in
  *"/actions/runs/"*"/artifacts"*)
    filter=""; prev=""
    for a in "$@"; do [[ "$prev" == --jq ]] && filter="$a"; prev="$a"; done
    jq -r "$filter" "${dir}/artifacts.json" ;;
  *"/actions/artifacts/4242/zip"*) cat "${dir}/artifact.zip" ;;
  *) echo "unexpected gh $*" >&2; exit 9 ;;
esac
`,
  );
  writeFileSync(
    join(stubs, 'ssh'),
    `#!/usr/bin/env bash
echo "ssh $*" >&2
wc -c >> "${dir}/ssh-stdin-bytes"
exit ${sshExit}
`,
  );
  writeFileSync(join(stubs, 'sleep'), `#!/usr/bin/env bash\necho "$1" >> "${dir}/sleeps"\n`);
  for (const f of ['gh', 'ssh', 'sleep']) chmodSync(join(stubs, f), 0o755);
  const env = {
    PATH: `${stubs}:${process.env['PATH'] ?? ''}`,
    GH_TOKEN: 'fictitious-token',
    GH_REPO: 'christoyaz/cousj',
    RUN_ID: '77',
    DATE: date,
    DIGEST: digest,
    STAGING_SSH_KEY: 'fictitious-key',
    STAGING_HOST: 'host.example.test',
    STAGING_KNOWN_HOSTS: 'host.example.test ssh-ed25519 AAAA',
    GITHUB_STEP_SUMMARY: join(dir, 'summary'),
  };
  const script = [step('send', 'fetch').run ?? '', step('send', 'send').run ?? ''].join('\n');
  const result = spawnSync('bash', ['-c', script], { cwd: dir, encoding: 'utf8', env });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

describe('the fetch and send steps (run for real, with a stub gh and ssh)', () => {
  function artifact(dir: string, body: string, members = ['tiles.tar']): Buffer {
    mkdirSync(dir, { recursive: true });
    for (const member of members) writeFileSync(join(dir, member), body);
    spawnSync('zip', ['-q', join(dir, 'artifact.zip'), ...members], { cwd: dir });
    // Several artifacts: only the newest live map-tiles one (4242) may be fetched.
    const item = (id: number, name: string, expired: boolean, at: string): object => ({
      id,
      name,
      expired,
      created_at: at,
    });
    writeFileSync(
      join(dir, 'artifacts.json'),
      JSON.stringify({
        artifacts: [
          item(1, 'map-tiles', false, '2026-12-17T03:00:00Z'),
          item(4242, 'map-tiles', false, '2026-12-18T03:00:00Z'),
          item(9, 'map-tiles', true, '2026-12-18T05:00:00Z'),
          item(8, 'other', false, '2026-12-18T06:00:00Z'),
        ],
      }),
    );
    return Buffer.from(body);
  }

  it('sends the tar the build job reported, with the date and digest in the request', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-map-send-'));
    const bytes = artifact(dir, 'the tar bytes');
    const { status, out } = runSend(dir, sha256(bytes));
    expect(status).toBe(0);
    expect(out).toContain(`deploy@host.example.test mapdata tiles ${DATE} ${sha256(bytes)}`);
    expect(readFileSync(join(dir, 'ssh-stdin-bytes'), 'utf8').trim()).toBe(String(bytes.length));
    expect(readFileSync(join(dir, 'summary'), 'utf8')).toContain(DATE);
  });

  it('refuses a tar whose digest is not the one the build job reported, before any ssh', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-map-swap-'));
    artifact(dir, 'swapped bytes');
    const { status, out } = runSend(dir, sha256(Buffer.from('the tar bytes')));
    expect(status).toBe(1);
    expect(out).toContain('does not match');
    expect(out).not.toContain('ssh ');
  });

  it('refuses a date that is not a real day and a digest that is not 64 hex digits, before any ssh', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-map-date-'));
    const good = sha256(artifact(dir, 'x'));
    for (const [date, digest] of [
      ['2026121', good],
      ['20261318', good],
      ['20261218; id', good],
      [DATE, 'abc'],
      [DATE, `${good}; id`],
    ] as const) {
      const { status, out } = runSend(dir, digest, date);
      expect(status).toBe(1);
      expect(out).toContain('refusing');
      expect(out).not.toContain('ssh ');
    }
  });

  it.each([[['tiles.tar', 'extra']], [['other.tar']]])(
    'refuses an artifact whose members are %j, before any ssh',
    (members) => {
      const dir = mkdtempSync(join(tmpdir(), 'cousj-map-zip-'));
      const bytes = artifact(dir, 'the tar bytes', members);
      const { status, out } = runSend(dir, sha256(bytes));
      expect(status).toBe(1);
      expect(out).toContain('not exactly tiles.tar');
      expect(out).not.toContain('ssh ');
    },
  );

  it('tries the host again when the first attempts fail (a deploy may hold its lock), then fails the run', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-map-retry-'));
    const bytes = artifact(dir, 'the tar bytes');
    const { status, out } = runSend(dir, sha256(bytes), DATE, '1');
    expect(status).toBe(1);
    expect(out.match(/^ssh /gm)).toHaveLength(3);
    expect(out).toContain('the host refused the map files after 3 attempts');
    expect(readFileSync(join(dir, 'sleeps'), 'utf8')).toBe('90\n90\n');
    const sent = readFileSync(join(dir, 'ssh-stdin-bytes'), 'utf8').trim().split('\n');
    expect(sent).toEqual([String(bytes.length), String(bytes.length), String(bytes.length)]);
  });
});
