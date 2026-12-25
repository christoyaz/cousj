// pnpm security:all (design 08 §25.7, 09 §4.14; B50 part 1). Nothing here starts a tool or a container:
// every command goes through the injected `exec`.
import { describe, expect, it } from 'vitest';
import { exists, read } from '../checks/lib/repo.ts';
import type { BoundedResult } from '../checks/lib/bounded.ts';
import {
  type Deps,
  dockerEndpointProblem,
  localDay,
  PINNED_ENV,
  pnpmCommand,
  run,
  scrubEnv,
  type Step,
  steps,
  toolPath,
} from './all.ts';

const PNPM: [string, ...string[]] = ['pnpm'];
const tool = (name: string): string => name;
const all = (): Step[] => steps(PNPM, tool);
const byName = (name: string): Step => {
  const found = all().find((step) => step.name === name);
  if (found === undefined) throw new Error(`no step ${name}`);
  return found;
};
const line = (step: Step): string => step.command.join(' ');

const ok = (stdout = ''): BoundedResult => ({ status: 0, stdout, stderr: '', timedOut: false });
const bad = (stderr = 'boom'): BoundedResult => ({
  status: 1,
  stdout: '',
  stderr,
  timedOut: false,
});

interface World {
  /** Answers by a part of the command line; the first match wins. */
  answers?: [string, BoundedResult][];
  env?: NodeJS.ProcessEnv;
  files?: string[];
  /** The files under tools/pentest, and what security/pt-coverage.yaml says. */
  attacks?: string[];
  register?: string;
  migrations?: string[];
}

/** What gitleaks says after a scan, on stderr, with its colours. */
function scanned(commits: number): BoundedResult {
  const stderr = `\u001b[90m9:00PM\u001b[0m INF ${String(commits)} commits scanned.\nINF no leaks found\n`;
  return { status: 0, stdout: '', stderr, timedOut: false };
}

const LOCAL_TARGET = 'Target: local stack (127.0.0.1:54322)\n';
const APPLIED = ['20260101000000', '20260102000000'];

const HEALTHY: [string, BoundedResult][] = [
  ['schema_migrations', ok(`${APPLIED.join('\n')}\n`)],
  ['test db --local', ok(`All tests successful.\n${LOCAL_TARGET}`)],
  ['db lint --local', ok(LOCAL_TARGET)],
  ['shellcheck --version', ok('version: 0.9.0\n')],
  ['docker context inspect', ok('unix:///var/run/docker.sock\n')],
  ['docker version', ok('29.0.0\n')],
  ['docker ps', ok('abc123\n')],
  ['rev-parse --is-shallow-repository', ok('false\n')],
  ['rev-parse HEAD', ok('0123456789abcdef0123456789abcdef01234567\n')],
  ['status --porcelain', ok('')],
  ['ls-files', ok('package.json\n')],
  ['gitleaks version', ok('8.30.1\n')],
  ['rev-list --all --count', ok('100\n')],
  ['gitleaks git', scanned(99)],
  ['actionlint -version', ok('1.7.12\n')],
  ['zizmor --version', ok('zizmor 1.30.1\n')],
  ['int:test pentest', ok(' Test Files  3 passed (3)\n      Tests  7 passed (7)\n')],
  ['idp:test', ok(' Test Files  2 passed (2)\n      Tests  5 passed (5)\n')],
];

const ATTACKS = ['tools/pentest/auth/pt-auth.int.test.ts', 'tools/pentest/lib/sign-in.ts'];

/** The proofs the register may name outside tools/pentest, which the attack steps run too. */
const OUTSIDE = [
  'tools/realtime/user-topic.int.test.ts',
  'tools/races/b33-races.int.test.ts',
  'tools/keycloak/gotrue.int.test.ts',
  'tools/keycloak/hooks.int.test.ts',
];

const REGISTER = 'PT-AUTH-01: tools/pentest/auth/pt-auth.int.test.ts\n';

