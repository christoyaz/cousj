// handler.ts (B38b; 04 §5.6): the HTTP shell, with a fake PostgREST and a fake OSRM. Checks the order (the body, the
// member's own reads with the member's token, the driver and the active session, the throttle, OSRM), the error
// bodies, and that nothing logged or answered holds a coordinate, a token or an id.
import assert from 'node:assert/strict';
import type { OsrmLegs } from '../_shared/osrm.ts';
import { OsrmError } from '../_shared/osrm.ts';
import { etaLiveHandler, type EtaLiveConfig } from './handler.ts';

const CONFIG: EtaLiveConfig = {
  supabaseUrl: 'http://kong:8000',
  publicKey: 'sb_publishable_fixture',
  osrmUrl: undefined,
};
const DRIVER = 'd0000000-0000-4000-8000-000000000001';
const SESSION = 'a3a00000-0000-4000-8000-000000000001';
const SESSION_2 = 'a3a00000-0000-4000-8000-000000000002';
const TRIP = '7a000000-0000-4000-8000-000000000001';
const NOW = Date.parse('2026-12-18T07:00:00Z');
const b64 = (v: unknown) =>
  btoa(JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const tokenFor = (sub: string) => `Bearer eyJhbGciOiJFUzI1NiJ9.${b64({ sub })}.fixturesig`;
const TOKEN = tokenFor(DRIVER);

const SESSION_ROW = {
  trip_id: TRIP,
  driver_id: DRIVER,
  expires_at: '2026-12-18T08:00:00+00:00',
  ended_at: null,
};
const NAV = {
  trip_id: TRIP,
  direction: 'to_campus',
  tod_factor: 1.1,
  dwell_s: 60,
  stops: [
    { seq: 2, kind: 'pickup', label: 'Fixture A', lat: 33.95, lng: 35.6 },
    { seq: 3, kind: 'dropoff', label: 'Fixture B', lat: 33.94, lng: 35.59 },
    { seq: 4, kind: 'pickup', label: 'Fixture C', lat: 33.93, lng: 35.58 },
    { seq: null, kind: 'campus', label: 'CST Mar Roukoz', lat: 33.8654, lng: 35.5635 },
  ],
};

interface Call {
  method: string;
  path: string;
  search: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function fakeApi(over: { session?: Response; nav?: Response } = {}) {
  const calls: Call[] = [];
  const fetcher = ((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({
      method: init?.method ?? 'GET',
      path: url.pathname,
      search: url.search,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    });
    if (url.pathname === '/rest/v1/live_sessions')
      return Promise.resolve(over.session ?? Response.json([SESSION_ROW]));
    if (url.pathname === '/rest/v1/rpc/get_navigation_stops')
      return Promise.resolve(over.nav ?? Response.json(NAV));
    return Promise.resolve(new Response('no', { status: 404 }));
  }) as typeof fetch;
  return { calls, fetcher };
}

function fakeOsrm(durations: number[] | OsrmError = [301, 402, 503]) {
  const asked: [number, number][][] = [];
  const osrm: OsrmLegs = {
    legs: (points) => {
      asked.push(points);
      if (durations instanceof OsrmError) return Promise.reject(durations);
      return Promise.resolve(
        durations.slice(0, points.length - 1).map((durationS) => ({ distanceM: 1_000, durationS })),
      );
    },
  };
  return { osrm, asked };
}

const body = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    session_id: SESSION,
    pos: { lat: 33.923534, lng: 35.595124 },
    remaining_seqs: [2, 4],
    ...over,
  });

const post = (text: string, auth: string | null = TOKEN) =>
  new Request('http://fn/eta-live', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) },
    body: text,
  });

interface RunOptions {
  api?: ReturnType<typeof fakeApi>;
  osrm?: ReturnType<typeof fakeOsrm>;
  config?: EtaLiveConfig;
  clock?: { now: number };
}

