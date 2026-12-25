// search-trips (B30 part 2; 03 §4.4, 04 §2.5, §2.9): the member's own search_trips, then ONE trip-quote refine for the
// first ten rows, then the ranking. The function holds no service key: both reads carry the member's token. Whatever
// goes wrong with the refine, the answer is today's rows in today's order.
import assert from 'node:assert/strict';
import {
  REFINE_TIMEOUT_MS,
  SEARCH_TIMEOUT_MS,
  type SearchTripsConfig,
  searchTripsHandler,
} from './handler.ts';
import type { SearchRow } from './rank.ts';

const CAMPUS = '6c000000-0000-4000-8000-000000000001';
const TOKEN = 'Bearer member.token.value';
const CONFIG: SearchTripsConfig = {
  supabaseUrl: 'http://api.test',
  publicKey: 'pub-key',
  osrmUrl: 'http://osrm:5000',
};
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
    if (url.endsWith('/rest/v1/rpc/search_trips')) {
      return over.search?.clone() ?? Response.json(over.rows ?? []);
    }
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
  extra: { refineTimeoutMs?: number; searchTimeoutMs?: number } = {},
) {
  const logs: string[] = [];
  const handler = searchTripsHandler({
    config,
    fetch: api.fetcher,
    log: (l) => logs.push(l),
    ...extra,
  });
  return handler(post(text)).then((response) => ({
    response,
    logs,
    calls: api.calls,
  }));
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
    const out = (await response.json()) as {
      mode: string;
      results: Record<string, unknown>[];
    };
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
  assert.deepEqual(await response.json(), {
    mode: 'estimates_only',
    results: rows,
  });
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
  for (const [rows, kind] of [
    ['x', 'rows'],
    [{ a: 1 }, 'rows'],
    [many, 'rows'],
    [[{ trip_id: 'nope' }], 'row'],
    [[row(1), row(1)], 'row'],
  ] as const) {
    const { response, logs } = await run(body(), fake({ rows }));
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { message: 'internal' });
    assert.deepEqual(logs, [`search-trips: internal_${kind} 500`]);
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
  const handler = searchTripsHandler({
    config: CONFIG,
    fetch: api.fetcher,
    log: () => undefined,
  });
  assert.equal((await handler(new Request('http://fn.test/', { method: 'GET' }))).status, 405);
  assert.equal((await handler(post(body(), {}))).status, 401);
  assert.equal((await handler(post(body(), { authorization: 'Bearer a b' }))).status, 401);
  assert.equal((await handler(post('x'.repeat(5_000)))).status, 400);
  const bare = searchTripsHandler({
    config: { ...CONFIG, supabaseUrl: undefined },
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
  for (const line of logs) {
    for (const bad of ['33.9', '35.5', 'member.token', id(1), CAMPUS]) {
      assert.equal(line.includes(bad), false, bad);
    }
  }
});

Deno.test("the two calls together fit inside the client's 7 s for the function", () => {
  assert.ok(SEARCH_TIMEOUT_MS + REFINE_TIMEOUT_MS <= 7_000);
});

Deno.test('a refine answer with any one field wrong keeps the rows as they were', async () => {
  const good = refineAnswer([[1, 120]]).results[0]!;
  const rows = [row(0), row(1)];
  const bad: Record<string, unknown>[] = [
    { ...good, route_version: -1 },
    { ...good, route_version: 1.5 },
    { ...good, detour_s: '120' },
    { ...good, detour_s: -1 },
    { ...good, detour_min_display: 2.5 },
    { ...good, breaks_promise: 'no' },
    { ...good, trip_id: id(9) },
    { ...good, trip_id: 7 },
  ];
  for (const one of bad) {
    const api = fake({
      rows,
      refine: Response.json({ mode: 'refined', results: [one] }),
    });
    const { response } = await run(body(), api);
    assert.deepEqual(
      await response.json(),
      {
        mode: 'estimates_only',
        results: rows,
      },
      JSON.stringify(one),
    );
  }
  for (const answer of [
    { mode: 'other', results: [] },
    { results: [] },
    { mode: 'refined', results: Array.from({ length: 11 }, () => good) },
  ]) {
    const api = fake({ rows, refine: Response.json(answer) });
    const { response } = await run(body(), api);
    assert.deepEqual(await response.json(), {
      mode: 'estimates_only',
      results: rows,
    });
  }
});

Deno.test('a refine that is refused keeps the rows even when its body would parse', async () => {
  const rows = [row(0), row(1)];
  const api = fake({
    rows,
    refine: new Response(JSON.stringify(refineAnswer([[1, 120]])), {
      status: 500,
    }),
  });
  const { response } = await run(body(), api);
  assert.deepEqual(await response.json(), {
    mode: 'estimates_only',
    results: rows,
  });
});

Deno.test('a row without a departure or an integer time delta is a bare 500', async () => {
  for (const bad of [
    { ...row(0), departure_at: undefined },
    { ...row(0), departure_at: 5 },
    { ...row(0), time_delta_s: 1.5 },
    { ...row(0), time_delta_s: '0' },
  ]) {
    const { response } = await run(body(), fake({ rows: [bad] }));
    assert.equal(response.status, 500);
  }
});

Deno.test('the body size is capped with and without a content-length', async () => {
  const big = body({ local_time: 'x'.repeat(5000) });
  const withLength = await searchTripsHandler({
    config: CONFIG,
    fetch: fake().fetcher,
    log: () => {},
  })(post(big, { authorization: TOKEN, 'content-length': String(big.length) }));
  assert.equal(withLength.status, 400);
  assert.equal(
    JSON.parse(((await withLength.json()) as { details: string }).details).rule,
    'max_length',
  );
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(big));
      controller.close();
    },
  });
  const chunked = await searchTripsHandler({
    config: CONFIG,
    fetch: fake().fetcher,
    log: () => {},
  })(
    new Request('http://fn.test/search-trips', {
      method: 'POST',
      headers: { authorization: TOKEN },
      body: stream,
      // @ts-expect-error Deno needs duplex for a streamed body
      duplex: 'half',
    }),
  );
  assert.equal(chunked.status, 400);
  assert.equal(
    JSON.parse(((await chunked.json()) as { details: string }).details).rule,
    'max_length',
  );
});

