// The user guide's pictures (docs/ug/img, design 09 §9.3): takes the ones listed here out of the screenshots of an
// android-e2e run of the `look` suite, cuts the phone's status bar and the DEVELOPMENT strip, and halves them.
// Download both of the run's `android-e2e-…` artifacts (parts 1 and 2), unzip them side by side under one empty
// folder, then
//   node tools/docs/screenshots.ts <that folder>
// It writes nothing unless every picture is there. The flows run on the demo seed (fictitious personas only).
// Screens that show a map are not listed: the CI phone has no map data, so those come from a real phone.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { repoRoot } from '../checks/lib/repo.ts';

export interface Picture {
  /** The chapter of docs/ug that shows it. */
  chapter: string;
  /** The `takeScreenshot` name of a flow in e2e/maestro. */
  shot: string;
  /** Its name in docs/ug/img, without `.png`. */
  file: string;
}

const chapter = (number: string, shots: Record<string, string>): Picture[] =>
  Object.entries(shots).map(([name, shot]) => ({
    chapter: number,
    shot,
    file: `${number}-${name}`,
  }));

// All from the flows of the `look` suite, so one run of it (both parts) holds the whole set.
export const PICTURES: Picture[] = [
  ...chapter('01', {
    welcome: 'M02-welcome',
    'before-you-drive': 'M08-before-you-drive',
    profile: 'M15-profile',
    'edit-profile': 'M44-edit-profile',
    charter: 'M66-charter',
  }),
  ...chapter('02', {
    campus: 'M22-choose-campus',
    'trip-step': 'M22-trip-step',
    'my-trips': 'M12-trips-passenger',
  }),
  ...chapter('03', {
    publish: 'M16-publish',
    seats: 'M19-seats',
    published: 'M21-published',
    requests: 'M13-to-answer',
    'my-trips': 'M12-trips-driver',
  }),
  ...chapter('04', {
    chats: 'M14-chats',
    chat: 'M42-chat',
    notifications: 'M43-inbox',
  }),
  ...chapter('05', {
    'privacy-centre': 'M58-privacy-centre',
    consents: 'M59-consents',
    settings: 'M64-settings',
  }),
];

// The test phone of the run: its screen, the height of its status bar and DEVELOPMENT strip, the strip's colour.
const SCREEN = { width: 1080, height: 2400 };
const TOP = 191;
const STRIP = [48, 48, 54];

// Both run once per byte of a picture, so neither builds an array.
const paeth = (a: number, b: number, c: number): number => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** The byte a PNG filter adds to, from the bytes left (a), above (b) and above left (c). */
const guess = (filter: number, a: number, b: number, c: number): number => {
  switch (filter) {
    case 1:
      return a;
    case 2:
      return b;
    case 3:
      return (a + b) >> 1;
    case 4:
      return paeth(a, b, c);
    default:
      return 0;
  }
};

/** The RGB bytes of an 8-bit, non-interlaced RGB PNG of the test phone's screen. */
function screenPixels(bytes: Buffer, shot: string): Buffer {
  const parts: Buffer[] = [];
  let header: Buffer | undefined;
  for (let at = PNG_SIGNATURE.length; at + 8 <= bytes.length;) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString('latin1', at + 4, at + 8);
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') header = data;
    if (type === 'IDAT') parts.push(data);
    at += length + 12;
  }
  if (
    header?.readUInt32BE(0) !== SCREEN.width ||
    header.readUInt32BE(4) !== SCREEN.height ||
    !header.subarray(8).equals(Buffer.from([8, 2, 0, 0, 0]))
  ) {
    throw new Error(`docs screenshots: ${shot} is not a 1080 x 2400 RGB picture`);
  }
  const data = inflateSync(Buffer.concat(parts));
  const line = SCREEN.width * 3;
  const damaged = new Error(`docs screenshots: ${shot} is damaged: its pixel data is not whole`);
  if (data.length !== (line + 1) * SCREEN.height) throw damaged;
  const raw = Buffer.alloc(line * SCREEN.height);
  for (let y = 0; y < SCREEN.height; y += 1) {
    const filter = data[y * (line + 1)] ?? 0;
    if (filter > 4) throw damaged;
    for (let i = 0; i < line; i += 1) {
      const a = i >= 3 ? (raw[y * line + i - 3] ?? 0) : 0;
      const b = y > 0 ? (raw[(y - 1) * line + i] ?? 0) : 0;
      const c = y > 0 && i >= 3 ? (raw[(y - 1) * line + i - 3] ?? 0) : 0;
      raw[y * line + i] = (data[y * (line + 1) + 1 + i] ?? 0) + guess(filter, a, b, c);
    }
  }
  return raw;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** The screen below the strip at half size, as a PNG that carries the pixels and nothing else. */
