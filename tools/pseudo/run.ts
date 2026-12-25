// `pnpm pseudo:check` (B21 piece 3; 05 §13.2, §19.1): runs the phone's and the console's tests, reads the
// texts they rendered and reports, per screen, texts not from the catalogue, keys shown as text, and texts on
// a line limit that a longer language may cut. A local command: it changes nothing and no workflow runs it.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { read, repoRoot, walk } from '../checks/lib/repo.ts';
import {
  analyze,
  exitCode,
  type Harvest,
  reportLines,
  screened,
  shippedSources,
  sourceStrings,
  textCount,
} from './analyze.ts';

const root = repoRoot;
const out = mkdtempSync(join(tmpdir(), 'cousj-pseudo-'));

const RUNS = [
  ['mobile', 'jest', '--coverage=false', '--setupFilesAfterEnv', './src/test/pseudo-harvest.ts'],
  ['console', 'vitest', 'run', '--config', 'vitest.pseudo.config.ts'],
] as const;

let testsFailed = false;
let lostApp = false;
const harvests: Harvest[] = [];
for (const [app, ...command] of RUNS) {
  const folder = join(out, app);
  mkdirSync(folder);
  const { status } = spawnSync('pnpm', ['exec', ...command], {
    cwd: join(root, 'apps', app),
    env: { ...process.env, PSEUDO_HARVEST: folder },
    stdio: 'inherit',
    shell: process.platform === 'win32',
    timeout: 900_000,
  });
  if (status !== 0) testsFailed = true;
  const read = readdirSync(folder).map(
    (name) => JSON.parse(readFileSync(join(folder, name), 'utf8')) as Harvest,
  );
  // An app that gave no text was not checked: a clean report would say nothing about it.
  const texts = textCount(read);
  if (texts === 0) lostApp = true;
  console.log(`pseudo:check: ${app}: ${String(read.length)} test files, ${String(texts)} texts`);
  harvests.push(...screened(read));
}
rmSync(out, { recursive: true, force: true });

const { shipped, fixtures } = shippedSources(
  ['apps/mobile/src', 'apps/console/src', 'packages'].flatMap((folder) => walk(folder)),
);
const sources = new Map(shipped.map((file) => [file, read(file)]));
const catalogue = JSON.parse(read('packages/i18n/en.json')) as Record<string, string>;
const literals = sourceStrings(sources);
const found = analyze(harvests, catalogue, literals, fixtures.map(read).join('\n'));
for (const line of reportLines(found, literals)) console.log(line);

if (testsFailed) console.log('\npseudo:check: the tests did not all pass');
if (lostApp) console.log('\npseudo:check: an app gave no texts, so it was not checked');
process.exitCode = exitCode(found, { testsFailed, lostApp });
