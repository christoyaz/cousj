// pnpm security:all, the reviewer kit (design 08 §25.7, 09 §4.14; B50 part 1): every local security tool in
// one command, with each one's output and a summary in security/reports/<date>/ (git-ignored). It runs on the
// repository and the local stack only: the database commands say --local, and a Docker on another machine is
// refused, the Supabase CLI's address is pinned, and the database must hold this branch's migrations. A check
// that could not run, or would run only in part, is NOT RUN, and the whole run then fails.
// Usage: pnpm security:all   (the database checks need pnpm dev:up and pnpm db:reset; the tools: node
// tools/ci/fetch-tool.ts gitleaks actionlint zizmor osv-scanner, and shellcheck for actionlint)
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { bounded, type BoundedResult, limitMessage } from '../checks/lib/bounded.ts';
import { ignoreFiles } from '../checks/gitleaks-branch.ts';
import { read, repoRoot } from '../checks/lib/repo.ts';
import {
  pinFindings,
  selectAsset,
  sharedToolDir,
  toolsBinDir,
  toolVersion,
} from '../ci/fetch-tool.ts';
import { DB_CONTAINER } from './db.ts';

type Command = [string, ...string[]];

/** What a check needs: nothing, a Docker that can run an image, or the local stack. */
type Needs = 'none' | 'docker' | 'stack';

export interface Step {
  name: string;
  command: Command;
  needs: Needs;
  limitMs: number;
  /** A downloaded tool: its bytes and its version must be the pinned ones before it is run. */
  pinned?: { tool: string; versionArg: string };
  /** The secret scan: it passes only if it says it read about as many commits as the repository holds. */
  wholeHistory?: boolean;
  /** A Supabase CLI command: it passes only if it names the local database as its target. */
  namesTarget?: boolean;
  /**
   * The attack tests (design 08 §25.4): they need their folder and register, and must all run. The value is the
   * proofs this step runs from outside the folder.
   */
  attackTests?: string[];
}

export interface Deps {
  exec: (command: Command, limitMs: number, label: string) => Promise<BoundedResult>;
  /** Writes a file under security/reports/. */
  write: (file: string, text: string) => void;
  /** Whether a file of the repository exists. */
  exists: (path: string) => boolean;
  /** The paths under a folder of the repository, at any depth, with forward slashes. */
  list: (folder: string) => string[];
  /** The file names in supabase/migrations/. */
  migrations: () => string[];
  readBinary: (path: string) => Uint8Array;
  /** As in tools/ci/versions.json, e.g. linux-x64. */
  platform: string;
  env: NodeJS.ProcessEnv;
  /** Folders of this machine, each with the name it is written as in the reports (the pack is handed out). */
  hide: [string, string][];
  now: Date;
  log: (line: string) => void;
}

const MINUTE = 60_000;
const SUPABASE = 'node_modules/supabase/dist/supabase.js';

/**
 * What every command starts with. The Supabase CLI's --local follows SUPABASE_SERVICES_HOSTNAME and
 * SUPABASE_DB_PORT, so both are set here (the port is supabase/config.toml's), and its usage reports are off.
 */
export const PINNED_ENV = {
  SUPABASE_SERVICES_HOSTNAME: '127.0.0.1',
  SUPABASE_DB_PORT: '54322',
  SUPABASE_TELEMETRY_DISABLED: '1',
  DO_NOT_TRACK: '1',
  // No personal or system git settings or attributes: "-diff" there hid file contents from gitleaks.
  GIT_ATTR_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_COUNT: '2',
  GIT_CONFIG_KEY_0: 'core.attributesFile',
  GIT_CONFIG_VALUE_0: '/dev/null',
  GIT_CONFIG_KEY_1: 'log.showRoot',
  GIT_CONFIG_VALUE_1: 'true',
  // No personal pnpm settings ("only: prod" left the dev packages out of the audit and the licences): pnpm
  // looks for them in this folder, which does not exist.
  XDG_CONFIG_HOME: join(repoRoot, 'node_modules', '.cache', 'security-all', 'no-config'),
};
// A run keeps only these (any case: Windows ignores it) and drops the rest. A block-list was tried first and
// each review found one more variable that made a check pass without running: another project folder
// (SUPABASE_WORKDIR), another lockfile (PNPM_CONFIG_LOCKFILE_DIR), a switched-off lint (PGOPTIONS).
const KEPT = new Set([
  ...[
    'PATH',
    'PATHEXT',
    'HOME',
    'USERPROFILE',
    'APPDATA',
    'LOCALAPPDATA',
    'PROGRAMFILES',
    'PROGRAMDATA',
  ],
  ...['SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL'],
  ...['DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_CONFIG', 'DOCKER_CERT_PATH', 'DOCKER_TLS_VERIFY'],
  ...['XDG_RUNTIME_DIR', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'SSL_CERT_FILE', 'SSL_CERT_DIR'],
  ...['NODE_EXTRA_CA_CERTS', 'NPM_CONFIG_HTTPS_PROXY', 'NPM_CONFIG_PROXY', 'NPM_CONFIG_NOPROXY'],
  ...[
    'NPM_CONFIG_USERCONFIG',
    'NPM_EXECPATH',
    'PNPM_HOME',
    'COREPACK_HOME',
    'COUSJ_TOOLS_DIR',
    'RUNNER_TEMP',
    'CI',
  ],
]);

