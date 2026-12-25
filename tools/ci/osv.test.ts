import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { type Asset, sha256Hex, toolsBinDir } from './fetch-tool.ts';
import { osvArgs, osvBinary, osvPinFindings, osvVerdict, osvVersionMatches } from './osv.ts';

describe('osvVerdict (design 08 §18.1: known-vulnerable dependencies)', () => {
  it('passes a clean scan', () => {
    expect(osvVerdict(0, 'Scanned /src/pnpm-lock.yaml file and found 169 packages\n')).toEqual([]);
  });

  it('fails when vulnerabilities are found', () => {
    expect(osvVerdict(1, '')).toEqual(['osv-scanner found known vulnerabilities (exit 1)']);
  });

  it('fails a scan that could not reach its database, though osv-scanner exits 0', () => {
    const stderr =
      'Error during extraction: (extracting as vulnmatch/osvdev) max retries exceeded: request failed\n';
    expect(osvVerdict(0, stderr)).toEqual([
      'osv-scanner reported an error, so the result cannot be trusted: Error during extraction: (extracting as vulnmatch/osvdev) max retries exceeded: request failed',
    ]);
  });
});

// B02a local-ci: pnpm verify runs the same osv-scanner, with the same arguments, as the static job.
describe('the local osv-scanner run (B02a local-ci)', () => {
  it('uses fetch-tool’s local binary when it exists, else the one on the PATH', () => {
    expect(osvBinary('win32', () => true)).toMatch(
      /node_modules[\\/]\.cache[\\/]tools[\\/]bin[\\/]osv-scanner\.exe$/,
    );
    expect(osvBinary('linux', () => true)).toMatch(/bin[\\/]osv-scanner$/);
    expect(osvBinary('linux', () => false)).toBe('osv-scanner');
  });

  it('accepts only the pinned version', () => {
    const output = 'osv-scanner version: 2.6.0\nosv-scalibr version: 0.4.1\ncommit: abc\n';
    expect(osvVersionMatches(output, '2.6.0')).toBe(true);
    expect(osvVersionMatches('osv-scanner version: 2.6.01\n', '2.6.0')).toBe(false);
    expect(osvVersionMatches('osv-scanner version: 2.5.0\n', '2.6.0')).toBe(false);
    expect(osvVersionMatches('', '2.6.0')).toBe(false);
  });

  // The design-time tools never ship (B02b). eas-cli's lockfile is read since Thu 24 Dec 2026: the Android
  // build job installs it with a secret in reach.
  it("scans pnpm-lock.yaml and eas-cli's lockfile, as CI does", () => {
    expect(osvArgs()).toEqual([
      'scan',
      'source',
      '--lockfile=pnpm-lock.yaml',
      '--lockfile=tools/ci/eas-cli/package-lock.json',
    ]);
  });

  it('pins osv-scanner for the Linux runner and the Windows PC, from the same release', () => {
    const osv = (
      JSON.parse(
        readFileSync(fileURLToPath(new URL('./versions.json', import.meta.url)), 'utf8'),
      ) as {
        binaries: Record<
          string,
          { version: string; assets: Record<string, { url: string; archive: string; bin: string }> }
        >;
      }
    ).binaries['osv-scanner'];
    expect(Object.keys(osv?.assets ?? {}).sort()).toEqual(['linux-x64', 'win32-x64']);
    const windows = osv?.assets['win32-x64'];
    expect(windows?.url).toBe(
      `https://github.com/google/osv-scanner/releases/download/v${osv?.version ?? ''}/osv-scanner_windows_amd64.exe`,
    );
    expect(windows?.archive).toBe('none');
    expect(windows?.bin).toBe('osv-scanner.exe');
  });
});

