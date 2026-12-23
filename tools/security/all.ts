// pnpm security:all, the reviewer kit (design 08 §25.7, 09 §4.14; B50 part 1): every local security tool in
// one command, with each one's output and a summary in security/reports/<date>/ (git-ignored). It runs on the
// repository and the local stack only: the database commands say --local, and a Docker on another machine is
// refused. A check that could not run is NOT RUN, and the whole run then fails: nothing is skipped quietly.
// Usage: pnpm security:all   (the database checks need pnpm dev:up; the tools: node tools/ci/fetch-tool.ts
// gitleaks actionlint zizmor osv-scanner)
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { bounded, type BoundedResult, limitMessage } from '../checks/lib/bounded.ts';
import { ignoreFiles } from '../checks/gitleaks-branch.ts';
import { repoRoot } from '../checks/lib/repo.ts';
import { sharedToolDir, toolsBinDir, toolVersion } from '../ci/fetch-tool.ts';
import { DB_CONTAINER } from './db.ts';

type Command = [string, ...string[]];

/** What a check needs: nothing, a Docker that can run an image, or the local stack. */
type Needs = 'none' | 'docker' | 'stack';

export interface Step {
  name: string;
  command: Command;
  needs: Needs;
  limitMs: number;
  /** A downloaded tool that must answer its pinned version before it is run. */
  pinned?: { tool: string; versionArg: string };
}

export interface Deps {
  exec: (command: Command, limitMs: number, label: string) => Promise<BoundedResult>;
  /** Writes a file under security/reports/. */
  write: (file: string, text: string) => void;
  /** Whether a file of the repository exists. */
  exists: (path: string) => boolean;
  env: NodeJS.ProcessEnv;
  now: Date;
  log: (line: string) => void;
}

const MINUTE = 60_000;
const SUPABASE = 'node_modules/supabase/dist/supabase.js';

const NOT_HERE = [
  'ZAP baseline and API scan, and testssl: they need the staging host.',
  'MobSF: it needs a built APK.',
  'Trivy on the container images: not pinned in tools/ci/versions.json yet.',
  'The pentest subset (design 08 §25.4) and security/demo-attacks.sh: not written yet.',
  'native-guard: it builds the native projects; CI runs it on every pull request.',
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
        '--log-opts=-m --all',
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
    },
    // Semgrep bounds each of its own Docker calls (semgrep.ts); this limit only ends a hung script.
    { ...script('semgrep', 'tools/ci/semgrep.ts', 'docker'), limitMs: 60 * MINUTE },
    script('osv-scanner', 'tools/ci/osv.ts'),
    {
      name: 'pnpm-audit',
      command: [...pnpm, 'audit', '--audit-level', 'high'],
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
      name: 'zizmor',
      command: [tool('zizmor'), '--no-progress', '.github'],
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
      command: ['node', SUPABASE, 'test', 'db', '--local'],
      needs: 'stack',
      limitMs: 30 * MINUTE,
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
        'public,private,svc',
        '--level',
        'warning',
        '--fail-on',
        'error',
      ],
      needs: 'stack',
      limitMs: 10 * MINUTE,
    },
    script('db-advisors', 'tools/checks/advisors.ts', 'stack'),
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

  const rows: Row[] = [];
  deps.write(`${day}/README.md`, summary(day, commit, 'INCOMPLETE (the run has not ended)', rows));

  /** Why a check cannot be run, or why it fails without running. */
  const blocked = async (step: Step): Promise<[Result, string] | undefined> => {
    if (step.needs !== 'none' && !docker) return ['NOT RUN', 'Docker is not running.'];
    if (step.needs === 'stack' && !stack) {
      return ['NOT RUN', 'The local stack is not running: pnpm dev:up.'];
    }
    if (step.pinned !== undefined) {
      const { tool, versionArg } = step.pinned;
      const version = toolVersion(tool);
      const answer = await probe(step.command[0], versionArg);
      const first = answer?.split(/\r?\n/)[0]?.split(' ').at(-1);
      if (first !== version) {
        return ['NOT RUN', `${tool} ${version} is needed: node tools/ci/fetch-tool.ts ${tool}`];
      }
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
      deps.write(`${day}/${file}`, `${head}${reason[1]}\n`);
    } else {
      deps.log(`security:all: ${step.name}…`);
      const label = `security:all: ${step.name}`;
      const ran = await deps.exec(step.command, step.limitMs, label);
      result = ran.status === 0 && !ran.timedOut ? 'passed' : 'FAILED';
      const end = ran.timedOut
        ? limitMessage(label, step.limitMs)
        : (ran.error?.message ?? `exit ${String(ran.status)}`);
      deps.write(
        `${day}/${file}`,
        stripVTControlCharacters(`${head}${ran.stdout}${ran.stderr}\n${end}\n`),
      );
    }
    deps.log(`security:all: ${step.name}: ${result}`);
    rows.push({ name: step.name, result, file });
  }

  const passed = rows.every((row) => row.result === 'passed');
  deps.write(`${day}/README.md`, summary(day, commit, passed ? 'PASSED' : 'FAILED', rows));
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
    env: process.env,
    now: new Date(),
    log: (line) => {
      console.log(line);
    },
  };
  // The Supabase CLI sends usage figures by default: a security run talks to no vendor.
  process.env['DO_NOT_TRACK'] = '1';
  process.env['SUPABASE_TELEMETRY_DISABLED'] = '1';
  const tool = (name: string): string => toolPath(name, process.platform, process.env, existsSync);
  const pnpm = pnpmCommand(process.env['npm_execpath'], 'node');
  process.exitCode = await run(deps, steps(pnpm, tool));
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