export function scrubEnv(env: NodeJS.ProcessEnv): void {
  for (const name of Object.keys(env)) {
    if (!KEPT.has(name.toUpperCase())) Reflect.deleteProperty(env, name);
  }
  Object.assign(env, PINNED_ENV);
}

const LOCAL_TARGET = `Target: local stack (127.0.0.1:${PINNED_ENV.SUPABASE_DB_PORT})`;

const ATTACK_TESTS = 'tools/pentest';
const ATTACK_REGISTER = 'security/pt-coverage.yaml';

/** The register's proofs that live with the suites they extend: each is run by an attack step. */
const REALTIME_PROOFS = [
  'tools/realtime/user-topic.int.test.ts',
  'tools/races/b33-races.int.test.ts',
];
const SIGN_IN_PROOFS = ['tools/keycloak/gotrue.int.test.ts', 'tools/keycloak/hooks.int.test.ts'];
/** A proof as a Vitest filter, relative to tools/. */
const filterOf = (path: string): string => path.replace(/^tools\/|\.int\.test\.ts$/g, '');

const NOT_HERE = [
  'The unit tests cited by security/pt-coverage.yaml (apps, tools, Edge Functions): pnpm test and pnpm functions:test run them. The attack steps run its live tests, and pgtap its SQL tests.',
  'ZAP baseline and API scan, and testssl: they need the staging host.',
  'MobSF: it needs a built APK.',
  'Trivy on the container images: run it apart (node tools/ci/trivy.ts); it needs the registries.',
  'security/demo-attacks.sh: run it apart; it adds demo-attacks.txt to the same day folder.',
  'native-guard: it builds the native projects; CI runs it on every pull request.',
  "zizmor's online audits (they ask GitHub): CI runs them on every pull request and nightly.",
  'An edited draft migration that keeps its version is not noticed: run pnpm db:reset first.',
  'Custom Semgrep rules beyond those in security/semgrep/rules: not written yet.',
];

export function pnpmCommand(npmExecpath: string | undefined, node: string): Command {
  if (npmExecpath === undefined || npmExecpath === '') return ['pnpm'];
  return /\.[cm]?js$/.test(npmExecpath) ? [node, npmExecpath] : [npmExecpath];
}

/** fetch-tool's install of a tool when there is one (the PC's shared folder first), else the PATH's. */
export function toolPath(
  name: string,
  platform: string,
  env: NodeJS.ProcessEnv,
  exists: (path: string) => boolean,
): string {
  const file = platform === 'win32' ? `${name}.exe` : name;
  const runnerTemp = env['RUNNER_TEMP'];
  const shared = runnerTemp === undefined ? sharedToolDir(name, toolVersion(name), env) : undefined;
  const folders = [...(shared === undefined ? [] : [shared]), toolsBinDir(runnerTemp)];
  return folders.map((folder) => join(folder, file)).find(exists) ?? name;
}

