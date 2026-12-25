// The CI tool installer (design 09 §5.11): tool binaries are downloaded by version with a SHA-256 check
// from tools/ci/versions.json, never through a third-party Action. It downloads the asset for this
// platform, refuses it unless its SHA-256 matches, extracts the binary into a tools folder and, in GitHub
// Actions, adds that folder to the PATH of the next steps.
// Usage: node tools/ci/fetch-tool.ts <name>...
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { crc32, inflateRawSync } from 'node:zlib';
import { read, repoRoot } from '../checks/lib/repo.ts';

export interface Asset {
  url: string;
  sha256: string;
  archive: string;
  bin: string;
}

interface Binary {
  version?: unknown;
  assets?: Record<string, Record<string, unknown>>;
}

const PLATFORM = /^(?:linux|darwin|win32)-(?:x64|arm64)$/;
const RELEASE_URL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/download\//;
const ARCHIVES = ['tar.gz', 'zip', 'none'];

const binariesOf = (doc: unknown): Record<string, Binary> | undefined => {
  const binaries = (doc as { binaries?: unknown } | null)?.binaries;
  return typeof binaries === 'object' && binaries !== null && !Array.isArray(binaries)
    ? (binaries as Record<string, Binary>)
    : undefined;
};

const isMapping = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const SOURCE = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/;
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Every entry has an x.y.z version, a licence and a GitHub source; every asset is an https release
 * download of that source whose path names the exact version, with a SHA-256 and a plain binary name.
 */
export function checkVersions(doc: unknown): string[] {
  if ((doc as { version?: unknown } | null)?.version !== 1)
    return ['versions.json: version must be 1'];
  const binaries = binariesOf(doc);
  if (binaries === undefined) return ['versions.json: binaries must be a mapping'];
  const findings: string[] = [];
  for (const [name, entry] of Object.entries(binaries as Record<string, unknown>)) {
    if (!isMapping(entry)) {
      findings.push(`${name}: must be a mapping`);
      continue;
    }
    const version = typeof entry['version'] === 'string' ? entry['version'] : '';
    if (!/^\d+\.\d+\.\d+$/.test(version)) findings.push(`${name}: version must be x.y.z`);
    const licence = entry['licence'];
    if (typeof licence !== 'string' || licence.trim() === '') {
      findings.push(`${name}: licence is missing`);
    }
    const source = typeof entry['source'] === 'string' ? entry['source'] : '';
    if (!SOURCE.test(source)) findings.push(`${name}: source must be an https GitHub repository`);
    const assets = isMapping(entry['assets']) ? entry['assets'] : {};
    if (Object.keys(assets).length === 0) findings.push(`${name}: no assets`);
    for (const [platform, asset] of Object.entries(assets)) {
      const where = `${name} ${platform}`;
      if (!isMapping(asset)) {
        findings.push(`${where}: must be a mapping`);
        continue;
      }
      const url = String(asset['url']);
      if (!PLATFORM.test(platform)) findings.push(`${where}: unknown platform`);
      if (!RELEASE_URL.test(url) || url.includes('..')) {
        findings.push(`${where}: url must be an https GitHub release download`);
      } else if (SOURCE.test(source) && !url.startsWith(`${source}/releases/download/`)) {
        findings.push(`${where}: url is not a release of ${source}`);
      } else if (version !== '' && !new RegExp(`/v?${escapeRegExp(version)}/`).test(url)) {
        findings.push(`${where}: url does not contain the version ${version}`);
      }
      if (!/^[0-9a-f]{64}$/.test(String(asset['sha256']))) {
        findings.push(`${where}: sha256 must be 64 lowercase hex characters`);
      }
      if (!ARCHIVES.includes(String(asset['archive']))) {
        findings.push(`${where}: archive must be tar.gz, zip or none`);
      }
      // No path, and no leading dot or dash: tar must never read it as an option.
      if (!/^[\w.-]+$/.test(String(asset['bin'])) || /^[.-]/.test(String(asset['bin']))) {
        findings.push(`${where}: bin must be a plain file name`);
      }
    }
  }
  return [...findings, ...checkImages(doc)];
}

