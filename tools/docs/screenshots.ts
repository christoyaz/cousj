// The user guide's pictures (docs/ug/img, design 09 §9.3): copies the ones listed here out of the screenshots of an
// android-e2e run. Download the run's `android-e2e-…` artifact, unzip it in an empty folder, then
//   node tools/docs/screenshots.ts <that folder>
// It writes nothing unless every picture is there. The flows run on the demo seed (fictitious personas only).
import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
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

export const PICTURES: Picture[] = [
  ...chapter('01', {
    welcome: 'M02-welcome',
    charter: 'auth-04-charter',
    'before-you-drive': 'M08-before-you-drive',
    home: 'M11-home',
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
    'trip-day': 'arr-01-trip-day',
    code: 'day-06-code',
    'wrap-up': 'arr-01-wrap-up',
  }),
  ...chapter('05', {
    'privacy-centre': 'M58-privacy-centre',
    consents: 'M59-consents',
    report: 'safe-01-report',
    'deletion-scheduled': 'priv-03-scheduled',
  }),
  ...chapter('06', {
    'my-cars': 'e1-01-my-cars',
    'cost-share': 'e3-01-breakdown',
    rating: 'e4-01-rate',
    emergency: 'e5-01-emergency',
  }),
];

function pngs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pngs(path);
    return entry.name.endsWith('.png') ? [path] : [];
  });
}

/** Copies every picture of `pictures` from under `from` into `to`, and returns the file names written. */
export function collectScreenshots(from: string, to: string, pictures: Picture[]): string[] {
  const found = pngs(from);
  const missing: string[] = [];
  const copies = pictures.map(({ shot, file }) => {
    const matches = found.filter((path) => path.endsWith(`/${shot}.png`));
    const [source, ...others] = matches;
    if (source === undefined) {
      missing.push(shot);
      return undefined;
    }
    const first = readFileSync(source);
    if (others.some((other) => !first.equals(readFileSync(other)))) {
      throw new Error(`docs screenshots: more than one picture named ${shot} under ${from}`);
    }
    return { source, name: `${file}.png` };
  });
  if (missing.length > 0) {
    throw new Error(`docs screenshots: no picture named ${missing.join(', ')} under ${from}`);
  }
  mkdirSync(to, { recursive: true });
  return copies.flatMap((copy) => {
    if (copy === undefined) return [];
    copyFileSync(copy.source, join(to, copy.name));
    return [copy.name];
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
