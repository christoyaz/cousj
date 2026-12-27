// fuel-price-fetch's HTTP shell (design 04 §7.7.1 with S0-139; 01 §4 rows 8 and 16, §11; 08 PR-3, PR-8, §15.5; B69):
// the signed header first, one GET of the one page, the snapshot, then svc.ingest_fuel_price. The page is SYNTHETIC
// (./synthetic-page.ts); PostgREST and Storage are in memory; no test reaches the network.
import assert from 'node:assert/strict';
import { signInternal } from '../_shared/internal-auth.ts';
import {
  ALLOWED_ORIGINS,
  fuelPriceHandler,
  MAX_PAGE_BYTES,
  PAGE_URL,
  type FuelConfig,
} from './handler.ts';
import { syntheticPage } from '../_shared/testing/fuel-page.ts';

const SECRET = 'b69-handler-test-secret-0123456789abcdef';
const SERVER_KEY = 'b69-fictitious-server-key';
const NOW = 1_800_000_000_000;
const BASE = 'http://kong.test:8000';
const PAGE = syntheticPage();
const html = (body: BodyInit | null = PAGE, init: ResponseInit = {}) =>
  new Response(body, { headers: { 'content-type': 'text/html; charset=UTF-8' }, ...init });

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
const PATH = `ipt/2026-09-25/${await sha256(PAGE)}.html`;

interface World {
  method?: string;
  header?: string | null;
  config?: Partial<FuelConfig>;
  page?: (request: Request) => Response | Promise<Response>;
  stored?: string[];
  upload?: (request: Request) => Response | Promise<Response>;
  remove?: () => Response;
  ingest?: () => Response;
  failed?: () => Response;
  timeoutMs?: number;
  storageTimeoutMs?: number;
  listing?: () => Response;
  /** How long ago the files of the bucket were stored. */
  ageMs?: number;
}

async function call(world: World = {}) {
  const calls: string[] = [];
  const bodies: Record<string, unknown> = {};
  const files = new Map<string, string>((world.stored ?? []).map((path) => [path, 'before']));
  const lines: string[] = [];
  let asked: Request | undefined;
  const handle = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    if (url.origin !== BASE) {
      calls.push(`${request.method} ${request.url}`);
      asked = request;
      return (world.page ?? (() => html()))(request);
    }
    if (request.headers.get('apikey') !== SERVER_KEY) return new Response('{}', { status: 401 });
    const rpc = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url.pathname)?.[1];
    if (rpc !== undefined) {
      calls.push(rpc);
      bodies[rpc] = await request.json();
      if (request.headers.get('content-profile') !== 'svc')
        return new Response('{}', { status: 404 });
      if (rpc === 'fuel_fetch_failed') return world.failed?.() ?? Response.json(true);
      return world.ingest?.() ?? Response.json({ outcome: 'approved', new: true, cited: true });
    }
    const ageOf = (file: string) => (files.get(file) === 'before' ? (world.ageMs ?? 0) : 0);
    if (url.pathname === '/storage/v1/object/list/fuel-snapshots') {
      if (world.listing !== undefined) return world.listing();
      const { prefix } = (await request.json()) as { prefix: string };
      const under = prefix === '' ? '' : `${prefix}/`;
      const names = new Map<string, boolean>();
      for (const file of files.keys()) {
        if (!file.startsWith(under)) continue;
        const [name = '', ...rest] = file.slice(under.length).split('/');
        names.set(name, rest.length > 0);
      }
      return Response.json(
        Array.from(names, ([name, folder]) => ({
          name,
          id: folder ? null : name,
          // A file of this run is new; one that was there before is as old as the test says.
          created_at: folder ? null : new Date(NOW - ageOf(`${under}${name}`)).toISOString(),
        })),
      );
    }
    const path = url.pathname.replace('/storage/v1/object/fuel-snapshots/', '');
    if (request.method === 'POST') {
      calls.push('store');
      assert.equal(request.headers.get('content-type'), 'text/html');
      assert.equal(request.headers.get('x-upsert'), 'false');
      if (world.upload !== undefined) return world.upload(request);
      // Storage's answer to a file that is there: HTTP 400, statusCode "409" in the body.
      if (files.has(path)) return Response.json({ statusCode: '409' }, { status: 400 });
      files.set(path, await request.text());
      return Response.json({});
    }
    calls.push('remove');
    if (world.remove !== undefined) return world.remove();
    files.delete(path);
    return Response.json({});
  };
  const handler = fuelPriceHandler({
    config: { secret: SECRET, supabaseUrl: BASE, serverKey: SERVER_KEY, ...world.config },
    now: () => NOW,
    fetch: (input, init) => handle(new Request(input, init)),
    log: (line) => lines.push(line),
    ...(world.timeoutMs === undefined ? {} : { timeoutMs: world.timeoutMs }),
    ...(world.storageTimeoutMs === undefined ? {} : { storageTimeoutMs: world.storageTimeoutMs }),
  });
  const header =
    world.header === undefined
      ? await signInternal('fuel-price-fetch', SECRET, NOW / 1000)
      : world.header;
  const method = world.method ?? 'POST';
  const response = await handler(
    new Request('http://fn.test/fuel-price-fetch', {
      method,
      headers: header === null ? {} : { 'x-internal-auth': header },
      body: method === 'GET' ? null : '{"url":"https://evil.test/"}',
    }),
  );
  const answer = (await response.json()) as Record<string, unknown>;
  return { status: response.status, answer, calls, bodies, files, lines, asked };
}