const imagesOf = (doc: unknown): Record<string, unknown> => {
  const images = (doc as { images?: unknown } | null)?.images;
  return isMapping(images) ? images : {};
};

/** Container images (design 09 §5.11): pinned by a sha256 digest, with a version, a licence and a source. */
function checkImages(doc: unknown): string[] {
  const findings: string[] = [];
  for (const [name, entry] of Object.entries(imagesOf(doc))) {
    const where = `image ${name}`;
    if (!isMapping(entry)) {
      findings.push(`${where}: must be a mapping`);
      continue;
    }
    if (!/^[\w.-]+(?:\/[\w.-]+)+$/.test(String(entry['image']))) {
      findings.push(`${where}: image must be a registry path such as docker.io/owner/name`);
    }
    if (!/^\d+\.\d+\.\d+$/.test(String(entry['version']))) {
      findings.push(`${where}: version must be x.y.z`);
    }
    if (!/^sha256:[0-9a-f]{64}$/.test(String(entry['digest']))) {
      findings.push(`${where}: digest must be sha256:<64 hex characters>`);
    }
    const licence = entry['licence'];
    if (typeof licence !== 'string' || licence.trim() === '') {
      findings.push(`${where}: licence is missing`);
    }
    if (!SOURCE.test(String(entry['source']))) {
      findings.push(`${where}: source must be an https GitHub repository`);
    }
  }
  return findings;
}

/** The pinned reference of an image, `<image>@sha256:…`, for docker run. */
export function imageRef(doc: unknown, name: string): string {
  const entry = imagesOf(doc)[name];
  if (!isMapping(entry)) throw new Error(`versions.json pins no image ${name}`);
  return `${String(entry['image'])}@${String(entry['digest'])}`;
}

/** The pinned version of an image, which its `--version` must print (B02a local-ci). */
export function imageVersion(doc: unknown, name: string): string {
  const entry = imagesOf(doc)[name];
  if (!isMapping(entry)) throw new Error(`versions.json pins no image ${name}`);
  return String(entry['version']);
}

/** The pinned image reference from tools/ci/versions.json. */
export const pinnedImage = (name: string): string => imageRef(loadVersions(), name);

/** The pinned image version from tools/ci/versions.json. */
export const pinnedImageVersion = (name: string): string => imageVersion(loadVersions(), name);

export function selectAsset(doc: unknown, name: string, platform: string): Asset | undefined {
  const asset = binariesOf(doc)?.[name]?.assets?.[platform];
  return asset === undefined ? undefined : (asset as unknown as Asset);
}

export const sha256Hex = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex');

export const loadVersions = (): unknown => JSON.parse(read('tools/ci/versions.json'));

/** The pinned version of a tool, so the doctor and CI read one source. */
export function toolVersion(name: string): string {
  const version = binariesOf(loadVersions())?.[name]?.version;
  if (typeof version !== 'string') throw new Error(`versions.json has no tool ${name}`);
  return version;
}

/**
 * Extracts one member of a .tar.gz into `dir`. tar runs inside a temporary folder on relative names only:
 * Git for Windows' GNU tar reads `C:\…` as a remote host, and a member name never leaves the folder.
 */
export function extractTarGz(
  archive: Uint8Array,
  member: string,
  dir: string,
  untar: (work: string, member: string) => void = tarIn,
): void {
  const work = mkdtempSync(join(tmpdir(), 'extract-'));
  try {
    writeFileSync(join(work, 'asset.tar.gz'), archive);
    untar(work, member);
    copyFileSync(join(work, member), join(dir, member));
  } finally {
    // Review round 2 (B02a setup-tools): the temporary folder never stays, whatever happens.
    removeQuietly(work);
  }
}

/**
 * Removes a temporary folder. A clean-up that fails (a file still locked on Windows) is ignored: it must
 * never replace the result, or the error, of the work it follows (check of review round 2).
 */
function removeQuietly(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // The operating system clears its temporary folder; nothing here depends on it.
  }
}

