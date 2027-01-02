// pnpm docs:check (design 09 §9.4): the docs gates that exist from B01b: rcm-check, fs-coverage (with the
// shape of docs/features.yaml and no orphan card), the step status file, and the generated docs being up
// to date (steps.md, the FS cards, the configuration reference, the RPC catalogue, the data inventory, the notification catalogue), the shared logs that only grow (shared-logs.ts)
// and are written only from note files (notes.ts). It also counts the TODO(docs) stubs
// (informational until G-Q).
// Usage: node tools/docs/check.ts
import { exists, read, repoRoot, walk } from '../checks/lib/repo.ts';
import { DEFAULT_BASE } from '../checks/migrations-immutable.ts';
import { isStrings, rcmIds, runRcmCheck } from '../checks/rcm-check.ts';
import { generateConfigReference } from './config.ts';
import {
  cardPath,
  generateCards,
  loadFeatures,
  readFeaturesDoc,
  type Feature,
} from './features.ts';
import { generateInventory } from './inventory.ts';
import { checkNotes } from './notes.ts';
import { generateNotifications } from './notifications.ts';
import { generateRlsMatrix } from './rls.ts';
import { generateRpcCatalogue } from './rpc.ts';
import { checkSharedLogs, type Result as SharedLogs } from './shared-logs.ts';
import { checkStepStatus, generateSteps, loadStepStatusWithNotes, loadSteps } from './steps.ts';

const LISTS = [
  'actors',
  'steps',
  'screens',
  'console',
  'settings',
  'notifications',
  'flows',
  'rcm',
  'tables',
  'rpcs',
];
const GROUPS = ['members-core', 'console-core', 'extras'];
/** The card statuses of docs/fs/_template.md, and `designed` for a card whose feature is not built yet. */
const SWITCHED_OFF = 'designed, behind a flag, not enabled';
const STATUSES = ['designed', 'shipped', SWITCHED_OFF];

