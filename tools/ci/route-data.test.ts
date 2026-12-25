// route-data (B15; design 01 §9.1, ADR 0024): once a month a GitHub runner builds the routing graph
// (tools/osrm/build.ts), asks it the golden routes (tools/osrm/check.ts) and packs it. It is sent to the staging host
// (`deploy.sh mapdata graph <yyyymmdd> <sha256>`) only while the repository variable ROUTE_DATA_SEND is `on`. Same
// split as map-data: repository code runs with no secret, and the job with the key runs none.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const FILE = fileURLToPath(new URL('../../.github/workflows/route-data.yml', import.meta.url));
const DEPLOY_SH = fileURLToPath(new URL('../../infra/scripts/deploy.sh', import.meta.url));
const DATE = '20261218';
const GRAPH = (
  'cell_metrics cells cnbg cnbg_to_ebg datasource_names ebg ebg_nodes edges enw fileIndex geometry icd ' +
  'maneuver_overrides mldgr names nbg_nodes partition properties ramIndex restrictions timestamp tld tls ' +
  'turn_duration_penalties turn_penalties_index turn_weight_penalties'
)
  .split(' ')
  .map((e) => `lebanon.osrm.${e}`);

interface Step {
  id?: string;
  uses?: string;
  with?: Record<string, string | number | boolean>;
  run?: string;
  env?: Record<string, string>;
}
interface Job {
  if?: string;
  concurrency?: { group: string; 'cancel-in-progress': boolean };
  needs?: string;
  environment?: string;
  permissions?: Record<string, string>;
  steps: Step[];
}
interface Workflow {
  on: Record<string, { cron?: string }[] | null>;
  permissions: Record<string, string>;
  concurrency: { group: string; 'cancel-in-progress': boolean };
  jobs: Record<'build' | 'send', Job>;
}

const workflow = (): Workflow => parse(readFileSync(FILE, 'utf8')) as Workflow;
const job = (name: 'build' | 'send'): Job => workflow().jobs[name];
const script = (name: 'build' | 'send', id: string): string =>
  job(name).steps.find((s) => s.id === id)?.run ?? '';
