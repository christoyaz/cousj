// What a build started from GitHub Actions may ask of Expo (eas-android-build.yml; Christo, Thu 24 Dec 2026): the free
// plan only, so no build class is named anywhere in eas.json but `default`; never the production app, which is USJ's
// to build; and no submission to a store. It runs before the token is given to any step.
// Usage: node tools/ci/eas-check.ts <development|e2e|staging>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const PROFILES: readonly string[] = ['development', 'e2e', 'staging'];

interface Profile {
  extends?: unknown;
  [key: string]: unknown;
}

/** Every value of a `resourceClass` key, however deep. */
function classes(value: unknown): unknown[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    key === 'resourceClass' ? [child] : classes(child),
  );
}

export function buildFindings(easJson: string, profile: string): string[] {
  const config = JSON.parse(easJson) as { build?: Record<string, Profile> };
  const findings = classes(config)
    .filter((value) => value !== 'default')
    .map(
      (value) => `eas.json names the build class ${String(value)}: only the free default may be`,
    );
  if (!PROFILES.includes(profile)) findings.push(`the profile ${profile} is not built from here`);
  const chosen = config.build?.[profile];
  if (chosen === undefined) findings.push(`eas.json has no profile ${profile}`);
  // `extends` could pull in another profile's settings, the production app id among them.
  else if (chosen.extends !== undefined) findings.push(`${profile} extends another profile`);
  return findings;
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  const file = join(import.meta.dirname, '../../apps/mobile/eas.json');
  const findings = buildFindings(readFileSync(file, 'utf8'), process.argv[2] ?? '');
  for (const finding of findings) console.error(`eas-check: ${finding}`);
  process.exitCode = findings.length === 0 ? 0 : 1;
}
