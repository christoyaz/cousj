import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { read } from './lib/repo.ts';
import {
  advisorFindings,
  checkAllowList,
  fetchPinned,
  type Lint,
  SPLINTER_RETRY,
  wrapSplinter,
} from './advisors.ts';

const lint = (name: string, level: string, cacheKey: string): Lint => ({
  name,
  level,
  detail: `${name} detail`,
  cache_key: cacheKey,
});

describe('advisorFindings (design 09 §4.14: splinter, 0 ERROR, WARNs allow-listed with reasons)', () => {
  const allow = [{ name: 'extension_in_public', cache_key: 'extension_in_public_x', reason: 'r' }];

  it('passes INFO, and a WARN that the allow-list names exactly', () => {
    const rows = [
      lint('unindexed_foreign_keys', 'INFO', 'a'),
      lint('extension_in_public', 'WARN', 'extension_in_public_x'),
    ];
    expect(advisorFindings(rows, allow)).toEqual([]);
  });

  it('fails on every ERROR, allow-listed or not', () => {
    const rows = [lint('rls_disabled_in_public', 'ERROR', 'rls_disabled_in_public_public_canary')];
    const listed = [
      {
        name: 'rls_disabled_in_public',
        cache_key: 'rls_disabled_in_public_public_canary',
        reason: 'r',
      },
    ];
    expect(advisorFindings(rows, listed)).toEqual([
      'ERROR rls_disabled_in_public (rls_disabled_in_public_public_canary): rls_disabled_in_public detail',
    ]);
  });

  it('fails on a WARN the allow-list does not name, even under the same lint name', () => {
    expect(
      advisorFindings([lint('extension_in_public', 'WARN', 'extension_in_public_y')], allow),
    ).toEqual([
      'WARN extension_in_public (extension_in_public_y): extension_in_public detail; allow-list it in security/splinter-allow.yaml with a reason, or fix it',
    ]);
  });
});

describe('checkAllowList', () => {
  it('needs a name, a cache_key and a reason for every entry', () => {
    expect(checkAllowList({ allow: [{ name: 'a', cache_key: 'b', reason: '' }] })).toEqual([
      'security/splinter-allow.yaml entry 1: reason is missing',
    ]);
    expect(checkAllowList({ allow: 'x' })).toEqual([
      'security/splinter-allow.yaml: allow must be a list',
    ]);
  });

  it('holds for the repository file', () => {
    expect(checkAllowList(parse(read('security/splinter-allow.yaml')))).toEqual([]);
  });
});

describe('wrapSplinter', () => {
  it('keeps the setup, wraps the final query as one JSON array and rolls back', () => {
    const sql =
      "set local search_path = '';\ndo $$\nbegin\nend $$;\n\n(select 'a' as name)\nunion all\n(select 'b')";
    const script = wrapSplinter(sql);
    expect(script.startsWith("begin;\nset local search_path = '';\ndo $$\nbegin\nend $$;\n")).toBe(
      true,
    );
    expect(script).toContain(
      "select coalesce(pg_catalog.json_agg(l), '[]'::pg_catalog.json) from (\n(select 'a' as name)\nunion all\n(select 'b')\n) l;\nrollback;\n",
    );
  });

  it('refuses a splinter.sql without its setup block', () => {
    expect(() => wrapSplinter('select 1')).toThrow('the setup block was not found');
  });
});

describe('fetchPinned (splinter is fetched, never copied: B03a)', () => {
  const text = 'select 1;\n';
  const sha = createHash('sha256').update(text).digest('hex');
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('downloads, checks the SHA-256, keeps a cache and reads it the next time', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', () => {
      calls += 1;
      return Promise.resolve(new Response(text));
    });
    const cache = join(mkdtempSync(join(tmpdir(), 'pinned-')), 'sub', 'file.sql');
    expect(await fetchPinned('https://example.test/f.sql', sha, cache)).toBe(text);
    expect(await fetchPinned('https://example.test/f.sql', sha, cache)).toBe(text);
    expect(calls).toBe(1);
  });

  it('refuses another SHA-256 and a failed download, and writes no cache', async () => {
    const cache = join(mkdtempSync(join(tmpdir(), 'pinned-')), 'file.sql');
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(text)));
    await expect(fetchPinned('https://example.test/f.sql', 'b'.repeat(64), cache)).rejects.toThrow(
      'refused',
    );
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 404 })));
    await expect(fetchPinned('https://example.test/f.sql', sha, cache)).rejects.toThrow('HTTP 404');
    expect(existsSync(cache)).toBe(false);
  });
});