function build(options: RunOptions = {}) {
  const api = options.api ?? fakeApi();
  const o = options.osrm ?? fakeOsrm();
  const clock = options.clock ?? { now: NOW };
  const logs: string[] = [];
  const handler = etaLiveHandler({
    config: options.config ?? CONFIG,
    fetch: api.fetcher,
    osrm: o.osrm,
    now: () => clock.now,
    log: (l) => logs.push(l),
  });
  return { handler, logs, calls: api.calls, asked: o.asked };
}

async function run(request: Request, options: RunOptions = {}) {
  const { handler, logs, calls, asked } = build(options);
  return { response: await handler(request), logs, calls, asked };
}

const errorOf = async (response: Response) => (await response.json()) as Record<string, string>;

Deno.test(
  'the driver of an active session gets the legs, in route order, after two reads with their own token',
  async () => {
    const { response, logs, calls, asked } = await run(post(body()));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      legs_s: [301, 402, 503],
      seqs: [2, 4, null],
      kinds: ['pickup', 'pickup', 'campus'],
      tod_factor: 1.1,
      dwell_s: 60,
    });
    assert.equal(calls.length, 2);
    const [read, stops] = calls;
    assert.equal(read!.method, 'GET');
    assert.equal(read!.path, '/rest/v1/live_sessions');
    assert.equal(
      read!.search,
      `?id=eq.${SESSION}&select=trip_id%2Cdriver_id%2Cexpires_at%2Cended_at`,
    );
    assert.equal(read!.headers['authorization'], TOKEN);
    assert.equal(read!.headers['apikey'], 'sb_publishable_fixture');
    assert.equal(stops!.method, 'POST');
    assert.equal(stops!.path, '/rest/v1/rpc/get_navigation_stops');
    assert.equal(stops!.headers['authorization'], TOKEN);
    assert.deepEqual(stops!.body, { p_trip_id: TRIP });
    // OSRM: the position (5 dp) first, then pickup A, pickup C, the campus
    assert.deepEqual(asked, [
      [
        [35.59512, 33.92353],
        [35.6, 33.95],
        [35.58, 33.93],
        [35.5635, 33.8654],
      ],
    ]);
    assert.deepEqual(logs, ['eta-live: ok 200']);
  },
);

Deno.test(
  'only the stops both sides still have are asked for; with none, OSRM is not called',
  async () => {
    const one = await run(post(body({ remaining_seqs: [4, 99] })), { osrm: fakeOsrm([111, 222]) });
    const answer = (await one.response.json()) as Record<string, unknown>;
    assert.deepEqual(
      [answer.legs_s, answer.seqs, answer.kinds],
      [
        [111, 222],
        [4, null],
        ['pickup', 'campus'],
      ],
    );
    assert.equal(one.asked[0]!.length, 3);
    const api = fakeApi({
      nav: Response.json({ ...NAV, direction: 'from_campus', stops: [NAV.stops[0]] }),
    });
    const { response, asked } = await run(post(body({ remaining_seqs: [] })), { api });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      legs_s: [],
      seqs: [],
      kinds: [],
      tod_factor: 1.1,
      dwell_s: 60,
    });
    assert.equal(asked.length, 0);
  },
);

Deno.test(
  "a member who is not the session's driver gets not_found, and nothing more is read or routed",
  async () => {
    // a booked passenger can read the session through RLS; the sub is theirs
    const other = tokenFor('d0000000-0000-4000-8000-000000000002');
    const { response, calls, asked, logs } = await run(post(body(), other));
    assert.equal(response.status, 404);
    const err = await errorOf(response);
    assert.equal(err.message, 'not_found');
    assert.equal(err.code, 'PT404');
    assert.equal(err.hint, 'errors.not_found');
    assert.equal(calls.length, 1);
    assert.equal(asked.length, 0);
    assert.deepEqual(logs, ['eta-live: not_found 404']);
  },
);

