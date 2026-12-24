// What the first run of the iOS lane needs from the repository (B06): a build the app accepts. It needs no
// Mac to check: the workflow's own check of the ios_lane values is run here, with fictitious ones. lib/env.ts is
// the app's parser; the check repeats its two rules.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';

const workflow = (
  parse(readFileSync(join(repoRoot, 'codemagic.yaml'), 'utf8')) as {
    workflows: { 'ios-sim-lane': { scripts: { name: string; script: string }[] } };
  }
).workflows['ios-sim-lane'];
const check =
  workflow.scripts.find((step) => step.name === 'Check the values of the ios_lane group')?.script ??
  'exit 99';

const URL_NAME = 'EXPO_PUBLIC_SUPABASE_URL';
const KEY_NAME = 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY';
const GOOD = {
  [URL_NAME]: 'https://api.example.test',
  [KEY_NAME]: 'sb_publishable_0000000000000000',
};

const run = (values: Record<string, string>) =>
  spawnSync('bash', ['-c', check], {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], ...values },
  });

// Codemagic runs the step on a Mac; on the student's Windows PC `bash` may be another system's.
describe.skipIf(process.platform === 'win32')('the iOS lane first run (B06)', () => {
  it('goes on with the two values the app starts with', () => {
    expect(run(GOOD).status).toBe(0);
  });

  it.each([URL_NAME, KEY_NAME])('stops without %s and names it and the group', (name) => {
    for (const values of [
      { ...GOOD, [name]: '' },
      Object.fromEntries(Object.entries(GOOD).filter(([key]) => key !== name)),
    ]) {
      const got = run(values);
      expect(got.status).not.toBe(0);
      expect(got.stderr).toContain(name);
      expect(got.stderr).toContain('ios_lane');
    }
  });

  it.each([
    [URL_NAME, 'http://api.example.test'],
    [KEY_NAME, 'sb_secret_0000000000000000'],
    [KEY_NAME, 'sb_publishable_'],
  ])('stops on a wrong %s without printing it', (name, value) => {
    const got = run({ ...GOOD, [name]: value });
    expect(got.status).not.toBe(0);
    expect(got.stderr).toContain(name);
    expect(`${got.stdout}${got.stderr}`).not.toContain(
      value === 'sb_publishable_' ? '0000' : value,
    );
  });
});
