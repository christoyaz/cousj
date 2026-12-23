// search-trips (B30 part 2; 03 §4.4, 04 §2.5, §2.9): the member's own search_trips, then ONE trip-quote refine for the
// first ten rows, then the ranking. The function holds no service key: both reads carry the member's token. Whatever
// goes wrong with the refine, the answer is today's rows in today's order.
import assert from 'node:assert/strict';
import { searchTripsHandler, type SearchTripsConfig } from './handler.ts';
import type { SearchRow } from './rank.ts';

const CAMPUS = '6c000000-0000-4000-8000-000000000001';
const TOKEN = 'Bearer member.token.value';
const CONFIG: SearchTripsConfig = { supabaseUrl: 'http://api.test', publicKey: 'pub-key' };
const id = (n: number) => `7a000000-0000-4000-8000-0000000000${String(10 + n)}`;
const row = (n: number, over: Partial<SearchRow> = {}): SearchRow => ({
  trip_id: id(n),
  departure_at: '2026-10-06T04:00:00+00:00',
  time_delta_s: 0,
  est_detour_s: 100 + n,
  ...over,
});

const body = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    direction: 'to_campus',
    campus_id: CAMPUS,
    pin: { lat: 33.923534, lng: 35.595124 },
    local_date: '2026-10-06',
    local_time: '08:00',
    ...over,
  });
const post = (text: string, headers: Record<string, string> = { authorization: TOKEN }) =>
  new Request('http://fn.test/search-trips', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: text,
  });

interface Call {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}
interface Fake {
  rows?: unknown;
  search?: Response;
  refine?: Response | (() => Promise<Response>);
}
function fake(over: Fake = {}) {
  const calls: Call[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({
      url,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    });
    if (url.endsWith('/rest/v1/rpc/search_trips'))
      return over.search?.clone() ?? Response.json(over.rows ?? []);
    if (url.endsWith('/functions/v1/trip-quote')) {
      const r = over.refine;
      if (typeof r === 'function') return await r();
      return r?.clone() ?? Response.json({ mode: 'estimates_only', results: [] });
    }
    throw new Error(`unexpected ${url}`);
  }) as typeof fetch;
  return { fetcher, calls };
}
function run(
  text: string,
  api = fake(),
  config = CONFIG,
  extra: { refineTimeoutMs?: number } = {},
) {
  const logs: string[] = [];
  const handler = searchTripsHandler({
    config,
    fetch: api.fetcher,
    log: (l) => logs.push(l),
    ...extra,
  });
  return handler(post(text)).then((response) => ({ response, logs, calls: api.calls }));
}
const refineAnswer = (list: [number, number][]) => ({
  mode: 'refined',
  results: list.map(([n, d]) => ({
    trip_id: id(n),
    route_version: 1,
    detour_s: d,
    detour_min_display: Math.ceil(d / 60),
    breaks_promise: false,
  })),
});

Deno.test(
  "a search: the member's search_trips, one refine for the first ten, the refined ranking",
  async () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(i));
    const api = fake({
      rows,
      refine: Response.json(
        refineAnswer([
          [3, 360],
          [1, 120],
          [2, 120],
        ]),
      ),
    });
    const { response, logs, calls } = await run(body(), api);
    assert.equal(response.status, 200);
    const out = (await response.json()) as { mode: string; results: Record<string, unknown>[] };
    assert.equal(out.mode, 'refined');
    assert.deepEqual(
      out.results.map((r) => r.trip_id),
      [id(1), id(2), id(3), id(10), id(11)],
    );
    assert.equal(out.results[0]!.detour_s, 120);
    assert.equal(out.results[0]!.est_detour_s, 101);
    // two calls, both as the member: PostgREST first, then trip-quote
    assert.deepEqual(
      calls.map((c) => c.url),
      ['http://api.test/rest/v1/rpc/search_trips', 'http://api.test/functions/v1/trip-quote'],
    );
    for (const c of calls) {
      assert.equal(c.headers.authorization, TOKEN);
      assert.equal(c.headers.apikey, 'pub-key');
    }
    assert.deepEqual(calls[0]!.body, {
      p_direction: 'to_campus',
      p_campus_id: CAMPUS,
      p_pin_lat: 33.92353,
      p_pin_lng: 35.59512,
      p_local_date: '2026-10-06',
      p_local_time: '08:00',
    });
    assert.deepEqual(calls[1]!.body, {
      mode: 'refine',
      campus_id: CAMPUS,
      direction: 'to_campus',
      point: { lat: 33.92353, lng: 35.59512 },
      trip_ids: rows.slice(0, 10).map((r) => r.trip_id),
    });
    assert.deepEqual(logs, ['search-trips: ok 200']);
  },
);