const flat = (s: string | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();
const sha256 = (data: Buffer): string => createHash('sha256').update(data).digest('hex');
const scratch = (): string => mkdtempSync(join(tmpdir(), 'cousj-route-data-'));
const GUARD =
  "vars.STAGING_DEPLOY == 'on' && github.repository == 'christoyaz/cousj' && github.ref == 'refs/heads/main'";

describe('when and where it runs', () => {
  it('is a monthly schedule and a manual dispatch with no input, on main of this repository only', () => {
    const { on, concurrency, permissions } = workflow();
    expect(Object.keys(on).sort()).toEqual(['schedule', 'workflow_dispatch']);
    expect(on['schedule']).toHaveLength(1);
    expect(on['schedule']?.[0]?.cron).toMatch(/^\d{1,2} \d{1,2} \d{1,2} \* \*$/);
    expect(on['workflow_dispatch'] ?? {}).toEqual({});
    expect(permissions).toEqual({});
    expect(concurrency).toEqual({ group: 'route-data', 'cancel-in-progress': false });
    expect(flat(job('build').if)).toBe(GUARD);
  });

  it('sends nothing until the student sets ROUTE_DATA_SEND to on', () => {
    expect(flat(job('send').if)).toBe(`vars.ROUTE_DATA_SEND == 'on' && ${GUARD}`);
  });
});

describe('the live host', () => {
  // GitHub keeps one waiting run per queue, so a send in the deploy queue could drop a waiting deploy.
  it("stays out of the deploy queue: a deploy that meets the upload's lock tries again instead", () => {
    expect(job('send').concurrency).toBeUndefined();
  });
});

describe('who holds what', () => {
  it('builds with repository code, no environment, no secret and a read-only token', () => {
    expect(job('build').environment).toBeUndefined();
    expect(job('build').permissions).toEqual({ contents: 'read' });
    expect(JSON.stringify(job('build'))).not.toMatch(/secrets\.|STAGING_(SSH|HOST|KNOWN)/);
    const uses = job('build').steps.flatMap((s) => (s.uses === undefined ? [] : [s]));
    for (const s of uses) expect(s.uses).toMatch(/^[\w-]+\/[\w-]+@[0-9a-f]{40}$/);
    const checkout = uses.find((s) => s.uses?.startsWith('actions/checkout@'));
    expect(checkout?.with?.['persist-credentials']).toBe(false);
    const runs = job('build').steps.map((s) => s.run ?? '');
    const built = runs.findIndex((r) => r.includes('node tools/osrm/build.ts'));
    const checked = runs.findIndex((r) => r.includes('node tools/osrm/check.ts'));
    const packed = runs.findIndex((r) => r.includes('graph.tar'));
    expect(built).toBeGreaterThanOrEqual(0);
    expect(checked).toBeGreaterThan(built);
    expect(packed).toBeGreaterThan(checked);
  });

  it('sends from a job with the staging environment that runs no repository code or action', () => {
    expect(job('send').needs).toBe('build');
    expect(job('send').environment).toBe('staging');
    expect(job('send').permissions).toEqual({ actions: 'read' });
    for (const s of job('send').steps) expect(s.uses).toBeUndefined();
    expect(JSON.stringify(job('send'))).not.toMatch(/node tools|pnpm|npm /);
    for (const s of job('send').steps)
      expect(JSON.stringify(s.env ?? {}).includes('secrets.')).toBe(s.id === 'send');
    const send = script('send', 'send');
    expect(send).toContain('-o StrictHostKeyChecking=yes');
    expect(send).toContain('-o UserKnownHostsFile="$dir/known_hosts"');
    expect(send).toContain('-o BatchMode=yes');
    expect(send).toMatch(/trap 'rm -rf "\$dir"' EXIT/);
    expect(send).toContain('umask 077');
    for (const name of ['build', 'send'] as const)
      for (const s of job(name).steps) expect(s.run ?? '').not.toMatch(/\$\{\{/);
  });
});

/** The pack step run for real (GNU tar) over a fake build output. */
function pack(dir: string, stubs = ''): { status: number | null; out: string; outputs: string } {
  const current = join(dir, '.osrm/current');
  mkdirSync(current, { recursive: true });
  for (const file of GRAPH) writeFileSync(join(current, file), `g:${file}`);
  writeFileSync(join(current, 'dataset.txt'), `${DATE}\n`);
  writeFileSync(join(current, 'lebanon.osm.pbf'), 'not sent');
  const outputs = join(dir, 'github-output');
  writeFileSync(outputs, '');
  const result = spawnSync('bash', ['-c', script('build', 'pack')], {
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

describe('the pack step (run for real)', () => {
  it('packs exactly what the real deploy.sh accepts, and reports the date and the digest', () => {
    const dir = scratch();
    const { status, outputs } = pack(dir);
    expect(status).toBe(0);
    const tar = readFileSync(join(dir, 'graph.tar'));
    expect(outputs).toBe(`date=${DATE}\nsha256=${sha256(tar)}\n`);
    const root = join(dir, 'host');
    mkdirSync(root);
    writeFileSync(join(root, '.env'), `APP_ENV=staging\nCOUSJ_DATA_DIR=${root}/data\n`);
    const host = spawnSync('bash', [DEPLOY_SH], {
      input: tar,
      env: {
        ...process.env,
        COUSJ_ROOT: root,
        SSH_ORIGINAL_COMMAND: `mapdata graph ${DATE} ${sha256(tar)}`,
      },
    });
    expect(`${host.stdout.toString()}${host.stderr.toString()}`).toContain(
      `graph ${DATE} installed`,
    );
    expect(readdirSync(join(root, 'data/osrm', DATE)).sort()).toEqual(
      [...GRAPH, 'dataset.txt'].sort(),
    );
  });

  it('gives the same bytes for the same files, whenever they were built', () => {
    const [first, second] = [scratch(), scratch()];
    pack(first);
    spawnSync('sleep', ['1.1']);
    pack(second);
    expect(sha256(readFileSync(join(second, 'graph.tar')))).toBe(
      sha256(readFileSync(join(first, 'graph.tar'))),
    );
  });

  it("refuses a build whose files are not the host's 26, before sending is ever on", () => {
    const dir = scratch();
    mkdirSync(join(dir, '.osrm/current'), { recursive: true });
    writeFileSync(join(dir, '.osrm/current/lebanon.osrm.extra'), 'x');
    const { status, out } = pack(dir);
    expect(status).toBe(1);
    expect(out).toContain('26');
  });

  it("refuses a tar over the host's cap, so the failure shows here and not after the upload", () => {
    const dir = scratch();
    const stubs = join(dir, 'stubs');
    mkdirSync(stubs);
    writeFileSync(join(stubs, 'stat'), '#!/usr/bin/env bash\necho 1610612737\n', { mode: 0o755 });
    const { status, out, outputs } = pack(dir, stubs);
    expect(status).toBe(1);
    expect(out).toContain("over the host's 1.5 GiB cap");
    expect(outputs).toBe('');
  });
});

/** The fetch and send steps run for real, with a stub gh and ssh. */
function send(
  digest: (bytes: Buffer) => string,
  date = DATE,
  member = 'graph.tar',
  sshExit = 0,
  hostSays = '',
) {
  const dir = scratch();
  const stubs = join(dir, 'stubs');
  mkdirSync(stubs);
  writeFileSync(join(dir, member), 'the tar bytes');
  spawnSync('zip', ['-q', 'artifact.zip', member], { cwd: dir });
  writeFileSync(
    join(stubs, 'gh'),
    `#!/usr/bin/env bash
case "$*" in
  *"/actions/runs/77/artifacts"*) echo 4242 ;;
  *"/actions/artifacts/4242/zip"*) cat "${dir}/artifact.zip" ;;
  *) exit 9 ;;
esac
`,
  );
  writeFileSync(
    join(stubs, 'ssh'),
    `#!/usr/bin/env bash\necho "ssh $*" >&2\ncat >/dev/null\necho "${hostSays}" >&2\nexit ${String(sshExit)}\n`,
  );
  writeFileSync(join(stubs, 'sleep'), '#!/usr/bin/env bash\n');
  for (const f of ['gh', 'ssh', 'sleep']) chmodSync(join(stubs, f), 0o755);
  const sent = digest(Buffer.from('the tar bytes'));
  const result = spawnSync(
    'bash',
    ['-c', `${script('send', 'fetch')}\n${script('send', 'send')}`],
    {
      cwd: dir,
      encoding: 'utf8',
      env: {
        PATH: `${stubs}:${process.env['PATH'] ?? ''}`,
        GH_TOKEN: 'fictitious-token',
        GH_REPO: 'christoyaz/cousj',
        RUN_ID: '77',
        DATE: date,
        DIGEST: sent,
        STAGING_SSH_KEY: 'fictitious-key',
        STAGING_HOST: 'host.example.test',
        STAGING_KNOWN_HOSTS: 'host.example.test ssh-ed25519 AAAA',
        GITHUB_STEP_SUMMARY: join(dir, 'summary'),
      },
    },
  );
  return { status: result.status, out: `${result.stdout}${result.stderr}`, sent };
}

describe('the fetch and send steps (run for real)', () => {
  it('sends the tar the build job reported, with its date and digest', () => {
    const { status, out, sent } = send(sha256);
    expect(status).toBe(0);
    expect(out).toContain(`deploy@host.example.test mapdata graph ${DATE} ${sent}`);
  });

  it.each([
    ['another digest', () => send(() => 'a'.repeat(64))],
    ['a date that is not a day', () => send(sha256, '20261318')],
    ['a date with a command in it', () => send(sha256, '20261218; id')],
    ['another member', () => send(sha256, DATE, 'other.tar')],
  ])('refuses %s before any ssh', (_name, run) => {
    const { status, out } = run();
    expect(status).toBe(1);
    expect(out).toContain('refusing');
    expect(out).not.toContain('ssh ');
  });

  it.each([
    ['a lost connection', 255, '', 6],
    ['a lost connection after the verdict', 255, 'error: graph did not work', 1],
    ['a deploy holding the lock', 1, 'error: another deploy is running', 6],
    // Trying again would restart routing on the same bad graph.
    ['a graph the host refused', 1, 'error: graph did not work', 1],
  ])('after %s: exit %i, the host said "%s", %i sends', (_name, exit, says, sends) => {
    const { status, out } = send(sha256, DATE, 'graph.tar', exit, says);
    expect(status).toBe(1);
    expect(out.match(/^ssh /gm)).toHaveLength(sends);
  });
});
