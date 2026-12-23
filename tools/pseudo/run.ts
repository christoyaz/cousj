// `pnpm pseudo:check` (B21 piece 3; 05 §13.2, §19.1): runs the phone's and the console's tests, reads the
// texts they rendered and reports, per screen, texts not from the catalogue, keys shown as text, and texts on
// a line limit that a longer language may cut. A local command: it changes nothing and no workflow runs it.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { read, repoRoot, walk } from '../checks/lib/repo.ts';
import { analyze, type Finding, type Harvest, sourceStrings } from './analyze.ts';

const root = repoRoot;
const out = mkdtempSync(join(tmpdir(), 'cousj-pseudo-'));

const RUNS = [
  ['mobile', 'jest', '--coverage=false', '--setupFilesAfterEnv', './src/test/pseudo-harvest.ts'],
  ['console', 'vitest', 'run', '--config', 'vitest.pseudo.config.ts'],
] as const;

let testsFailed = false;
for (const [app, ...command] of RUNS) {
  const { status } = spawnSync('pnpm', ['exec', ...command], {
    cwd: join(root, 'apps', app),
    env: { ...process.env, PSEUDO_HARVEST: out },
    stdio: 'inherit',
    shell: process.platform === 'win32',
    timeout: 900_000,
  });
  if (status !== 0) testsFailed = true;
}

const harvests = readdirSync(out).map(
  (name) => JSON.parse(readFileSync(join(out, name), 'utf8')) as Harvest,
);
rmSync(out, { recursive: true, force: true });

const SKIP = /__tests__|\.test\.|\/test\/|test-setup|testing\.tsx/;
const files = ['apps/mobile/src', 'apps/console/src', 'packages']
  .flatMap((folder) => walk(folder))
  .filter((file) => /\/src\/.*\.tsx?$/.test(`/${file}`) && !file.includes('pseudo-harvest'));
const sources = new Map(files.filter((f) => !SKIP.test(f)).map((file) => [file, read(file)]));
const fixtures = files.filter((f) => SKIP.test(f)).map(read);
const catalogue = JSON.parse(read('packages/i18n/en.json')) as Record<string, string>;
const literals = sourceStrings(sources);
const found = analyze(harvests, catalogue, literals, fixtures.join('\n'));

const list = (title: string, findings: Finding[], line: (f: Finding) => string): void => {
  console.log(`\n${title}: ${String(findings.length)}`);
  for (const finding of findings.toSorted((a, b) => a.screen.localeCompare(b.screen))) {
    console.log(`  ${finding.screen}  ${line(finding)}`);
  }
};
list(
  'Texts written in the source, not in en.json',
  found.hardCoded,
  (f) => `"${f.text}" (${(literals.get(f.text) ?? []).join(', ')})`,
);
list('Keys shown as text', found.missingKeys, (f) => f.text);
console.log(`\nOn a line limit, check on a device or browser: ${String(found.mayBeCut.length)}`);
for (const cut of found.mayBeCut.toSorted((a, b) => a.screen.localeCompare(b.screen))) {
  console.log(
    `  ${cut.screen}  ${cut.key} "${cut.text}" (about ${String(cut.longer)} letters once longer)`,
  );
}

if (harvests.length === 0 || testsFailed) console.log('\npseudo:check: the tests did not all pass');
process.exitCode =
  harvests.length === 0 || testsFailed || found.hardCoded.length + found.missingKeys.length > 0
    ? 1
    : 0;
