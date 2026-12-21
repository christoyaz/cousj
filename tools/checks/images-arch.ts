// images-arch (design 01 §5.6.3, ADR 0017; B16a): every image pinned in infra/compose/images.lock, and every
// FROM line of a Dockerfile we build, is the digest of a multi-architecture index that lists both linux/amd64
// and linux/arm64, so the same stack runs on the x86 hosts (Google Cloud, Azure) and on an Oracle Ampere A1.
// It reads the index manifest of each digest from its registry (read-only, anonymous GETs; Docker Hub images
// come from mirror.gcr.io, which serves them by digest) and checks that the bytes hash to the pinned digest,
// so a mirror cannot answer with another index. It needs the network, so CI runs it (`static`), and
// `verify:fast` does not. A registry that cannot be reached fails the check: it never passes unproven.
// A pin change that an arm64 gap calls for is its own pull request (the 7-day release-age rule).
// Usage: node tools/checks/images-arch.ts [--table]   (--table prints the image / platform table)
import { createHash } from 'node:crypto';
import { fromLines } from './compose-guard.ts';
import { read } from './lib/repo.ts';

export const LOCK = 'infra/compose/images.lock';
export const DOCKERFILES = ['infra/caddy/Dockerfile'];
export const REQUIRED_PLATFORMS = ['linux/amd64', 'linux/arm64'] as const;
/** Where Docker Hub images are read: anonymous, by digest, and not rate limited like registry-1.docker.io. */
export const DOCKER_HUB_MIRROR = 'mirror.gcr.io';

const ACCEPT = [
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
].join(', ');
// A busy registry or mirror answers 429 now and then: wait it out (1 s, 2 s, 3 s, 4 s) before failing.
const ATTEMPTS = 5;
const BACKOFF_MS = 1000;
const TIMEOUT_MS = 30_000;

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface LockImage {
  /** The line as pinned: `<image>:<tag>@sha256:<digest>`. */
  ref: string;
  /** The registry the image lives on (`docker.io` when the name has none). */
  registry: string;
  repository: string;
  tag: string;
  digest: string;
}

export interface Platforms {
  kind: 'index' | 'manifest' | 'unreadable';
  platforms: string[];
}

export interface Row {
  ref: string;
  registry: string;
  platforms: string[];
}

// One line per image. Not stack-parity's parseLock: that keys by name, and caddy has two lines (runtime, builder).
const LINE = /^([\w./-]+):([\w.-]+)@(sha256:[0-9a-f]{64})$/;

export function lockImages(text: string): { images: LockImage[]; findings: string[] } {
  const images: LockImage[] = [];
  const findings: string[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    const match = LINE.exec(line);
    if (match === null) {
      findings.push(
        `${LOCK} line ${String(index + 1)}: expected <image>:<tag>@sha256:<64 hex characters>`,
      );
      return;
    }
    const [, name = '', tag = '', digest = ''] = match;
    const parts = name.split('/');
    // A first part with a dot is a registry host (the Docker rule); otherwise Docker Hub.
    const hasRegistry = parts.length > 1 && (parts[0] ?? '').includes('.');
    const registry = hasRegistry ? (parts[0] ?? '') : 'docker.io';
    const rest = hasRegistry ? parts.slice(1) : parts;
    const repository =
      !hasRegistry && rest.length === 1 ? `library/${rest[0] ?? ''}` : rest.join('/');
    images.push({ ref: line, registry, repository, tag, digest });
  });
  return { images, findings };
}

/** The lock's images, after checking that every Dockerfile base (FROM line) is one of them. */
export function imageSources(
  lockText: string,
  dockerfiles: string[],
): { images: LockImage[]; findings: string[] } {
  const { images, findings } = lockImages(lockText);
  const pinned = new Set(images.map((image) => image.ref));
  for (const dockerfile of dockerfiles) {
    for (const base of fromLines(dockerfile)) {
      if (!pinned.has(base))
        findings.push(`a Dockerfile builds FROM ${base}, which ${LOCK} does not pin`);
    }
  }
  return { images, findings };
}

export function platformsOf(body: string): Platforms {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { kind: 'unreadable', platforms: [] };
  }
  if (typeof parsed !== 'object' || parsed === null) return { kind: 'unreadable', platforms: [] };
  const record = parsed as { manifests?: unknown; layers?: unknown; config?: unknown };
  if (Array.isArray(record.manifests)) {
    const platforms = new Set<string>();
    for (const entry of record.manifests as Array<{
      platform?: { os?: string; architecture?: string };
    }>) {
      const { os, architecture } = entry.platform ?? {};
      // Attestations (provenance, SBOM) are listed as os/architecture "unknown": not a platform.
      if (os === 'linux' && architecture !== undefined && architecture !== 'unknown') {
        platforms.add(`${os}/${architecture}`);
      }
    }
    return { kind: 'index', platforms: [...platforms].sort() };
  }
  if (record.layers !== undefined || record.config !== undefined) {
    return { kind: 'manifest', platforms: [] };
  }
  return { kind: 'unreadable', platforms: [] };
}

