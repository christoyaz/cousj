// Migration versions are unique and only grow (design 02 §13.1; 09 §6.2). `supabase db push` applies a migration
// once, by its version: two files with one version, or a new file whose version is below one already merged, are
// skipped or refused on staging. This check refuses, in the migration files at the head:
//   1. a `.sql` name that is not `<YYYYMMDDHHMMSS>_<step>_<slug>.sql`;
//   2. one version used by more than one file;
//   3. a file that is not on the base (an addition) whose version is not after the newest version on the base.
// The base is the tip of the base branch, not the merge base: a branch that is behind main and picked a version
// main has since used (or passed) fails here, and the fix is to merge main and renumber. Other files of the folder
// (its README) never reach a database and are not checked.
// It also refuses a migration that re-creates a function without naming the newest text of it
// (`-- replaces:`, migrations-replaces.ts), reading the base's files and the head's together, so a branch behind
// main that copied an older text is refused before it merges main.
// Limit: the check relies on the ruleset's strict (up to date) policy on main. With it off, two open PRs could each
// pass and then land in the wrong order, and a run on main itself (base = head) cannot see that.
// Usage: node tools/checks/migrations-order.ts [base] [head]
//   (default base: refs/remotes/origin/main; with no head, the working tree, so a file not yet committed counts).
//   CI passes the base branch as fetched, by its full refname: git reads a short "origin/main" as a tag or a local
//   branch of that name first. On a merge group (the merge queue), CI passes merge_group.base_sha, the group's parent
//   (main with every PR ahead of it in the queue), so a version a queued PR ahead already took fails here.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './lib/repo.ts';
import { DEFAULT_BASE, MIGRATIONS } from './migrations-immutable.ts';
import { replacesViolations } from './migrations-replaces.ts';

export { DEFAULT_BASE };

export interface Result {
  /** The commit of the base that was compared with. */
  base: string;
  /** The migration files at the head. */
  files: number;
  /** One line for each problem, in text order. */
  violations: string[];
}

const NAME = /^(\d{14})_[a-z0-9]+_[a-z0-9_]+\.sql$/;

const git = (root: string, args: string[]): string =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

const isMigration = (path: string): boolean =>
  path.startsWith(`${MIGRATIONS}/`) && path.toLowerCase().endsWith('.sql');

/** The migration paths in a commit's tree. */
function treeFiles(root: string, revision: string): string[] {
  return git(root, [
    'ls-tree',
    '-r',
    '-z',
    '--name-only',
    '--end-of-options',
    revision,
    '--',
    MIGRATIONS,
  ])
    .split('\0')
    .filter(isMigration);
}

/** The migration paths on the disk (the working tree). */
function diskFiles(root: string): string[] {
  return readdirSync(join(root, MIGRATIONS))
    .map((name) => `${MIGRATIONS}/${name}`)
    .filter(isMigration);
}

/** The text of each migration at a commit, read by one git call (there are hundreds of files). */
function textsAt(root: string, revision: string, paths: string[]): [string, string][] {
  const output = execFileSync('git', ['cat-file', '--batch'], {
    cwd: root,
    input: paths.map((path) => `${revision}:${path}\n`).join(''),
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let at = 0;
  return paths.map((path) => {
    const end = output.indexOf('\n', at);
    const size = Number(/^[0-9a-f]+ blob (\d+)$/.exec(output.toString('utf8', at, end))?.[1]);
    if (!Number.isInteger(size))
      throw new Error(`migrations-order: cannot read ${path} at ${revision}`);
    at = end + 1 + size + 1;
    return [path, output.toString('utf8', end + 1, end + 1 + size)];
  });
}

const versionOf = (path: string): string | undefined =>
  NAME.exec(path.slice(MIGRATIONS.length + 1))?.[1];

/**
 * The problems with the migration versions at `head` (or the working tree, when `head` is omitted) against the
 * tip of `base`.
 */
export function checkOrder(root: string, base: string, head?: string): Result {
  let baseCommit: string;
  let onBase: string[];
  try {
    baseCommit = git(root, [
      'rev-parse',
      '--verify',
      '--end-of-options',
      `${base}^{commit}`,
    ]).trim();
    onBase = treeFiles(root, baseCommit);
  } catch {
    throw new Error(
      `migrations-order: cannot read the base ${base} (fetch the base branch, or pass it: [base] [head])`,
    );
  }
  const files = head === undefined ? diskFiles(root) : treeFiles(root, head);
  const violations: string[] = [];

  // 1. The name.
  for (const path of files) {
    if (versionOf(path) === undefined) {
      violations.push(`${path}: the name is not <YYYYMMDDHHMMSS>_<step>_<slug>.sql`);
    }
  }

  // 2. One version, one file.
  const byVersion = new Map<string, string[]>();
  for (const path of files) {
    const version = versionOf(path);
    if (version !== undefined) byVersion.set(version, [...(byVersion.get(version) ?? []), path]);
  }
  for (const [version, paths] of byVersion) {
    if (paths.length > 1) {
      violations.push(
        `version ${version} is used by ${String(paths.length)} files: ${[...paths].sort().join(', ')}`,
      );
    }
  }

  // 3. An addition goes after the newest version on the base.
  const newest = onBase
    .map(versionOf)
    .filter((version): version is string => version !== undefined)
    .sort()
    .at(-1);
  if (newest !== undefined) {
    const known = new Set(onBase);
    for (const path of files) {
      const version = versionOf(path);
      if (version !== undefined && !known.has(path) && version <= newest) {
        violations.push(
          `${path}: version ${version} is not after ${newest}, the newest on the base (rename it to a later version)`,
        );
      }
    }
  }

  // 4. A re-created function names the newest text of it. A file in both is read as the head has it.
  const texts = new Map(textsAt(root, baseCommit, onBase));
  const atHead: [string, string][] =
    head === undefined
      ? files.map((path) => [path, readFileSync(join(root, path), 'utf8')])
      : textsAt(root, head, files);
  for (const [path, text] of atHead) texts.set(path, text);
  violations.push(...replacesViolations(texts));

  return { base: baseCommit, files: files.length, violations: violations.sort() };
}

export function report(result: Result): string {
  const since = result.base.slice(0, 12);
  if (result.violations.length === 0) {
    return `migrations-order: ok, ${String(result.files)} migration files have unique, growing versions after the base ${since}`;
  }
  return [
    'migrations-order: refused. Migration versions are unique and only grow (design 02 §13.1, 09 §6.2):',
    '`supabase db push` applies a migration once, by its version, so a duplicate or an older new file is skipped',
    `or refused on staging. Merge the base branch, then give the new file a version after its newest (base ${since}).`,
    'A migration that re-creates a function names the newest text of it ("-- replaces:", supabase/migrations/README.md):',
    ...result.violations.map((line) => `  - ${line}`),
  ].join('\n');
}

/* v8 ignore next -- @preserve */
function main(): void {
  const [base, head] = process.argv.slice(2);
  try {
    const result = checkOrder(repoRoot, base ?? DEFAULT_BASE, head);
    if (result.violations.length > 0) {
      console.error(report(result));
      process.exit(1);
    }
    console.log(report(result));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