describe('checkAllowList, an empty entry (B03a coverage)', () => {
  it('reports each missing field of a null entry', () => {
    expect(checkAllowList({ allow: [null] })).toEqual(
      ['name', 'cache_key', 'reason'].map(
        (field) => `security/splinter-allow.yaml entry 1: ${field} is missing`,
      ),
    );
  });
});

describe('fetchPinned, review round 1 (Codex): the cache is checked too', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('downloads again when the cached file does not match the SHA-256', async () => {
    const text = 'select 2;\n';
    const sha = createHash('sha256').update(text).digest('hex');
    const cache = join(mkdtempSync(join(tmpdir(), 'pinned-')), 'file.sql');
    writeFileSync(cache, 'select tampered;\n');
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(text)));
    expect(await fetchPinned('https://example.test/f.sql', sha, cache)).toBe(text);
    expect(readFileSync(cache, 'utf8')).toBe(text);
  });
});

describe('fetchPinned, an outage of the host (queue runs, 24 Dec 2026)', () => {
  const text = 'select 3;\n';
  const sha = createHash('sha256').update(text).digest('hex');
  const url = 'https://example.test/f.sql';
  const fresh = (): string => join(mkdtempSync(join(tmpdir(), 'pinned-')), 'file.sql');
  const quiet = (waits: number[] = []) => ({
    ...SPLINTER_RETRY,
    sleep: (ms: number) => {
      waits.push(ms);
      return Promise.resolve();
    },
    log: () => undefined,
  });
  /** Answers in turn; a number is a failed status, an Error a lost connection, a string the file. */
  const answers = (...list: (number | string | Error)[]) => {
    const seen = { calls: 0 };
    vi.stubGlobal('fetch', () => {
      const next = list[Math.min(seen.calls, list.length - 1)] ?? text;
      seen.calls += 1;
      if (next instanceof Error) return Promise.reject(next);
      return Promise.resolve(
        typeof next === 'number' ? new Response('', { status: next }) : new Response(next),
      );
    });
    return seen;
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('tries again after a 503 or a lost connection, waiting longer each time', async () => {
    const waits: number[] = [];
    const seen = answers(503, new Error('reset'), text);
    expect(await fetchPinned(url, sha, fresh(), quiet(waits))).toBe(text);
    expect(seen.calls).toBe(3);
    expect(waits).toEqual([30_000, 90_000]);
  });

  it('keeps the limits with no setting of the caller, as db:advisors runs it', async () => {
    vi.useFakeTimers();
    const lines = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const seen = answers(503, text);
    const got = fetchPinned(url, sha, fresh());
    await vi.advanceTimersByTimeAsync(29_999);
    expect(seen.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await got).toBe(text);
    expect(seen.calls).toBe(2);
    expect(lines).toHaveBeenCalledTimes(1);

    const lasting = answers(500);
    const failed = expect(fetchPinned(url, sha, fresh())).rejects.toThrow('HTTP 500 (3 tries)');
    await vi.advanceTimersByTimeAsync(120_000);
    await failed;
    expect(lasting.calls).toBe(3);

    const busy = answers(429, text);
    await expect(fetchPinned(url, sha, fresh())).rejects.toThrow('HTTP 429');
    expect(busy.calls).toBe(1);
  });

  it('fails when the outage lasts, and writes no cache', async () => {
    const seen = answers(503);
    const cache = fresh();
    await expect(fetchPinned(url, sha, cache, quiet())).rejects.toThrow('HTTP 503 (3 tries)');
    expect(seen.calls).toBe(3);
    expect(existsSync(cache)).toBe(false);
  });

  it('never uses a cached file that does not match, even when the download fails', async () => {
    const seen = answers(503);
    const cache = fresh();
    writeFileSync(cache, 'select tampered;\n');
    await expect(fetchPinned(url, sha, cache, quiet())).rejects.toThrow('HTTP 503 (3 tries)');
    expect(seen.calls).toBe(3);
  });

  it('never tries a 404, a 429 or another file again', async () => {
    for (const [answer, error] of [
      [404, 'HTTP 404'],
      [429, 'HTTP 429'],
      ['select 4;\n', 'refused'],
    ] as const) {
      const seen = answers(answer, text);
      const cache = fresh();
      await expect(fetchPinned(url, sha, cache, quiet())).rejects.toThrow(error);
      expect(seen.calls).toBe(1);
      expect(existsSync(cache)).toBe(false);
    }
  });
});