export function steps(pnpm: Command, tool: (name: string) => string): Step[] {
  const script = (name: string, path: string, needs: Needs = 'none', ...args: string[]): Step => ({
    name,
    command: ['node', path, ...args],
    needs,
    limitMs: 10 * MINUTE,
  });
  return [
    {
      name: 'gitleaks',
      command: [
        tool('gitleaks'),
        'git',
        '--config=security/gitleaks.toml',
        // --text, --no-textconv: an attribute (.git/info/attributes too) hides nothing. --no-color: colour
        // forced by a config file made gitleaks read nothing and pass. --diff-merges: log.diffMerges=off in
        // .git/config cannot leave merge commits out.
        '--log-opts=-m --all --text --no-textconv --no-color --diff-merges=separate',
        '--ignore-gitleaks-allow',
        '--redact',
        '--verbose',
        '--no-banner',
        '--exit-code=1',
        '.',
      ],
      needs: 'none',
      limitMs: 10 * MINUTE,
      pinned: { tool: 'gitleaks', versionArg: 'version' },
      wholeHistory: true,
    },
    // Semgrep bounds each of its own Docker calls (semgrep.ts); this limit only ends a hung script.
    { ...script('semgrep', 'tools/ci/semgrep.ts', 'docker'), limitMs: 60 * MINUTE },
    script('osv-scanner', 'tools/ci/osv.ts'),
    {
      name: 'pnpm-audit',
      // The flags beat any setting: this lockfile, the public registry.
      command: [
        ...pnpm,
        'audit',
        '--audit-level',
        'high',
        '--lockfile-dir',
        '.',
        '--registry',
        'https://registry.npmjs.org/',
      ],
      needs: 'none',
      limitMs: 10 * MINUTE,
    },
    {
      name: 'actionlint',
      command: [tool('actionlint')],
      needs: 'none',
      limitMs: 10 * MINUTE,
      pinned: { tool: 'actionlint', versionArg: '-version' },
    },
    {
      name: 'zizmor-offline',
      command: [tool('zizmor'), '--offline', '--no-progress', '.github'],
      needs: 'none',
      limitMs: 10 * MINUTE,
      pinned: { tool: 'zizmor', versionArg: '--version' },
    },
    script('licences', 'tools/checks/licences.ts'),
    script('sql-conventions', 'tools/checks/sql-conventions.ts'),
    script('rpc-coverage', 'tools/checks/rpc-coverage.ts'),
    script('cleartext-guard', 'tools/checks/cleartext-guard.ts'),
    script('compose-guard', 'tools/checks/compose-guard.ts'),
    script('config-check', 'security/config-check.ts'),
    script('rls-matrix-generated', 'security/rls-gen.ts', 'none', '--check'),
    {
      name: 'pgtap',
      command: ['node', SUPABASE, 'test', 'db', '--local', '--workdir', '.'],
      needs: 'stack',
      limitMs: 30 * MINUTE,
      namesTarget: true,
    },
    script('config-check-db', 'security/config-check.ts', 'stack', '--db'),
    script('matrix-coverage', 'security/matrix-coverage.ts', 'stack'),
    script('inventory-check', 'security/inventory-check.ts', 'stack'),
    {
      name: 'db-lint',
      command: [
        'node',
        SUPABASE,
        'db',
        'lint',
        '--local',
        '--schema',
        'public,private,svc,wallet',
        '--level',
        'warning',
        '--fail-on',
        'error',
        '--workdir',
        '.',
      ],
      needs: 'stack',
      limitMs: 10 * MINUTE,
      namesTarget: true,
    },
    script('db-advisors', 'tools/checks/advisors.ts', 'stack'),
    // Last: the tests sign personas in and write to the local database.
    {
      name: 'pentest',
      command: [...pnpm, 'int:test', 'pentest', ...REALTIME_PROOFS.map(filterOf)],
      needs: 'stack',
      limitMs: 30 * MINUTE,
      attackTests: REALTIME_PROOFS,
    },
    {
      name: 'pentest-sign-in',
      command: [...pnpm, 'idp:test', ...SIGN_IN_PROOFS.map(filterOf)],
      needs: 'stack',
      limitMs: 30 * MINUTE,
      attackTests: SIGN_IN_PROOFS,
    },
  ];
}

const LOCAL_ENDPOINT = /^(?:unix:|npipe:|tcp:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\/?$)/;

export function dockerEndpointProblem(endpoint: string): string | undefined {
  if (LOCAL_ENDPOINT.test(endpoint)) return undefined;
  return `Docker points at another machine (${endpoint.split('://')[0] ?? ''}://…). security:all runs on the local stack only: unset DOCKER_HOST or run docker context use default`;
}

