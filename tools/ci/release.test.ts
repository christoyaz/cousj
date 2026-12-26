// release.yml (design 09 §5.8, B110): a tag the student pushes ends in a draft release that the student publishes.
// The signing key must reach a job that runs no code of the repository.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const FILE = fileURLToPath(new URL('../../.github/workflows/release.yml', import.meta.url));

interface Step {
  name?: string;
  uses?: string;
  with?: Record<string, unknown>;
  run?: string;
  env?: Record<string, string>;
}
interface Job {
  needs?: string | string[];
  if?: string;
  outputs?: Record<string, string>;
  environment?: string;
  permissions?: Record<string, string>;
  'timeout-minutes'?: number;
  steps: Step[];
}
interface Workflow {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  concurrency: { group: string; 'cancel-in-progress': boolean };
  jobs: Record<string, Job>;
}

const load = (): { text: string; flow: Workflow } => {
  const text = readFileSync(FILE, 'utf8');
  return { text, flow: parse(text) as Workflow };
};
const job = (name: string): Job => {
  const found = load().flow.jobs[name];
  if (found === undefined) throw new Error(`no job ${name}`);
  return found;
};
const script = (name: string): string =>
  job(name)
    .steps.map((step) => step.run ?? '')
    .join('\n');
const needs = (name: string): string[] => [job(name).needs ?? []].flat();

