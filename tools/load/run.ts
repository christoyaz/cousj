// The load test's runner (B101; design 09 §4.13, 08 §25.2): `node tools/load/run.ts --target <origin>
// [--profile smoke|peak|staging] [--staging] [--full] [--scenario public|signed-in] [--tokens <file>]
// [--minutes 1..5]`. It checks the target first (target-guard.ts), then runs k6 in its pinned container with a
// script of load/k6/ (needs Docker). k6 is an AGPL tool that runs here and is never shipped (ADR 0032). The
// members' public key (the same one the app carries) travels in the environment as COUSJ_LOAD_APIKEY: the
// container is given its name only, so its value is on no command line. Fictitious data only. The public scenario
// calls the public config RPC; the signed-in scenario reads with fictitious members' tokens (tools/load/tokens.ts
// writes the file, outside the repository, mounted read-only).
//   smoke  a few requests a second for 20 s: the default, small enough for the local stack.
//   peak   design 01 §15.1: about 10 requests a second, a burst of 100; on the local stack only with --full, and
//          against staging not at all yet (Christo allowed only the staging profile below).
//   staging  the one small run Christo allowed on our staging host (23 Dec 2026): 20 virtual users for 5 minutes,
//          aborted by k6 itself above 1 % errors; only with --staging, and never in the host's backup window
//          (00:00 to 01:20 UTC, the backup) or near its nightly (03:46 UTC), see quietWindow. Stop it at once with
//          `docker stop cousj-load-k6` (the container's name).
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { repoRoot } from '../checks/lib/repo.ts';
import { assertOutsideRepository } from './paths.ts';
import { checkTarget } from './target-guard.ts';

/** k6 2.4.0 by the digest of its multi-architecture index (ADR 0032). */
export const K6_IMAGE =
  'grafana/k6:2.4.0@sha256:d41bb79cd8de5a7ad619b53570e3712633e8bff0937010a5c6c57a4747e7a276';

const PROFILES = ['smoke', 'peak', 'staging'] as const;

/** The container's name, so one command stops the run at once: `docker stop cousj-load-k6`. */
export const CONTAINER_NAME = 'cousj-load-k6';
export type Profile = (typeof PROFILES)[number];

const SCENARIOS = ['public', 'signed-in'] as const;
export type Scenario = (typeof SCENARIOS)[number];
const SCRIPT: Record<Scenario, string> = {
  public: 'morning-peak.js',
  'signed-in': 'signed-in.js',
};

export interface Options {
  target: string;
  profile: Profile;
  staging: boolean;
  full: boolean;
  scenario: Scenario;
  /** The signed-in scenario's token file (tools/load/tokens.ts writes it); null for the public one. */
  tokens: string | null;
  /** The staging profile's length in whole minutes, as typed (1 to 5); absent for its 5. */
  minutes?: string | null;
}

export function parseArgs(argv: readonly string[]): Options {
  let target: string | undefined;
  let profile: Profile = 'smoke';
  let staging = false;
  let full = false;
  let scenario: Scenario = 'public';
  let tokens: string | null = null;
  let minutes: string | null = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--target') {
      if (target !== undefined) throw new Error('--target given twice');
      target = argv[(i += 1)];
      if (target === undefined) throw new Error('--target needs a value');
    } else if (arg === '--profile') {
      const value = argv[(i += 1)];
      if (!PROFILES.includes(value as Profile)) {
        throw new Error(`unknown profile ${String(value)} (use ${PROFILES.join(' or ')})`);
      }
      profile = value as Profile;
    } else if (arg === '--scenario') {
      const value = argv[(i += 1)];
      if (!SCENARIOS.includes(value as Scenario)) {
        throw new Error(`unknown scenario ${String(value)} (use ${SCENARIOS.join(' or ')})`);
      }
      scenario = value as Scenario;
    } else if (arg === '--tokens') {
      tokens = argv[(i += 1)] ?? null;
      if (tokens === null) throw new Error('--tokens needs a value');
    } else if (arg === '--minutes') {
      minutes = argv[(i += 1)] ?? null;
      if (minutes === null) throw new Error('--minutes needs a value');
    } else if (arg === '--staging') staging = true;
    else if (arg === '--full') full = true;
    else throw new Error(`unknown argument ${String(arg)}`);
  }
  if (target === undefined)
    throw new Error('--target is required (the local stack or our staging host)');
  return { target, profile, staging, full, scenario, tokens, minutes };
}