function world(setup: World = {}) {
  const ran: string[] = [];
  const written = new Map<string, string>();
  const writes: [string, string][] = [];
  const logs: string[] = [];
  const deps: Deps = {
    exec: (command) => {
      const text = command.join(' ');
      ran.push(text);
      const answer = [...(setup.answers ?? []), ...HEALTHY].find(([part]) => text.includes(part));
      return Promise.resolve(answer?.[1] ?? ok(`output of ${text}`));
    },
    write: (file, text) => {
      written.set(file, text);
      writes.push([file, text]);
    },
    exists: (path) =>
      (setup.files ?? ['tools/pentest', 'security/pt-coverage.yaml', ...OUTSIDE]).includes(path),
    list: () => setup.attacks ?? ATTACKS,
    migrations: () => setup.migrations ?? APPLIED.map((version) => `${version}_b01_thing.sql`),
    readBinary: (path) =>
      new TextEncoder().encode(
        path.endsWith('pt-coverage.yaml')
          ? (setup.register ?? REGISTER)
          : 'not the pinned download',
      ),
    platform: 'linux-x64',
    hide: [
      ['/work/repo', '<repo>'],
      ['/home/maya', '<home>'],
    ],
    env: setup.env ?? {},
    now: new Date('2026-12-23T12:00:00Z'),
    log: (text) => logs.push(text),
  };
  const executed = (step: Step): boolean => ran.includes(line(step));
  const summary = (): string => written.get('2026-12-23/README.md') ?? '';
  return { deps, ran, written, writes, logs, executed, summary };
}

const go = (w: ReturnType<typeof world>): Promise<number> => run(w.deps, all());