describe('release.yml (design 09 §5.8)', () => {
  it('starts on a pushed v* tag and on nothing else', () => {
    expect(load().flow.on).toEqual({ push: { tags: ['v*'] } });
  });

  it('reads only, never cancels a run, and every job has a time limit', () => {
    const { flow } = load();
    expect(flow.permissions).toEqual({ contents: 'read' });
    expect(flow.concurrency).toEqual({ group: 'release', 'cancel-in-progress': false });
    for (const found of Object.values(flow.jobs))
      expect(found['timeout-minutes']).toBeGreaterThan(0);
  });

  it('refuses a tag that is off main, has no changelog section, or lacks a green compose-smoke', () => {
    expect(script('gate')).toContain('git merge-base --is-ancestor "$GITHUB_SHA" origin/main');
    expect(script('gate')).toContain('node tools/ci/release-notes.ts "$GITHUB_REF_NAME"');
    expect(script('gate')).toContain('compose-smoke.yml/runs?head_sha=$GITHUB_SHA&status=success');
    for (const name of ['documents', 'security', 'build']) expect(needs(name)).toContain('gate');
  });

  it('keeps the secrets of the release environment to the signing job alone', () => {
    const { flow, text } = load();
    const environments = Object.entries(flow.jobs).filter(([, found]) => found.environment);
    expect(environments.map(([name, found]) => [name, found.environment])).toEqual([
      ['sign', 'release'],
    ]);
    const signing = text.match(/secrets\.ANDROID_\w+/g) ?? [];
    const inSign = JSON.stringify(job('sign')).match(/secrets\.ANDROID_\w+/g) ?? [];
    expect(signing.length).toBe(4);
    expect(inSign.length).toBe(4);
  });

  it('signs in a job that checks out and installs nothing, with no password on a command line', () => {
    const sign = job('sign');
    expect(sign.steps.filter((step) => step.uses?.startsWith('actions/checkout'))).toEqual([]);
    expect(script('sign')).not.toMatch(/\b(pnpm|npm|node|gradlew)\b/);
    expect(script('sign')).toContain('--ks-pass env:ANDROID_KEYSTORE_PASSWORD');
    expect(script('sign')).toContain('--key-pass env:ANDROID_KEY_PASSWORD');
    expect(script('sign')).toContain('verify --print-certs');
    expect(needs('sign')).toEqual(['build']);
  });

  it('builds the staging release APK from the tag', () => {
    expect(script('build')).toContain('node tools/expo.ts staging prebuild -p android');
    expect(script('build')).toContain(':app:assembleRelease');
  });

  it('builds the PDFs, the licence report, the SBOM and the security report', () => {
    expect(script('documents')).toContain('pnpm docs:pdf');
    expect(script('documents')).toContain('node tools/checks/licences.ts');
    expect(script('documents')).toContain('pnpm sbom --sbom-format cyclonedx');
    expect(script('security')).toContain('pnpm security:all');
  });

  it('waits days for the approval, and a second attempt replaces its artifacts', () => {
    for (const found of Object.values(load().flow.jobs))
      for (const step of found.steps.filter((one) => one.uses?.includes('upload-artifact'))) {
        expect(step.with?.['retention-days']).toBe(30);
        expect(step.with?.['overwrite']).toBe(true);
      }
  });

  it('checks the SHA-256 of the APK at each hand-over between jobs', () => {
    expect(job('build').outputs?.['sha256']).toBe('${{ steps.apk.outputs.sha256 }}');
    expect(job('sign').outputs?.['sha256']).toBe('${{ steps.apk.outputs.sha256 }}');
    expect(script('sign')).toMatch(/\$UNSIGNED_SHA256 {2}in\/unsigned\.apk.*sha256sum --check/);
    expect(script('publish-draft')).toMatch(
      /\$SIGNED_SHA256 {2}in\/apk-signed\/.*sha256sum --check/,
    );
    expect(needs('publish-draft')).toContain('sign');
  });

  it('only drafts the release: the student publishes it', () => {
    const publish = job('publish-draft');
    expect(publish.permissions).toEqual({ actions: 'read', contents: 'write' });
    expect(needs('publish-draft')).toEqual(['documents', 'security', 'sign']);
    expect(script('publish-draft')).toMatch(/gh release create "\$TAG" --draft --verify-tag/);
    const writers = Object.entries(load().flow.jobs).filter(
      ([, found]) => found.permissions?.['contents'] === 'write',
    );
    expect(writers.map(([name]) => name)).toEqual(['publish-draft']);
  });

  it('gives each job exactly the rights it needs', () => {
    const rights = Object.entries(load().flow.jobs).map(([name, found]) => [
      name,
      found.permissions,
    ]);
    expect(Object.fromEntries(rights)).toEqual({
      gate: { actions: 'read', contents: 'read' },
      documents: undefined,
      security: undefined,
      build: undefined,
      sign: { actions: 'read' },
      'publish-draft': { actions: 'read', contents: 'write' },
    });
  });

  it('names in each job only the secrets that job may read', () => {
    const read = Object.entries(load().flow.jobs).map(([name, found]) => [
      name,
      [...JSON.stringify(found).matchAll(/\bsecrets\b[^}]*/g)].map((m) => m[0].trim()),
    ]);
    expect(Object.fromEntries(read)).toEqual({
      gate: [],
      documents: [],
      security: [],
      build: ['secrets.GOOGLE_SERVICES_JSON_B64'],
      sign: [
        'secrets.ANDROID_UPLOAD_KEYSTORE_B64',
        'secrets.ANDROID_KEYSTORE_PASSWORD',
        'secrets.ANDROID_KEY_ALIAS',
        'secrets.ANDROID_KEY_PASSWORD',
      ],
      'publish-draft': [],
    });
  });

  it('runs nothing in the signing job but its own three steps', () => {
    expect(job('sign').steps.map((step) => step.uses?.split('@')[0] ?? step.name)).toEqual([
      'The APK of this run',
      'Sign with the upload key (design 05 §18.1)',
      'actions/upload-artifact',
    ]);
    expect(script('sign')).not.toMatch(/\b(git|curl|wget|bash|sh|source)\b /);
  });

  it('lets no failure pass, and publishes a security report only from a run that passed', () => {
    const { text, flow } = load();
    expect(text).not.toMatch(/continue-on-error|\|\| true/);
    for (const found of Object.values(flow.jobs))
      for (const step of found.steps) expect(step).not.toHaveProperty('if');
    expect(flow.jobs['gate']?.if).toBe("github.repository == 'christoyaz/cousj'");
  });

  it('pins every action it does not own by a commit', () => {
    for (const found of Object.values(load().flow.jobs))
      for (const { uses } of found.steps)
        if (uses !== undefined && !uses.startsWith('$/')) expect(uses).toMatch(/@[0-9a-f]{40}$/);
  });
});
