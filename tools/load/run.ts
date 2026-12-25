// The load test's runner (B101; design 09 §4.13, 08 §25.2): `node tools/load/run.ts --target <origin>
// [--profile smoke|peak|staging] [--staging] [--full] [--scenario public|signed-in|realtime|live] [--tokens <file>]
// [--connections <n>] [--live <file>] [--rate <n>]`. It checks the target first (target-guard.ts), then runs k6 in its pinned container with a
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
import { lstatSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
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

const SCENARIOS = ['public', 'signed-in', 'realtime', 'live'] as const;
export type Scenario = (typeof SCENARIOS)[number];
const SCRIPT: Record<Scenario, string> = {
  public: 'morning-peak.js',
  'signed-in': 'signed-in.js',
  realtime: 'realtime.js',
  live: 'live.js',
};

/** Driver positions a second: design 01 §15.1 has 400 drivers sending one every 10 s, 40 a second at the peak. */
export const MAX_RATE = 1000;
const DEFAULT_RATE: Record<Profile, number> = { smoke: 10, peak: 40, staging: 10 };

/** Design 01 §15.1: about 2,000 Realtime connections at the morning peak; smoke and peak default far lower. */
export const MAX_CONNECTIONS = 2000;
const DEFAULT_CONNECTIONS: Record<Profile, number> = { smoke: 50, peak: 500, staging: 50 };

export interface Options {
  target: string;
  profile: Profile;
  staging: boolean;
  full: boolean;
  scenario: Scenario;
  /** The signed-in, Realtime and live scenarios' token file (tools/load/tokens.ts writes it); null for the public one. */
  tokens: string | null;
  /** The Realtime scenario's number of sockets as typed; null for the default of its profile. */
  connections: string | null;
  /** The live scenario's sessions file; null for the others. */
  live: string | null;
  /** The live scenario's driver positions a second, as typed; null for the default of its profile. */
  rate: string | null;
  /** The staging profile's length in whole minutes, as typed (1 to 5); null for the script's 5. */
  minutes: string | null;
}

export function parseArgs(argv: readonly string[]): Options {
  let target: string | undefined;
  let profile: Profile = 'smoke';
  let staging = false;
  let full = false;
  let scenario: Scenario = 'public';
  let tokens: string | null = null;
  let connections: string | null = null;
  let live: string | null = null;
  let rate: string | null = null;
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
    } else if (arg === '--connections') {
      connections = argv[(i += 1)] ?? null;
      if (connections === null) throw new Error('--connections needs a value');
    } else if (arg === '--live') {
      live = argv[(i += 1)] ?? null;
      if (live === null) throw new Error('--live needs a value');
    } else if (arg === '--rate') {
      rate = argv[(i += 1)] ?? null;
      if (rate === null) throw new Error('--rate needs a value');
    } else if (arg === '--minutes') {
      minutes = argv[(i += 1)] ?? null;
      if (minutes === null) throw new Error('--minutes needs a value');
    } else if (arg === '--staging') staging = true;
    else if (arg === '--full') full = true;
    else throw new Error(`unknown argument ${String(arg)}`);
  }
  if (target === undefined)
    throw new Error('--target is required (the local stack or our staging host)');
  return { target, profile, staging, full, scenario, tokens, connections, live, rate, minutes };
}