/** The tar run of extractTarGz: a fixed command, the member after `--`. */
function tarIn(work: string, member: string): void {
  execFileSync('tar', ['-xzf', 'asset.tar.gz', '--', member], { cwd: work });
}

/** Writes a file; a binary is given its mode in the same step (review round 2, B02a setup-tools). */
type Write = (path: string, bytes: Uint8Array, options?: { mode: number }) => void;

/**
 * Extracts one member of a .zip into `dir` (B13b: Deno ships zips, and Git for Windows has no unzip). Node's
 * zlib reads it: the central directory gives the member's offset, a stored (0) or deflated (8) member is
 * supported, and its size and CRC-32 must match. The name is matched exactly, so nothing leaves the folder.
 */
export function extractZip(
  archive: Uint8Array,
  member: string,
  dir: string,
  write: Write = writeFileSync,
): void {
  // Executable from the first byte: an install killed after this write leaves no file that cannot run.
  write(join(dir, member), zipMember(archive, member), { mode: 0o755 });
}

/** The bytes of one member of a .zip, checked as extractZip says. */
function zipMember(archive: Uint8Array, member: string): Buffer {
  const zip = Buffer.from(archive.buffer, archive.byteOffset, archive.byteLength);
  let end = -1;
  for (let at = zip.length - 22; at >= Math.max(0, zip.length - 22 - 0xffff); at -= 1) {
    if (zip.readUInt32LE(at) === 0x06054b50) {
      end = at;
      break;
    }
  }
  if (end < 0) throw new Error('zip: no end of central directory');
  let at = zip.readUInt32LE(end + 16);
  for (let entry = zip.readUInt16LE(end + 10); entry > 0; entry -= 1) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error('zip: malformed central directory');
    const method = zip.readUInt16LE(at + 10);
    const crc = zip.readUInt32LE(at + 16);
    const compressed = zip.readUInt32LE(at + 20);
    const size = zip.readUInt32LE(at + 24);
    const nameLength = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
    if (name !== member) continue;
    if (zip.readUInt32LE(local) !== 0x04034b50) throw new Error('zip: malformed local header');
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const raw = zip.subarray(start, start + compressed);
    if (method !== 0 && method !== 8)
      throw new Error(`zip: ${member} uses method ${String(method)}`);
    const bytes = method === 0 ? raw : inflateRawSync(raw);
    if (bytes.length !== size || crc32(bytes) !== crc)
      throw new Error(`zip: ${member} fails its CRC`);
    return bytes;
  }
  throw new Error(`zip: no member ${member}`);
}

const platform = `${process.platform}-${process.arch}`;

/** The folder fetch-tool installs into: RUNNER_TEMP's in GitHub Actions, else node_modules/.cache. */
export const toolsBinDir = (runnerTemp: string | undefined): string =>
  runnerTemp === undefined
    ? join(repoRoot, 'node_modules', '.cache', 'tools', 'bin')
    : join(runnerTemp, 'cousj-tools');

/**
 * A PC's folder for one pinned tool (B02a setup-tools; audit of 26 Nov 2026, T5): one per user, shared by
 * every build folder, with the version in the path so that two pins never fight. COUSJ_TOOLS_DIR moves it.
 * CI never uses it: there fetch-tool writes to toolsBinDir(RUNNER_TEMP). A relative COUSJ_TOOLS_DIR is
 * refused (review round 2): the gates start the tool from the repository root, so the file that was hashed
 * and the file that runs could differ. The message names the variable, never its value. The override is
 * resolved once, here: on Windows a rooted path with no drive passes isAbsolute but follows the current
 * drive, so every later use (the hash, the run) gets one full path, drive included.
 */
export function sharedToolDir(
  name: string,
  version: string,
  env: Record<string, string | undefined>,
  home: string = homedir(),
): string {
  const override = env['COUSJ_TOOLS_DIR'];
  if (override === undefined || override === '') {
    return join(home, '.cache', 'cousj-tools', name, version);
  }
  if (!isAbsolute(override)) throw new Error('COUSJ_TOOLS_DIR must be an absolute path');
  return join(resolve(override), name, version);
}

/** Where install() keeps the verified archive of a binary that came in one (T12). */
export const archiveCopy = (binary: string): string => `${binary}.archive`;

