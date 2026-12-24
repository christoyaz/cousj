// Migration versions are unique and only grow (design 02 §13.1; 09 §6.2). `supabase db push` applies a migration by
// its version: a duplicate version, or a new file older than one already merged, is skipped or refused on staging.
// Every case runs the check on a real temporary repository: a `main` with the merged migrations, then a branch.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkOrder, DEFAULT_BASE, report } from './migrations-order.ts';

const FIRST = 'supabase/migrations/20261018013000_b03a_baseline.sql';
const SECOND = 'supabase/migrations/20261112090000_b09_identity_roles_hooks.sql';
const NEWER = 'supabase/migrations/20261201090000_b14_new_table.sql';
const OLDER = 'supabase/migrations/20261101090000_b13_older_table.sql';

const GIT_CASE_MS = 30_000;

let root = '';
let env: NodeJS.ProcessEnv = {};
let dirs: string[] = [];
const isGitVariable = (name: string): boolean => /^GIT_/i.test(name);
const saved = Object.fromEntries(
  Object.keys(process.env)
    .filter(isGitVariable)
    .map((name) => [name, process.env[name]]),
);

const git = (...args: string[]): string =>
  execFileSync('git', args, { cwd: root, env, encoding: 'utf8' }).trim();

function write(path: string, text = 'select 1;\n'): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

function commit(message: string): string {
  git('add', '--all');
  git('commit', '--quiet', '--allow-empty', '-m', message);
  return git('rev-parse', 'HEAD');
}

/** `main` with two merged migrations and a README, then the branch `step` cut from it. Returns main's commit. */
function mergedMain(): string {
  write(FIRST);
  write(SECOND);
  write('supabase/migrations/README.md', '# Migrations\n');
  const base = commit('feat(db): the merged migrations');
  git('checkout', '--quiet', '-b', 'step');
  return base;
}

function openRepo(): void {
  const dir = mkdtempSync(join(tmpdir(), 'cousj-migorder-'));
  dirs.push(dir);
  const empty = join(dir, '.gitconfig-empty');
  writeFileSync(empty, '');
  for (const name of Object.keys(process.env).filter(isGitVariable)) {
    Reflect.deleteProperty(process.env, name);
  }
  env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: empty,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Maya Test',
    GIT_AUTHOR_EMAIL: 'maya@example.test',
    GIT_COMMITTER_NAME: 'Maya Test',
    GIT_COMMITTER_EMAIL: 'maya@example.test',
  };
  root = join(dir, 'repo');
  mkdirSync(root);
  git('init', '--quiet', '--initial-branch=main');
  git('config', 'core.autocrlf', 'false');
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: empty, GIT_CONFIG_NOSYSTEM: '1' });
}

beforeEach(() => {
  dirs = [];
  openRepo();
});