export interface Plan {
  origin: string;
  profile: Profile;
  scenario: Scenario;
  tokens: string | null;
  /** The Beirut day the signed-in searches ask for (tomorrow, from the machine's clock); null otherwise. */
  searchDate: string | null;
  /** The staging profile's length in whole minutes (1 to 5); absent or null for the script's 5. */
  minutes?: number | null;
}

/** Tomorrow in Beirut as `YYYY-MM-DD`: the search reads a day in the publish horizon (03 §4.4). */
export function beirutTomorrow(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Beirut',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(now.getTime() + 24 * 60 * 60 * 1000));
  return parts;
}

/**
 * A file the container will mount: outside the repository by real path, and a plain path. A colon or a control
 * character would add a mount option or a second mount to `-v host:container:ro` (the Docker daemon refuses most of
 * them, but the runner does not rely on that).
 */
function outsideRepository(path: string, what: string): string {
  // eslint-disable-next-line no-control-regex
  if (/[:\u0000-\u001f\u007f]/.test(path)) {
    throw new Error(`${what}: the path holds a colon or a control character`);
  }
  return assertOutsideRepository(path, what);
}

/**
 * Why a run against staging may not start at this moment, or null (Christo, 23 Dec 2026: not between 00:15 and
 * 01:15 UTC (the check starts at 00:00, since a run lasts 5 minutes and a half), the host's backup, and not near the 03:46 UTC nightly; the backup's check starts at 00:00 and ends at 01:20, the nightly's runs from 03:30 to 04:45). It
 * cannot see a deploy: whoever starts the run reads the deploy workflow first (runbook).
 */
export function quietWindow(now: Date): string | null {
  const minutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  if (minutes >= 0 && minutes <= 1 * 60 + 20) {
    return "it is the staging host's backup window (00:15 to 01:15 UTC; checked from 00:00 to 01:20)";
  }
  if (minutes >= 3 * 60 + 30 && minutes <= 4 * 60 + 45) {
    return "it is close to the staging host's nightly (03:46 UTC)";
  }
  return null;
}