export function phonePicture(bytes: Buffer, shot: string): Buffer {
  const raw = screenPixels(bytes, shot);
  const line = SCREEN.width * 3;
  const pixel = (x: number, y: number) => [...raw.subarray(y * line + x * 3, y * line + x * 3 + 3)];
  const strip = (colour: number[]) => colour.every((value, i) => value === STRIP[i]);
  if (!strip(pixel(0, TOP - 1)) || strip(pixel(0, TOP))) {
    throw new Error(
      `docs screenshots: ${shot} has no DEVELOPMENT strip ending at row ${String(TOP)}`,
    );
  }
  const width = SCREEN.width / 2;
  const height = Math.floor((SCREEN.height - TOP) / 2);
  const row = width * 3;
  const small = Buffer.alloc(row * height);
  for (let y = 0; y < height; y += 1) {
    for (let i = 0; i < row; i += 1) {
      const from = (TOP + 2 * y) * line + Math.floor(i / 3) * 6 + (i % 3);
      const top = (raw[from] ?? 0) + (raw[from + 3] ?? 0);
      const bottom = (raw[from + line] ?? 0) + (raw[from + line + 3] ?? 0);
      small[y * row + i] = (top + bottom + 2) >> 2;
    }
  }
  // Each row takes the filter whose output has the smallest sum, which keeps the file small.
  const filtered = Buffer.alloc((row + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const tries = [0, 1, 2, 3, 4].map((filter) => {
      const out = Buffer.alloc(row);
      let cost = 0;
      for (let i = 0; i < row; i += 1) {
        const a = i >= 3 ? (small[y * row + i - 3] ?? 0) : 0;
        const b = y > 0 ? (small[(y - 1) * row + i] ?? 0) : 0;
        const c = y > 0 && i >= 3 ? (small[(y - 1) * row + i - 3] ?? 0) : 0;
        const value = ((small[y * row + i] ?? 0) - guess(filter, a, b, c)) & 255;
        out[i] = value;
        cost += value < 128 ? value : 256 - value;
      }
      return { filter, out, cost };
    });
    const best = tries.reduce((least, next) => (next.cost < least.cost ? next : least));
    filtered[y * (row + 1)] = best.filter;
    best.out.copy(filtered, y * (row + 1) + 1);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(filtered, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const PNG_SIGNATURE = Buffer.from('\x89PNG\r\n\x1a\n', 'latin1');

function pngs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pngs(path);
    // A link is not followed: the folder comes from a download, and the copy lands in a public repository.
    return entry.isFile() && entry.name.endsWith('.png') ? [path] : [];
  });
}

// A run keeps one folder per attempt of a flow (`look-search-1`, `look-search-2`): of the attempts that hold a
// picture, the last one is taken.
const ATTEMPT = /^(.*)-(\d+)$/;

function lastAttempts(paths: string[]): string[] {
  const attempt = (path: string) => {
    const [, flow, number] = ATTEMPT.exec(dirname(path)) ?? [];
    return { flow: flow ?? dirname(path), number: Number(number ?? 0) };
  };
  const all = paths.map(attempt);
  return paths.filter((path) => {
    const { flow, number } = attempt(path);
    return all.every((other) => other.flow !== flow || other.number <= number);
  });
}

/** Writes every picture of `pictures` from under `from` into `to`, and returns the file names written. */
export function collectScreenshots(
  from: string,
  to: string,
  pictures: Picture[],
  prepare: (bytes: Buffer, shot: string) => Buffer = (bytes) => bytes,
): string[] {
  const found = pngs(from);
  const missing: string[] = [];
  const copies = pictures.flatMap(({ shot, file }) => {
    const [source, ...others] = lastAttempts(
      found.filter((path) => basename(path) === `${shot}.png`),
    );
    if (source === undefined) {
      missing.push(shot);
      return [];
    }
    const bytes = readFileSync(source);
    if (others.some((other) => !bytes.equals(readFileSync(other)))) {
      throw new Error(`docs screenshots: more than one picture named ${shot} under ${from}`);
    }
    if (!bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
      throw new Error(`docs screenshots: ${shot} is not a PNG picture`);
    }
    return [{ name: `${file}.png`, bytes: prepare(bytes, shot) }];
  });
  if (missing.length > 0) {
    throw new Error(`docs screenshots: no picture named ${missing.join(', ')} under ${from}`);
  }
  mkdirSync(to, { recursive: true });
  return copies.map(({ name, bytes }) => {
    writeFileSync(join(to, name), bytes);
    return name;
  });
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  const [from] = process.argv.slice(2);
  if (from === undefined) {
    console.error('usage: node tools/docs/screenshots.ts <folder of the unzipped run artifact>');
    process.exitCode = 1;
  } else {
    const written = collectScreenshots(
      resolve(from),
      join(repoRoot, 'docs/ug/img'),
      PICTURES,
      phonePicture,
    );
    console.log(`docs/ug/img: ${String(written.length)} pictures written`);
  }
}