const GET_PAGE = `GET ${PAGE_URL}`;

Deno.test('stores the page, then hands its table to the database', async () => {
  const run = await call();
  assert.equal(PAGE_URL, 'https://www.iptgroup.com.lb/ipt/en/our-stations/fuel-prices');
  assert.deepEqual(run.calls, [GET_PAGE, 'store', 'ingest_fuel_price']);
  assert.deepEqual([...run.files], [[PATH, PAGE]]);
  assert.deepEqual(run.bodies['ingest_fuel_price'], {
    p_effective_on: '2026-09-25',
    p_ron95: 2845000,
    p_ron98: 2863000,
    p_diesel: 2771000,
    p_raw_sha256: await sha256(PAGE),
  });
  assert.equal(run.status, 200);
  assert.deepEqual(run.answer, { outcome: 'approved', snapshot: 'kept' });
  assert.deepEqual(run.lines, ['{"fn":"fuel-price-fetch","outcome":"approved","snapshot":"kept"}']);
});

Deno.test('asks for the page by its own name, with no key and no header of ours', async () => {
  const { asked } = await call();
  assert.equal(asked?.headers.get('user-agent'), 'CoUSJ-fuel-bot/1.0');
  assert.equal(asked?.headers.get('accept'), 'text/html');
  for (const name of ['apikey', 'authorization', 'cookie', 'x-internal-auth']) {
    assert.equal(asked?.headers.get(name), null, name);
  }
  assert.equal(asked?.redirect, 'manual');
});

Deno.test('a table we have leaves no second copy of the page', async () => {
  const run = await call({
    ingest: () => Response.json({ outcome: 'unchanged', new: false, cited: false }),
  });
  assert.deepEqual(run.calls, [GET_PAGE, 'store', 'ingest_fuel_price', 'remove']);
  assert.equal(run.files.size, 0);
  assert.deepEqual(run.answer, { outcome: 'unchanged', snapshot: 'removed' });
});

Deno.test(
  'but the copy an earlier run stored is never removed: a price may stand on it',
  async () => {
    const run = await call({
      stored: [PATH],
      ingest: () => Response.json({ outcome: 'unchanged', new: false, cited: false }),
    });
    assert.deepEqual(run.calls, [GET_PAGE, 'store', 'ingest_fuel_price']);
    assert.deepEqual([...run.files.keys()], [PATH]);
    assert.deepEqual(run.answer, { outcome: 'unchanged', snapshot: 'kept' });
    const conflict = await call({
      upload: () => new Response('{}', { status: 409 }),
      ingest: () => Response.json({ outcome: 'unchanged', new: false, cited: false }),
    });
    assert.equal(conflict.answer['snapshot'], 'kept');
  },
);

Deno.test('a refused table keeps its page and names the check', async () => {
  const run = await call({
    ingest: () =>
      Response.json({ outcome: 'rejected', check: 'price_range', new: true, cited: true }),
  });
  assert.deepEqual(run.answer, { outcome: 'rejected', check: 'price_range', snapshot: 'kept' });
  assert.deepEqual([...run.files.keys()], [PATH]);
  assert.ok(!run.calls.includes('fuel_fetch_failed'), 'the ingest has alerted the admins itself');
});

Deno.test('a copy that cannot be removed is said, not raised', async () => {
  const run = await call({
    ingest: () => Response.json({ outcome: 'unchanged', new: false, cited: false }),
    remove: () => new Response('{}', { status: 500 }),
  });
  assert.equal(run.status, 200);
  assert.deepEqual(run.answer, { outcome: 'unchanged', snapshot: 'left' });
});

