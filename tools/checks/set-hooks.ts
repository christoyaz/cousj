// The root package's `prepare` (design 09 §2.7): turns the hooks of .githooks on after an install. A copy of the
// project with no `.git` (an export, as a build server may get) has no hooks to set; anywhere else git's failure
// fails the install. Only the project's own `.git` counts (a folder in a clone, a file in a worktree), so a
// repository that merely surrounds such a copy is left alone.
// Usage: node tools/checks/set-hooks.ts
import { execFileSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { join } from 'node:path';

export function setHooks(root: string): void {
  // lstat: a .git that is a broken link is there all the same, and git says so.
  if (lstatSync(join(root, '.git'), { throwIfNoEntry: false }) === undefined) return;
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: root, stdio: 'inherit' });
}

/* v8 ignore next -- @preserve */
if (import.meta.main) setHooks(join(import.meta.dirname, '../..'));
