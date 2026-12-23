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
import { repoRoot } from '../checks/lib/repo.ts';
import { checkTarget } from './target-guard.ts';

/** k6 2.4.0 by the digest of its multi-architecture index (ADR 0025). */
export const K6_IMAGE =
  'grafana/k6:2.4.0@sha256:d41bb79cd8de5a7ad619b53570e3712633e8bff0937010a5c6c57a4747e7a276';

const PROFILES = ['smoke', 'peak'] as const;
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
  return { origin: checked.origin, profile: options.profile };
}

/** The `docker` arguments: the pinned image, the script mounted read-only, the key by name, no shell. */
export function dockerArgs(planned: Plan, root: string): string[] {
  return [
    'run',
    '--rm',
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

function main(): void {
  try {
    const planned = plan(parseArgs(process.argv.slice(2)), process.env);
    execFileSync('docker', dockerArgs(planned, repoRoot.replace(/\/$/, '')), {
      stdio: 'inherit',
      env: process.env,
    });
  } catch (error) {
    process.stderr.write(`load: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

if (import.meta.main) main();