/** Every refusal, before Docker starts. `now` is injected for the tests. */
export function plan(
  options: Options,
  env: Record<string, string | undefined>,
  now: Date = new Date(),
): Plan {
  const checked = checkTarget(options.target, { staging: options.staging });
  if (!checked.ok) throw new Error(`target not allowed: ${checked.reason}`);
  if (
    options.profile === 'staging' &&
    (!options.staging || checked.origin !== 'https://api.cousj-staging.duckdns.org')
  ) {
    throw new Error(
      'the staging profile is for our staging host: it needs --staging and its address',
    );
  }
  if (options.staging && options.profile !== 'staging') {
    throw new Error(
      'on staging only the staging profile may run (Christo allowed one small run): use --profile staging',
    );
  }
  if (options.staging) {
    const reason = quietWindow(now);
    if (reason !== null) throw new Error(`no run against staging now: ${reason}`);
  }
  if (options.profile === 'peak' && !options.full) {
    throw new Error(
      'the peak profile is the design load (100 requests a second at its burst): it needs --full',
    );
  }
  const host = env['DOCKER_HOST'];
  if (host !== undefined && host !== '' && !host.startsWith('unix://')) {
    throw new Error(
      'docker must be this machine: DOCKER_HOST is not a local socket (127.0.0.1 would be another machine)',
    );
  }
  const context = env['DOCKER_CONTEXT'];
  if (context !== undefined && context !== '' && context !== 'default') {
    throw new Error('docker must be this machine: DOCKER_CONTEXT is not the default one');
  }
  const key = env['COUSJ_LOAD_APIKEY'];
  if (key === undefined || key === '') {
    throw new Error(
      "COUSJ_LOAD_APIKEY is not set (the stack's public key, the one the app carries)",
    );
  }
  let tokens: string | null = null;
  if (options.scenario !== 'public') {
    // The signed-in members are fictitious personas. Their tokens go to the local stack, or to our staging host for
    // Christo's one small run only (profile staging, the signed-in reads): never another scenario there.
    const local = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/.test(checked.origin);
    if (!local && options.profile !== 'staging') {
      throw new Error(
        'the signed-in scenario runs on the local stack; on staging only the staging profile runs, and only the signed-in reads',
      );
    }
    if (options.tokens === null) {
      throw new Error('--tokens <file> is required for this scenario (node tools/load/tokens.ts)');
    }
    tokens = outsideRepository(options.tokens, 'the token file');
  } else if (options.tokens !== null) {
    throw new Error('--tokens belongs to the signed-in scenario');
  }
  let minutes: number | null = null;
  if (options.minutes !== undefined && options.minutes !== null) {
    if (options.profile !== 'staging') throw new Error('--minutes belongs to the staging profile');
    if (options.scenario !== 'signed-in')
      throw new Error(
        '--minutes belongs to the signed-in scenario (the other scripts run 5 minutes)',
      );
    if (!/^[1-5]$/.test(options.minutes))
      throw new Error('--minutes is a whole number from 1 to 5');
    minutes = Number(options.minutes);
  }
  return {
    origin: checked.origin,
    profile: options.profile,
    scenario: options.scenario,
    tokens,
    searchDate: options.scenario === 'signed-in' ? beirutTomorrow(now) : null,
    minutes,
  };
}

/** The `docker` arguments: the pinned image, the script mounted read-only, the key by name, no shell. */
export function dockerArgs(
  planned: Plan,
  root: string,
  user: string | null = null,
  caFile: string | null = null,
): string[] {
  return [
    'run',
    '--rm',
    // The token file is the caller's own (mode 0600): k6 reads it as the caller, not as its image's user.
    ...(planned.tokens === null || user === null ? [] : ['--user', user]),
    '--name',
    CONTAINER_NAME,
    '--network',
    'host',
    '-v',
    `${root}/load/k6:/scripts:ro`,
    ...(planned.tokens === null ? [] : ['-v', `${planned.tokens}:/tokens/tokens.json:ro`]),
    // Only where the network puts its own certificate authority in the path (a cloud session's proxy): the file
    // is added to the container's trust, verification stays on.
    ...(caFile === null ? [] : ['-v', `${caFile}:/ca/ca.pem:ro`, '-e', 'SSL_CERT_FILE=/ca/ca.pem']),
    '-e',
    'COUSJ_LOAD_APIKEY',
    '-e',
    `BASE_URL=${planned.origin}`,
    '-e',
    `PROFILE=${planned.profile}`,
    ...(planned.searchDate === null ? [] : ['-e', `SEARCH_DATE=${planned.searchDate}`]),
    ...(planned.minutes === undefined || planned.minutes === null
      ? []
      : ['-e', `STAGING_MINUTES=${String(planned.minutes)}`]),
    K6_IMAGE,
    'run',
    // k6's anonymous usage report would contact Grafana on every run: off (CLAUDE.md, no vendor reports).
    '--no-usage-report',
    `/scripts/${SCRIPT[planned.scenario]}`,
  ];
}

