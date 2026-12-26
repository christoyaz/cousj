// B101 part 2: where the load tools may keep tokens and sessions: never inside the repository (it is public), and
// always readable by their owner alone.
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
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

describe('a link that points at nothing yet (review M1)', () => {
  it('counts as inside when its target would be inside the repository, and a chain of links too', () => {
    const dir = scratch();
    symlinkSync(`${repoRoot}leaked-tokens.json`, join(dir, 'dangling.json'));
    expect(isInsideRepository(join(dir, 'dangling.json'))).toBe(true);
    symlinkSync(join(dir, 'dangling.json'), join(dir, 'chain.json'));
    expect(isInsideRepository(join(dir, 'chain.json'))).toBe(true);
    expect(() => assertOutsideRepository(join(dir, 'dangling.json'), 'the token file')).toThrow(
      /outside the repository/,
    );
  });

  it('counts as outside when its target would be outside, and a loop of links is refused', () => {
    const dir = scratch();
    symlinkSync(join(dir, 'later.json'), join(dir, 'ok.json'));
    expect(isInsideRepository(join(dir, 'ok.json'))).toBe(false);
    symlinkSync(join(dir, 'b'), join(dir, 'a'));
    symlinkSync(join(dir, 'a'), join(dir, 'b'));
    expect(() => isInsideRepository(join(dir, 'a'))).toThrow(/too many/);
  });
});

describe('writePrivate keeps the tokens from other readers (review L4)', () => {
  it('replaces an existing wider file by a fresh 0600 one, leaves no temporary file, and never writes through a link', () => {
    const dir = scratch();
    const file = join(dir, 'tokens.json');
    writeFileSync(file, 'old', { mode: 0o644 });
    chmodSync(file, 0o644);
    writePrivate(file, 'new');
    expect(readFileSync(file, 'utf8')).toBe('new');
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readdirSync(dir)).toEqual(['tokens.json']);
    const target = join(dir, 'target.json');
    writeFileSync(target, 'keep');
    symlinkSync(target, join(dir, 'link.json'));
    writePrivate(join(dir, 'link.json'), 'tokens');
    expect(readFileSync(target, 'utf8')).toBe('keep');
  });
});

describe('links that lead into the repository by a second route (round 2)', () => {
  it('counts a link that sits in the repository as inside, whatever it points at: the write would replace the link', () => {
    const link = `${repoRoot}tools/load/.link-test-${String(process.pid)}.json`;
    const target = join(scratch(), 'elsewhere.json');
    try {
      symlinkSync(target, link);
      expect(isInsideRepository(link)).toBe(true);
      expect(() => assertOutsideRepository(link, 'the token file')).toThrow(
        /outside the repository/,
      );
      writeFileSync(target, 'x');
      expect(isInsideRepository(link)).toBe(true);
    } finally {
      rmSync(link, { force: true });
    }
  });

  it('resolves a relative link against the real directory it sits in, not against the name it was reached by', () => {
    const base = scratch();
    mkdirSync(join(base, 'work', 'x'), { recursive: true });
    symlinkSync(repoRoot.replace(/\/$/, ''), join(base, 'work', 'repo'));
    symlinkSync('../repo', join(base, 'work', 'x', 'cur'));
    symlinkSync('work/x', join(base, 'lnk'));
    expect(isInsideRepository(join(base, 'lnk', 'cur', 'leak-t.json'))).toBe(true);
  });

  it('removes its temporary file when the move fails', () => {
    const dir = scratch();
    mkdirSync(join(dir, 'isdir'));
    expect(() => {
      writePrivate(join(dir, 'isdir'), 'tokens');
    }).toThrow();
    expect(readdirSync(dir)).toEqual(['isdir']);
  });
});

describe('writePrivate through a link and `..`', () => {
  it('writes where the checked path says, not where the kernel would walk through a link first', () => {
    const base = scratch();
    mkdirSync(join(base, 'a'));
    mkdirSync(join(base, 'b', 'sub'), { recursive: true });
    symlinkSync(join(base, 'b', 'sub'), join(base, 'a', 'link'));
    try {
      // A template string: `join` would fold the `..` away before the call.
      writePrivate(`${base}/a/link/../leak.json`, '{}');
      expect(readdirSync(join(base, 'a'))).toContain('leak.json');
      expect(readdirSync(join(base, 'b'))).not.toContain('leak.json');
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});
