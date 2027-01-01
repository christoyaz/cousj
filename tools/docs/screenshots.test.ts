// B52: the user guide's pictures (design 09 §9.3) are copied from a run's Maestro screenshots, by name.
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import { collectScreenshots, PICTURES } from './screenshots.ts';

let root: string;
let from: string;
let to: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'cousj-shots-'));
  from = join(root, 'out');
  to = join(root, 'img');
  mkdirSync(join(from, 'flows', 'a'), { recursive: true });
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const SIGNATURE = '\x89PNG\r\n\x1a\n';
const png = (text: string) => Buffer.from(SIGNATURE + text, 'latin1');
const put = (dir: string, name: string, text = name) => {
  writeFileSync(join(from, dir, `${name}.png`), png(text));
};
const picture = { chapter: '01', shot: 'auth-01-welcome', file: '01-welcome' };

describe('collectScreenshots', () => {
  it('copies each named picture, however deep the run put it', () => {
    put('flows/a', 'auth-01-welcome');
    put('flows', 'not-in-the-list');
    expect(collectScreenshots(from, to, [picture])).toEqual(['01-welcome.png']);
    expect(readdirSync(to)).toEqual(['01-welcome.png']);
    expect(readFileSync(join(to, '01-welcome.png'))).toEqual(png('auth-01-welcome'));
  });

  it('names every missing picture and copies nothing', () => {
    put('flows', 'auth-01-welcome');
    const two = [picture, { chapter: '02', shot: 'M27', file: '02-a' }];
    const more = [...two, { chapter: '03', shot: 'M29', file: '03-b' }];
    expect(() => collectScreenshots(from, to, more)).toThrow(/M27, M29/);
    expect(() => readdirSync(to)).toThrow();
  });

  it('refuses a name the run holds twice with different contents', () => {
    put('flows', 'auth-01-welcome', 'one');
    put('flows/a', 'auth-01-welcome', 'two');
    expect(() => collectScreenshots(from, to, [picture])).toThrow(/more than one/);
  });

  it('never follows a link out of the folder', () => {
    writeFileSync(join(root, 'outside'), png('outside'));
    symlinkSync(join(root, 'outside'), join(from, 'flows', 'auth-01-welcome.png'));
    expect(() => collectScreenshots(from, to, [picture])).toThrow(/auth-01-welcome/);
    expect(() => readdirSync(to)).toThrow();
  });

  it('refuses a file that is not a PNG picture', () => {
    writeFileSync(join(from, 'flows', 'auth-01-welcome.png'), 'TOKEN=something');
    expect(() => collectScreenshots(from, to, [picture])).toThrow(/not a PNG/);
    expect(() => readdirSync(to)).toThrow();
  });
});

describe('the list', () => {
  const flows = (dir: string): string =>
    readdirSync(dir, { withFileTypes: true })
      .map((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return flows(path);
        return entry.name.endsWith('.yaml') ? readFileSync(path, 'utf8') : '';
      })
      .join('\n');

  // One `look` run then holds the whole set (a run takes the flows of one suite tag).
  it('asks only for pictures the flows of the look suite take', () => {
    const look = flows(join(repoRoot, 'e2e/maestro/look'));
    const taken = new Set([...look.matchAll(/takeScreenshot:\s*(\S+)/g)].map((match) => match[1]));
    expect(PICTURES.filter((entry) => !taken.has(entry.shot))).toEqual([]);
  });

  it('names each file once, after its chapter', () => {
    expect(new Set(PICTURES.map((entry) => entry.file)).size).toBe(PICTURES.length);
    expect(PICTURES.filter((entry) => !entry.file.startsWith(`${entry.chapter}-`))).toEqual([]);
  });
});
