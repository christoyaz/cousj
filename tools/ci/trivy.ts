// The Trivy image scan (design 08 §18.1; 09 §5.4): every image of infra/compose/images.lock, by its digest, for a
// Critical vulnerability that has a fix (B100: none may be left). An image that could not be scanned fails the run
// too. Trivy runs in an empty folder, so no ignore file of the repository or of the caller hides a finding. It is
// run apart from `pnpm security:all`: it needs the registries and the vulnerability database.
// Usage, on Linux (the only pinned platform): node tools/ci/fetch-tool.ts trivy && node tools/ci/trivy.ts
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { read } from '../checks/lib/repo.ts';
import { pinFindings, selectAsset, toolsBinDir, toolVersion } from './fetch-tool.ts';

/** The exit code asked of Trivy for a finding, so that its own errors (1) are told apart from one. */
const FOUND = 10;
/** One image's limit: a cold pull of the largest image and the database download are inside it. */
const SCAN_LIMIT_MS = 15 * 60_000;

/** `name@digest` for each image line; a line without a digest is an error, never skipped. */
export function imageRefs(lock: string): string[] {
  return lock
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line) => {
      const match = /^([^\s@]+?)(?::[\w.-]+)?@(sha256:[0-9a-f]{64})$/.exec(line);
      if (match === null) throw new Error(`images.lock: no digest in "${line}"`);
      return `${match[1] ?? ''}@${match[2] ?? ''}`;
    });
}

export const trivyArgs = (ref: string): string[] => [
  'image',
  '--scanners',
  'vuln',
  '--severity',
  'CRITICAL',
  '--ignore-unfixed',
  '--exit-code',
  String(FOUND),
  '--skip-version-check',
  '--no-progress',
  ref,
];

export function scanVerdict(ref: string, status: number | null): string | undefined {
  if (status === 0) return undefined;
  return `${ref}: ${status === FOUND ? 'Critical with a fix' : 'not scanned'}`;
}

/* v8 ignore next -- @preserve */
function main(): void {
  const pinned = toolVersion('trivy');
  const runnerTemp = process.env['RUNNER_TEMP'];
  const binary = join(toolsBinDir(runnerTemp), 'trivy');
  if (!existsSync(binary)) {
    console.error(`trivy: ${pinned} is needed (Linux): node tools/ci/fetch-tool.ts trivy`);
    process.exit(1);
  }
  // Outside CI the install is checked against the pin, as fetch-tool keeps its archive there (T12); in CI the
  // job has just downloaded and verified it.
  const platform = `${process.platform}-${process.arch}`;
  const asset = selectAsset(JSON.parse(read('tools/ci/versions.json')), 'trivy', platform);
  const pin =
    runnerTemp === undefined ? pinFindings('trivy', binary, readFileSync, asset, platform) : [];
  if (pin.length > 0) {
    console.error(`trivy: ${pin.join('; ')}`);
    process.exit(1);
  }
  const cwd = mkdtempSync(join(tmpdir(), 'cousj-trivy-'));
  const findings: string[] = [];
  for (const ref of imageRefs(read('infra/compose/images.lock'))) {
    console.log(`trivy: ${ref}`);
    const run = spawnSync(binary, trivyArgs(ref), {
      cwd,
      stdio: 'inherit',
      timeout: SCAN_LIMIT_MS,
    });
    const finding = scanVerdict(ref, run.status);
    if (finding !== undefined) findings.push(finding);
  }
  if (findings.length > 0) {
    console.error('trivy: refused (design 08 §18.1)');
    for (const finding of findings) console.error(`  - ${finding}`);
    process.exit(1);
  }
  console.log('trivy: OK (no Critical with a fix in any pinned image)');
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