/**
 * Time limits (CLAUDE.md: every long command has one): the image pull, and the run. The longest profile is the peak,
 * about 5 min 20 s of stages; staging runs 5 and a half minutes. Both are killed hard (SIGKILL): the container is
 * then stopped by name.
 */
export const PULL_TIMEOUT_MS = 5 * 60 * 1000;
export const RUN_TIMEOUT_MS = 12 * 60 * 1000;
const STOP_TIMEOUT_MS = 30 * 1000;

export function pullArgs(): string[] {
  return ['pull', K6_IMAGE];
}

export function stopArgs(): string[] {
  return ['stop', CONTAINER_NAME];
}

/** Every Docker call names the default context, so a context set with `docker context use` cannot send it elsewhere. */
function onDefaultContext(args: string[]): string[] {
  return ['--context', 'default', ...args];
}

export function isTimeout(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'ETIMEDOUT'
  );
}

export interface ExecOptions {
  stdio?: 'inherit' | 'ignore';
  env?: NodeJS.ProcessEnv;
  timeout?: number;
  killSignal?: 'SIGKILL';
}

export interface Deps {
  root: string;
  /** The caller's `uid:gid` for k6 to read the 0600 token file as, or null where there is none. */
  user: string | null;
  /** Whether a path is a regular file (Docker would create a directory for a missing mount source). */
  isFile: (path: string) => boolean;
  now: () => Date;
  exec: (file: string, args: string[], options: ExecOptions) => void;
}

/**
 * Plan, pull the image, check the quiet hours again (a slow pull must not carry a staging run into the backup
 * window), run. The container is stopped only when the run timed out: any other failure of `docker run` (a name
 * conflict because another run is going, exit 125) must never stop that other run.
 */
export function execute(
  argv: readonly string[],
  env: Record<string, string | undefined>,
  deps: Deps,
): void {
  const planned = plan(parseArgs(argv), env, deps.now());
  if (planned.tokens !== null && !deps.isFile(planned.tokens)) {
    throw new Error('the token file is not a file (node tools/load/tokens.ts writes it)');
  }
  const options = { stdio: 'inherit', timeout: PULL_TIMEOUT_MS, killSignal: 'SIGKILL' } as const;
  deps.exec('docker', onDefaultContext(pullArgs()), options);
  plan(parseArgs(argv), env, deps.now());
  try {
    deps.exec(
      'docker',
      onDefaultContext(dockerArgs(planned, deps.root, deps.user, caFileFrom(env))),
      {
        ...options,
        timeout: RUN_TIMEOUT_MS,
      },
    );
  } catch (error) {
    if (isTimeout(error)) {
      try {
        deps.exec('docker', onDefaultContext(stopArgs()), {
          stdio: 'ignore',
          timeout: STOP_TIMEOUT_MS,
          killSignal: 'SIGKILL',
        });
      } catch {
        // already gone
      }
    }
    throw error;
  }
}

/** COUSJ_LOAD_CA_FILE: an absolute path to a PEM file of certificate authorities to trust in the container, or none. */
export function caFileFrom(env: Record<string, string | undefined>): string | null {
  const file = env['COUSJ_LOAD_CA_FILE'];
  if (file === undefined || file === '') return null;
  if (!/^\/[\w./-]+$/.test(file))
    throw new Error('COUSJ_LOAD_CA_FILE: an absolute path (letters, digits, . _ - /)');
  return file;
}

function main(): void {
  try {
    execute(process.argv.slice(2), process.env, {
      root: repoRoot.replace(/\/$/, ''),
      isFile: (path) => statSync(path, { throwIfNoEntry: false })?.isFile() === true,
      user:
        process.getuid === undefined || process.getgid === undefined
          ? null
          : `${String(process.getuid())}:${String(process.getgid())}`,
      now: () => new Date(),
      exec: (file, args, options) => {
        execFileSync(file, args, { ...options, env: process.env });
      },
    });
  } catch (error) {
    process.stderr.write(`load: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

if (import.meta.main) main();
