// B101 part 2: where the load tools keep the tokens of the fictitious members and the planted sessions' ids. They
// stay outside the repository (it is public; the check follows symlinks and does not take a file named `..x` for a
// parent) and are written readable by their owner alone, even when the file existed with wider rights.
import { chmodSync, existsSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { repoRoot } from '../checks/lib/repo.ts';

/** The path with every symlink of its existing part resolved, so a link cannot hide a place inside the repository. */
function real(path: string): string {
  const absolute = resolve(path);
  if (existsSync(absolute)) return realpathSync(absolute);
  const parent = dirname(absolute);
  return parent === absolute ? absolute : join(real(parent), basename(absolute));
}

export function isInsideRepository(path: string): boolean {
  const rel = relative(real(repoRoot), real(path));
  return (
    rel === '' ||
    (rel !== '..' && !rel.startsWith('../') && !rel.startsWith('..\\') && !isAbsolute(rel))
  );
}

export function assertOutsideRepository(path: string, what: string): string {
  if (isInsideRepository(path)) throw new Error(`${what} must be outside the repository`);
  return resolve(path);
}

export function writePrivate(path: string, text: string): void {
  writeFileSync(path, text, { mode: 0o600 });
  chmodSync(path, 0o600);
}
