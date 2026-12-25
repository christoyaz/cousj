// What the first run of the iOS lane needs from the repository (B06): a build the app accepts. It needs no
// Mac to check: the workflow's own check of the ios_lane values is run here, with fictitious ones. lib/env.ts is
// the app's parser; the check repeats its two rules.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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
const IDP_NAME = 'EXPO_PUBLIC_IDP_END_SESSION_URL';
const GOOD = {
  [URL_NAME]: 'https://api.example.test',
  [KEY_NAME]: 'sb_publishable_0000000000000000',
};

// Codemagic runs the step on a Mac. On the student's Windows PC the first `bash` on PATH may be WSL's,
// which gets none of these variables, so Git's is used when it is there.
const gitBash = join(process.env['ProgramFiles'] ?? 'C:\\Program Files', 'Git', 'bin', 'bash.exe');
const bash = process.platform === 'win32' && existsSync(gitBash) ? gitBash : 'bash';
const delimiter = process.platform === 'win32' ? ';' : ':';

const run = (values: Record<string, string>) =>
  spawnSync(bash, ['-c', check], {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], ...values },
  });

const probe =
  workflow.scripts.find((step) => step.name === 'Check that staging answers with these values')
    ?.script ?? 'exit 99';

// A stand-in `curl`: it keeps what it was asked and exits with `status`.
const runProbe = (status: number) => {
  const dir = mkdtempSync(join(tmpdir(), 'ios-lane-'));
  const asked = join(dir, 'asked');
  writeFileSync(
    join(dir, 'curl'),
    `#!/bin/sh\nprintf '%s\\n' "$@" > "${asked}"\nexit ${String(status)}\n`,
    { mode: 0o755 },
  );
  const got = spawnSync(bash, ['-c', probe], {
    encoding: 'utf8',
    env: { PATH: `${dir}${delimiter}${process.env['PATH'] ?? ''}`, ...GOOD },
  });
  const seen = existsSync(asked) ? readFileSync(asked, 'utf8').split('\n') : [];
  rmSync(dir, { recursive: true });
  return { ...got, asked: seen };
};

describe('the iOS lane first run (B06)', () => {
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

  // What lib/env.ts would refuse at boot, after the whole build.
  it.each([
    [URL_NAME, 'http://api.example.test'],
    [URL_NAME, 'https://'],
    [URL_NAME, 'https:///rest'],
    [URL_NAME, 'https://user:pass@api.example.test'],
    [URL_NAME, 'https://api.example.test\n'],
    [KEY_NAME, 'sb_secret_0000000000000000'],
    [KEY_NAME, 'sb_publishable_'],
    [KEY_NAME, 'sb_publishable_abc\n'],
    [KEY_NAME, 'sb_publishable_ab cd'],
    [IDP_NAME, 'http://idp.example.test/logout'],
    [IDP_NAME, 'https://idp.example.test/logout?x=1'],
    [IDP_NAME, 'https://user@idp.example.test/logout'],
  ])('stops on a wrong %s (%j) without printing it', (name, value) => {
    const got = run({ ...GOOD, [name]: value });
    expect(got.status).not.toBe(0);
    expect(got.stderr).toContain(name);
    expect(`${got.stdout}${got.stderr}`).not.toContain(value);
  });

  it('goes on with the optional sign-out address', () => {
    expect(run({ ...GOOD, [IDP_NAME]: 'https://idp.example.test/realms/x/logout' }).status).toBe(0);
  });

  it('asks staging for its public configuration with the key, and goes on when it answers', () => {
    const got = runProbe(0);
    expect(got.status).toBe(0);
    expect(got.asked).toContain('https://api.example.test/rest/v1/rpc/get_public_config');
    expect(got.asked).toContain('apikey: sb_publishable_0000000000000000');
    expect(got.asked).toContain('--max-time');
  });

  it('stops when staging does not answer, naming the group and printing no value', () => {
    const got = runProbe(22);
    expect(got.status).not.toBe(0);
    // The stand-in was asked, so the failure is its own and not another curl's.
    expect(got.asked).toContain('https://api.example.test/rest/v1/rpc/get_public_config');
    expect(got.stderr).toContain('ios_lane');
    expect(`${got.stdout}${got.stderr}`).not.toContain('example.test');
    expect(`${got.stdout}${got.stderr}`).not.toContain('sb_publishable_0');
  });
});