describe('the list of checks', () => {
  it('holds every local tool of design 08 §25.7 and no tool that needs a deployed target', () => {
    expect(all().map((step) => step.name)).toEqual([
      'gitleaks',
      'semgrep',
      'osv-scanner',
      'pnpm-audit',
      'actionlint',
      'zizmor-offline',
      'licences',
      'sql-conventions',
      'rpc-coverage',
      'cleartext-guard',
      'compose-guard',
      'config-check',
      'rls-matrix-generated',
      'pgtap',
      'config-check-db',
      'matrix-coverage',
      'inventory-check',
      'db-lint',
      'db-advisors',
      'pentest',
      'pentest-sign-in',
    ]);
  });

  it("audits this repository's lockfile against the public registry, whatever pnpm was told", () => {
    // PNPM_CONFIG_LOCKFILE_DIR naming a folder with an empty lockfile passed the audit (targeted check).
    expect(line(byName('pnpm-audit'))).toContain(' --lockfile-dir .');
    expect(line(byName('pnpm-audit'))).toContain(' --registry https://registry.npmjs.org/');
  });

  it('runs every database check on the local stack only', () => {
    // --workdir beats SUPABASE_WORKDIR: another folder's tests passed as this branch's (review round 2).
    for (const name of ['pgtap', 'db-lint']) {
      expect(line(byName(name)), name).toContain(' --workdir .');
    }
    expect(line(byName('pgtap'))).toContain('test db --local');
    expect(line(byName('db-lint'))).toContain('db lint --local ');
    const stack = all().filter((step) => step.needs === 'stack');
    expect(stack.map((step) => step.name)).toEqual([
      'pgtap',
      'config-check-db',
      'matrix-coverage',
      'inventory-check',
      'db-lint',
      'db-advisors',
      'pentest',
      'pentest-sign-in',
    ]);
    // The one address of the list is the audit's public registry, asserted above.
    const lines = all().map(line).join('\n').replace('https://registry.npmjs.org/', '');
    expect(lines).not.toMatch(/--linked|--db-url|--project-ref|https?:\/\//);
  });

  it("lints the SQL with package.json's own db:lint arguments, plus --local", () => {
    const scripts = (JSON.parse(read('package.json')) as { scripts: Record<string, string> })
      .scripts;
    const wanted = (scripts['db:lint'] ?? '').replace('supabase db lint', 'db lint --local');
    expect(line(byName('db-lint'))).toContain(wanted);
    expect(scripts['security:all']).toBe('node tools/security/all.ts');
  });

  it("scans the whole history with the nightly's gitleaks arguments, every file read as text", () => {
    const args = byName('gitleaks').command.slice(1).join(' ');
    const nightly = read('.github/workflows/nightly.yml').replaceAll('"', '');
    // A git attribute from any file ("-diff", a textconv) must not hide contents from the scan.
    const extra = ' --text --no-textconv --no-color --diff-merges=separate';
    expect(args).toContain(`--log-opts=-m --all${extra} `);
    expect(nightly).toContain(`gitleaks ${args.replace(extra, '')}`);
  });

  it('names only scripts that exist', () => {
    const scripts = all().flatMap((step) =>
      step.command.filter((part) => /^(tools|security)\/.*\.ts$/.test(part)),
    );
    expect(scripts.length).toBeGreaterThan(8);
    expect(scripts.filter((path) => !exists(path))).toEqual([]);
  });
});

describe('a run', () => {
  it('passes only when every check ran and passed, and writes the reports pack', async () => {
    const w = world();
    expect(await go(w)).toBe(0);
    for (const step of all()) expect(w.executed(step), step.name).toBe(true);
    expect(w.written.size).toBe(all().length + 1);
    expect(w.written.get('2026-12-23/01-gitleaks.txt')).toContain('exit 0');
    expect(w.summary()).toContain('Result: PASSED');
    expect(w.summary()).toContain('`pnpm security:all`');
    expect(w.summary()).toContain('0123456789abcdef0123456789abcdef01234567');
    expect(w.summary()).toContain('2026-12-23');
    expect(w.summary()).toContain('## Not run by this command');
    for (const missing of [
      'ZAP',
      'testssl',
      'MobSF',
      'Trivy',
      'demo-attacks.sh',
      'native-guard',
      'online audits',
      'edited draft migration',
    ]) {
      expect(w.summary()).toContain(missing);
    }
  });

  it('marks the pack unfinished before the first check, so a crash leaves no old pass', async () => {
    const w = world();
    await go(w);
    expect(w.writes[0]?.[0]).toBe('2026-12-23/README.md');
    expect(w.writes[0]?.[1]).toContain('Result: INCOMPLETE');
  });

  it('runs the other checks after a failure, fails, and keeps the output', async () => {
    const w = world({ answers: [['tools/ci/osv.ts', bad('a known hole')]] });
    expect(await go(w)).toBe(1);
    expect(w.executed(byName('db-advisors'))).toBe(true);
    expect(w.written.get('2026-12-23/03-osv-scanner.txt')).toContain('a known hole');
    expect(w.summary()).toContain('Result: FAILED');
    expect(w.summary()).toMatch(/\| osv-scanner \| FAILED \|/);
    expect(w.summary()).toMatch(/\| pgtap \| passed \|/);
  });

  it('counts a check stopped at its time limit as failed', async () => {
    const stopped = { status: null, stdout: '', stderr: '', timedOut: true };
    const w = world({ answers: [['licences.ts', stopped]] });
    expect(await go(w)).toBe(1);
    expect(w.written.get('2026-12-23/07-licences.txt')).toContain('stopped at its time limit');
  });

  it('does not pass when the local stack is down: its checks are not run, and said so', async () => {
    const w = world({ answers: [['docker ps', ok('')]] });
    expect(await go(w)).toBe(1);
    expect(w.executed(byName('pgtap'))).toBe(false);
    expect(w.executed(byName('semgrep'))).toBe(true);
    expect(w.summary()).toMatch(/\| pgtap \| NOT RUN \|/);
    expect(w.written.get('2026-12-23/14-pgtap.txt')).toContain('pnpm dev:up');
  });

  it('does not run the container checks without Docker', async () => {
    const w = world({ answers: [['docker version', bad('cannot connect')]] });
    expect(await go(w)).toBe(1);
    expect(w.executed(byName('semgrep'))).toBe(false);
    expect(w.executed(byName('db-lint'))).toBe(false);
    expect(w.executed(byName('osv-scanner'))).toBe(true);
    expect(w.summary()).toMatch(/\| semgrep \| NOT RUN \|/);
  });

  it('refuses a Docker on another machine before anything runs', async () => {
    for (const setup of [
      { answers: [['docker context inspect', ok('ssh://deploy@staging.example.test\n')]] },
      { env: { DOCKER_HOST: 'tcp://203.0.113.5:2376' } },
    ] satisfies World[]) {
      const w = world(setup);
      expect(await go(w)).toBe(2);
      expect(all().filter(w.executed)).toEqual([]);
      expect(w.written.size).toBe(0);
      expect(w.logs.join('\n')).toContain('local stack only');
    }
  });

  it('does not run a tool that is not the pinned version', async () => {
    const w = world({ answers: [['zizmor --version', ok('zizmor 1.0.0\n')]] });
    expect(await go(w)).toBe(1);
    expect(w.executed(byName('zizmor-offline'))).toBe(false);
    expect(w.written.get('2026-12-23/06-zizmor-offline.txt')).toContain('zizmor 1.30.1 is needed');
  });

  it('does not run actionlint without shellcheck, which it would skip without saying', async () => {
    const w = world({ answers: [['shellcheck --version', bad('not found')]] });
    expect(await go(w)).toBe(1);
    expect(w.executed(byName('actionlint'))).toBe(false);
    expect(w.summary()).toMatch(/\| actionlint \| NOT RUN \|/);
    expect(w.written.get('2026-12-23/05-actionlint.txt')).toContain('shellcheck');
  });

  it('asks zizmor for its offline audits, so it needs no token and calls nobody', () => {
    expect(line(byName('zizmor-offline'))).toContain('zizmor --offline ');
  });

  it("does not run a fetch-tool install whose bytes are not the pinned download's", async () => {
    const w = world();
    const list = steps(PNPM, (name) => `/work/repo/bin/${name}`);
    expect(await run(w.deps, list)).toBe(1);
    expect(w.written.get('2026-12-23/06-zizmor-offline.txt')).toContain('SHA-256');
    expect(w.ran.filter((command) => command.startsWith('/work/repo/bin/'))).toEqual([]);
  });

  it('does not check a database that lacks a migration, or holds one the branch does not', async () => {
    for (const migrations of [
      [...APPLIED, '20260103000000'].map((version) => `${version}_b01_thing.sql`),
      ['20260101000000_b01_thing.sql'],
    ]) {
      const w = world({ migrations });
      expect(await go(w)).toBe(1);
      expect(w.executed(byName('pgtap'))).toBe(false);
      expect(w.executed(byName('db-advisors'))).toBe(false);
      expect(w.written.get('2026-12-23/14-pgtap.txt')).toContain('pnpm db:reset');
    }
    const unread = world({ answers: [['schema_migrations', bad('no such table')]] });
    expect(await go(unread)).toBe(1);
    expect(unread.executed(byName('pgtap'))).toBe(false);
  });

  it('fails a Supabase CLI check that does not name the local database as its target', async () => {
    const elsewhere = ok('Target: local stack (192.0.2.1:54322)\n');
    const w = world({ answers: [['test db --local', elsewhere]] });
    expect(await go(w)).toBe(1);
    expect(w.summary()).toMatch(/\| pgtap \| FAILED \|/);
    expect(w.written.get('2026-12-23/14-pgtap.txt')).toContain('127.0.0.1:54322');
  });

  it('keeps the folders of this machine out of the reports', async () => {
    const w = world({
      answers: [['licences.ts', ok('read /work/repo/package.json and /home/maya/.npmrc\n')]],
    });
    await go(w);
    const report = w.written.get('2026-12-23/07-licences.txt') ?? '';
    expect(report).toContain('read <repo>/package.json and <home>/.npmrc');
    expect([...w.written.values()].join('\n')).not.toMatch(/\/work\/repo|\/home\/maya/);
  });

  it('does not call a shallow clone a scan of the whole history', async () => {
    const w = world({ answers: [['--is-shallow-repository', ok('true\n')]] });
    expect(await go(w)).toBe(1);
    expect(w.executed(byName('gitleaks'))).toBe(false);
    expect(w.written.get('2026-12-23/01-gitleaks.txt')).toContain('git fetch --unshallow');
  });

  it('fails a gitleaks run that did not read the history, whatever its exit code', async () => {
    // With colour forced in a git config file, gitleaks parsed nothing, scanned 0 commits and exited 0.
    for (const answer of [scanned(0), scanned(50), ok('no leaks found')]) {
      const w = world({ answers: [['gitleaks git', answer]] });
      expect(await go(w)).toBe(1);
      expect(w.summary()).toMatch(/\| gitleaks \| FAILED \|/);
      expect(w.written.get('2026-12-23/01-gitleaks.txt')).toContain('commits');
    }
    const uncounted = world({ answers: [['rev-list --all --count', bad('no')]] });
    expect(await go(uncounted)).toBe(1);
    expect(uncounted.summary()).toMatch(/\| gitleaks \| FAILED \|/);
  });

  it('refuses a .gitleaksignore, which would silence findings', async () => {
    const w = world({ answers: [['ls-files', ok('a.ts\n.gitleaksignore\n')]] });
    expect(await go(w)).toBe(1);
    expect(w.executed(byName('gitleaks'))).toBe(false);
    expect(w.summary()).toMatch(/\| gitleaks \| FAILED \|/);
    const ignored = world({ files: ['.gitleaksignore'] });
    expect(await go(ignored)).toBe(1);
    expect(ignored.executed(byName('gitleaks'))).toBe(false);
  });

  it('runs the attack tests of tools/pentest and prints their register', async () => {
    expect(line(byName('pentest'))).toBe(
      'pnpm int:test pentest realtime/user-topic races/b33-races',
    );
    const w = world();
    expect(await go(w)).toBe(0);
    expect(w.written.get('2026-12-23/20-pentest.txt')).toContain(REGISTER);
  });

  it('runs the proofs outside tools/pentest too, and counts them', async () => {
    expect(line(byName('pentest'))).toBe(
      'pnpm int:test pentest realtime/user-topic races/b33-races',
    );
    expect(line(byName('pentest-sign-in'))).toBe('pnpm idp:test keycloak/gotrue keycloak/hooks');
    // The folder's file alone: the Realtime proof did not run.
    const short = ' Test Files  1 passed (1)\n      Tests  7 passed (7)\n';
    for (const [command, name] of [
      ['int:test pentest', 'pentest'],
      ['idp:test', 'pentest-sign-in'],
    ] as const) {
      const w = world({ answers: [[command, ok(short)]] });
      expect(await go(w), name).toBe(1);
      expect(w.summary(), name).toContain(`| ${name} | NOT RUN |`);
    }
  });

  it('says in the reports that unit tests the register cites are not run here', async () => {
    const w = world();
    expect(await go(w)).toBe(0);
    expect(w.summary()).toContain('The unit tests cited by security/pt-coverage.yaml');
  });

  it('refuses a register proof that is missing or that no step runs', async () => {
    const base = ['tools/pentest', 'security/pt-coverage.yaml'];
    const other = 'tools/seed/seed.int.test.ts';
    for (const [setup, said] of [
      [
        { register: `${REGISTER}PT-RT-01: ${OUTSIDE[0] ?? ''}\n`, files: base },
        `names files that do not exist: ${OUTSIDE[0] ?? ''}`,
      ],
      [
        { register: `${REGISTER}PT-X-01: ${other}\n`, files: [...base, ...OUTSIDE, other] },
        `names tests no attack step runs: ${other}`,
      ],
    ] satisfies [World, string][]) {
      const w = world(setup);
      expect(await go(w), said).toBe(1);
      expect(w.executed(byName('pentest')), said).toBe(false);
      expect(w.written.get('2026-12-23/20-pentest.txt'), said).toContain(said);
    }
  });

  it('never passes the attack tests silently: missing, empty or partly skipped', async () => {
    for (const files of [['security/pt-coverage.yaml'], ['tools/pentest']]) {
      const w = world({ files });
      expect(await go(w)).toBe(1);
      expect(w.executed(byName('pentest'))).toBe(false);
      expect(w.summary()).toMatch(/\| pentest \| NOT RUN \|/);
    }
    const files = ' Test Files  2 passed (2)\n';
    for (const [output, result] of [
      ['No test files found\n', 'FAILED'],
      [`${files}      Tests  no tests\n`, 'FAILED'],
      [`${files}      Tests  2 skipped (2)\n`, 'FAILED'],
      [`${files}      Tests  7 passed | 1 skipped (8)\n`, 'NOT RUN'],
      [`${files}      Tests  7 passed | 1 todo (8)\n`, 'NOT RUN'],
      // it.fails: an attack that succeeds, marked as an expected failure (review of the step).
      [`${files}      Tests  1 passed | 1 expected fail (2)\n`, 'NOT RUN'],
      // A test that prints a summary of its own must not hide the real one, which comes last.
      [`      Tests  7 passed (7)\n${files}      Tests  2 passed | 1 skipped (3)\n`, 'NOT RUN'],
      // Fewer files ran than tools/pentest holds.
      [' Test Files  2 passed | 1 skipped (3)\n      Tests  7 passed (7)\n', 'NOT RUN'],
    ] as const) {
      const w = world({ answers: [['int:test pentest', ok(output)]] });
      expect(await go(w), output).toBe(1);
      expect(w.summary(), output).toContain(`| pentest | ${result} |`);
    }
  });

  it('does not run the attack tests when a file or a register entry would be left out', async () => {
    const extra = 'tools/pentest/rt/pt-rt.int.test.ts';
    for (const [setup, said] of [
      [{ attacks: [...ATTACKS, 'tools/pentest/rt/pt-rt.test.ts'] }, 'pt-rt.test.ts'],
      [{ attacks: ['tools/pentest/lib/sign-in.ts'] }, 'no attack test'],
      [{ register: `${REGISTER}PT-RT-01: ${extra}\n` }, extra],
      [{ register: 'PT-AUTH-01: planned\n' }, 'names no test file'],
    ] satisfies [World, string][]) {
      const w = world(setup);
      expect(await go(w), said).toBe(1);
      expect(w.executed(byName('pentest')), said).toBe(false);
      expect(w.written.get('2026-12-23/20-pentest.txt'), said).toContain(said);
    }
    // More files on disk than the run collected.
    const w = world({ attacks: [...ATTACKS, extra] });
    expect(await go(w)).toBe(1);
    expect(w.summary()).toContain('| pentest | NOT RUN |');
  });

  it('says when the run was on uncommitted changes, so the commit is not the whole story', async () => {
    const w = world({ answers: [['status --porcelain', ok(' M package.json\n')]] });
    await go(w);
    expect(w.summary()).toContain('with uncommitted changes');
    const clean = world();
    await go(clean);
    expect(clean.summary()).not.toContain('with uncommitted changes');
  });
});

describe('the helpers', () => {
  it('gives the checks only the variables they need, so none can steer one', () => {
    const kept: NodeJS.ProcessEnv = {
      PATH: '/bin',
      Path: 'C:\\bin',
      HOME: '/home/maya',
      USERPROFILE: 'C:\\Users\\maya',
      SystemRoot: 'C:\\Windows',
      DOCKER_HOST: 'unix:///run/docker.sock',
      HTTPS_PROXY: 'http://127.0.0.1:3128',
      NODE_EXTRA_CA_CERTS: '/etc/ca.crt',
      COUSJ_TOOLS_DIR: '/opt/cousj-tools',
      npm_execpath: '/x/pnpm.cjs',
      RUNNER_TEMP: '/tmp/r',
    };
    // Each of these made a check pass without running in full, or could (the reviews of Wed 23 Dec 2026).
    const env: NodeJS.ProcessEnv = {
      ...kept,
      SUPABASE_WORKDIR: '/tmp/other',
      SUPABASE_CLI_BINARY_OVERRIDE: '/tmp/fake',
      GIT_DIR: '/tmp/other/.git',
      Git_Work_Tree: '/tmp/other',
      SHELLCHECK_OPTS: '-S error',
      GITLEAKS_CONFIG: '/tmp/none.toml',
      PNPM_CONFIG_LOCKFILE_DIR: '/tmp/other',
      pnpm_config_registry: 'http://127.0.0.1:9',
      NPM_CONFIG_WORKSPACE_DIR: '/tmp/other',
      PGOPTIONS: '-c plpgsql_check.mode=disabled',
      XDG_CONFIG_HOME: '/tmp/other',
      SOMETHING_NEW: '1',
    };
    scrubEnv(env);
    expect(env).toEqual({ ...kept, ...PINNED_ENV });
  });

  it('pins what the Supabase CLI connects to, and turns its usage reports off', () => {
    const port = /^\[db\][\s\S]*?^port = (\d+)$/m.exec(read('supabase/config.toml'))?.[1];
    expect(PINNED_ENV).toEqual({
      SUPABASE_SERVICES_HOSTNAME: '127.0.0.1',
      SUPABASE_DB_PORT: port,
      SUPABASE_TELEMETRY_DISABLED: '1',
      DO_NOT_TRACK: '1',
      // No personal or system git attributes: a "-diff" line there hid file contents from gitleaks.
      GIT_ATTR_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_COUNT: '2',
      GIT_CONFIG_KEY_0: 'core.attributesFile',
      GIT_CONFIG_VALUE_0: '/dev/null',
      GIT_CONFIG_KEY_1: 'log.showRoot',
      GIT_CONFIG_VALUE_1: 'true',
      // No personal pnpm settings: "only: prod" left the dev packages out of the audit and the licences.
      XDG_CONFIG_HOME: expect.stringContaining('no-config') as string,
    });
    expect(exists('node_modules/.cache/security-all/no-config')).toBe(false);
  });

  it('accepts only a Docker on this machine', () => {
    for (const local of [
      'unix:///var/run/docker.sock',
      'npipe:////./pipe/docker_engine',
      'tcp://127.0.0.1:2375',
      'tcp://localhost:2375',
      'tcp://[::1]:2375',
    ]) {
      expect(dockerEndpointProblem(local), local).toBeUndefined();
    }
    for (const remote of [
      'ssh://deploy@host.example.test',
      'tcp://203.0.113.5:2376',
      'tcp://localhost.example.test:2375',
      'tcp://127.0.0.1.example.test:2375',
    ]) {
      expect(dockerEndpointProblem(remote), remote).toContain('local stack only');
    }
  });

  it('dates the pack by the Beirut day', () => {
    expect(localDay(new Date('2026-12-23T22:30:00Z'))).toBe('2026-12-24');
    expect(localDay(new Date('2026-12-23T12:00:00Z'))).toBe('2026-12-23');
  });

  it('starts pnpm the way it was itself started', () => {
    expect(pnpmCommand('/x/pnpm.cjs', '/usr/bin/node')).toEqual(['/usr/bin/node', '/x/pnpm.cjs']);
    expect(pnpmCommand('C:\\x\\pnpm.exe', 'node')).toEqual(['C:\\x\\pnpm.exe']);
    expect(pnpmCommand(undefined, 'node')).toEqual(['pnpm']);
  });

  it("takes fetch-tool's install of a pinned tool first, else the one on the PATH", () => {
    const local = toolPath('zizmor', 'linux', {}, () => true);
    expect(local).toMatch(/zizmor$/);
    expect(local).not.toBe('zizmor');
    expect(toolPath('zizmor', 'linux', {}, () => false)).toBe('zizmor');
    expect(toolPath('zizmor', 'win32', {}, () => true)).toMatch(/zizmor\.exe$/);
  });
});

describe('what the run says it does not cover', () => {
  it('does not call a script of this repository unwritten', () => {
    const runner = read('tools/security/all.ts');
    expect(exists('security/demo-attacks.sh')).toBe(true);
    expect(runner).not.toContain('demo-attacks.sh: not written');
  });
});