Deno.test(
  'a missing key or url is not_configured; a trailing slash on the url is dropped',
  async () => {
    for (const config of [
      { ...CONFIG, publicKey: undefined },
      { ...CONFIG, publicKey: '' },
      { ...CONFIG, supabaseUrl: undefined },
    ]) {
      assert.equal((await run(body(), fake(), config)).response.status, 500);
    }
    const api = fake({ rows: [row(0)] });
    await run(body(), api, { ...CONFIG, supabaseUrl: 'http://api.test//' });
    assert.deepEqual(
      api.calls.map((c) => c.url),
      ['http://api.test/rest/v1/rpc/search_trips', 'http://api.test/functions/v1/trip-quote'],
    );
  },
);

Deno.test('a campus id in capitals is sent in lower case to both calls', async () => {
  const api = fake({ rows: [row(0)] });
  await run(body({ campus_id: CAMPUS.toUpperCase() }), api);
  assert.equal(api.calls[0]!.body.p_campus_id, CAMPUS);
  assert.equal(api.calls[1]!.body.campus_id, CAMPUS);
});

Deno.test('both calls carry a time limit', async () => {
  const signals: (AbortSignal | null | undefined)[] = [];
  const base = fake({ rows: [row(0)] });
  const watching = (async (input: string | URL | Request, init?: RequestInit) => {
    signals.push(init?.signal);
    return await base.fetcher(input, init);
  }) as typeof fetch;
  await run(body(), { fetcher: watching, calls: base.calls });
  assert.equal(signals.length, 2);
  assert.ok(signals.every((s) => s instanceof AbortSignal));
});

// The 24 Dec 2026 staging burst (04:57:39Z, 20 searches at once): 3 searches ended in 500 {"message":"internal"}
// after 2.25 to 2.32 s. The 2,000 ms limit on search_trips (AbortSignal.timeout) throws a TimeoutError, and the
// catch below turned every error into `internal`: a slow database looked like a bug, and the log said only
// "internal". A stall is now 504 upstream_timeout, logged as such; any other fault stays a 500 and the log names
// its kind (the error's class, never its text, which may hold a URL).
Deno.test(
  'a search that stalls past its limit is a 504 upstream_timeout, logged as one',
  async () => {
    const stalled = (async (_input: string | URL | Request, init?: RequestInit) =>
      await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })) as typeof fetch;
    const { response, logs, calls } = await run(body(), { fetcher: stalled, calls: [] }, CONFIG, {
      searchTimeoutMs: 20,
    });
    assert.equal(response.status, 504);
    assert.deepEqual(await response.json(), {
      code: 'PT504',
      message: 'upstream_timeout',
      details: null,
      hint: 'errors.upstream_timeout',
    });
    assert.deepEqual(logs, ['search-trips: upstream_timeout 504']);
    assert.deepEqual(calls, []);
  },
);

