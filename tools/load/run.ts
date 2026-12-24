// The load test's runner (B101; design 09 §4.13, 08 §25.2): `node tools/load/run.ts --target <origin>
// [--profile smoke|peak] [--staging] [--full]`. It checks the target first (target-guard.ts), then runs k6 in its
// pinned container with the morning-peak script of load/k6/ (needs Docker). k6 is an AGPL tool that runs here and is
// never shipped (ADR 0025). The members' public key (the same one the app carries) travels in the environment as
// COUSJ_LOAD_APIKEY: the container is given its name only, so its value is on no command line. Fictitious data only:
// this part calls the public config RPC; the signed-in morning peak is the next part.
//   smoke  a few requests a second for 20 s: the default, small enough for the local stack.
//   peak   design 01 §15.1: about 10 requests a second, a burst of 100; on the local stack only with --full, and
//          against staging not at all yet (Christo allowed only the staging profile below).
//   staging  the one small run Christo allowed on our staging host (23 Dec 2026): 20 virtual users for 5 minutes,
//          aborted by k6 itself above 1 % errors; only with --staging, and never in the host's backup window
//          (00:00 to 01:20 UTC, the backup) or near its nightly (03:46 UTC), see quietWindow. Stop it at once with
//          `docker stop cousj-load-k6` (the container's name).
import { execFileSync } from 'node:child_process';
import { repoRoot } from '../checks/lib/repo.ts';
import { assertOutsideRepository } from './paths.ts';
import { checkTarget } from './target-guard.ts';

/** k6 2.4.0 by the digest of its multi-architecture index (ADR 0025). */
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
  /** The signed-in and Realtime scenarios' token file (tools/load/tokens.ts writes it); null for the public one. */
  tokens: string | null;
  /** The Realtime scenario's number of sockets as typed; null for the default of its profile. */
  connections: string | null;
  /** The live scenario's sessions file (tools/load/live.ts writes it); null for the others. */
  live: string | null;
  /** The live scenario's driver positions a second, as typed; null for the default of its profile. */
  rate: string | null;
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

function outsideRepository(path: string, what: string): string {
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
  const key = env['COUSJ_LOAD_APIKEY'];
  if (key === undefined || key === '') {
    throw new Error(
      "COUSJ_LOAD_APIKEY is not set (the stack's public key, the one the app carries)",
    );
  }
  let tokens: string | null = null;
  if (options.scenario !== 'public') {
    // The signed-in members are fictitious personas. Their tokens go to the local stack, or to our staging host for
    // Christo's one small run only (profile staging, the signed-in reads): never the Realtime or live scenarios there.
    const local = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/.test(checked.origin);
    if (!local && !(options.profile === 'staging' && options.scenario === 'signed-in')) {
      throw new Error(
        'the signed-in and Realtime scenarios run on the local stack; on staging only the staging profile runs, and only the signed-in reads',
      );
    }
    if (options.tokens === null) {
      throw new Error('--tokens <file> is required for this scenario (node tools/load/tokens.ts)');
    }
    tokens = outsideRepository(options.tokens, 'the token file');
  } else if (options.tokens !== null) {
    throw new Error('--tokens belongs to the signed-in and Realtime scenarios');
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
    if (options.live === null)
      throw new Error('--live <file> is required for the live scenario (node tools/load/live.ts)');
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
    ...(planned.minutes === undefined || planned.minutes === null
      ? []
      : ['-e', `STAGING_MINUTES=${String(planned.minutes)}`]),
    ...(planned.rate === null ? [] : ['-e', `POS_RATE=${String(planned.rate)}`]),
    K6_IMAGE,
    'run',
    // k6's anonymous usage report would contact Grafana on every run: off (CLAUDE.md, no vendor reports).
    '--no-usage-report',
    `/scripts/${SCRIPT[planned.scenario]}`,
  ];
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
    const planned = plan(parseArgs(process.argv.slice(2)), process.env);
    execFileSync(
      'docker',
      dockerArgs(
        planned,
        repoRoot.replace(/\/$/, ''),
        `${String(process.getuid?.())}:${String(process.getgid?.())}`,
        caFileFrom(process.env),
      ),
      {
        stdio: 'inherit',
        env: process.env,
      },
    );
  } catch (error) {
    process.stderr.write(`load: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

if (import.meta.main) main();
