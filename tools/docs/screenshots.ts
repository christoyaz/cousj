// The user guide's pictures (docs/ug/img, design 09 §9.3): copies the ones listed here out of the screenshots of an
// android-e2e run of the `look` suite. Download both of the run's `android-e2e-…` artifacts (parts 1 and 2), unzip them
// side by side under one empty folder, then
//   node tools/docs/screenshots.ts <that folder>
// It writes nothing unless every picture is there. The flows run on the demo seed (fictitious personas only).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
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
    home: 'M11-home',
    profile: 'M15-profile',
  }),
  ...chapter('02', {
    results: 'M23-results-half',
    trip: 'M26-prospect-full',
    'request-a-seat': 'M27-request-a-seat',
    'request-sent': 'M26-request-sent',
    'my-trips': 'M12-trips-passenger',
  }),
  ...chapter('03', {
    publish: 'M16-publish',
    review: 'M20-review',
    requests: 'M13-to-answer',
    request: 'M29-request',
    'my-trip': 'M26-driver',
  }),
  ...chapter('04', {
    chats: 'M14-chats',
    chat: 'M42-chat',
  }),
  ...chapter('05', {
    'privacy-centre': 'M58-privacy-centre',
    consents: 'M59-consents',
  }),
];

const PNG_SIGNATURE = Buffer.from('\x89PNG\r\n\x1a\n', 'latin1');

function pngs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pngs(path);
    // A link is not followed: the folder comes from a download, and the copy lands in a public repository.
    return entry.isFile() && entry.name.endsWith('.png') ? [path] : [];
  });
}

/** Copies every picture of `pictures` from under `from` into `to`, and returns the file names written. */
export function collectScreenshots(from: string, to: string, pictures: Picture[]): string[] {
  const found = pngs(from);
  const missing: string[] = [];
  const copies = pictures.flatMap(({ shot, file }) => {
    const [source, ...others] = found.filter((path) => basename(path) === `${shot}.png`);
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
    return [{ name: `${file}.png`, bytes }];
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
    const written = collectScreenshots(resolve(from), join(repoRoot, 'docs/ug/img'), PICTURES);
    console.log(`docs/ug/img: ${String(written.length)} pictures written`);
  }
}