Deno.test('a session RLS hides (a stranger, or none) is not_found too', async () => {
  const { response, calls } = await run(post(body()), {
    api: fakeApi({ session: Response.json([]) }),
  });
  assert.equal(response.status, 404);
  assert.equal((await errorOf(response)).message, 'not_found');
  assert.equal(calls.length, 1);
});

Deno.test(
  'a token PostgREST refuses ends the call there: the sub of a forged token is never read',
  async () => {
    const forged = tokenFor(DRIVER);
    const api = fakeApi({
      session: Response.json(
        { code: 'PGRST301', message: 'JWSInvalidSignature', details: null, hint: null, extra: 'x' },
        { status: 401 },
      ),
    });
    const { response, calls, asked } = await run(post(body(), forged), { api });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {
      code: 'PGRST301',
      message: 'JWSInvalidSignature',
      details: null,
      hint: null,
    });
    assert.equal(calls.length, 1);
    assert.equal(asked.length, 0);
  },
);

Deno.test(
  'an ended session, or one past its expiry, is invalid_state and costs no routing',
  async () => {
    for (const row of [
      { ...SESSION_ROW, ended_at: '2026-12-18T06:59:00+00:00', end_reason: 'cap' },
      { ...SESSION_ROW, expires_at: '2026-12-18T07:00:00+00:00' },
    ]) {
      const { response, calls, asked } = await run(post(body()), {
        api: fakeApi({ session: Response.json([row]) }),
      });
      assert.equal(response.status, 409);
      const err = await errorOf(response);
      assert.equal(err.message, 'invalid_state');
      assert.deepEqual(JSON.parse(err.details!), { state: 'ended', allowed: ['active'] });
      assert.equal(calls.length, 1);
      assert.equal(asked.length, 0);
    }
  },
);

Deno.test(
  "the navigation read's refusals pass through; a shape it does not know is a fault",
  async () => {
    const refusedNav = await run(post(body()), {
      api: fakeApi({
        nav: Response.json(
          {
            code: 'PT409',
            message: 'invalid_state',
            details: '{"state":"completed"}',
            hint: 'errors.invalid_state',
          },
          { status: 409 },
        ),
      }),
    });
    assert.equal(refusedNav.response.status, 409);
    assert.equal((await errorOf(refusedNav.response)).message, 'invalid_state');
    assert.equal(refusedNav.asked.length, 0);

    const odd = await run(post(body()), { api: fakeApi({ nav: Response.json({ stops: 7 }) }) });
    assert.equal(odd.response.status, 500);
    assert.deepEqual(await odd.response.json(), { message: 'internal' });
    assert.deepEqual(odd.logs, ['eta-live: internal 500']);

    const oddSession = await run(post(body()), {
      api: fakeApi({ session: Response.json({ nope: true }) }),
    });
    assert.equal(oddSession.response.status, 500);
  },
);

Deno.test(
  'OSRM down or with no route is 503 route_unavailable: the device counts the last legs down itself',
  async () => {
    for (const kind of ['unavailable', 'no_route'] as const) {
      const { response, logs } = await run(post(body()), { osrm: fakeOsrm(new OsrmError(kind)) });
      assert.equal(response.status, 503);
      const err = await errorOf(response);
      assert.equal(err.message, 'route_unavailable');
      assert.equal(err.code, 'PT503');
      assert.deepEqual(logs, ['eta-live: route_unavailable 503']);
    }
  },
);

