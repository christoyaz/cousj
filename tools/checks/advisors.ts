// pnpm db:advisors (design 09 §4.14): splinter, the SQL behind Supabase's advisors, run on the local
// database. 0 ERROR; a WARN passes only when security/splinter-allow.yaml names its exact cache_key with a
// reason; INFO is printed. splinter states no licence, so it is never copied into the repository: it is
// fetched at a pinned commit and refused unless its SHA-256 matches (B03a; licence-exceptions entry).
// Usage: node tools/checks/advisors.ts   (with the local stack running: pnpm dev:up)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parse } from 'yaml';
import { download, RETRY, type Retry } from '../ci/fetch-tool.ts';
import { DB_CONTAINER } from './lib/containers.ts';
import { read, repoRoot } from './lib/repo.ts';

export const SPLINTER_URL =
  'https://raw.githubusercontent.com/supabase/splinter/fccca4b1c4d8b48b8ccd69bd6b30e84adcb92975/splinter.sql';
export const SPLINTER_SHA256 = 'd8d558baad3e03832e521c527907fa50a9a172fabd899dd0f5c2504a5a0e9349';

/** Where the file is kept, from the repository's root: the db job caches this folder between runs. */
export const SPLINTER_CACHE = `node_modules/.cache/splinter/${SPLINTER_SHA256}.sql`;

/**
 * The student's limits for this download (25 Dec 2026): a network error or a 5xx only, three tries at most.
 * The waits are longer since 26 Dec 2026: the host answered 503 for more than the 20 s they used to span.
 */
export const SPLINTER_RETRY: Retry = {
  ...RETRY,
  delaysMs: [30_000, 90_000],
  again: (status) => status >= 500,
};

export interface Lint {
  name: string;
  level: string;
  detail: string;
  cache_key: string;
}

export interface Allowed {
  name: string;
  cache_key: string;
  reason: string;
}

export function advisorFindings(rows: Lint[], allow: Allowed[]): string[] {
  const findings: string[] = [];
  for (const row of rows) {
    const where = `${row.level} ${row.name} (${row.cache_key}): ${row.detail}`;
    if (row.level === 'ERROR') {
      findings.push(where);
    } else if (
      row.level === 'WARN' &&
      !allow.some((entry) => entry.name === row.name && entry.cache_key === row.cache_key)
    ) {
      findings.push(
        `${where}; allow-list it in security/splinter-allow.yaml with a reason, or fix it`,
      );
    }
  }
  return findings;
}

export function checkAllowList(doc: unknown): string[] {
  const list = (doc as { allow?: unknown } | null)?.allow;
  if (!Array.isArray(list)) return ['security/splinter-allow.yaml: allow must be a list'];
  const findings: string[] = [];
  list.forEach((raw: unknown, index) => {
    const entry = (raw ?? {}) as Record<string, unknown>;
    for (const field of ['name', 'cache_key', 'reason']) {
      const value = entry[field];
      if (typeof value !== 'string' || value.trim() === '') {
        findings.push(
          `security/splinter-allow.yaml entry ${String(index + 1)}: ${field} is missing`,
        );
      }
    }
  });
  return findings;
}

/**
 * splinter.sql sets a local search_path, runs one DO block, then ends with a single query. The script
 * keeps the first part and wraps the query so psql prints one JSON array, inside a transaction that is
 * rolled back.
 */
export function wrapSplinter(sql: string): string {
  const marker = 'end $$;';
  const at = sql.indexOf(marker);
  if (at < 0)
    throw new Error('splinter.sql: the setup block was not found; check the pinned commit');
  const setup = sql.slice(0, at + marker.length);
  const query = sql
    .slice(at + marker.length)
    .trim()
    .replace(/;\s*$/, '');
  return `begin;\n${setup}\nselect coalesce(pg_catalog.json_agg(l), '[]'::pg_catalog.json) from (\n${query}\n) l;\nrollback;\n`;
}

/**
 * The text at `url`, refused unless its SHA-256 is `sha256`; kept in `cache` after the first download.
 * The cache is checked too, and a cached file that does not match is downloaded again (review round 1).
 * An outage of the host is retried (SPLINTER_RETRY); any other failed status or another file fails at once.
 */
export async function fetchPinned(
  url: string,
  sha256: string,
  cache: string,
  retry: Retry = SPLINTER_RETRY,
): Promise<string> {
  if (existsSync(cache)) {
    const cached = readFileSync(cache);
    if (createHash('sha256').update(cached).digest('hex') === sha256)
      return cached.toString('utf8');
  }
  const body = Buffer.from(await download(url, 'splinter.sql', retry));
  const actual = createHash('sha256').update(body).digest('hex');
  if (actual !== sha256) throw new Error(`${url}: SHA-256 ${actual}, expected ${sha256}; refused`);
  mkdirSync(dirname(cache), { recursive: true });
  writeFileSync(cache, body);
  return body.toString('utf8');
}

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const allowDoc: unknown = parse(read('security/splinter-allow.yaml'));
  const allowFindings = checkAllowList(allowDoc);
  const cache = join(repoRoot, SPLINTER_CACHE);
  const script = wrapSplinter(await fetchPinned(SPLINTER_URL, SPLINTER_SHA256, cache));
  const output = execFileSync(
    'docker',
    [
      'exec',
      '-i',
      DB_CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-qAt',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: script, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  const rows = JSON.parse(output.trim()) as Lint[];
  const allow = allowFindings.length === 0 ? (allowDoc as { allow: Allowed[] }).allow : [];
  const findings = [...allowFindings, ...advisorFindings(rows, allow)];
  if (findings.length > 0) {
    console.error('db:advisors: refused (design 09 §4.14: splinter 0 ERROR, WARNs allow-listed)');
    for (const finding of findings) console.error(`  - ${finding}`);
    // exitCode, not exit(): on Windows, exit() during fetch's open handles aborts Node (libuv).
    process.exitCode = 1;
    return;
  }
  console.log(
    `db:advisors: OK (splinter ${SPLINTER_URL.split('/')[5]?.slice(0, 7) ?? ''}, ${String(rows.length)} lints, none blocking)`,
  );
  for (const row of rows) console.log(`  note: ${row.level} ${row.name} (${row.cache_key})`);
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(`db:advisors: ${(error as Error).message}`);
    process.exitCode = 1;
  });
}
