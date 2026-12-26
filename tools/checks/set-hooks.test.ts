// The root `prepare` script (design 09 §2.7): `pnpm install` turns the hooks on. A copy of the project with no
// repository (no `.git`) has no hooks to set and must still install; anywhere else a failure stays a failure.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { repoRoot } from './lib/repo.ts';
import { setHooks } from './set-hooks.ts';

const made: string[] = [];
function folder(): string {
  const path = mkdtempSync(join(tmpdir(), 'set-hooks-'));
  made.push(path);
  return path;
}
afterEach(() => {
  for (const path of made.splice(0)) rmSync(path, { recursive: true, force: true });
});

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
const hooks = (cwd: string): string => git(cwd, 'config', '--local', '--get', 'core.hooksPath');

/** Runs the script as `pnpm install` does, from a copy of it in the given project. */
function prepare(root: string, env: NodeJS.ProcessEnv = process.env) {
  mkdirSync(join(root, 'tools/checks'), { recursive: true });
  copyFileSync(join(import.meta.dirname, 'set-hooks.ts'), join(root, 'tools/checks/set-hooks.ts'));
  writeFileSync(join(root, 'package.json'), '{"type":"module"}');
  return spawnSync(process.execPath, ['tools/checks/set-hooks.ts'], {
    cwd: root,
    env,
    encoding: 'utf8',
  });
}

describe('set-hooks', () => {
  it('is what the root package runs on install', () => {
    const root = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as {
      scripts: { prepare: string };
    };
    expect(root.scripts.prepare).toBe('node tools/checks/set-hooks.ts');
  });

  it('sets the hooks in a clone', () => {
    const root = folder();
    git(root, 'init', '-q');
    setHooks(root);
    expect(hooks(root)).toBe('.githooks');
  });

  it('sets them in a linked worktree, where .git is a file', () => {
    const main = folder();
    git(main, 'init', '-q');
    git(
      main,
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.test',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      't',
    );
    const linked = join(folder(), 'linked');
    git(main, 'worktree', 'add', '-q', linked);
    setHooks(linked);
    expect(hooks(linked)).toBe('.githooks');
  });

  it('does nothing in a copy without a repository', () => {
    const root = folder();
    const run = prepare(root);
    expect(run.status).toBe(0);
    expect(run.stderr).toBe('');
  });

  it('leaves a repository that only surrounds the copy alone', () => {
    const outer = folder();
    git(outer, 'init', '-q');
    const root = join(outer, 'copy');
    expect(prepare(root).status).toBe(0);
    expect(() => hooks(outer)).toThrow();
  });

  it('fails when there is a .git that git cannot use', () => {
    const root = folder();
    writeFileSync(join(root, '.git'), 'not a repository\n');
    expect(prepare(root).status).not.toBe(0);
  });

  it('fails when .git is a link that leads nowhere', () => {
    const root = folder();
    symlinkSync(join(root, 'gone'), join(root, '.git'));
    expect(prepare(root).status).not.toBe(0);
  });

  it('fails when there is a repository and no git to run', () => {
    const root = folder();
    git(root, 'init', '-q');
    const run = prepare(root, { PATH: folder() });
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain('git');
  });
});
