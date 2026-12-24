// The first step of the iOS lane's signed-in workflow (codemagic.yaml `ios-sim-signed-in`; B06): it stops the run,
// in words, before anything is installed or built, while a variable of the Codemagic group `ios_lane` is missing or
// wrong, staging would refuse this build's sign-in callback, or the server does not answer its health check with the
// key. It prints names only, never a value.
// Usage: node tools/ci/ios-lane-env.ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from '../checks/lib/repo.ts';

const NAMES = [
  'EXPO_PUBLIC_SUPABASE_URL',
  'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'MAESTRO_PERSONA_PASSWORD',
];
/** The staging build's sign-in callback (05 §6.1 step 2; app.config.ts `scheme`). */
const CALLBACK = 'cousj-staging://auth/callback';

function isPlainHttps(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === 'https:' && url.username === '' && url.password === '';
}

/** null when the server answers its health check with this key: it is up, and the two values fit it. */
export async function hostProblem(
  env: Record<string, string | undefined>,
  get: (url: string, key: string) => Promise<number>,
): Promise<string | null> {
  const base = (env['EXPO_PUBLIC_SUPABASE_URL'] ?? '').replace(/\/+$/, '');
  try {
    const status = await get(
      `${base}/auth/v1/health`,
      env['EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] ?? '',
    );
    return status === 200 ? null : `Staging's health check answered ${String(status)}, not 200.`;
  } catch {
    return 'Staging did not answer its health check.';
  }
}

/** What stops the run; `staging` is the text of infra/compose/staging.plain.env. */
export function problems(env: Record<string, string | undefined>, staging: string): string[] {
  const found: string[] = [];
  const missing = NAMES.filter((name) => (env[name] ?? '') === '');
  if (missing.length > 0) {
    found.push(`Not set in the Codemagic variable group ios_lane: ${missing.join(', ')}.`);
  }
  // The rules of apps/mobile/src/lib/env.ts (tools cannot import it): the app would stop at launch.
  const url = env['EXPO_PUBLIC_SUPABASE_URL'] ?? '';
  if (url !== '' && !isPlainHttps(url)) {
    found.push('EXPO_PUBLIC_SUPABASE_URL is not an https URL without a user name or password.');
  }
  const key = env['EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] ?? '';
  // The value is built into the app: anything but a publishable key stays out.
  if (key !== '' && !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    found.push('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not a publishable key (sb_publishable_…).');
  }
  const urls = /^ADDITIONAL_REDIRECT_URLS=(.*)$/m.exec(staging)?.[1]?.trim().split(',') ?? [];
  if (!urls.includes(CALLBACK)) {
    found.push(
      `Staging does not allow ${CALLBACK} (infra/compose/staging.plain.env): sign-in would fail.`,
    );
  }
  return found;
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  const staging = readFileSync(join(repoRoot, 'infra/compose/staging.plain.env'), 'utf8');
  const found = problems(process.env, staging);
  if (found.length === 0) {
    const host = await hostProblem(process.env, async (url, key) => {
      const answer = await fetch(url, {
        headers: { apikey: key },
        signal: AbortSignal.timeout(20_000),
      });
      return answer.status;
    });
    if (host !== null) found.push(host);
  }
  if (found.length > 0) {
    console.error(
      `ios-lane-env: the signed-in suite did not run. Nothing was built.\n- ${found.join('\n- ')}`,
    );
    process.exit(1);
  }
  console.log(
    'ios-lane-env: ready. Reset the demo data on staging shortly before a run: the map flow opens a coming trip.',
  );
}