Deno.test(
  'a fetch that gives no table is reported by its code and writes nothing else',
  async () => {
    const big = 'x'.repeat(MAX_PAGE_BYTES + 1);
    const cases: [string, World][] = [
      ['http_status', { page: () => html('down', { status: 503 }) }],
      ['http_status', { page: () => html(PAGE, { status: 404 }) }],
      [
        'redirect',
        { page: () => html(null, { status: 302, headers: { location: 'https://evil.test/' } }) },
      ],
      ['content_type', { page: () => Response.json({}) }],
      ['too_large', { page: () => html(big) }],
      ['network', { page: () => Promise.reject(new TypeError('fetch failed: secret detail')) }],
      [
        'timeout',
        {
          timeoutMs: 20,
          page: (request) =>
            new Promise((_, reject) => {
              request.signal.addEventListener('abort', () => {
                reject(new DOMException('aborted', 'AbortError'));
              });
            }),
        },
      ],
      ['page_changed', { page: () => html('<html><body>secret detail</body></html>') }],
    ];
    for (const [code, world] of cases) {
      const run = await call(world);
      assert.deepEqual(run.calls, [GET_PAGE, 'fuel_fetch_failed'], code);
      assert.deepEqual(run.bodies['fuel_fetch_failed'], { p_code: code });
      assert.equal(run.status, 200);
      assert.deepEqual(run.answer, { outcome: 'failed', code });
      assert.deepEqual(run.lines, [
        `{"fn":"fuel-price-fetch","outcome":"failed","code":"${code}"}`,
      ]);
    }
  },
);

Deno.test('a page of exactly the cap is read', async () => {
  const page = PAGE + ' '.repeat(MAX_PAGE_BYTES - new TextEncoder().encode(PAGE).length);
  assert.equal(MAX_PAGE_BYTES, 2_097_152); // the bucket's own limit (01 §11)
  assert.equal((await call({ page: () => html(page) })).answer['outcome'], 'approved');
});

Deno.test(
  'with no snapshot there is no price, and an ingest that fails keeps the page',
  async () => {
    for (const upload of [
      () => new Response('{}', { status: 500 }),
      () => Response.json({ statusCode: '403' }, { status: 400 }),
      () => new Response('not json', { status: 400 }),
    ]) {
      const run = await call({ upload });
      assert.deepEqual(run.calls, [GET_PAGE, 'store', 'fuel_fetch_failed']);
      assert.deepEqual(run.bodies['fuel_fetch_failed'], { p_code: 'snapshot_failed' });
    }
    for (const ingest of [
      () => new Response('{"message":"secret detail"}', { status: 400 }),
      () => Response.json(null),
      () => Response.json({ outcome: 'approved' }),
      () => Response.json({ outcome: 'other', new: false, cited: false }),
      () => Response.json({ outcome: 'unchanged', new: false }),
    ]) {
      const run = await call({ ingest });
      assert.deepEqual(run.calls, [GET_PAGE, 'store', 'ingest_fuel_price', 'fuel_fetch_failed']);
      assert.deepEqual(run.bodies['fuel_fetch_failed'], { p_code: 'ingest_failed' });
      assert.equal(run.files.size, 1);
      assert.ok(!run.lines.join('').includes('secret'));
    }
  },
);

Deno.test('a failure the database will not record is a 502', async () => {
  const run = await call({
    page: () => html('', { status: 500 }),
    failed: () => new Response('{}', { status: 500 }),
  });
  assert.equal(run.status, 502);
  assert.deepEqual(run.lines, [
    '{"fn":"fuel-price-fetch","error":"internal","code":"http_status"}',
  ]);
});

Deno.test(
  'answers 405 to a GET, 403 to a wrong header, 500 unconfigured, and asks for nothing',
  async () => {
    const cases: [number, World][] = [
      [405, { method: 'GET' }],
      [403, { header: null }],
      [403, { header: `v1:1:${'0'.repeat(64)}` }],
      [403, { header: await signInternal('export-sweep', SECRET, NOW / 1000) }],
      [403, { header: await signInternal('fuel-price-fetch', SECRET, NOW / 1000 - 3600) }],
      [403, { header: await signInternal('fuel-price-fetch', `${SECRET}x`, NOW / 1000) }],
      [500, { config: { secret: undefined } }],
      [500, { config: { secret: 'short' } }],
      [500, { config: { supabaseUrl: undefined } }],
      [500, { config: { serverKey: '' } }],
    ];
    for (const [status, world] of cases) {
      const run = await call(world);
      assert.equal(run.status, status);
      assert.deepEqual(run.calls, []);
    }
  },
);

Deno.test('the one host it may ask is IPT', () => {
  assert.deepEqual(ALLOWED_ORIGINS, ['https://www.iptgroup.com.lb']);
});

