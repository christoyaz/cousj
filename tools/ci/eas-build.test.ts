// eas-android-build.yml (Christo, Thu 24 Dec 2026): Android builds in Expo started from GitHub Actions. By hand, on
// main, in a protected environment, never a paid build class and never the production app; the token is seen by the
// one step that starts the build.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';
import { PROFILES, buildFindings } from './eas-check.ts';

interface Step {
  uses?: string;
  run?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
}
const text = readFileSync(join(repoRoot, '.github/workflows/eas-android-build.yml'), 'utf8');
const workflow = parse(text) as {
  on: { workflow_dispatch: { inputs: { profile: { type: string; options: string[] } } } };
  permissions: Record<string, string>;
  jobs: Record<
    string,
    { if: string; environment: string; 'timeout-minutes': number; steps: Step[] }
  >;
};
const job = workflow.jobs['build'];
const steps = job?.steps ?? [];

describe('when and where it runs', () => {
  it('starts by hand only, on main of this repository, in the environment eas-build', () => {
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch']);
    expect(job?.environment).toBe('eas-build');
    expect(job?.if).toBe(
      "github.repository == 'christoyaz/cousj' && github.ref == 'refs/heads/main'",
    );
    expect(job?.['timeout-minutes']).toBeLessThanOrEqual(30);
    expect(workflow.permissions).toEqual({ contents: 'read' });
  });

  it('offers the student’s own profiles, never production', () => {
    expect(workflow.on.workflow_dispatch.inputs.profile).toMatchObject({
      type: 'choice',
      options: [...PROFILES],
    });
    expect(PROFILES).toEqual(['development', 'e2e', 'staging']);
  });
});