Deno.test(
  'routing on: the rows are sent to the refine; off (no OSRM_URL): no refine call at all',
  async () => {
    const rows = [row(1), row(2)];
    const on = fake({ rows });
    await run(body(), on);
    assert.deepEqual(
      on.calls.map((c) => c.url.split('/').pop()),
      ['search_trips', 'trip-quote'],
    );
    for (const osrmUrl of [undefined, '']) {
      const off = fake({ rows });
      const got = await run(body(), off, { ...CONFIG, osrmUrl });
      assert.equal(got.response.status, 200);
      assert.deepEqual(await got.response.json(), { mode: 'estimates_only', results: rows });
      assert.deepEqual(
        off.calls.map((c) => c.url.split('/').pop()),
        ['search_trips'],
      );
      assert.deepEqual(got.logs, ['search-trips: ok_estimates_only 200']);
    }
  },
);

Deno.test('a search whose answer body stalls past the limit is the same 504', async () => {
  const slowBody = ((_input: string | URL | Request, init?: RequestInit) => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        init?.signal?.addEventListener('abort', () => controller.error(init.signal?.reason));
      },
    });
    return Promise.resolve(new Response(stream, { status: 200 }));
  }) as typeof fetch;
  const { response, logs } = await run(body(), { fetcher: slowBody, calls: [] }, CONFIG, {
    searchTimeoutMs: 20,
  });
  assert.equal(response.status, 504);
  assert.deepEqual(logs, ['search-trips: upstream_timeout 504']);
});

Deno.test(
  'any other fault stays a bare 500 and the log names its kind, never its text',
  async () => {
    const broken = (() =>
      Promise.reject(new TypeError('connect ECONNREFUSED 10.0.0.9:8000'))) as typeof fetch;
    const net = await run(body(), { fetcher: broken, calls: [] });
    assert.equal(net.response.status, 500);
    assert.deepEqual(await net.response.json(), { message: 'internal' });
    assert.deepEqual(net.logs, ['search-trips: internal_TypeError 500']);
    const bad = await run(body(), fake({ rows: [{ trip_id: 'not-a-uuid' }] }));
    assert.equal(bad.response.status, 500);
    assert.deepEqual(bad.logs, ['search-trips: internal_row 500']);
    const many = await run(body(), fake({ rows: Array.from({ length: 21 }, (_, i) => row(i)) }));
    assert.deepEqual(many.logs, ['search-trips: internal_rows 500']);
    assert.ok(!JSON.stringify([net.logs, bad.logs]).includes('10.0.0.9'));
  },
);

Deno.test('a refusal whose error body stalls past the limit is the same 504', async () => {
  const slowRefusal = ((_input: string | URL | Request, init?: RequestInit) => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        init?.signal?.addEventListener('abort', () => controller.error(init.signal?.reason));
      },
    });
    return Promise.resolve(new Response(stream, { status: 429 }));
  }) as typeof fetch;
  const { response, logs } = await run(body(), { fetcher: slowRefusal, calls: [] }, CONFIG, {
    searchTimeoutMs: 20,
  });
  assert.equal(response.status, 504);
  assert.deepEqual(logs, ['search-trips: upstream_timeout 504']);
});

Deno.test('the log names an error class only when it is plain letters, else unknown', async () => {
  for (const name of ['Bad Name', 'Err0r', 'pin33.9,35.5', 'x'.repeat(41), '']) {
    const odd = (() => Promise.reject(Object.assign(new Error('x'), { name }))) as typeof fetch;
    const { logs } = await run(body(), { fetcher: odd, calls: [] });
    assert.deepEqual(logs, ['search-trips: internal_unknown 500']);
  }
});