export interface Plan {
  origin: string;
  profile: Profile;
  scenario: Scenario;
  tokens: string | null;
  /** The Beirut day the signed-in searches ask for (tomorrow, from the machine's clock); null otherwise. */
  searchDate: string | null;
  /** The Realtime scenario's number of sockets; null for the other scenarios. */
  connections: number | null;
  /** The live scenario's sessions file, absolute; null for the other scenarios. */
  live: string | null;
  /** The live scenario's driver positions a second; null for the other scenarios. */
  rate: number | null;
  /** The staging profile's length in whole minutes (1 to 5); null for the script's 5. */
  minutes: number | null;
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
  // The resolved path is what the mount gets: a relative one must not pick up a colon from the working directory.
  // eslint-disable-next-line no-control-regex
  if (/[:\u0000-\u001f\u007f]/.test(resolve(path))) {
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
    // The members are fictitious personas. Their tokens go to the local stack, or to our staging host for the
    // staging profile's signed-in reads only (Christo, 23 and 25 Dec 2026: reads, never a Realtime or live run).
    const local = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/.test(checked.origin);
    if (!local && !(options.profile === 'staging' && options.scenario === 'signed-in')) {
      throw new Error(
        'the Realtime and live scenarios run on the local stack; on staging only the staging profile runs, and only the signed-in reads',
      );
    }
    if (options.tokens === null) {
      throw new Error('--tokens <file> is required for this scenario (node tools/load/tokens.ts)');
    }
    tokens = outsideRepository(options.tokens, 'the token file');
  } else if (options.tokens !== null) {
    throw new Error('--tokens belongs to the signed-in scenario and the Realtime and live ones');
  }
  let connections: number | null = null;
  if (options.scenario === 'realtime') {
    const typed = options.connections ?? String(DEFAULT_CONNECTIONS[options.profile]);
    connections = /^[1-9]\d{0,5}$/.test(typed) ? Number(typed) : 0;
    if (connections < 1 || connections > MAX_CONNECTIONS) {
      throw new Error(`--connections is a whole number from 1 to ${String(MAX_CONNECTIONS)}`);
    }
  } else if (options.connections !== null) {
    throw new Error('--connections belongs to the Realtime scenario');
  }
  let live: string | null = null;
  let rate: number | null = null;
  if (options.scenario === 'live') {
    if (options.live === null) throw new Error('--live <file> is required for the live scenario');
    live = outsideRepository(options.live, 'the sessions file');
    const typed = options.rate ?? String(DEFAULT_RATE[options.profile]);
    rate = /^[1-9]\d{0,5}$/.test(typed) ? Number(typed) : 0;
    if (rate < 1 || rate > MAX_RATE) {
      throw new Error(`--rate is a whole number from 1 to ${String(MAX_RATE)}`);
    }
  } else if (options.live !== null) {
    throw new Error('--live belongs to the live scenario');
  } else if (options.rate !== null) {
    throw new Error('--rate belongs to the live scenario');
  }
  let minutes: number | null = null;
  if (options.minutes !== null) {
    if (options.profile !== 'staging') throw new Error('--minutes belongs to the staging profile');
    if (options.scenario !== 'signed-in') {
      throw new Error(
        '--minutes belongs to the signed-in scenario (the other scripts run 5 minutes)',
      );
    }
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
    connections,
    live,
    rate,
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
    ...(planned.live === null ? [] : ['-v', `${planned.live}:/tokens/live.json:ro`]),
    '-e',
    'COUSJ_LOAD_APIKEY',
    '-e',
    `BASE_URL=${planned.origin}`,
    '-e',
    `PROFILE=${planned.profile}`,
    ...(planned.searchDate === null ? [] : ['-e', `SEARCH_DATE=${planned.searchDate}`]),
    ...(planned.connections === null ? [] : ['-e', `CONNECTIONS=${String(planned.connections)}`]),
    ...(planned.rate === null ? [] : ['-e', `POS_RATE=${String(planned.rate)}`]),
    ...(planned.minutes === null ? [] : ['-e', `STAGING_MINUTES=${String(planned.minutes)}`]),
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
  /** Deletes a file (the token file after a staging run). */
  remove: (path: string) => void;
  /** Whether a path is a symbolic link (the token file may not be one: deleting the link would keep the tokens). */
  isLink: (path: string) => boolean;
  /** A line for the person at the terminal (stderr). */
  warn: (text: string) => void;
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
  if (planned.live !== null && !deps.isFile(planned.live)) {
    throw new Error('the sessions file is not a file');
  }
  const caFile = caFileFrom(env);
  if (caFile !== null && !deps.isFile(caFile)) {
    throw new Error('COUSJ_LOAD_CA_FILE: the CA file is not a file');
  }
  // The signed-in members of a staging run are real accounts on our host: whatever happens, their token file is
  // deleted when the run is over (Christo, 25 Dec 2026). A run refused before this point leaves it for the next try.
  const staging = planned.profile === 'staging' && planned.tokens !== null;
  if (staging && planned.tokens !== null && deps.isLink(planned.tokens)) {
    throw new Error(
      'the token file must not be a symbolic link (deleting the link would keep the tokens)',
    );
  }
  try {
    run(planned, argv, env, caFile, deps);
  } finally {
    if (staging && planned.tokens !== null) {
      try {
        deps.remove(planned.tokens);
      } catch {
        deps.warn('load: the token file could not be deleted: delete the token file by hand now\n');
      }
    }
  }
}

/** Pull, check the quiet hours again, run; stop the container only when the run timed out. */
function run(
  planned: Plan,
  argv: readonly string[],
  env: Record<string, string | undefined>,
  caFile: string | null,
  deps: Deps,
): void {
  const options = { stdio: 'inherit', timeout: PULL_TIMEOUT_MS, killSignal: 'SIGKILL' } as const;
  deps.exec('docker', onDefaultContext(pullArgs()), options);
  plan(parseArgs(argv), env, deps.now());
  try {
    deps.exec('docker', onDefaultContext(dockerArgs(planned, deps.root, deps.user, caFile)), {
      ...options,
      timeout: RUN_TIMEOUT_MS,
    });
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

/** The real dependencies: the files, the clock and docker of this machine. */
export function realDeps(): Deps {
  return {
    root: repoRoot.replace(/\/$/, ''),
    isFile: (path) => statSync(path, { throwIfNoEntry: false })?.isFile() === true,
    isLink: (path) => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true,
    remove: (path) => {
      rmSync(path, { force: true });
    },
    warn: (text) => process.stderr.write(text),
    user:
      process.getuid === undefined || process.getgid === undefined
        ? null
        : `${String(process.getuid())}:${String(process.getgid())}`,
    now: () => new Date(),
    exec: (file, args, options) => {
      execFileSync(file, args, { ...options, env: process.env });
    },
  };
}

export function main(
  argv: readonly string[],
  env: Record<string, string | undefined>,
  deps: Deps,
): void {
  // execFileSync blocks this process, so a signal's default action would end it before the `finally` of execute
  // deleted the token file. These handlers do nothing: the signal also reaches docker (same process group), the
  // container ends, the call returns and the file is deleted. A signal sent to this process alone waits for the run
  // to end (at most its own timeout), and one sent during the image pull does not stop the run that follows: stop a run
  // with Ctrl-C (the whole group) or `docker stop`, never with `kill <pid>`. SIGKILL cannot be caught.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT'] as const)
    process.on(signal, () => undefined);
  try {
    execute(argv, env, deps);
  } catch (error) {
    process.stderr.write(`load: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

if (import.meta.main) main(process.argv.slice(2), process.env, realDeps());