/**
 * A local install runs only if it is still the pin (T12; osv.ts's check of round 2, for every tool). The pin
 * is the SHA-256 of the downloaded asset: a plain binary is hashed itself; a binary that came in an archive
 * needs that archive beside it (archiveCopy), with the pinned SHA-256, and must be the archive's member. A
 * binary found only on the PATH (its bare name) is not read: CI runs fetch-tool's own download. `shared` is
 * the tool's sharedToolDir: a refused binary there is repaired by `pnpm setup:tools`, one of the build folder
 * by fetch-tool's own command, which writes nowhere else (review round 1).
 */
export function pinFindings(
  name: string,
  binary: string,
  readBinary: (path: string) => Uint8Array,
  asset: Asset | undefined,
  platform: string,
  extractTar: typeof extractTarGz = extractTarGz,
  shared?: string,
): string[] {
  if (binary === name) return [];
  if (asset === undefined) {
    return [
      `tools/ci/versions.json pins no ${name} for ${platform}, so its SHA-256 cannot be checked`,
    ];
  }
  const repair =
    shared !== undefined && dirname(binary) === shared
      ? 'pnpm setup:tools'
      : `node tools/ci/fetch-tool.ts ${name}`;
  const refused = `refused (reinstall it: ${repair})`;
  const mismatch = (path: string, actual: string): string[] =>
    actual === asset.sha256
      ? []
      : [
          `${path} has the SHA-256 ${actual}, but tools/ci/versions.json pins ${asset.sha256} for ${platform}: ${refused}`,
        ];
  if (asset.archive === 'none') return mismatch(binary, sha256Hex(readBinary(binary)));
  const kept = archiveCopy(binary);
  let archive: Uint8Array;
  try {
    archive = readBinary(kept);
  } catch {
    return [
      `${binary} has no verified archive beside it (${kept}), so its SHA-256 cannot be checked: ${refused}`,
    ];
  }
  const findings = mismatch(kept, sha256Hex(archive));
  if (findings.length > 0) return findings;
  let member: Uint8Array;
  if (asset.archive === 'zip') {
    member = zipMember(archive, asset.bin);
  } else {
    const work = mkdtempSync(join(tmpdir(), 'pin-'));
    try {
      extractTar(archive, asset.bin, work);
      member = readFileSync(join(work, asset.bin));
    } finally {
      removeQuietly(work);
    }
  }
  return Buffer.compare(member, readBinary(binary)) === 0
    ? []
    : [`${binary} is not the ${asset.bin} of its pinned archive: ${refused}`];
}

/**
 * The waits before each retry of a download (CI outages, Wed 16 Dec 2026): 3 retries, each wait longer, about
 * a minute in all. Only a passing outage is retried: a 5xx, a 429 or a connection that failed.
 */
export const RETRY_DELAYS_MS: readonly number[] = [5_000, 15_000, 45_000];

/** The waits, the clock and the log line of download(); the tests give their own, so they never wait. */
export interface Retry {
  delaysMs: readonly number[];
  sleep: (ms: number) => Promise<void>;
  log: (line: string) => void;
  /** Which failed statuses are tried again; `passing` (5xx and 429) by default. */
  again?: (status: number) => boolean;
}

export const RETRY: Retry = {
  delaysMs: RETRY_DELAYS_MS,
  sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
  log: (line) => {
    console.error(line);
  },
};

/** A status that a later try may not get: the server failed (5xx) or asked the client to slow down (429). */
const passing = (status: number): boolean => status === 429 || status >= 500;

/**
 * The bytes at `url`. A 5xx, a 429, or a connection that failed before the whole body came is retried after
 * each wait of `retry.delaysMs`; any other failed status (a 404: the pin names a file that is not there) fails
 * at once. The caller checks the SHA-256 of the bytes, exactly as before: a retry never changes what passes.
 * The log line names the tool, the status and the wait, never the body or a header.
 */