describe('the token', () => {
  const holders = steps.filter((s) => JSON.stringify(s).includes('EXPO_TOKEN'));

  it('is given to one step, after everything that installs or checks', () => {
    expect(holders).toHaveLength(1);
    expect(holders[0]).toBe(steps.at(-1));
    expect(holders[0]?.env?.['EXPO_TOKEN']).toBe('${{ secrets.EXPO_TOKEN }}');
    expect(text.match(/secrets\./g)).toHaveLength(1);
  });

  it('is never printed: no trace, no echo of it, no expression in a script', () => {
    for (const s of steps) {
      expect(s.run ?? '').not.toMatch(/\$\{\{|set -[a-z]*x|printenv|\benv\b\s*$/m);
      expect(s.run ?? '').not.toMatch(/echo[^\n]*\$\{?EXPO_TOKEN/);
      if (s.uses !== undefined) expect(s.uses).toMatch(/^(\$\/|\.\/)|@[0-9a-f]{40}$/);
    }
  });
});

describe('the build', () => {
  const scripts = steps.map((s) => s.run ?? '').join('\n');

  it('installs eas-cli 28.2.0 from a lockfile of its own, without install scripts', () => {
    expect(scripts).toContain('npm ci --prefix tools/ci/eas-cli --ignore-scripts');
    expect(scripts).not.toMatch(/npm (install|i) |npx /);
    const lock = JSON.parse(
      readFileSync(join(repoRoot, 'tools/ci/eas-cli/package-lock.json'), 'utf8'),
    ) as {
      packages: Record<
        string,
        { version?: string; integrity?: string; resolved?: string; link?: boolean }
      >;
    };
    expect(lock.packages['node_modules/eas-cli']).toMatchObject({
      version: '28.2.0',
      integrity:
        'sha512-kIee7JFvGiYG1jy2NIg82RR/L/1+4iK/PhOqbHbGYqS7nU7loxEh1H975zrY/i4/XgM+aJdHIjYEAFWiJUtXNQ==',
    });
    for (const [name, entry] of Object.entries(lock.packages)) {
      if (name === '') continue;
      expect(entry.integrity, name).toMatch(/^sha512-/);
      expect(entry.resolved, name).toMatch(/^https:\/\/registry\.npmjs\.org\//);
    }
  });

  // GitHub's alerts on this lockfile (24 Dec 2026). The scan (osv.ts) reads it too; this holds floors in unit tests.
  it.each([
    ['tar', '8.0.2'],
    ['ws', '8.23.0'],
    ['node-forge', '1.4.4'],
    ['uuid', '11.1.1'],
  ])('keeps every %s in that lockfile at %s or newer', (name, floor) => {
    const lock = JSON.parse(
      readFileSync(join(repoRoot, 'tools/ci/eas-cli/package-lock.json'), 'utf8'),
    ) as { packages: Record<string, { version: string }> };
    const found = Object.entries(lock.packages)
      .filter(([path]) => path.endsWith(`node_modules/${name}`))
      .map(([, entry]) => entry.version);
    expect(found.length).toBeGreaterThan(0);
    for (const version of found) {
      expect(version.localeCompare(floor, 'en', { numeric: true }), version).toBeGreaterThanOrEqual(
        0,
      );
    }
  });

  it('keeps every semver 7 in that lockfile at 7.8.6 or newer', () => {
    const lock = JSON.parse(
      readFileSync(join(repoRoot, 'tools/ci/eas-cli/package-lock.json'), 'utf8'),
    ) as { packages: Record<string, { version: string }> };
    const found = Object.entries(lock.packages)
      .filter(([path]) => path.endsWith('node_modules/semver'))
      .map(([, entry]) => entry.version)
      .filter((version) => version.startsWith('7.'));
    expect(found.length).toBeGreaterThan(0);
    for (const version of found) {
      expect(
        version.localeCompare('7.8.6', 'en', { numeric: true }),
        version,
      ).toBeGreaterThanOrEqual(0);
    }
  });

  it('checks eas.json first, then starts one Android build without waiting', () => {
    const check = scripts.indexOf('node tools/ci/eas-check.ts "$PROFILE"');
    const build = scripts.indexOf('build --platform android --profile "$PROFILE"');
    expect(check).toBeGreaterThan(-1);
    expect(build).toBeGreaterThan(check);
    expect(scripts).toContain('--non-interactive --freeze-credentials --no-wait');
    // Without pipefail the filter's success would hide a refused build.
    expect(steps.at(-1)?.run).toContain('set -euo pipefail');
    // The build page's address is kept out of the public log: by default anyone holding it can install the build.
    expect(scripts).toContain("sed -u -E 's#https://expo\\.dev/");
    expect(text).not.toMatch(/eas (update|submit)|--resource-class|--auto-submit|@latest/);
  });
});

describe('what eas.json may ask of Expo', () => {
  const real = readFileSync(join(repoRoot, 'apps/mobile/eas.json'), 'utf8');

  it('passes as it is on main', () => {
    for (const profile of PROFILES) expect(buildFindings(real, profile)).toEqual([]);
  });

  it.each(['large', 'm-large', 'medium'])(
    'refuses the build class %s anywhere',
    (resourceClass) => {
      for (const json of [
        { build: { staging: { resourceClass } } },
        { build: { staging: {}, e2e: { android: { resourceClass } } } },
      ])
        expect(buildFindings(JSON.stringify(json), 'staging')).not.toEqual([]);
    },
  );

  it('refuses production, an unknown profile, one that is missing and one that submits', () => {
    expect(buildFindings(real, 'production')).not.toEqual([]);
    expect(buildFindings(real, 'nope')).not.toEqual([]);
    expect(buildFindings('{"build":{}}', 'staging')).not.toEqual([]);
    expect(buildFindings('{"build":{"staging":{"extends":"production"}}}', 'staging')).not.toEqual(
      [],
    );
  });
});

// The first build in Expo (26 Dec 2026) failed at install: its image had Node 22 and another pnpm, and
// pnpm-workspace.yaml sets engineStrict. Each profile therefore names both, held to the repository's own pins.
describe('the Node and pnpm that Expo builds with', () => {
  const file = (path: string): string => readFileSync(join(repoRoot, path), 'utf8');
  const profiles = Object.entries(
    (
      JSON.parse(file('apps/mobile/eas.json')) as {
        build: Record<string, { node?: string; pnpm?: string }>;
      }
    ).build,
  );
  const root = JSON.parse(file('package.json')) as {
    engines: { node: string };
    packageManager: string;
  };
  const number = (version: string): number[] => version.split('.').map(Number);
  const order = (a: string, b: string): number => a.localeCompare(b, 'en', { numeric: true });

  it.each(profiles)('%s pins an exact Node that .nvmrc and engines allow', (_name, profile) => {
    const node = profile.node ?? '';
    expect(node).toMatch(/^\d+\.\d+\.\d+$/);
    expect(number(node)[0]).toBe(Number(file('.nvmrc').trim()));
    const range = /^>=(\d+\.\d+) <(\d+)$/.exec(root.engines.node);
    expect(range, 'the shape of engines.node this test reads').not.toBeNull();
    expect(order(node, `${range?.[1] ?? ''}.0`)).toBeGreaterThanOrEqual(0);
    expect(number(node)[0]).toBeLessThan(Number(range?.[2]));
  });

  it.each(profiles)('%s pins the pnpm of packageManager', (_name, profile) => {
    expect(`pnpm@${profile.pnpm ?? ''}`).toBe(root.packageManager.split('+')[0]);
  });
});