/** The shape of docs/features.yaml (09 §9.2), so that no card is generated from a broken entry. */
export function checkFeatures(doc: unknown): string[] {
  const root = (doc ?? {}) as { version?: unknown; features?: unknown };
  const findings: string[] = [];
  if (root.version !== 1) findings.push('docs/features.yaml: version must be 1');
  if (!Array.isArray(root.features))
    return [...findings, 'docs/features.yaml: features must be a list'];
  for (const raw of root.features as unknown[]) {
    const feature = (raw ?? {}) as Record<string, unknown>;
    const id = typeof feature['id'] === 'string' ? feature['id'] : '(no id)';
    const slug = feature['slug'];
    const title = feature['title'];
    if (!/^FS-\d{2}$/.test(id)) findings.push(`${id}: id must be FS-nn`);
    if (typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
      findings.push(`${id}: slug must be kebab-case`);
    if (typeof title !== 'string' || title.trim() === '') findings.push(`${id}: title is missing`);
    if (!GROUPS.includes(String(feature['group'])))
      findings.push(`${id}: group must be members-core, console-core or extras`);
    for (const key of LISTS)
      if (!isStrings(feature[key])) findings.push(`${id}: ${key} must be a list of strings`);
    if (!STATUSES.includes(String(feature['status'])))
      findings.push(`${id}: status must be designed, shipped or '${SWITCHED_OFF}'`);
    if (feature['status'] === SWITCHED_OFF && feature['group'] !== 'extras')
      findings.push(`${id}: status '${SWITCHED_OFF}' is for the extras only`);
  }
  return findings;
}

export function checkFsCoverage(
  features: Record<string, unknown>[],
  ids: Set<string>,
  pathExists: (path: string) => boolean,
): string[] {
  const findings: string[] = [];
  const seen = new Set<string>();
  for (const feature of features) {
    const id = String(feature['id']);
    if (seen.has(id)) findings.push(`${id}: duplicate feature id`);
    seen.add(id);
    const path = cardPath({ id, slug: String(feature['slug']) });
    if (!pathExists(path))
      findings.push(`${id}: its card ${path} does not exist (run pnpm docs:gen)`);
    const rows = Array.isArray(feature['rcm']) ? (feature['rcm'] as unknown[]).map(String) : [];
    if (rows.length === 0) findings.push(`${id}: names no rcm.yaml row`);
    for (const row of rows)
      if (!ids.has(row)) findings.push(`${id}: names an unknown rcm.yaml row ${row}`);
  }
  return findings;
}

/** A card left behind when a feature is renamed or removed would still print in the FS. */
export function orphanCards(paths: string[], generated: Set<string>): string[] {
  return paths
    .filter((path) => /^docs\/fs\/FS-[^/]*\.md$/.test(path) && !generated.has(path))
    .map(
      (path) => `${path}: no docs/features.yaml entry generates this card (rename or delete it)`,
    );
}

export function countTodos(text: string): number {
  return text.split('TODO(docs)').length - 1;
}

/** The shared-logs findings; a base that cannot be read is one too, so docs:check fails closed. */
export function sharedLogFindings(
  check: () => SharedLogs = () => checkSharedLogs(repoRoot, DEFAULT_BASE),
): string[] {
  try {
    return check().violations;
  } catch (error) {
    return [(error as Error).message];
  }
}

/** The note-file findings (no shared log written by hand); a base that cannot be read is one too, so docs:check
 * fails closed. */
export function noteFindings(
  check: () => string[] = () => checkNotes(repoRoot, DEFAULT_BASE),
): string[] {
  try {
    return check();
  } catch (error) {
    return [(error as Error).message];
  }
}

/** The generated docs that must equal what docs:gen would write. */
export function generatedFiles(features: Feature[] = loadFeatures()): Map<string, string> {
  const files = new Map<string, string>([
    ['docs/steps.md', generateSteps()],
    ['docs/generated/config-reference.md', generateConfigReference()],
    ['docs/generated/rpc-catalogue.md', generateRpcCatalogue()],
    ['docs/generated/rls-matrix.md', generateRlsMatrix()],
    ['docs/generated/data-inventory.md', generateInventory()],
    ['docs/generated/notifications.md', generateNotifications()],
  ]);
  for (const [path, text] of generateCards(features)) files.set(path, text);
  return files;
}

/* v8 ignore next -- @preserve */
function main(): void {
  const findings: string[] = [];
  const rcm = runRcmCheck();
  findings.push(...rcm.findings);
  const doc = readFeaturesDoc();
  const features = loadFeatures(doc);
  findings.push(...checkFeatures(doc));
  findings.push(
    ...checkFsCoverage(features as unknown as Record<string, unknown>[], rcmIds(), exists),
  );
  findings.push(...checkStepStatus(loadSteps(), loadStepStatusWithNotes()));
  findings.push(...sharedLogFindings());
  findings.push(...noteFindings());
  try {
    const generated = generatedFiles(features);
    for (const [path, text] of generated) {
      if (!exists(path) || read(path) !== text) {
        findings.push(`${path}: out of date (run pnpm docs:gen)`);
      }
    }
    findings.push(...orphanCards(walk('docs/fs'), new Set(generated.keys())));
  } catch (error) {
    findings.push((error as Error).message);
  }
  const todos = walk('docs')
    .filter((path) => path.endsWith('.md') && !path.startsWith('docs/design/'))
    .reduce((sum, path) => sum + countTodos(read(path)), 0);
  if (findings.length > 0) {
    console.error('docs:check: failed (design 09 §9.4)');
    for (const finding of findings) console.error(`  - ${finding}`);
    process.exit(1);
  }
  console.log(
    `docs:check: OK (rcm ${String(rcm.rows)} rows, ${String(features.length)} features, generated docs up to date; ${String(todos)} TODO(docs) stubs)`,
  );
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
