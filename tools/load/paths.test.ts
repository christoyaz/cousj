// B101 part 2: where the load tools may keep tokens and sessions: never inside the repository (it is public), and
// always readable by their owner alone.
import { mkdirSync, mkdtempSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import { assertOutsideRepository, isInsideRepository, writePrivate } from './paths.ts';

const scratch = (): string => mkdtempSync(join(tmpdir(), 'cousj-paths-'));

describe('isInsideRepository', () => {
  it('knows a file of the repository, a new file in it, and the root itself', () => {
    expect(isInsideRepository(`${repoRoot}package.json`)).toBe(true);
    expect(isInsideRepository(`${repoRoot}new-tokens.json`)).toBe(true);
    expect(isInsideRepository(`${repoRoot}tools/load/x/y.json`)).toBe(true);
    expect(isInsideRepository(repoRoot)).toBe(true);
  });

  it('knows a file whose name only starts with two dots is still inside', () => {
    expect(isInsideRepository(`${repoRoot}..tokens.json`)).toBe(true);
    expect(isInsideRepository(`${repoRoot}tools/..x`)).toBe(true);
  });

  it('knows a path that climbs out of the repository is outside, and one that climbs back in is inside', () => {
    expect(isInsideRepository(`${repoRoot}../elsewhere.json`)).toBe(false);
    expect(
      isInsideRepository(
        `${repoRoot}tools/../../${repoRoot.split('/').filter(Boolean).pop() ?? ''}/a.json`,
      ),
    ).toBe(true);
    expect(isInsideRepository(join(scratch(), 'tokens.json'))).toBe(false);
  });

  it('follows a symlink, so a link outside to a file inside is inside', () => {
    const dir = scratch();
    symlinkSync(`${repoRoot}package.json`, join(dir, 'link.json'));
    expect(isInsideRepository(join(dir, 'link.json'))).toBe(true);
    const sub = join(dir, 'sub');
    mkdirSync(sub);
    symlinkSync(repoRoot, join(sub, 'repo'));
    expect(isInsideRepository(join(sub, 'repo', 'new.json'))).toBe(true);
  });
});

describe('assertOutsideRepository', () => {
  it('returns the absolute path of a file outside, and refuses one inside with the thing named', () => {
    const outside = join(scratch(), 't.json');
    expect(assertOutsideRepository(outside, 'the token file')).toBe(outside);
    expect(() => assertOutsideRepository(`${repoRoot}t.json`, 'the token file')).toThrow(
      /the token file must be outside the repository/,
    );
    expect(() => assertOutsideRepository(`${repoRoot}..t.json`, 'the sessions file')).toThrow(
      /the sessions file must be outside/,
    );
  });
});

describe('writePrivate', () => {
  it('makes a new file readable by its owner alone', () => {
    const path = join(scratch(), 'a.json');
    writePrivate(path, '[]');
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it('narrows a file that already exists and was wider', () => {
    const path = join(scratch(), 'b.json');
    writeFileSync(path, 'old', { mode: 0o644 });
    writePrivate(path, 'new');
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });
});