/** The business day (Asia/Beirut), as YYYY-MM-DD. */
export const localDay = (now: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Beirut' }).format(now);

type Result = 'passed' | 'FAILED' | 'NOT RUN';

interface Row {
  name: string;
  result: Result;
  file: string;
}

function summary(day: string, commit: string, result: string, rows: Row[]): string {
  return [
    `# Security run of ${day}`,
    '',
    '- Command: `pnpm security:all`',
    `- Commit: ${commit}`,
    `- Date: ${day} (Asia/Beirut)`,
    `- Result: ${result}`,
    '',
    '| Check | Result | Output |',
    '| ----- | ------ | ------ |',
    ...rows.map((row) => `| ${row.name} | ${row.result} | [${row.file}](${row.file}) |`),
    '',
    '## Not run by this command',
    '',
    ...NOT_HERE.map((item) => `- ${item}`),
    '',
  ].join('\n');
}

/** Vitest's own count of files or tests: its last such line, after whatever the tests printed. */
const vitestCount = (stdout: string, label: 'Test Files' | 'Tests'): string =>
  [...stdout.matchAll(new RegExp(`^ *${label} {2}(.+)$`, 'gm'))].at(-1)?.[1]?.trim() ?? '';

const attackFiles = (paths: string[]): string[] =>
  paths.filter((path) => path.endsWith('.int.test.ts'));

export async function run(deps: Deps, list: Step[]): Promise<number> {
  const probe = async (...command: Command): Promise<string | undefined> => {
    const answer = await deps.exec(command, MINUTE, `security:all: ${command.join(' ')}`);
    return answer.status === 0 && !answer.timedOut ? answer.stdout.trim() : undefined;
  };

  const endpoints = [
    deps.env['DOCKER_HOST'],
    await probe('docker', 'context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'),
  ];
  for (const endpoint of endpoints) {
    const problem =
      endpoint === undefined || endpoint === '' ? undefined : dockerEndpointProblem(endpoint);
    if (problem !== undefined) {
      deps.log(`security:all: refused. ${problem}`);
      return 2;
    }
  }

  const docker =
    (await probe('docker', 'version', '--format', '{{.Server.Version}}')) !== undefined;
  const container = docker
    ? await probe(
        'docker',
        'ps',
        '--quiet',
        '--filter',
        `name=^${DB_CONTAINER}$`,
        '--filter',
        'status=running',
      )
    : undefined;
  const stack = container !== undefined && container !== '';
  const sha = (await probe('git', 'rev-parse', 'HEAD')) ?? 'unknown';
  const changes = await probe('git', 'status', '--porcelain');
  const commit = changes === '' ? sha : `${sha}, with uncommitted changes`;
  const day = localDay(deps.now);

  const write = (file: string, text: string): void => {
    let clean = text;
    for (const [folder, name] of deps.hide) {
      for (const form of [folder, folder.replaceAll('\\', '/')]) {
        clean = clean.replaceAll(form, name);
      }
    }
    deps.write(`${day}/${file}`, clean);
  };

  /** Why the local database is not this branch's, or undefined when it holds the same migrations. */
  const drift = async (): Promise<string | undefined> => {
    const applied = await probe(
      'docker',
      'exec',
      DB_CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-qAt',
      '-c',
      'select version from supabase_migrations.schema_migrations',
    );
    if (applied === undefined) return 'Its applied migrations cannot be read: pnpm db:reset.';
    const inDatabase = new Set(applied.split(/\s+/).filter(Boolean));
    const onBranch = new Set(
      deps
        .migrations()
        .filter((file) => file.endsWith('.sql'))
        .map((file) => file.split('_')[0] ?? ''),
    );
    const missing = [...onBranch].filter((version) => !inDatabase.has(version)).length;
    const extra = [...inDatabase].filter((version) => !onBranch.has(version)).length;
    if (missing === 0 && extra === 0) return undefined;
    return `The local database does not match supabase/migrations (${String(missing)} not applied, ${String(extra)} not on this branch): pnpm db:reset.`;
  };
  const stale = stack ? await drift() : undefined;

  const register = (): string =>
    new TextDecoder().decode(deps.readBinary(join(repoRoot, ATTACK_REGISTER)));

  /** Why the run would leave an attack test out, or undefined. */
  const leftOut = (): string | undefined => {
    for (const path of [ATTACK_TESTS, ATTACK_REGISTER]) {
      if (!deps.exists(path)) return `${path} does not exist yet.`;
    }
    const paths = deps.list(ATTACK_TESTS);
    const stray = paths.filter(
      (path) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(path) && !path.endsWith('.int.test.ts'),
    );
    if (stray.length > 0) return `pnpm int:test runs *.int.test.ts only: ${stray.join(', ')}`;
    const files = attackFiles(paths);
    if (files.length === 0) return `There is no attack test in ${ATTACK_TESTS}.`;
    const named = register().match(/[\w./-]+\.int\.test\.ts/g) ?? [];
    if (named.length === 0) return `${ATTACK_REGISTER} names no test file.`;
    // A proof under the folder must be one of the files run; one elsewhere must exist and be run by a step.
    const missing = named.filter((name) =>
      name.startsWith(`${ATTACK_TESTS}/`)
        ? !files.some((file) => file.endsWith(name))
        : !deps.exists(name),
    );
    if (missing.length > 0) {
      return `${ATTACK_REGISTER} names files that do not exist: ${missing.join(', ')}`;
    }
    const run = [...REALTIME_PROOFS, ...SIGN_IN_PROOFS];
    const unrun = named.filter(
      (name) => !name.startsWith(`${ATTACK_TESTS}/`) && !run.includes(name),
    );
    if (unrun.length === 0) return undefined;
    return `${ATTACK_REGISTER} names tests no attack step runs: ${unrun.join(', ')}`;
  };

  const rows: Row[] = [];
  write('README.md', summary(day, commit, 'INCOMPLETE (the run has not ended)', rows));

  /** Why a check cannot be run, or why it fails without running. */
  const blocked = async (step: Step): Promise<[Result, string] | undefined> => {
    if (step.needs !== 'none' && !docker) return ['NOT RUN', 'Docker is not running.'];
    if (step.needs === 'stack' && !stack) {
      return ['NOT RUN', 'The local stack is not running: pnpm dev:up.'];
    }
    if (step.needs === 'stack' && stale !== undefined) return ['NOT RUN', stale];
    if (step.name === 'actionlint' && (await probe('shellcheck', '--version')) === undefined) {
      return [
        'NOT RUN',
        'shellcheck is needed: without it actionlint skips the run: scripts and says nothing.',
      ];
    }
    if (step.pinned !== undefined) {
      const { tool, versionArg } = step.pinned;
      const version = toolVersion(tool);
      const asset = selectAsset(JSON.parse(read('tools/ci/versions.json')), tool, deps.platform);
      const [wrong] = pinFindings(
        tool,
        step.command[0],
        deps.readBinary,
        asset,
        deps.platform,
        undefined,
        sharedToolDir(tool, version, deps.env),
      );
      if (wrong !== undefined) return ['NOT RUN', wrong];
      const answer = await probe(step.command[0], versionArg);
      const first = answer?.split(/\r?\n/)[0]?.split(' ').at(-1);
      if (first !== version) {
        return ['NOT RUN', `${tool} ${version} is needed: node tools/ci/fetch-tool.ts ${tool}`];
      }
    }
    if (step.attackTests !== undefined) {
      const reason = leftOut();
      if (reason !== undefined) return ['NOT RUN', reason];
    }
    if (step.name === 'gitleaks') {
      if ((await probe('git', 'rev-parse', '--is-shallow-repository')) !== 'false') {
        return ['NOT RUN', 'This clone does not hold the whole history: git fetch --unshallow.'];
      }
      const listed = await probe('git', 'ls-files', '--cached', '--others', '--exclude-standard');
      const ignores = ignoreFiles((listed ?? '').split('\n'));
      if (ignores.length > 0 || deps.exists('.gitleaksignore')) {
        return ['FAILED', 'Refused: a .gitleaksignore would silence findings (design 08 §22.3).'];
      }
    }
    return undefined;
  };

  for (const [index, step] of list.entries()) {
    const file = `${String(index + 1).padStart(2, '0')}-${step.name}.txt`;
    const head = `$ ${step.command.join(' ')}\n`;
    const reason = await blocked(step);
    let result: Result;
    if (reason !== undefined) {
      result = reason[0];
      write(file, `${head}${reason[1]}\n`);
    } else {
      deps.log(`security:all: ${step.name}…`);
      const label = `security:all: ${step.name}`;
      const ran = await deps.exec(step.command, step.limitMs, label);
      result = ran.status === 0 && !ran.timedOut ? 'passed' : 'FAILED';
      let end = ran.timedOut
        ? limitMessage(label, step.limitMs)
        : (ran.error?.message ?? `exit ${String(ran.status)}`);
      const output = stripVTControlCharacters(`${ran.stdout}${ran.stderr}`);
      if (step.namesTarget === true && result === 'passed' && !output.includes(LOCAL_TARGET)) {
        result = 'FAILED';
        end = `${end}\nRefused: the output does not say "${LOCAL_TARGET}", so what it checked is unknown.`;
      }
      if (step.wholeHistory === true && result === 'passed') {
        const total = Number((await probe('git', 'rev-list', '--all', '--count')) ?? Number.NaN);
        const read = Number(/(\d+) commits scanned/.exec(output)?.[1] ?? Number.NaN);
        // Not equality: a commit with no change is not counted. A silent scan reads none, or a fraction.
        if (!(read > 0 && read >= total * 0.9)) {
          result = 'FAILED';
          end = `${end}\nRefused: ${String(read)} of ${String(total)} commits were read, so this is not a scan of the history.`;
        }
      }
      if (step.attackTests !== undefined) {
        // Only "N passed (N)", for the tests and for every file on disk: "skipped", "todo", "expected fail"
        // or any other word means the set did not run and pass in full.
        const stdout = stripVTControlCharacters(ran.stdout);
        const tests = vitestCount(stdout, 'Tests');
        const whole = /^([1-9]\d*) passed \(\1\)$/;
        // The folder's files (run by the first attack step only) and this step's outside proofs.
        const inFolder = step.command.includes('pentest')
          ? attackFiles(deps.list(ATTACK_TESTS)).length
          : 0;
        const files = String(inFolder + step.attackTests.length);
        if (result === 'passed' && !/\b[1-9]\d* passed\b/.test(tests)) {
          result = 'FAILED';
          end = `${end}\nRefused: no attack test is reported as passed.`;
        } else if (
          result === 'passed' &&
          !(whole.test(tests) && vitestCount(stdout, 'Test Files') === `${files} passed (${files})`)
        ) {
          result = 'NOT RUN';
          end = `${end}\nNot every attack test of the ${files} file(s) ran and passed.`;
        }
        end = `${end}\n\n${ATTACK_REGISTER}:\n${register()}`;
      }
      write(file, `${head}${output}\n${end}\n`);
    }
    deps.log(`security:all: ${step.name}: ${result}`);
    rows.push({ name: step.name, result, file });
  }

  const passed = rows.every((row) => row.result === 'passed');
  write('README.md', summary(day, commit, passed ? 'PASSED' : 'FAILED', rows));
  deps.log(`security:all: ${passed ? 'PASSED' : 'FAILED'}; see security/reports/${day}/README.md`);
  return passed ? 0 : 1;
}

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const reports = join(repoRoot, 'security', 'reports');
  const deps: Deps = {
    exec: ([file, ...args], limitMs, label) => {
      // `node` is this very Node, whatever the PATH holds.
      const binary = file === 'node' ? process.execPath : file;
      return bounded(binary, args, { label, limitMs, cwd: repoRoot });
    },
    write: (file, text) => {
      mkdirSync(dirname(join(reports, file)), { recursive: true });
      writeFileSync(join(reports, file), text);
    },
    exists: (path) => existsSync(join(repoRoot, path)),
    list: (folder) =>
      readdirSync(join(repoRoot, folder), { recursive: true, encoding: 'utf8' }).map(
        (path) => `${folder}/${path.replaceAll('\\', '/')}`,
      ),
    migrations: () => readdirSync(join(repoRoot, 'supabase', 'migrations')),
    readBinary: (path) => readFileSync(path),
    platform: `${process.platform}-${process.arch}`,
    env: process.env,
    hide: [
      [repoRoot.replace(/[\\/]$/, ''), '<repo>'],
      [homedir(), '<home>'],
    ],
    now: new Date(),
    log: (line) => {
      console.log(line);
    },
  };
  scrubEnv(process.env);
  const tool = (name: string): string => toolPath(name, process.platform, process.env, existsSync);
  const pnpm = pnpmCommand(process.env['npm_execpath'], 'node');
  process.exitCode = await run(deps, steps(pnpm, tool));
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
