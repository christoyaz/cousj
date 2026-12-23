// export-sweep's HTTP shell and its Storage adapter (design 01 §4 row 16, §11; B43 part 7): the signed header first,
// the keep list from svc.export_sweep_keep through PostgREST's svc profile, the exports bucket through the Storage
// REST API at the configured address only. An in-memory Storage and PostgREST; fictitious values only.
import assert from 'node:assert/strict';
import { signInternal } from '../_shared/internal-auth.ts';
import { sweepHandler, type SweepConfig } from './handler.ts';
import { restStorage } from './storage.ts';

const SECRET = 'b43-handler-test-secret-0123456789abcdef';
const SERVER_KEY = 'b43-fictitious-server-key';
const NOW = 1_800_000_000_000;
const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const BASE = 'http://kong.test:8000';
const OLD = new Date(NOW - 3 * 24 * 3_600_000).toISOString();
const YOUNG = new Date(NOW - 5 * 60_000).toISOString();

function config(overrides: Partial<SweepConfig> = {}): SweepConfig {
  return { secret: SECRET, supabaseUrl: BASE, serverKey: SERVER_KEY, ...overrides };
}

/** PostgREST's svc.export_sweep_keep and the Storage API over a map of path to created_at. */
function backend(
  files: Map<string, string>,
  keep: string[],
  options: { keepStatus?: number } = {},
) {
  const calls: string[] = [];
  const handle = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    calls.push(`${request.method} ${url.host}${url.pathname}`);
    if (request.headers.get('apikey') !== SERVER_KEY) return new Response('{}', { status: 401 });
    if (url.pathname === '/rest/v1/rpc/export_sweep_keep') {
      if (request.headers.get('content-profile') !== 'svc')
        return new Response('{}', { status: 404 });
      return new Response(JSON.stringify(keep), { status: options.keepStatus ?? 200 });
    }
    if (url.pathname === '/storage/v1/object/list/exports' && request.method === 'POST') {
      const body = (await request.json()) as { prefix: string; limit: number; offset: number };
      const entries: { name: string; id: string | null; created_at: string | null }[] = [];
      if (body.prefix === '') {
        for (const folder of new Set([...files.keys()].map((path) => path.split('/')[0] ?? ''))) {
          entries.push({ name: folder, id: null, created_at: null });
        }
      } else {
        for (const [path, created] of files) {
          if (path.startsWith(`${body.prefix}/`)) {
            entries.push({
              name: path.slice(body.prefix.length + 1),
              id: `id-${path}`,
              created_at: created,
            });
          }
        }
      }
      return new Response(JSON.stringify(entries.slice(body.offset, body.offset + body.limit)), {
        status: 200,
      });
    }
    if (url.pathname.startsWith('/storage/v1/object/exports/') && request.method === 'DELETE') {
      const path = decodeURIComponent(url.pathname.slice('/storage/v1/object/exports/'.length));
      if (!files.delete(path)) return new Response('{}', { status: 404 });
      return new Response('{}', { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  return { calls, handle };
}

async function call(
  files: Map<string, string>,
  keep: string[],
  init: { method?: string; header?: string | null; cfg?: SweepConfig; keepStatus?: number } = {},
) {
  const store = backend(
    files,
    keep,
    init.keepStatus === undefined ? {} : { keepStatus: init.keepStatus },
  );
  const lines: string[] = [];
  const handler = sweepHandler({
    config: init.cfg ?? config(),
    now: () => NOW,
    fetch: (input, requestInit) => store.handle(new Request(input, requestInit)),
    log: (line) => lines.push(line),
  });
  const header =
    init.header === undefined
      ? await signInternal('export-sweep', SECRET, NOW / 1000)
      : init.header;
  const response = await handler(
    new Request('http://fn.test/export-sweep', {
      method: init.method ?? 'POST',
      headers: header === null ? {} : { 'x-internal-auth': header },
      body: init.method === 'GET' ? null : '{}',
    }),
  );
  return { response, calls: store.calls, lines };
}

Deno.test('removes the files of no ready export and answers with counts only', async () => {
  const files = new Map([
    [`${USER_A}/a.zip`, OLD],
    [`${USER_A}/b.zip`, OLD],
    [`${USER_B}/c.zip`, YOUNG],
  ]);
  const { response, lines, calls } = await call(files, [`${USER_A}/b.zip`]);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    listed: 3,
    kept: 1,
    young: 1,
    removed: 1,
    failed: 0,
    capped: false,
  });
  assert.deepEqual([...files.keys()].sort(), [`${USER_A}/b.zip`, `${USER_B}/c.zip`]);
  // Only the keep list and the exports bucket, at the configured address.
  for (const entry of calls)
    assert.match(
      entry,
      /^(POST|DELETE) kong\.test:8000\/(rest\/v1\/rpc\/export_sweep_keep|storage\/v1\/object\/(list\/)?exports)/,
    );
  // The one log line holds counts, never a path or an id.
  assert.equal(lines.length, 1);
  assert.ok(!lines[0]?.includes(USER_A));
  assert.ok(!lines[0]?.includes('.zip'));
});

Deno.test(
  'answers 405 to a GET, 403 to a missing, wrong or stale header, and touches nothing',
  async () => {
    const files = new Map([[`${USER_A}/a.zip`, OLD]]);
    const get = await call(files, [], { method: 'GET' });
    assert.equal(get.response.status, 405);
    for (const header of [
      null,
      'v1:1:' + '0'.repeat(64),
      await signInternal('notify-dispatch', SECRET, NOW / 1000),
      await signInternal('export-sweep', SECRET, NOW / 1000 - 3600),
    ]) {
      const result = await call(files, [], { header });
      assert.equal(result.response.status, 403);
      assert.deepEqual(result.calls, []);
    }
    assert.equal(files.size, 1);
  },
);

Deno.test(
  'is not configured without its secret, the address or the key: 500, nothing touched',
  async () => {
    for (const cfg of [
      config({ secret: undefined }),
      config({ secret: 'short' }),
      config({ supabaseUrl: undefined }),
      config({ serverKey: undefined }),
    ]) {
      const files = new Map([[`${USER_A}/a.zip`, OLD]]);
      const { response, calls } = await call(files, [], { cfg });
      assert.equal(response.status, 500);
      assert.deepEqual(calls, []);
      assert.equal(files.size, 1);
    }
  },
);

Deno.test('removes nothing and answers 502 when the keep list cannot be read', async () => {
  const files = new Map([[`${USER_A}/a.zip`, OLD]]);
  const { response, calls } = await call(files, [], { keepStatus: 500 });
  assert.equal(response.status, 502);
  assert.equal(files.size, 1);
  assert.ok(calls.every((entry) => !entry.startsWith('DELETE')));
});

Deno.test('the adapter pages through a folder and tells a folder from a file', async () => {
  const files = new Map<string, string>();
  for (let index = 0; index < 230; index += 1)
    files.set(`${USER_A}/${String(index).padStart(4, '0')}.zip`, OLD);
  const store = backend(files, []);
  const storage = restStorage({
    url: BASE,
    key: SERVER_KEY,
    fetch: (input, init) => store.handle(new Request(input, init)),
  });
  assert.deepEqual(await storage.folders(), [USER_A]);
  const objects = await storage.objects(USER_A);
  assert.equal(objects.length, 230);
  assert.equal(objects[0]?.createdAt, NOW - 3 * 24 * 3_600_000);
});

Deno.test(
  'the adapter encodes a path, counts a file already gone as removed, and a server fault as not',
  async () => {
    const files = new Map([[`${USER_A}/with space.zip`, OLD]]);
    const store = backend(files, []);
    const storage = restStorage({
      url: BASE,
      key: SERVER_KEY,
      fetch: (input, init) => store.handle(new Request(input, init)),
    });
    assert.equal(await storage.remove(`${USER_A}/with space.zip`), true);
    assert.equal(files.size, 0);
    assert.equal(await storage.remove(`${USER_A}/with space.zip`), true);
    const broken = restStorage({
      url: BASE,
      key: SERVER_KEY,
      fetch: () => Promise.resolve(new Response('{}', { status: 500 })),
    });
    assert.equal(await broken.remove(`${USER_A}/x.zip`), false);
    // Storage answers a file that is not there with HTTP 400 and statusCode "404" in the body (local stack, 22 Dec 2026).
    const answers = (status: number, body: string) =>
      restStorage({
        url: BASE,
        key: SERVER_KEY,
        fetch: () => Promise.resolve(new Response(body, { status })),
      });
    assert.equal(
      await answers(
        400,
        '{"statusCode":"404","error":"not_found","message":"Object not found"}',
      ).remove(`${USER_A}/x.zip`),
      true,
    );
    assert.equal(
      await answers(400, '{"statusCode":"400","error":"bad"}').remove(`${USER_A}/x.zip`),
      false,
    );
    assert.equal(await answers(400, 'not json').remove(`${USER_A}/x.zip`), false);
  },
);

Deno.test(
  'the adapter skips a top-level file, reads a nested folder as no file, and keeps an odd date as unknown',
  async () => {
    const listing = (prefix: string): unknown[] =>
      prefix === ''
        ? [
            { name: USER_A, id: null, created_at: null },
            { name: 'stray.zip', id: 'id-stray', created_at: OLD },
          ]
        : [
            { name: 'good.zip', id: 'id-good', created_at: OLD },
            { name: 'nested', id: null, created_at: null },
            { name: 'bad-date.zip', id: 'id-bad', created_at: 'not a date' },
            { name: 'no-date.zip', id: 'id-none', created_at: null },
          ];
    const storage = restStorage({
      url: BASE,
      key: SERVER_KEY,
      fetch: async (input, init) => {
        const body = (await new Request(input, init).json()) as { prefix: string };
        return new Response(JSON.stringify(listing(body.prefix)), { status: 200 });
      },
    });
    assert.deepEqual(await storage.folders(), [USER_A]);
    assert.deepEqual(await storage.objects(USER_A), [
      { name: 'good.zip', createdAt: NOW - 3 * 24 * 3_600_000 },
      { name: 'bad-date.zip', createdAt: null },
      { name: 'no-date.zip', createdAt: null },
    ]);
  },
);

Deno.test(
  'the adapter encodes each segment of a path, so a name cannot end the path or start a query',
  async () => {
    const urls: string[] = [];
    const storage = restStorage({
      url: BASE,
      key: SERVER_KEY,
      fetch: (input) => {
        urls.push(new Request(input).url);
        return Promise.resolve(new Response('{}', { status: 200 }));
      },
    });
    await storage.remove(`${USER_A}/x.zip?y#z%41`);
    assert.equal(urls[0], `${BASE}/storage/v1/object/exports/${USER_A}/x.zip%3Fy%23z%2541`);
  },
);