Deno.test('a storage that never answers is given up on, and no price is written', async () => {
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const run = await call({
    storageTimeoutMs: 20,
    // The request's own signal ends it; the 2 s answer is what is seen if there is no time limit.
    upload: (request) =>
      new Promise((resolve, reject) => {
        deadline = setTimeout(() => resolve(Response.json({})), 2000);
        request.signal.addEventListener('abort', () => {
          reject(new DOMException('aborted', 'AbortError'));
        });
      }),
  });
  clearTimeout(deadline);
  assert.deepEqual(run.calls, [GET_PAGE, 'store', 'fuel_fetch_failed']);
  assert.deepEqual(run.bodies['fuel_fetch_failed'], { p_code: 'snapshot_failed' });
});

Deno.test('a copy a price cites is kept, though this run stored it and wrote nothing', async () => {
  // Run A stores the page; before its ingest, run B finds the copy there and has the table approved.
  const files = new Set<string>();
  const rows = new Set<string>();
  const removed: string[] = [];
  let other: Promise<unknown> | undefined;
  const run = async (): Promise<Record<string, unknown>> => {
    const handler = fuelPriceHandler({
      config: { secret: SECRET, supabaseUrl: BASE, serverKey: SERVER_KEY },
      now: () => NOW,
      log: () => {},
      fetch: async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.origin !== BASE) return html();
        if (url.pathname.startsWith('/rest/')) {
          if (other === undefined) {
            other = run();
            await other;
          }
          const hash = String(((await request.json()) as { p_raw_sha256: unknown }).p_raw_sha256);
          const isNew = rows.size === 0;
          rows.add(hash);
          return Response.json({
            outcome: isNew ? 'approved' : 'unchanged',
            new: isNew,
            cited: rows.has(hash),
          });
        }
        if (url.pathname.includes('/object/list/')) return Response.json([]);
        if (request.method === 'DELETE') {
          removed.push(url.pathname);
          files.delete(url.pathname);
          return Response.json({});
        }
        if (files.has(url.pathname)) return Response.json({ statusCode: '409' }, { status: 400 });
        files.add(url.pathname);
        return Response.json({});
      },
    });
    const response = await handler(
      new Request('http://fn.test/fuel-price-fetch', {
        method: 'POST',
        headers: { 'x-internal-auth': await signInternal('fuel-price-fetch', SECRET, NOW / 1000) },
      }),
    );
    return (await response.json()) as Record<string, unknown>;
  };
  assert.deepEqual(await run(), { outcome: 'unchanged', snapshot: 'kept' });
  assert.deepEqual(await other, { outcome: 'approved', snapshot: 'kept' });
  assert.deepEqual(removed, []);
  assert.equal(files.size, 1);
});

Deno.test('a table held for an admin is an answer of its own, and its page is kept', async () => {
  const run = await call({
    ingest: () => Response.json({ outcome: 'held', new: true, cited: true }),
  });
  assert.equal(run.status, 200);
  assert.deepEqual(run.answer, { outcome: 'held', snapshot: 'kept' });
});

const OLD_PAGE = `ipt/2025-09-01/${'a'.repeat(64)}.html`;
const MONTHS_14 = 14 * 31 * 86_400_000;

Deno.test('after its run it removes the pages over 13 months old', async () => {
  const run = await call({ stored: [OLD_PAGE], ageMs: MONTHS_14 });
  assert.equal(run.files.has(OLD_PAGE), false);
  assert.deepEqual(run.answer, { outcome: 'approved', snapshot: 'kept' });
  assert.equal(run.lines[1], '{"fn":"fuel-price-fetch","pruned":1,"left":0}');
});

Deno.test('a run that reads no page still removes them', async () => {
  const run = await call({
    stored: [OLD_PAGE],
    ageMs: MONTHS_14,
    page: () => html('', { status: 500 }),
  });
  assert.deepEqual(run.answer, { outcome: 'failed', code: 'http_status' });
  assert.equal(run.files.has(OLD_PAGE), false);
});

Deno.test('a list that fails changes nothing of the run', async () => {
  const run = await call({ listing: () => new Response('{}', { status: 500 }) });
  assert.equal(run.status, 200);
  assert.deepEqual(run.answer, { outcome: 'approved', snapshot: 'kept' });
  assert.equal(run.lines[1], '{"fn":"fuel-price-fetch","error":"prune_failed"}');
});

Deno.test('a page that was already gone counts as removed', async () => {
  const run = await call({
    stored: [OLD_PAGE],
    ageMs: MONTHS_14,
    remove: () => Response.json({ statusCode: '404' }, { status: 400 }),
  });
  assert.equal(run.lines[1], '{"fn":"fuel-price-fetch","pruned":1,"left":0}');
});

Deno.test('a page stored lately is kept, by the time the storage gives for it', async () => {
  const run = await call({ stored: [OLD_PAGE], ageMs: 0 });
  assert.equal(run.files.has(OLD_PAGE), true);
});
