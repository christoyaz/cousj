// The osv-scanner gate (design 08 §18.1): osv-scanner checks every library version in pnpm-lock.yaml
// against the public OSV list of known security holes. It exits 0 even when it could not reach that list
// (proven on Sat 17 Oct 2026), so the gate also fails on any error it reports. It reads the app's lockfile and,
// since Thu 24 Dec 2026, eas-cli's (a build job installs that one with a secret in reach); the design-time
// tools under design/ never ship (decisions log, B02b). B02a local-ci: pnpm verify
// runs it too, with fetch-tool's install when there is one, and it refuses any version but the pin. Since
// round 2 of that review it also refuses that install unless its SHA-256 is versions.json's pin (09 §5.11).
// Usage: node tools/ci/osv.ts   (osv-scanner: node tools/ci/fetch-tool.ts osv-scanner; CI puts it on the PATH)
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { read, repoRoot } from '../checks/lib/repo.ts';
import {
  type Asset,
  pinFindings,
  selectAsset,
  sharedToolDir,
  toolsBinDir,
  toolVersion,
} from './fetch-tool.ts';

export function osvVerdict(exit: number, stderr: string): string[] {
  const error = stderr.split(/\r?\n/).find((line) => /\berror\b/i.test(line));
  if (error !== undefined) {
    return [`osv-scanner reported an error, so the result cannot be trusted: ${error.trim()}`];
  }
  return exit === 0 ? [] : [`osv-scanner found known vulnerabilities (exit ${String(exit)})`];
}

/** The scan's arguments, the same in CI and in pnpm verify. */
export const osvArgs = (): string[] => [
  'scan',
  'source',
  '--lockfile=pnpm-lock.yaml',
  '--lockfile=tools/ci/eas-cli/package-lock.json',
];

/**
 * fetch-tool's install when there is one (in the folder fetch-tool writes to: RUNNER_TEMP's in CI), else
 * `osv-scanner` on the PATH. On a PC, `shared` (the per-user folder of `pnpm setup:tools`, B02a setup-tools)
 * is looked in first; CI never looks there.
 */
export function osvBinary(
  platform: string,
  exists: (path: string) => boolean,
  runnerTemp?: string,
  shared?: string,
): string {
  const file = platform === 'win32' ? 'osv-scanner.exe' : 'osv-scanner';
  const folders =
    shared !== undefined && runnerTemp === undefined
      ? [shared, toolsBinDir(runnerTemp)]
      : [toolsBinDir(runnerTemp)];
  return folders.map((folder) => join(folder, file)).find(exists) ?? 'osv-scanner';
}

/**
 * fetch-tool's install runs only if its SHA-256 is still the pin, as advisors.ts checks its cache. A binary
 * found only on the PATH is not read: CI always runs fetch-tool's file, and only its version is checked.
 */
export function osvPinFindings(
  binary: string,
  readBinary: (path: string) => Uint8Array,
  asset: Asset | undefined,
  platform: string,
  shared?: string,
): string[] {
  return pinFindings('osv-scanner', binary, readBinary, asset, platform, undefined, shared);
}

/** `osv-scanner --version` names the pinned version on a line of its own. */
export function osvVersionMatches(output: string, pinned: string): boolean {
  return new RegExp(`^osv-scanner version: ${pinned.replace(/\./g, '\\.')}\\r?$`, 'm').test(output);
}

/* v8 ignore next -- @preserve */
function main(): void {
  const pinned = toolVersion('osv-scanner');
  const shared = sharedToolDir('osv-scanner', pinned, process.env);
  const osv = osvBinary(process.platform, existsSync, process.env['RUNNER_TEMP'], shared);
  const platform = `${process.platform}-${process.arch}`;
  const asset = selectAsset(JSON.parse(read('tools/ci/versions.json')), 'osv-scanner', platform);
  const pin = osvPinFindings(osv, readFileSync, asset, platform, shared);
  if (pin.length > 0) {
    console.error(`osv: ${pin.join('; ')}`);
    process.exit(1);
  }
  if (osv === 'osv-scanner') {
    console.log(
      'osv: no fetch-tool install, so the osv-scanner on the PATH runs (its version is checked)',
    );
  }
  const version = spawnSync(osv, ['--version'], { encoding: 'utf8' });
  if (version.error !== undefined || !osvVersionMatches(version.stdout, pinned)) {
    console.error(
      `osv: osv-scanner ${pinned} is needed (node tools/ci/fetch-tool.ts osv-scanner); found ${version.error === undefined ? (version.stdout.split(/\r?\n/)[0] ?? '') : 'none'}`,
    );
    process.exit(1);
  }
  const run = spawnSync(osv, osvArgs(), { cwd: repoRoot, encoding: 'utf8' });
  if (run.error !== undefined) {
    console.error(`osv: ${run.error.message}`);
    process.exit(1);
  }
  process.stdout.write(run.stdout);
  process.stderr.write(run.stderr);
  const findings = osvVerdict(run.status ?? 1, run.stderr);
  if (findings.length > 0) {
    console.error('osv: refused (design 08 §18.1)');
    for (const finding of findings) console.error(`  - ${finding}`);
    process.exit(1);
  }
  console.log("osv: OK (no known vulnerability in pnpm-lock.yaml or eas-cli's lockfile)");
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
