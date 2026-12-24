// The first step of the iOS lane's signed-in workflow (codemagic.yaml `ios-sim-signed-in`; B06): it stops the run,
// in words, before anything is installed or built, while a variable of the Codemagic group `ios_lane` is missing or
// staging would refuse this build's sign-in callback. It prints names only, never a value.
// Usage: node tools/ci/ios-lane-env.ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from '../checks/lib/repo.ts';

const NAMES = [
  'EXPO_PUBLIC_SUPABASE_URL',
  'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'MAESTRO_PERSONA_PASSWORD',
];
/** The e2e build's sign-in callback (05 §6.1 step 2; app.config.ts `scheme`). */
const CALLBACK = 'cousj-dev://auth/callback';

/** What stops the run; `staging` is the text of infra/compose/staging.plain.env. */
export function problems(env: Record<string, string | undefined>, staging: string): string[] {
  const found: string[] = [];
  const missing = NAMES.filter((name) => (env[name] ?? '') === '');
  if (missing.length > 0) {
    found.push(`Not set in the Codemagic variable group ios_lane: ${missing.join(', ')}.`);
  }
  const key = env['EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] ?? '';
  // The value is built into the app: anything but a publishable key stays out.
  if (key !== '' && !key.startsWith('sb_publishable_')) {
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
  if (found.length > 0) {
    console.error(
      `ios-lane-env: the signed-in suite did not run. Nothing was built.\n- ${found.join('\n- ')}`,
    );
    process.exit(1);
  }
  console.log('ios-lane-env: the variables are there');
}