Deno.test(
  'a second call for one session inside the throttle is rate_limited; after it, or for another session, it is not',
  async () => {
    const clock = { now: NOW };
    const { handler, asked } = build({ clock });
    const call = (over: Record<string, unknown> = {}) => handler(post(body(over)));
    // a call refused before the routing does not start the interval
    const stranger = tokenFor('d0000000-0000-4000-8000-000000000002');
    assert.equal((await handler(post(body(), stranger))).status, 404);
    assert.equal((await call()).status, 200);
    clock.now = NOW + 4_000;
    const again = await call();
    assert.equal(again.status, 429);
    const err = await errorOf(again);
    assert.equal(err.message, 'rate_limited');
    assert.equal(err.code, 'PT429');
    assert.deepEqual(JSON.parse(err.details!), { limit: 'eta_live', retry_after_s: 1 });
    assert.equal(asked.length, 1);
    // another session's own call is not held back by this one's
    assert.equal((await call({ session_id: SESSION_2 })).status, 200);
    // the refused call did not move the interval: it ends 5 s after the routed one
    clock.now = NOW + 5_000;
    assert.equal((await call()).status, 200);
  },
);

Deno.test('the body is checked first: nothing is read for a bad one', async () => {
  const bad = [
    '{',
    '[]',
    body({ extra: 1 }),
    body({ session_id: 'x' }),
    body({ pos: { lat: 95, lng: 35 } }),
    body({ remaining_seqs: [1, 1] }),
  ];
  for (const text of bad) {
    const { response, calls } = await run(post(text));
    assert.equal(response.status, 400, text);
    assert.equal((await errorOf(response)).message, 'invalid_input');
    assert.equal(calls.length, 0);
  }
  const big = await run(post(' '.repeat(5_000)));
  assert.equal(big.response.status, 400);
  assert.deepEqual(JSON.parse((await errorOf(big.response)).details!), {
    field: 'body',
    rule: 'max_length',
  });
  // a stream with no declared length is cut at the cap too
  const stream = new Request('http://fn/eta-live', {
    method: 'POST',
    headers: { authorization: TOKEN },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(' '.repeat(3_000)));
        controller.enqueue(new TextEncoder().encode(' '.repeat(3_000)));
        controller.close();
      },
    }),
  });
  const streamed = await run(stream);
  assert.equal(streamed.response.status, 400);
  assert.equal(streamed.calls.length, 0);
});

Deno.test('only POST, only with a bearer token, only when configured', async () => {
  const get = await run(new Request('http://fn/eta-live', { method: 'GET' }));
  assert.equal(get.response.status, 405);
  assert.equal(get.calls.length, 0);
  for (const auth of [null, 'Basic abc', 'Bearer', 'Bearer a b']) {
    const { response, calls } = await run(post(body(), auth));
    assert.equal(response.status, 401, String(auth));
    assert.deepEqual(await response.json(), { message: 'unauthorized' });
    assert.equal(calls.length, 0);
  }
  for (const config of [
    { ...CONFIG, supabaseUrl: undefined },
    { ...CONFIG, publicKey: undefined },
    { ...CONFIG, publicKey: '' },
  ]) {
    const { response, calls } = await run(post(body()), { config });
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { message: 'not_configured' });
    assert.equal(calls.length, 0);
  }
});

Deno.test('nothing logged or answered holds a coordinate, a token or an id', async () => {
  const secret = [
    '33.92353',
    '35.59512',
    '33.923534',
    'fixturesig',
    SESSION,
    TRIP,
    DRIVER,
    '33.95',
  ];
  const outcomes = [
    await run(post(body())),
    await run(post(body(), tokenFor('d0000000-0000-4000-8000-000000000002'))),
    await run(post(body()), { osrm: fakeOsrm(new OsrmError('unavailable')) }),
    await run(post(body()), { api: fakeApi({ nav: Response.json({ stops: 7 }) }) }),
    await run(post('{')),
  ];
  for (const { logs, response } of outcomes) {
    const text = logs.join('\n') + (await response.clone().text());
    for (const s of secret) {
      // the success body holds only times and the device's own seqs
      assert.ok(!text.includes(s), `${s} in ${text}`);
    }
    assert.ok(logs.every((l) => /^eta-live: [a-z_]+ \d{3}$/.test(l)));
  }
});
