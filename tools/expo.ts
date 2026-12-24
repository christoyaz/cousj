// Runs Expo's CLI in apps/mobile with APP_ENV set (design 05 §18): `pnpm mobile:dev` and `pnpm mobile:bundle`.
// A `VAR=value command` prefix does not work in the cmd.exe that pnpm uses on Windows, so this sets it
// from Node, with no shell in between (review round 1).
// Usage: node tools/expo.ts <development|e2e|staging|production> <expo arguments…>
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { repoRoot } from './checks/lib/repo.ts';

const PROFILES = ['development', 'e2e', 'staging', 'production'];

export interface ExpoRun {
  command: string;
  args: string[];
  cwd: string;
  env: Record<string, string | undefined>;
}

/** The command that runs the hoisted Expo CLI for one build profile. */
export function expoCommand(profile: string, args: string[]): ExpoRun {
  if (!PROFILES.includes(profile)) {
    throw new Error(`expo: the profile must be one of ${PROFILES.join(', ')} (got "${profile}")`);
  }
  return {
    command: process.execPath,
    args: [join(repoRoot, 'node_modules/expo/bin/cli'), ...args],
    cwd: join(repoRoot, 'apps/mobile'),
    env: {
      ...process.env,
      APP_ENV: profile,
      // Trial (B49): Expo's experimental tree shaking for the release builds, to be proven by a phone run.
      ...(profile === 'staging' || profile === 'production'
        ? { EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH: '1', EXPO_UNSTABLE_TREE_SHAKING: '1' }
        : {}),
      EXPO_NO_TELEMETRY: '1',
      // Node 24 resolves "localhost" to ::1 first, so Metro listened on IPv6 only and a phone's
      // `adb reverse tcp:8081`, which connects to 127.0.0.1, never reached it (B04d).
      NODE_OPTIONS: [process.env['NODE_OPTIONS'], '--dns-result-order=ipv4first']
        .filter(Boolean)
        .join(' '),
    },
  };
}

/* v8 ignore next -- @preserve */
function main(): void {
  const [profile = '', ...args] = process.argv.slice(2);
  const run = expoCommand(profile, args);
  const result = spawnSync(run.command, run.args, { cwd: run.cwd, env: run.env, stdio: 'inherit' });
  process.exitCode = result.status ?? 1;
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
