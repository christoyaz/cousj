// media-sweep (review-log X1-10; B58): the signed header first; then only the names the database gives are deleted,
// from the avatars bucket, and only those the Storage API removed are reported done. Fictitious ids.
import assert from 'node:assert/strict';
import { signInternal } from '../_shared/internal-auth.ts';
import { sweepHandler } from './handler.ts';

const SECRET = 'test-secret-test-secret-test-secret';
const NOW = Date.parse('2026-12-24T12:00:00Z');
const A = '5b000000-0000-4000-8000-000000000001/0a000000-0000-4000-8000-000000000001.jpg';
const B = '5b000000-0000-4000-8000-000000000002/0a000000-0000-4000-8000-000000000002.jpg';

async function run(
  init: { due?: string[]; broken?: string; method?: string; header?: string | null } = {},
) {
  const calls: string[] = [];
  const done: unknown[] = [];
  const lines: string[] = [];
  const handler = sweepHandler({
    config: { secret: SECRET, supabaseUrl: 'http://kong.test:8000', serverKey: 'sb_secret_test' },
    now: () => NOW,
    log: (line) => lines.push(line),
    fetch: async (input, requestInit) => {
      const request = new Request(input, requestInit);
      const { pathname } = new URL(request.url);
      calls.push(`${request.method} ${pathname}`);
      if (pathname === '/rest/v1/rpc/photo_sweep_due') return Response.json(init.due ?? [A, B]);
      if (pathname === '/rest/v1/rpc/photo_sweep_done') {
        done.push(await request.json());
        return Response.json(1);
      }
      const broken = init.broken !== undefined && pathname.endsWith(init.broken);
      return new Response('{}', { status: broken ? 500 : 200 });
    },
  });
  const header =
    init.header === undefined ? await signInternal('media-sweep', SECRET, NOW / 1000) : init.header;
  const response = await handler(
    new Request('http://fn.test/media-sweep', {
      method: init.method ?? 'POST',
      headers: header === null ? {} : { 'x-internal-auth': header },
    }),
  );
  return { response, calls, done, lines };
}

Deno.test('deletes the due objects from the avatars bucket and reports them done', async () => {
  const { response, calls, done, lines } = await run();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { due: 2, removed: 2, failed: 0 });
  assert.deepEqual(calls, [
    'POST /rest/v1/rpc/photo_sweep_due',
    `DELETE /storage/v1/object/avatars/${A}`,
    `DELETE /storage/v1/object/avatars/${B}`,
    'POST /rest/v1/rpc/photo_sweep_done',
  ]);
  assert.deepEqual(done, [{ p_paths: [A, B] }]);
  assert.equal(lines.length, 1);
  assert.ok(!lines[0]?.includes('5b000000'));
});

Deno.test('an object the storage could not remove stays queued', async () => {
  const { response, done } = await run({ broken: B });
  assert.deepEqual(await response.json(), { due: 2, removed: 1, failed: 1 });
  assert.deepEqual(done, [{ p_paths: [A] }]);
});

Deno.test('nothing due: no delete and nothing reported', async () => {
  const { calls } = await run({ due: [] });
  assert.deepEqual(calls, ['POST /rest/v1/rpc/photo_sweep_due']);
});

Deno.test('a GET, a missing or a stale header touch nothing', async () => {
  const stale = await signInternal('media-sweep', SECRET, NOW / 1000 - 3600);
  for (const [init, status] of [
    [{ method: 'GET' }, 405],
    [{ header: null }, 403],
    [{ header: stale }, 403],
  ] as const) {
    const { response, calls } = await run(init);
    assert.equal(response.status, status);
    assert.deepEqual(calls, []);
  }
});