export function archFindings(ref: string, result: Platforms): string[] {
  if (result.kind === 'unreadable') return [`${ref}: the registry's answer is not a manifest`];
  if (result.kind === 'manifest') {
    return [
      `${ref}: the digest is a single manifest, not an index; pin the multi-architecture index digest`,
    ];
  }
  return REQUIRED_PLATFORMS.filter((platform) => !result.platforms.includes(platform)).map(
    (platform) =>
      `${ref}: the index does not list ${platform} (it lists ${result.platforms.join(', ') || 'nothing'})`,
  );
}

function manifestUrl(image: LockImage): string {
  const host = image.registry === 'docker.io' ? DOCKER_HUB_MIRROR : image.registry;
  return `https://${host}/v2/${image.repository}/manifests/${image.digest}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** `Bearer realm="…",service="…",scope="…"` -> its parameters. */
function challenge(header: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [, key, value] of header.matchAll(/(\w+)="([^"]*)"/g)) out.set(key ?? '', value ?? '');
  return out;
}

/** The index body of one image: an anonymous GET, answering a bearer challenge from the registry itself. */
async function fetchBody(
  image: LockImage,
  fetchImpl: Fetch,
  backoffMs: number,
): Promise<Uint8Array> {
  const url = manifestUrl(image);
  const host = new URL(url).hostname;
  const headers: Record<string, string> = { accept: ACCEPT };
  let last = 'no answer';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      let response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.status === 401) {
        const params = challenge(response.headers.get('www-authenticate') ?? '');
        const realm = new URL(params.get('realm') ?? 'https://invalid.invalid/');
        // The token server must be the registry itself: a registry cannot send us to another host.
        if (realm.protocol !== 'https:' || realm.hostname !== host) {
          throw new Error(`the token server ${realm.hostname} is not ${host}`);
        }
        for (const key of ['service', 'scope']) {
          const value = params.get(key);
          if (value !== undefined) realm.searchParams.set(key, value);
        }
        const tokenResponse = await fetchImpl(realm.toString(), {
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        const token = (await tokenResponse.json()) as { token?: string; access_token?: string };
        const bearer = token.token ?? token.access_token;
        if (!tokenResponse.ok || bearer === undefined) {
          throw new Error(`the token server answered ${String(tokenResponse.status)}`);
        }
        response = await fetchImpl(url, {
          headers: { ...headers, authorization: `Bearer ${bearer}` },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      }
      if (response.ok) return new Uint8Array(await response.arrayBuffer());
      last = `HTTP ${String(response.status)}`;
      // A missing or forbidden digest will not appear on a retry; a busy registry may answer next time.
      if (response.status !== 429 && response.status < 500) break;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      if (last.includes('token server')) break;
    }
    if (attempt < ATTEMPTS) await sleep(backoffMs * attempt);
  }
  throw new Error(last);
}

export async function checkImages(
  images: LockImage[],
  fetchImpl: Fetch,
  backoffMs: number = BACKOFF_MS,
): Promise<{ rows: Row[]; findings: string[] }> {
  const rows: Row[] = [];
  const findings: string[] = [];
  for (const image of images) {
    let body: Uint8Array;
    try {
      body = await fetchBody(image, fetchImpl, backoffMs);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      findings.push(`${image.ref}: could not read the index from ${image.registry}: ${reason}`);
      continue;
    }
    const digest = `sha256:${createHash('sha256').update(body).digest('hex')}`;
    if (digest !== image.digest) {
      findings.push(
        `${image.ref}: the registry's answer does not hash to the pinned digest (${digest})`,
      );
      continue;
    }
    const result = platformsOf(new TextDecoder().decode(body));
    rows.push({ ref: image.ref, registry: image.registry, platforms: result.platforms });
    findings.push(...archFindings(image.ref, result));
  }
  return { rows, findings };
}

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const sources = imageSources(
    read(LOCK),
    DOCKERFILES.map((path) => read(path)),
  );
  const { rows, findings } = await checkImages(sources.images, fetch);
  const all = [...sources.findings, ...findings];
  if (process.argv.includes('--table')) {
    for (const row of rows) {
      const ok = REQUIRED_PLATFORMS.every((platform) => row.platforms.includes(platform));
      console.log(`${ok ? 'yes' : 'NO '}  ${row.ref}  [${row.platforms.join(' ')}]`);
    }
  }
  if (all.length > 0) {
    console.error('images-arch: failed (design 01 §5.6.3, ADR 0017)');
    for (const finding of all) console.error(`  - ${finding}`);
    process.exit(1);
  }
  console.log(
    `images-arch: OK (${String(rows.length)} images list ${REQUIRED_PLATFORMS.join(' and ')})`,
  );
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
