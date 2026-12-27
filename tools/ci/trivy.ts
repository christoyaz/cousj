// The Trivy image scan (design 08 §18.1; 09 §5.4; ADR 0034): every image of infra/compose/images.lock, by its
// digest and for linux/amd64, for a Critical vulnerability that has a fix (B100: none may be left). An image that
// could not be scanned, or in which Trivy reads no package, fails the run too. Trivy sees only what a package
// manager or a language's manifest records: a program built or copied into an image (PostgreSQL in the Postgres
// image, Envoy) is not checked, so a pass is not a statement about it (ADR 0034). Trivy runs in an empty folder and
// without the caller's TRIVY_* settings, so no ignore file or setting hides a finding. It is run apart from
// `pnpm security:all`: it needs the registries and the vulnerability database. The compose files are not scanned.
// Usage, on Linux (the only pinned platform): node tools/ci/fetch-tool.ts trivy && node tools/ci/trivy.ts
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { read } from '../checks/lib/repo.ts';
import { pinFindings, selectAsset, toolsBinDir, toolVersion } from './fetch-tool.ts';

/** The exit code asked of Trivy for a finding, so that its own errors (1) are told apart from one. */
const FOUND = 10;
/** The staging host and CI are x86_64; an image index holds other platforms' images, which have their own findings. */
const PLATFORM = 'linux/amd64';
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

export const trivyArgs = (ref: string, report: string): string[] => [
  'image',
  '--platform',
  PLATFORM,
  '--scanners',
  'vuln',
  '--severity',
  'CRITICAL',
  '--ignore-unfixed',
  '--exit-code',
  String(FOUND),
  '--format',
  'json',
  '--output',
  report,
  '--list-all-pkgs',
  '--timeout',
  '15m',
  '--skip-version-check',
  '--no-progress',
  ref,
];

/** The caller's environment without any TRIVY_* setting: several of them leave findings out. */
export const trivyEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(env).filter(([name]) => !/^trivy_/i.test(name)));

/** An image in which Trivy finds no package also exits 0, with or without a result naming its system. */
export function scanVerdict(
  ref: string,
  status: number | null,
  report: string | undefined,
): string | undefined {
  if (status === FOUND) return `${ref}: Critical with a fix`;
  if (status !== 0) return `${ref}: not scanned`;
  const { Results = [] } = JSON.parse(report || '{}') as {
    Results?: { Packages?: unknown[] }[];
  };
  return Results.some((result) => (result.Packages?.length ?? 0) > 0)
    ? undefined
    : `${ref}: nothing in it that Trivy can read`;
}

/** One line for each finding of a report, for the person who runs the scan. */
function listed(report: string): string[] {
  const { Results = [] } = JSON.parse(report) as {
    Results?: { Vulnerabilities?: { VulnerabilityID: string; PkgName: string }[] }[];
  };
  return Results.flatMap((result) => result.Vulnerabilities ?? []).map(
    (found) => `    ${found.VulnerabilityID} ${found.PkgName}`,
  );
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
  for (const [index, ref] of imageRefs(read('infra/compose/images.lock')).entries()) {
    console.log(`trivy: ${ref}`);
    const file = join(cwd, `${String(index)}.json`);
    const run = spawnSync(binary, trivyArgs(ref, file), {
      cwd,
      env: trivyEnv(process.env),
      stdio: 'inherit',
      timeout: SCAN_LIMIT_MS,
    });
    const report = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
    const finding = scanVerdict(ref, run.status, report);
    if (finding !== undefined) findings.push(finding);
    if (run.status === FOUND && report !== undefined) console.log(listed(report).join('\n'));
  }
  rmSync(cwd, { recursive: true, force: true });
  if (findings.length > 0) {
    console.error('trivy: refused (design 08 §18.1)');
    for (const finding of findings) console.error(`  - ${finding}`);
    process.exit(1);
  }
  console.log(
    'trivy: OK (no Critical with a fix in the packages Trivy can read in the pinned images)',
  );
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