export async function download(url: string, name: string, retry: Retry): Promise<Uint8Array> {
  const tries = retry.delaysMs.length + 1;
  for (let attempt = 1; ; attempt += 1) {
    let response: Response | undefined;
    let cause: string;
    try {
      response = await fetch(url, { redirect: 'follow' });
      if (response.ok) return new Uint8Array(await response.arrayBuffer());
      cause = `HTTP ${String(response.status)}`;
    } catch (error) {
      cause = `connection failed: ${(error as Error).message}`;
    }
    if (response !== undefined && !response.ok && !(retry.again ?? passing)(response.status)) {
      throw new Error(`${name}: download failed, ${cause}`);
    }
    if (attempt === tries) {
      throw new Error(`${name}: download failed, ${cause} (${String(tries)} tries)`);
    }
    const wait = retry.delaysMs[attempt - 1] ?? 0;
    retry.log(
      `fetch-tool: ${name}: download failed (${cause}), retry ${String(attempt)} of ${String(tries - 1)} in ${String(wait / 1000)} s`,
    );
    await retry.sleep(wait);
  }
}

/**
 * Downloads one pinned tool into binDir; a SHA-256 that differs from the pin is refused before any write.
 * `extractTar` unpacks a .tar.gz, extractTarGz by default (B01b, #100: the unit test gives a fake one).
 * `keepArchive` (a PC, never CI) also writes the verified archive beside the binary, for pinFindings: the
 * archive first and the binary last, so an install that stops half-way leaves no binary without its archive.
 * `write` writes the files, writeFileSync by default (the unit test reads the order and the modes).
 * `retry` sets the waits before a retried download (download), RETRY_DELAYS_MS by default.
 */
export async function install(
  doc: unknown,
  name: string,
  binDir: string,
  extractTar: typeof extractTarGz = extractTarGz,
  keepArchive = false,
  write: Write = writeFileSync,
  retry: Retry = RETRY,
): Promise<string> {
  const asset = selectAsset(doc, name, platform);
  if (asset === undefined) throw new Error(`versions.json pins no ${name} for ${platform}`);
  const bytes = await download(asset.url, name, retry);
  const actual = sha256Hex(bytes);
  if (actual !== asset.sha256) {
    throw new Error(`${name}: SHA-256 mismatch (expected ${asset.sha256}, got ${actual}); refused`);
  }
  const target = join(binDir, asset.bin);
  if (keepArchive && asset.archive !== 'none') write(archiveCopy(target), bytes);
  if (asset.archive === 'tar.gz') {
    extractTar(bytes, asset.bin, binDir);
  } else if (asset.archive === 'zip') {
    extractZip(bytes, asset.bin, binDir, write);
  } else {
    write(target, bytes, { mode: 0o755 });
  }
  chmodSync(target, 0o755);
  return target;
}

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const names = process.argv.slice(2);
  if (names.length === 0) {
    console.error('usage: node tools/ci/fetch-tool.ts <name>...');
    process.exit(2);
  }
  const doc = loadVersions();
  const findings = checkVersions(doc);
  if (findings.length > 0) {
    console.error('fetch-tool: tools/ci/versions.json is malformed');
    for (const finding of findings) console.error(`  - ${finding}`);
    process.exit(1);
  }
  const runnerTemp = process.env['RUNNER_TEMP'];
  const binDir = toolsBinDir(runnerTemp);
  // Every tool must have an asset for this platform before anything is created.
  const missing = names.filter((name) => selectAsset(doc, name, platform) === undefined);
  if (missing.length > 0) {
    console.error(`fetch-tool: versions.json pins no ${missing.join(', ')} for ${platform}`);
    process.exit(1);
  }
  mkdirSync(binDir, { recursive: true });
  for (const name of names) {
    // On a PC the archive is kept, so the gates can check the install later (T12); CI is as before.
    const path = await install(doc, name, binDir, extractTarGz, runnerTemp === undefined);
    console.log(`fetch-tool: ${name} ${toolVersion(name)} verified and installed at ${path}`);
  }
  const githubPath = process.env['GITHUB_PATH'];
  if (githubPath !== undefined) appendFileSync(githubPath, `${binDir}\n`);
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(`fetch-tool: ${(error as Error).message}`);
    process.exit(1);
  });
}