afterEach(() => {
  for (const name of Object.keys(process.env).filter(isGitVariable)) {
    Reflect.deleteProperty(process.env, name);
  }
  Object.assign(process.env, saved);
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

describe('checkOrder: versions are unique and only grow', { timeout: GIT_CASE_MS }, () => {
  it('accepts a branch with no new migration', () => {
    const base = mergedMain();
    commit('docs: a note');
    const result = checkOrder(root, base, 'HEAD');
    expect(result.violations).toEqual([]);
    expect(result.files).toBe(2);
  });

  it('accepts a new migration newer than every merged one', () => {
    const base = mergedMain();
    write(NEWER);
    commit('feat(db): a new migration');
    expect(checkOrder(root, base, 'HEAD').violations).toEqual([]);
  });

  it('refuses a new migration older than the newest merged one', () => {
    const base = mergedMain();
    write(OLDER);
    commit('feat(db): an out-of-order migration');
    expect(checkOrder(root, base, 'HEAD').violations).toEqual([
      `${OLDER}: version 20261101090000 is not after 20261112090000, the newest on the base (rename it to a later version)`,
    ]);
  });

  it('refuses a new migration with the same version as a merged one', () => {
    const base = mergedMain();
    write('supabase/migrations/20261112090000_b20_other_name.sql');
    commit('feat(db): a duplicate version');
    const { violations } = checkOrder(root, base, 'HEAD');
    expect(violations).toContain(
      'version 20261112090000 is used by 2 files: supabase/migrations/20261112090000_b09_identity_roles_hooks.sql, supabase/migrations/20261112090000_b20_other_name.sql',
    );
  });

  it('refuses two new migrations with the same version', () => {
    const base = mergedMain();
    write('supabase/migrations/20261201090000_b14_a.sql');
    write('supabase/migrations/20261201090000_b14_b.sql');
    commit('feat(db): two with one version');
    const { violations } = checkOrder(root, base, 'HEAD');
    expect(violations).toEqual([
      'version 20261201090000 is used by 2 files: supabase/migrations/20261201090000_b14_a.sql, supabase/migrations/20261201090000_b14_b.sql',
    ]);
  });

  it('refuses a new file whose name is not <14 digits>_<step>_<slug>.sql', () => {
    const base = mergedMain();
    write('supabase/migrations/new-table.sql');
    write('supabase/migrations/2026120109_short.sql');
    commit('feat(db): badly named');
    const { violations } = checkOrder(root, base, 'HEAD');
    expect(violations).toEqual([
      'supabase/migrations/2026120109_short.sql: the name is not <YYYYMMDDHHMMSS>_<step>_<slug>.sql',
      'supabase/migrations/new-table.sql: the name is not <YYYYMMDDHHMMSS>_<step>_<slug>.sql',
    ]);
  });

  it('ignores the README and other non-sql files of the folder', () => {
    const base = mergedMain();
    write('supabase/migrations/NOTES.md', 'x');
    commit('docs: notes');
    expect(checkOrder(root, base, 'HEAD').violations).toEqual([]);
  });

  it('refuses a branch behind main whose new migration sits below main’s newest (merge main, then renumber)', () => {
    const base = mergedMain();
    write(OLDER);
    commit('feat(db): the branch migration');
    git('checkout', '--quiet', 'main');
    write(NEWER);
    const main = commit('feat(db): main moved ahead');
    git('checkout', '--quiet', 'step');
    const { violations } = checkOrder(root, main, 'HEAD');
    expect(violations).toEqual([
      `${OLDER}: version 20261101090000 is not after 20261201090000, the newest on the base (rename it to a later version)`,
    ]);
    expect(base).not.toBe(main);
  });

  it('refuses a branch behind main that picked the version main now uses', () => {
    mergedMain();
    write(NEWER.replace('b14_new_table', 'b14_branch'));
    commit('feat(db): the branch migration');
    git('checkout', '--quiet', 'main');
    write(NEWER);
    const main = commit('feat(db): main took the same version');
    git('checkout', '--quiet', 'step');
    expect(checkOrder(root, main, 'HEAD').violations).toHaveLength(1);
  });

  it('accepts a branch that merged main and added a later version', () => {
    mergedMain();
    git('checkout', '--quiet', 'main');
    write(NEWER);
    const main = commit('feat(db): main moved ahead');
    git('checkout', '--quiet', 'step');
    git('merge', '--quiet', '--no-edit', 'main');
    write('supabase/migrations/20261202090000_b15_later.sql');
    commit('feat(db): after main');
    expect(checkOrder(root, main, 'HEAD').violations).toEqual([]);
  });

  it('with no head, reads the working tree (a file not yet committed counts)', () => {
    const base = mergedMain();
    write(OLDER);
    expect(checkOrder(root, base).violations).toHaveLength(1);
  });

  it('throws a clear message when the base cannot be resolved', () => {
    mergedMain();
    expect(() => checkOrder(root, 'refs/remotes/origin/main', 'HEAD')).toThrow(
      /migrations-order: cannot read the base/,
    );
  });

  it('names the base by its full refname by default', () => {
    expect(DEFAULT_BASE).toBe('refs/remotes/origin/main');
  });
});

describe(
  'checkOrder: a re-created function names the newest text',
  { timeout: GIT_CASE_MS },
  () => {
    const fn =
      'create or replace function private.f() returns int language sql as $$ select 1 $$;\n';
    const BASE_FN = 'supabase/migrations/20270101000000_b02_first.sql';
    const MAIN_FN = 'supabase/migrations/20270102000000_b02_main.sql';
    const MINE = 'supabase/migrations/20270103000000_b02_branch.sql';

    /** A branch copied the first text; main then got a newer one that the branch has not merged. */
    function behindMain(): string {
      write(BASE_FN, fn);
      commit('feat(db): the function');
      git('checkout', '--quiet', '-b', 'step');
      write(MINE, `-- replaces: private.f 20270101000000\n${fn}`);
      commit('feat(db): the branch copy');
      git('checkout', '--quiet', 'main');
      write(MAIN_FN, `-- replaces: private.f 20270101000000\n${fn}`);
      const main = commit('feat(db): main changes the function');
      git('checkout', '--quiet', 'step');
      return main;
    }

    const refusal = `${MINE}: private.f is copied from 20270101000000, but the newest earlier definition is 20270102000000: take its text (the live definition, if that one only patches, comments on, alters or drops it), re-apply your change, and write "-- replaces: private.f 20270102000000"`;

    it('refuses a committed head that is behind the base’s newer text', () => {
      const main = behindMain();
      expect(checkOrder(root, main, 'HEAD').violations).toEqual([refusal]);
    });

    it('refuses the same in the working tree', () => {
      const main = behindMain();
      expect(checkOrder(root, main).violations).toEqual([refusal]);
    });
  },
);

describe('report', () => {
  it('says ok with the counts', () => {
    expect(report({ base: 'abcdef1234567890', files: 3, violations: [] })).toBe(
      'migrations-order: ok, 3 migration files have unique, growing versions after the base abcdef123456',
    );
  });

  it('lists each violation', () => {
    const text = report({ base: 'abcdef1234567890', files: 3, violations: ['a', 'b'] });
    expect(text).toContain('migrations-order: refused');
    expect(text).toContain('  - a');
    expect(text).toContain('  - b');
  });
});
