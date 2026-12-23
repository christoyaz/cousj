// The load test's runner (B101; design 09 §4.13, 08 §25.2): `node tools/load/run.ts --target <origin>
// [--profile smoke|peak] [--staging] [--full]`. It checks the target first (target-guard.ts), then runs k6 in its
// pinned container with the morning-peak script of load/k6/ (needs Docker). k6 is an AGPL tool that runs here and is
// never shipped (ADR 0025). The members' public key (the same one the app carries) travels in the environment as
// COUSJ_LOAD_APIKEY: the container is given its name only, so its value is on no command line. Fictitious data only:
// this part calls the public config RPC; the signed-in morning peak is the next part.
//   smoke  a few requests a second for 20 s: the default, small enough for the local stack.
//   peak   design 01 §15.1: about 10 requests a second, a burst of 100; on the local stack only with --full, and
//          against staging only with --staging --full (and Christo knowing of the run first).
import { execFileSync } from 'node:child_process';
import { isAbsolute, relative, resolve } from 'node:path';
import { repoRoot } from '../checks/lib/repo.ts';
import { checkTarget } from './target-guard.ts';

/** k6 2.4.0 by the digest of its multi-architecture index (ADR 0025). */
export const K6_IMAGE =
  'grafana/k6:2.4.0@sha256:d41bb79cd8de5a7ad619b53570e3712633e8bff0937010a5c6c57a4747e7a276';

const PROFILES = ['smoke', 'peak'] as const;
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
const DEFAULT_RATE: Record<Profile, number> = { smoke: 10, peak: 40 };

/** Design 01 §15.1: about 2,000 Realtime connections at the morning peak; smoke and peak default far lower. */
export const MAX_CONNECTIONS = 2000;
const DEFAULT_CONNECTIONS: Record<Profile, number> = { smoke: 50, peak: 500 };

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
    } else if (arg === '--staging') staging = true;
    else if (arg === '--full') full = true;
    else throw new Error(`unknown argument ${String(arg)}`);
  }
  if (target === undefined)
    throw new Error('--target is required (the local stack or our staging host)');
  return { target, profile, staging, full, scenario, tokens, connections, live, rate };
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
  const absolute = resolve(path);
  const rel = relative(repoRoot, absolute);
  if (!rel.startsWith('..') && !isAbsolute(rel))
    throw new Error(`${what} must be outside the repository`);
  return absolute;
}

/** Every refusal, before Docker starts. */
export function plan(options: Options, env: Record<string, string | undefined>): Plan {
  const checked = checkTarget(options.target, { staging: options.staging });
  if (!checked.ok) throw new Error(`target not allowed: ${checked.reason}`);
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
    // The signed-in members are the local stack's fictitious personas: no token of theirs goes near staging.
    if (!/^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/.test(checked.origin)) {
      throw new Error(
        'the signed-in and Realtime scenarios run on the local stack only (a staging run waits for Christo)',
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
    connections =
      options.connections === null
        ? DEFAULT_CONNECTIONS[options.profile]
        : Number(options.connections);
    if (!/^\d+$/.test(String(connections)) || connections < 1 || connections > MAX_CONNECTIONS) {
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
    rate = options.rate === null ? DEFAULT_RATE[options.profile] : Number(options.rate);
    if (!/^\d+$/.test(String(rate)) || rate < 1 || rate > MAX_RATE) {
      throw new Error(`--rate is a whole number from 1 to ${String(MAX_RATE)}`);
    }
  } else if (options.live !== null) {
    throw new Error('--live belongs to the live scenario');
  } else if (options.rate !== null) {
    throw new Error('--rate belongs to the live scenario');
  }
  return {
    origin: checked.origin,
    profile: options.profile,
    scenario: options.scenario,
    tokens,
    searchDate: options.scenario === 'signed-in' ? beirutTomorrow(new Date()) : null,
    connections,
    live,
    rate,
  };
}

/** The `docker` arguments: the pinned image, the script mounted read-only, the key by name, no shell. */
export function dockerArgs(planned: Plan, root: string, user: string | null = null): string[] {
  return [
    'run',
    '--rm',
    // The token file is the caller's own (mode 0600): k6 reads it as the caller, not as its image's user.
    ...(planned.tokens === null || user === null ? [] : ['--user', user]),
    '--network',
    'host',
    '-v',
    `${root}/load/k6:/scripts:ro`,
    ...(planned.tokens === null ? [] : ['-v', `${planned.tokens}:/tokens/tokens.json:ro`]),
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
    K6_IMAGE,
    'run',
    // k6's anonymous usage report would contact Grafana on every run: off (CLAUDE.md, no vendor reports).
    '--no-usage-report',
    `/scripts/${SCRIPT[planned.scenario]}`,
  ];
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
