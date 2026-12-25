// The load test's runner (B101; design 09 §4.13, 08 §25.2): `node tools/load/run.ts --target <origin>
// [--profile smoke|peak] [--staging] [--full]`. It checks the target first (target-guard.ts), then runs k6 in its
// pinned container with the morning-peak script of load/k6/ (needs Docker). k6 is an AGPL tool that runs here and is
// never shipped (ADR 0032). The members' public key (the same one the app carries) travels in the environment as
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
import { checkTarget } from './target-guard.ts';

/** k6 2.4.0 by the digest of its multi-architecture index (ADR 0032). */
export const K6_IMAGE =
  'grafana/k6:2.4.0@sha256:d41bb79cd8de5a7ad619b53570e3712633e8bff0937010a5c6c57a4747e7a276';

const PROFILES = ['smoke', 'peak', 'staging'] as const;

/** The container's name, so one command stops the run at once: `docker stop cousj-load-k6`. */
export const CONTAINER_NAME = 'cousj-load-k6';
export type Profile = (typeof PROFILES)[number];

export interface Options {
  target: string;
  profile: Profile;
  staging: boolean;
  full: boolean;
}

export function parseArgs(argv: readonly string[]): Options {
  let target: string | undefined;
  let profile: Profile = 'smoke';
  let staging = false;
  let full = false;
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
    } else if (arg === '--staging') staging = true;
    else if (arg === '--full') full = true;
    else throw new Error(`unknown argument ${String(arg)}`);
  }
  if (target === undefined)
    throw new Error('--target is required (the local stack or our staging host)');
  return { target, profile, staging, full };
}

export interface Plan {
  origin: string;
  profile: Profile;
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
  return { origin: checked.origin, profile: options.profile };
}

/** The `docker` arguments: the pinned image, the script mounted read-only, the key by name, no shell. */
export function dockerArgs(planned: Plan, root: string): string[] {
  return [
    'run',
    '--rm',
    '--name',
    CONTAINER_NAME,
    '--network',
    'host',
    '-v',
    `${root}/load/k6:/scripts:ro`,
    '-e',
    'COUSJ_LOAD_APIKEY',
    '-e',
    `BASE_URL=${planned.origin}`,
    '-e',
    `PROFILE=${planned.profile}`,
    K6_IMAGE,
    'run',
    // k6's anonymous usage report would contact Grafana on every run: off (CLAUDE.md, no vendor reports).
    '--no-usage-report',
    '/scripts/morning-peak.js',
  ];
}

/** Time limits (CLAUDE.md: every long command has one): the image pull, and the run (the longest profile is the 10-minute peak; staging is 5 and a half). */
export const PULL_TIMEOUT_MS = 5 * 60 * 1000;
export const RUN_TIMEOUT_MS = 12 * 60 * 1000;

export function pullArgs(): string[] {
  return ['pull', K6_IMAGE];
}

export function stopArgs(): string[] {
  return ['stop', CONTAINER_NAME];
}

function main(): void {
  let started = false;
  try {
    const now = new Date();
    const planned = plan(parseArgs(process.argv.slice(2)), process.env, now);
    // Pull first, under its own limit, then check the quiet hours again: a slow pull must not push a staging run into the backup window.
    execFileSync('docker', pullArgs(), {
      stdio: 'inherit',
      env: process.env,
      timeout: PULL_TIMEOUT_MS,
    });
    plan(parseArgs(process.argv.slice(2)), process.env, new Date());
    started = true;
    execFileSync('docker', dockerArgs(planned, repoRoot.replace(/\/$/, '')), {
      stdio: 'inherit',
      env: process.env,
      timeout: RUN_TIMEOUT_MS,
    });
  } catch (error) {
    if (started) {
      // A timeout kills only the docker client: stop the container itself.
      try {
        execFileSync('docker', stopArgs(), { stdio: 'ignore', timeout: 30_000 });
      } catch {
        // already gone
      }
    }
    process.stderr.write(`load: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

if (import.meta.main) main();
