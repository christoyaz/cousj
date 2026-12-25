// B101 part 2: where the load tools keep the tokens of the fictitious members and the planted sessions' ids. They
// stay outside the repository (it is public; the check follows symlinks and does not take a file named `..x` for a
// parent) and are written readable by their owner alone, even when the file existed with wider rights.
import {
  chmodSync,
  lstatSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
  type Stats,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { repoRoot } from '../checks/lib/repo.ts';

/**
 * The path with every symlink resolved, so a link cannot hide a place inside the repository. A link that points at
 * nothing yet is followed by name (its target is where a write would land); a loop of links is an error.
 */
function real(path: string, depth = 0): string {
  if (depth > 40) throw new Error('too many symbolic links in the path');
  const absolute = resolve(path);
  const status = ((): Stats | null => {
    try {
      return lstatSync(absolute);
    } catch {
      return null;
    }
  })();
  if (status === null) {
    const parent = dirname(absolute);
    return parent === absolute ? absolute : join(real(parent, depth + 1), basename(absolute));
  }
  if (status.isSymbolicLink()) {
    return real(resolve(real(dirname(absolute), depth + 1), readlinkSync(absolute)), depth + 1);
  }
  return realpathSync(absolute);
}

function within(root: string, place: string): boolean {
  const rel = relative(root, place);
  return (
    rel === '' ||
    (rel !== '..' && !rel.startsWith('../') && !rel.startsWith('..\\') && !isAbsolute(rel))
  );
}

/**
 * True when the path, or the place a write to it lands, is inside the repository. A write moves a file onto the
 * name, so a link that sits inside the repository counts as inside whatever it points at: the rename replaces the
 * link itself.
 */
export function isInsideRepository(path: string): boolean {
  const root = real(repoRoot);
  const absolute = resolve(path);
  const landing = join(real(dirname(absolute)), basename(absolute));
  return within(root, real(path)) || within(root, landing);
}

export function assertOutsideRepository(path: string, what: string): string {
  if (isInsideRepository(path)) throw new Error(`${what} must be outside the repository`);
  return resolve(path);
}

/** Writes a fresh file readable by its owner alone and moves it into place: an old wider file or a link is replaced, never written through. */
export function writePrivate(rawPath: string, text: string): void {
  // Resolved as text first, as the check does: a raw `link/..` would be walked by the kernel through the link.
  const path = resolve(rawPath);
  const temporary = join(dirname(path), `.${basename(path)}.${String(process.pid)}.tmp`);
  writeFileSync(temporary, text, { mode: 0o600, flag: 'wx' });
  try {
    chmodSync(temporary, 0o600);
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}