Deno.test(
  "the refine failing in any way keeps today's rows in today's order, byte for byte",
  async () => {
    const rows = [row(3), row(1), row(2)];
    const expected = JSON.stringify({ mode: 'estimates_only', results: rows });
    const cases: [string, Fake['refine']][] = [
      ['an estimates_only answer', Response.json({ mode: 'estimates_only', results: [] })],
      ['a 500', Response.json({ message: 'internal' }, { status: 500 })],
      ['a 429', Response.json({ message: 'rate_limited' }, { status: 429 })],
      ['a 404 (not deployed yet)', new Response('not found', { status: 404 })],
      ['a body that is not JSON', new Response('<html>', { status: 200 })],
      ['a body of the wrong shape', Response.json({ mode: 'refined', results: 'x' })],
      ['a result of an id that was not asked', Response.json(refineAnswer([[9, 120]]))],
      ['a network fault', () => Promise.reject(new TypeError('network'))],
    ];
    for (const [what, refine] of cases) {
      const { response, logs } = await run(body(), fake({ rows, refine }));
      assert.equal(response.status, 200, what);
      assert.equal(await response.text(), expected, what);
      assert.deepEqual(logs, ['search-trips: ok_estimates_only 200'], what);
    }
  },
);

Deno.test('a refine that stalls is given up at its budget', async () => {
  const rows = [row(2), row(1)];
  const stalled = () => new Promise<Response>(() => undefined);
  const { response } = await run(body(), fake({ rows, refine: stalled }), CONFIG, {
    refineTimeoutMs: 20,
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { mode: 'estimates_only', results: rows });
});

Deno.test('no row, no refine call', async () => {
  const { response, calls } = await run(body(), fake({ rows: [] }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { mode: 'refined', results: [] });
  assert.equal(calls.length, 1);
});

Deno.test(
  "a refusal of the member's own call goes back as it is, four fields only, and nothing else is read",
  async () => {
    const search = Response.json(
      {
        code: 'PT403',
        message: 'account_inactive',
        details: null,
        hint: 'errors.account_inactive',
        extra: 'x',
      },
      { status: 403 },
    );
    const { response, calls } = await run(body(), fake({ search }));
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), {
      code: 'PT403',
      message: 'account_inactive',
      details: null,
      hint: 'errors.account_inactive',
    });
    assert.equal(calls.length, 1);
  },
);

Deno.test('an answer that is not a list of at most twenty rows is a bare 500', async () => {
  const many = Array.from({ length: 21 }, (_, i) => row(i));
  for (const rows of ['x', { a: 1 }, many, [{ trip_id: 'nope' }], [row(1), row(1)]]) {
    const { response, logs } = await run(body(), fake({ rows }));
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { message: 'internal' });
    assert.deepEqual(logs, ['search-trips: internal 500']);
  }
});

Deno.test('the body is checked before any call: exactly five keys, in their shapes', async () => {
  for (const [text, field, rule] of [
    [body({ extra: 1 }), 'extra', 'unknown_key'],
    [body({ direction: 'sideways' }), 'direction', 'one_of'],
    [body({ campus_id: 'x' }), 'campus_id', 'uuid'],
    [body({ pin: { lat: 91, lng: 35.5 } }), 'pin', 'lat_lng'],
    [body({ pin: { lat: 33.9, lng: 181 } }), 'pin', 'lat_lng'],
    [body({ pin: { lat: 33.9, lng: 35.5, alt: 1 } }), 'pin', 'lat_lng'],
    [body({ pin: undefined }), 'pin', 'lat_lng'],
    [body({ local_date: '2026-02-30' }), 'local_date', 'date'],
    [body({ local_date: '06/10/2026' }), 'local_date', 'date'],
    [body({ local_time: '24:00' }), 'local_time', 'time'],
    [body({ local_time: '8:00' }), 'local_time', 'time'],
    ['[]', 'body', 'object'],
    ['{', 'body', 'json'],
  ] as const) {
    const { response, calls } = await run(text);
    assert.equal(response.status, 400, `${field} ${rule}`);
    const out = (await response.json()) as Record<string, string>;
    assert.deepEqual(JSON.parse(out.details!), { field, rule });
    assert.equal(calls.length, 0);
  }
});

Deno.test('method, token, size and configuration come before anything else', async () => {
  const api = fake();
  const handler = searchTripsHandler({ config: CONFIG, fetch: api.fetcher, log: () => undefined });
  assert.equal((await handler(new Request('http://fn.test/', { method: 'GET' }))).status, 405);
  assert.equal((await handler(post(body(), {}))).status, 401);
  assert.equal((await handler(post(body(), { authorization: 'Bearer a b' }))).status, 401);
  assert.equal((await handler(post('x'.repeat(5_000)))).status, 400);
  const bare = searchTripsHandler({
    config: { supabaseUrl: undefined, publicKey: 'k' },
    fetch: api.fetcher,
    log: () => undefined,
  });
  assert.equal((await bare(post(body()))).status, 500);
  assert.equal(api.calls.length, 0);
});

Deno.test('a log line never holds a pin, a token or a trip', async () => {
  const rows = [row(1)];
  const { logs } = await run(
    body(),
    fake({ rows, refine: Response.json(refineAnswer([[1, 120]])) }),
  );
  for (const line of logs)
    for (const bad of ['33.9', '35.5', 'member.token', id(1), CAMPUS])
      assert.equal(line.includes(bad), false, bad);
});