// Round 2 review (B02a local-ci): osv.ts checks the SHA-256 of the file it runs against versions.json's pin, as
// advisors.ts checks its cache, and looks in the folder fetch-tool wrote to (RUNNER_TEMP's in CI).
describe('the osv-scanner binary’s SHA-256, round 2 review (B02a local-ci)', () => {
  const pinned = new TextEncoder().encode('a stand-in for the pinned osv-scanner');
  const asset = {
    url: 'https://github.com/google/osv-scanner/releases/download/v2.6.0/osv-scanner_windows_amd64.exe',
    sha256: sha256Hex(pinned),
    archive: 'none',
    bin: 'osv-scanner.exe',
  };
  const local = join('repo', 'node_modules', '.cache', 'tools', 'bin', 'osv-scanner.exe');

  it('passes the binary whose SHA-256 is the pin', () => {
    expect(osvPinFindings(local, () => pinned, asset, 'win32-x64')).toEqual([]);
  });

  it('refuses a binary whose SHA-256 is not the pin, even one that answers the pinned version', () => {
    const fake = new TextEncoder().encode('osv-scanner version: 2.6.0\n');
    expect(osvPinFindings(local, () => fake, asset, 'win32-x64')).toEqual([
      `${local} has the SHA-256 ${sha256Hex(fake)}, but tools/ci/versions.json pins ${asset.sha256} for win32-x64: refused (reinstall it: node tools/ci/fetch-tool.ts osv-scanner)`,
    ]);
  });

  it('refuses when versions.json pins no osv-scanner for this platform', () => {
    expect(osvPinFindings(local, () => pinned, undefined, 'darwin-arm64')).toEqual([
      'tools/ci/versions.json pins no osv-scanner for darwin-arm64, so its SHA-256 cannot be checked',
    ]);
  });

  it('does not read a binary found only on the PATH (CI always has fetch-tool’s file)', () => {
    const read = (): Uint8Array => {
      throw new Error('read');
    };
    expect(osvPinFindings('osv-scanner', read, asset, 'win32-x64')).toEqual([]);
  });

  it('in CI, looks in the RUNNER_TEMP folder fetch-tool wrote to, not node_modules', () => {
    const runnerTemp = join('runner', 'temp');
    expect(osvBinary('linux', () => true, runnerTemp)).toBe(
      join(toolsBinDir(runnerTemp), 'osv-scanner'),
    );
    expect(osvBinary('linux', () => true, runnerTemp)).not.toMatch(/node_modules/);
    expect(osvBinary('win32', () => true, undefined)).toBe(
      join(toolsBinDir(undefined), 'osv-scanner.exe'),
    );
  });
});

// B02a setup-tools (T5): on a PC the per-user shared folder is looked in first, then this build folder's
// node_modules, then the PATH. CI is unchanged: only RUNNER_TEMP's folder, then the PATH.
describe('the shared tool folder (B02a setup-tools, T5)', () => {
  const shared = join('home', '.cache', 'cousj-tools', 'osv-scanner', '2.6.0');

  it('uses the shared install first, then this folder’s, then the PATH', () => {
    expect(osvBinary('win32', () => true, undefined, shared)).toBe(join(shared, 'osv-scanner.exe'));
    const folder = join(toolsBinDir(undefined), 'osv-scanner.exe');
    expect(osvBinary('win32', (path) => path === folder, undefined, shared)).toBe(folder);
    expect(osvBinary('win32', () => false, undefined, shared)).toBe('osv-scanner');
  });

  it('never looks in the shared folder in CI', () => {
    const runnerTemp = join('runner', 'temp');
    const asked: string[] = [];
    const exists = (path: string): boolean => {
      asked.push(path);
      return path.startsWith(shared);
    };
    expect(osvBinary('linux', exists, runnerTemp, shared)).toBe('osv-scanner');
    expect(asked).toEqual([join(toolsBinDir(runnerTemp), 'osv-scanner')]);
  });

  // Review round 1: the refusal names the command that can repair the file where it is.
  it('names pnpm setup:tools when the refused osv-scanner is the shared one', () => {
    const pin: Asset = {
      url: 'https://github.com/google/osv-scanner/releases/download/v2.6.0/osv-scanner_windows_amd64.exe',
      sha256: 'a'.repeat(64),
      archive: 'none',
      bin: 'osv-scanner.exe',
    };
    const read = (): Uint8Array => new TextEncoder().encode('tampered');
    const inShared = join(shared, 'osv-scanner.exe');
    expect(osvPinFindings(inShared, read, pin, 'win32-x64', shared)[0]).toMatch(
      /refused \(reinstall it: pnpm setup:tools\)$/,
    );
    const inFolder = join(toolsBinDir(undefined), 'osv-scanner.exe');
    expect(osvPinFindings(inFolder, read, pin, 'win32-x64', shared)[0]).toMatch(
      /refused \(reinstall it: node tools\/ci\/fetch-tool\.ts osv-scanner\)$/,
    );
  });
});
