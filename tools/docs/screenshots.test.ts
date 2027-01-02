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
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import { collectScreenshots, phonePicture, PICTURES } from './screenshots.ts';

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

// A 1080 x 2400 picture as the test phone takes it: a white status bar, the dark DEVELOPMENT strip up to row 190,
// then the screen. The rows use the five PNG filters in turn.
const STRIP = [48, 48, 54] as const;
const WIDTH = 1080;
const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
// Called once per byte of a 1080 x 2400 picture, so neither builds an array.
const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};
const predict = (type: number, a: number, b: number, c: number) => {
  if (type === 1) return a;
  if (type === 2) return b;
  if (type === 3) return (a + b) >> 1;
  return type === 4 ? paeth(a, b, c) : 0;
};
const phonePng = (
  screen: (x: number, y: number) => number,
  strip: readonly number[] = STRIP,
  height = 2400,
  damage: (rows: Buffer) => Buffer = (rows) => rows,
) => {
  const line = WIDTH * 3;
  const raw = Buffer.alloc(line * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      for (let c = 0; c < 3; c += 1) {
        const value = y < 128 ? 255 : y < 191 ? (strip[c] ?? 0) : screen(x, y);
        raw[y * line + x * 3 + c] = value;
      }
    }
  }
  const filtered = Buffer.alloc((line + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const type = y % 5;
    filtered[y * (line + 1)] = type;
    for (let i = 0; i < line; i += 1) {
      const a = i >= 3 ? (raw[y * line + i - 3] ?? 0) : 0;
      const b = y > 0 ? (raw[(y - 1) * line + i] ?? 0) : 0;
      const c = y > 0 && i >= 3 ? (raw[(y - 1) * line + i - 3] ?? 0) : 0;
      const guess = predict(type, a, b, c);
      filtered[y * (line + 1) + 1 + i] = (raw[y * line + i] ?? 0) - guess;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(WIDTH, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from(SIGNATURE, 'latin1'),
    chunk('IHDR', header),
    chunk('tEXt', Buffer.from('Comment\0from the phone', 'latin1')),
    chunk('IDAT', deflateSync(damage(filtered))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};
/** Reads back what the tool writes: one IDAT, any filter. */
const pixels = (bytes: Buffer) => {
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const length = bytes.readUInt32BE(33);
  const data = inflateSync(bytes.subarray(41, 41 + length));
  const line = width * 3;
  const raw = Buffer.alloc(line * height);
  for (let y = 0; y < height; y += 1) {
    const type = data[y * (line + 1)] ?? 0;
    for (let i = 0; i < line; i += 1) {
      const a = i >= 3 ? (raw[y * line + i - 3] ?? 0) : 0;
      const b = y > 0 ? (raw[(y - 1) * line + i] ?? 0) : 0;
      const c = y > 0 && i >= 3 ? (raw[(y - 1) * line + i - 3] ?? 0) : 0;
      const guess = predict(type, a, b, c);
      raw[y * line + i] = (data[y * (line + 1) + 1 + i] ?? 0) + guess;
    }
  }
  return { width, height, at: (x: number, y: number) => raw[y * line + x * 3] };
};

// Each case builds and decodes a whole phone screen: over 5 s on a loaded runner with coverage on (merge queue,
// Sat 2 Jan 2027), so this block has its own limit.
describe('phonePicture', { timeout: 30_000 }, () => {
  // Blocks of 2 x 2 screen pixels, so halving keeps each value exactly.
  const screen = (x: number, y: number) =>
    (Math.floor(x / 2) + Math.floor((y - 191) / 2) * 7) % 251;

  it('cuts the status bar and the strip, and halves what is left', () => {
    const out = phonePicture(phonePng(screen), 'M02');
    const picture = pixels(out);
    expect([picture.width, picture.height]).toEqual([540, 1104]);
    for (const [x, y] of [
      [0, 0],
      [539, 0],
      [17, 500],
      [539, 1103],
    ] as const) {
      expect(picture.at(x, y)).toBe((x + y * 7) % 251);
    }
    expect(out.includes('from the phone')).toBe(false);
  });

  it('refuses a picture whose strip is not where the crop ends', () => {
    expect(() => phonePicture(phonePng(screen, [255, 255, 255]), 'M02')).toThrow(/M02/);
  });

  it('refuses pixel data that is cut short', () => {
    const half = phonePng(screen, STRIP, 2400, (rows) => rows.subarray(0, rows.length / 2));
    expect(() => phonePicture(half, 'M02')).toThrow(/M02.*damaged/);
  });

  it('refuses a row filter PNG does not have', () => {
    const odd = phonePng(screen, STRIP, 2400, (rows) => {
      rows[(WIDTH * 3 + 1) * 300] = 9;
      return rows;
    });
    expect(() => phonePicture(odd, 'M02')).toThrow(/M02.*damaged/);
  });

  it('refuses another size of screen', () => {
    expect(() => phonePicture(phonePng(screen, STRIP, 2000), 'M02')).toThrow(/1080 x 2400/);
  });
});

describe('a flow the run tried twice', () => {
  const flow = (name: string, text: string) => {
    mkdirSync(join(from, name));
    put(name, 'M11-home', text);
  };
  const home = { chapter: '01', shot: 'M11-home', file: '01-home' };

  it('takes the picture of the last attempt', () => {
    flow('look-search-2', 'second');
    flow('look-search-10', 'tenth');
    flow('look-search-1', 'first');
    collectScreenshots(from, to, [home]);
    expect(readFileSync(join(to, '01-home.png'))).toEqual(png('tenth'));
  });

  it('still refuses the same name from two flows', () => {
    flow('look-search-1', 'one');
    flow('look-driver-1', 'two');
    expect(() => collectScreenshots(from, to, [home])).toThrow(/more than one/);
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
