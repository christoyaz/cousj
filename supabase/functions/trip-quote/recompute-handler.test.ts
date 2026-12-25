// handler.ts, the recompute sweep (B36 part 5b; 03 §4.3, 04 §3.3.4): the signed internal wake runs it, never a
// member's token. A fake PostgREST and a fake OSRM: the header's check before anything, the order of the service
// calls (candidates, context, store, apply), one trip's failure leaving the others, the estimated trip not stored
// again, and that the answer and the log line hold counts only.
import assert from 'node:assert/strict';
import { signInternal } from '../_shared/internal-auth.ts';
import { OsrmError, type Osrm } from '../_shared/osrm.ts';
import { tripQuoteHandler, type TripQuoteConfig } from './handler.ts';
import { context, downOsrm, legOsrm, ME, STOP } from './edit-fixtures.ts';

const SECRET = 'x'.repeat(40);
const CONFIG: TripQuoteConfig = {
  supabaseUrl: 'http://kong:8000',
  publicKey: 'sb_publishable_fixture',
  serverKey: 'sb_secret_fixture',
  osrmUrl: undefined,
  internalSecret: SECRET,
};
const NOW = Date.parse('2026-10-05T10:00:00Z');
const T1 = '7a000000-0000-4000-8000-000000000001';
const T2 = '7a000000-0000-4000-8000-000000000002';
const T3 = '7a000000-0000-4000-8000-000000000003';
const QUOTE = 'a1000000-0000-4000-8000-000000000001';
const wake = (name = 'trip-quote', at = NOW) => signInternal(name, SECRET, Math.floor(at / 1000));

const ctxOf = (tripId: string, over: Record<string, unknown> = {}) => ({
  ...context({ trip_id: tripId }),
  driver_id: ME,
  route_status: 'stale',
  ...over,
});

interface Call {
  path: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}
type Answer = Response | ((body: Record<string, unknown>) => Response);
const ok = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function fakeApi(
  over: {
    candidates?: Answer;
    ctx?: Answer;
    store?: Answer;
    apply?: Answer;
  } = {},
) {
  const calls: Call[] = [];
  const fetcher = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    calls.push({
      path: url.pathname,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body,
    });
    const pick = (a: Answer | undefined, fallback: Response) =>
      typeof a === 'function' ? a(body) : (a ?? fallback);
    switch (url.pathname) {
      case '/rest/v1/rpc/recompute_candidates':
        return Promise.resolve(pick(over.candidates, ok([T1])));
      case '/rest/v1/rpc/recompute_context':
        return Promise.resolve(pick(over.ctx, ok(ctxOf(String(body.p_trip_id)))));
      case '/rest/v1/rpc/store_recompute_quote':
        return Promise.resolve(
          pick(over.store, ok({ quote_id: QUOTE, expires_at: '2026-10-05T10:15:00Z' })),
        );
      case '/rest/v1/rpc/apply_route_recompute':
        return Promise.resolve(pick(over.apply, ok({ applied: true, route_version: 4 })));
      default:
        return Promise.resolve(ok({ message: 'unexpected' }, 404));
    }
  };
  return { calls, fetcher };
}

async function sweep(
  api = fakeApi(),
  o: Osrm = legOsrm,
  header: string | null | undefined = undefined,
  config: TripQuoteConfig = CONFIG,
  extra: Record<string, string> = {},
) {
  const lines: string[] = [];
  const handler = tripQuoteHandler({
    config,
    fetch: api.fetcher,
    osrm: o,
    now: () => NOW,
    log: (line) => lines.push(line),
  });
  const headers: Record<string, string> = { 'content-type': 'application/json', ...extra };
  const value = header === undefined ? await wake() : header;
  if (value !== null) headers['x-internal-auth'] = value;
  const response = await handler(
    new Request('http://f/trip-quote', { method: 'POST', headers, body: '{}' }),
  );
  return {
    response,
    lines,
    calls: api.calls,
    json: (await response.json()) as Record<string, unknown>,
  };
}

Deno.test(
  'a signed wake runs the sweep: candidates, then each trip: context, store, apply, with the service key',
  async () => {
    const r = await sweep();
    assert.equal(r.response.status, 200);
    assert.deepEqual(
      r.calls.map((c) => c.path.split('/').pop()),
      [
        'recompute_candidates',
        'recompute_context',
        'store_recompute_quote',
        'apply_route_recompute',
      ],
    );
    for (const c of r.calls) {
      assert.equal(c.headers.apikey, 'sb_secret_fixture', 'the server key, never a member token');
      assert.equal(c.headers['content-profile'], 'svc');
      assert.equal(c.headers['x-internal-auth'], undefined, 'the wake header is not passed on');
    }
    assert.deepEqual(r.calls[0]!.body, { p_limit: 20 });
    assert.deepEqual(r.calls[1]!.body, { p_trip_id: T1 });
    const quote = r.calls[2]!.body.p_quote as Record<string, unknown>;
    assert.equal(quote.mode, 'recompute');
    assert.equal(quote.trip_id, T1);
    assert.equal(quote.requested_by, ME);
    assert.deepEqual(r.calls[3]!.body, { p_trip_id: T1, p_quote_id: QUOTE });
    assert.deepEqual(r.json, { candidates: 1, applied: 1, dropped: 0, skipped: 0, failed: 0 });
  },
);

Deno.test(
  'the quote keeps the pickup at its promise (DL-2) and the trip at its own departure',
  async () => {
    const faster: Osrm = {
      nearest: () => Promise.resolve(10),
      route: (points) => {
        const legs = points.slice(1).map(() => ({ distanceM: 1_000, durationS: 100 }));
        return Promise.resolve({ distanceM: 2_000, durationS: 200, legs, line: points });
      },
    };
    const r = await sweep(fakeApi(), faster);
    const stops = (r.calls[2]!.body.p_quote as { stops: { eta_at: string }[] }).stops;
    assert.deepEqual(
      stops.map((s) => s.eta_at),
      ['2026-10-06T04:00:00.000Z', '2026-10-06T04:13:20.000Z', '2026-10-06T04:16:00.000Z'],
    );
  },
);

Deno.test(
  'no signed header, or one that is not right: 403 forbidden, before any call, never the member path',
  async () => {
    const good = await wake();
    const cases: [string, string | null][] = [
      ['missing', null],
      ['empty', ''],
      ['malformed', 'v1:abc'],
      ['another function', await wake('notify-dispatch')],
      ['stale', await wake('trip-quote', NOW - 61_000)],
      ['future', await wake('trip-quote', NOW + 6_000)],
      ['bad signature', good.slice(0, -1) + (good.endsWith('0') ? '1' : '0')],
      ['another secret', await signInternal('trip-quote', 'y'.repeat(40), Math.floor(NOW / 1000))],
    ];
    for (const [label, header] of cases) {
      const api = fakeApi();
      // A bearer token beside a bad wake must not fall through to the member modes (no_secret aside).
      const r = await sweep(api, legOsrm, header, CONFIG, { authorization: 'Bearer abc.def.ghi' });
      if (header === null) {
        assert.equal(
          r.response.status,
          400,
          `${label}: no header is a member call (body {} has no mode)`,
        );
      } else {
        assert.equal(r.response.status, 403, label);
        assert.deepEqual(r.json, { code: 'forbidden' }, label);
      }
      assert.equal(api.calls.length, 0, `${label}: nothing called`);
    }
  },
);

Deno.test('a wake with no secret configured is a 500 not_configured, nothing called', async () => {
  for (const internalSecret of [undefined, '', 'short']) {
    const api = fakeApi();
    const r = await sweep(api, legOsrm, undefined, { ...CONFIG, internalSecret });
    assert.equal(r.response.status, 500);
    assert.deepEqual(r.json, { message: 'not_configured' });
    assert.equal(api.calls.length, 0);
  }
});

Deno.test(
  'a member cannot run the sweep: a body of {} with a bearer token and no wake header is a bad body',
  async () => {
    const api = fakeApi();
    const r = await sweep(api, legOsrm, null, CONFIG, { authorization: 'Bearer abc.def.ghi' });
    assert.equal(r.response.status, 400);
    assert.equal(api.calls.length, 0);
  },
);

Deno.test('an empty candidate list: nothing else is called, zero counts', async () => {
  const api = fakeApi({ candidates: ok([]) });
  const r = await sweep(api);
  assert.equal(api.calls.length, 1);
  assert.deepEqual(r.json, { candidates: 0, applied: 0, dropped: 0, skipped: 0, failed: 0 });
});

Deno.test('a candidates answer that is not a list of ids is a fault', async () => {
  for (const bad of [{ a: 1 }, ['nope'], [1], 'x', null]) {
    const r = await sweep(fakeApi({ candidates: ok(bad) }));
    assert.equal(r.response.status, 500, JSON.stringify(bad));
    assert.deepEqual(r.json, { message: 'internal' });
  }
});

Deno.test('an answer that is not applied is counted as dropped, whatever its reason', async () => {
  const api = fakeApi({ apply: ok({ applied: false, reason: 'stale' }) });
  const r = await sweep(api);
  assert.equal(r.response.status, 200);
  assert.deepEqual(r.json, { candidates: 1, applied: 0, dropped: 1, skipped: 0, failed: 0 });
});

Deno.test(
  'one trip failing leaves the others: counts, in order, and every trip is tried',
  async () => {
    const api = fakeApi({
      candidates: ok([T1, T2, T3]),
      ctx: (body) =>
        body.p_trip_id === T2
          ? ok({ message: 'boom' }, 500)
          : body.p_trip_id === T3
            ? ok({ code: 'PT409', message: 'invalid_state' }, 409)
            : ok(ctxOf(T1)),
    });
    const r = await sweep(api);
    assert.equal(r.response.status, 200);
    assert.deepEqual(r.json, { candidates: 3, applied: 1, dropped: 0, skipped: 1, failed: 1 });
    assert.deepEqual(
      api.calls.filter((c) => c.path.endsWith('recompute_context')).map((c) => c.body.p_trip_id),
      [T1, T2, T3],
    );
  },
);

Deno.test(
  "a context for another trip, or a store refusal, is that trip's failure, not the sweep's",
  async () => {
    const wrong = await sweep(fakeApi({ ctx: ok(ctxOf(T2)) }));
    assert.deepEqual(wrong.json, { candidates: 1, applied: 0, dropped: 0, skipped: 0, failed: 1 });
    const refused = await sweep(fakeApi({ store: ok({ message: 'invalid_input' }, 400) }));
    assert.deepEqual(refused.json, {
      candidates: 1,
      applied: 0,
      dropped: 0,
      skipped: 0,
      failed: 1,
    });
    const bad = await sweep(fakeApi({ store: ok({ nope: true }) }));
    assert.deepEqual(bad.json, { candidates: 1, applied: 0, dropped: 0, skipped: 0, failed: 1 });
  },
);

Deno.test(
  'OSRM still down and the route already estimated: nothing stored (no version churn)',
  async () => {
    const api = fakeApi({ ctx: ok(ctxOf(T1, { route_status: 'estimated' })) });
    const r = await sweep(api, downOsrm);
    assert.deepEqual(
      api.calls.map((c) => c.path.split('/').pop()),
      ['recompute_candidates', 'recompute_context'],
    );
    assert.deepEqual(r.json, { candidates: 1, applied: 0, dropped: 0, skipped: 1, failed: 0 });
  },
);

Deno.test(
  'OSRM down on a stale route: the estimate is stored and applied (the route is no longer stale)',
  async () => {
    const api = fakeApi();
    const r = await sweep(api, downOsrm);
    const quote = api.calls[2]!.body.p_quote as Record<string, unknown>;
    assert.equal(quote.estimated, true);
    assert.deepEqual(r.json, { candidates: 1, applied: 1, dropped: 0, skipped: 0, failed: 0 });
  },
);

Deno.test('OSRM back on an estimated route: a real route is stored and applied', async () => {
  const api = fakeApi({ ctx: ok(ctxOf(T1, { route_status: 'estimated' })) });
  const r = await sweep(api, legOsrm);
  assert.equal((api.calls[2]!.body.p_quote as Record<string, unknown>).estimated, false);
  assert.deepEqual(r.json, { candidates: 1, applied: 1, dropped: 0, skipped: 0, failed: 0 });
});

/** A sweep whose every service call takes `stepMs` on the handler's clock. */
async function timedSweep(ids: string[], stepMs: number, api = fakeApi({ candidates: ok(ids) })) {
  let t = NOW;
  const handler = tripQuoteHandler({
    config: CONFIG,
    fetch: (input, init) => {
      t += stepMs;
      return api.fetcher(input, init);
    },
    osrm: legOsrm,
    now: () => t,
    log: () => undefined,
  });
  const response = await handler(
    new Request('http://f/trip-quote', {
      method: 'POST',
      headers: {
        'x-internal-auth': await signInternal('trip-quote', SECRET, Math.floor(NOW / 1000)),
      },
      body: '{}',
    }),
  );
  return { response, calls: api.calls, json: (await response.json()) as Record<string, unknown> };
}

Deno.test('no new trip starts after 40 s of work: the rest wait for the next wake', async () => {
  // Every call takes 10 s: the list at 10 s, trip 1 at 20, 30, 40 s; at 40 s the budget is spent (>=, not >).
  const r = await timedSweep([T1, T2, T3], 10_000);
  assert.deepEqual(r.json, { candidates: 3, applied: 1, dropped: 0, skipped: 0, failed: 0 });
  assert.equal(r.calls.length, 4, 'the list and one trip: context, store, apply');
  // A quicker wake does all three.
  const quick = await timedSweep([T1, T2, T3], 1_000);
  assert.deepEqual(quick.json, { candidates: 3, applied: 3, dropped: 0, skipped: 0, failed: 0 });
});

Deno.test('a list of more than 20 ids is cut at 20, in order', async () => {
  const ids = Array.from(
    { length: 21 },
    (_, n) => `7a000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`,
  );
  const api = fakeApi({ candidates: ok(ids) });
  const r = await sweep(api);
  assert.equal(r.json.candidates, 20);
  const asked = api.calls
    .filter((c) => c.path.endsWith('recompute_context'))
    .map((c) => c.body.p_trip_id);
  assert.deepEqual(asked, ids.slice(0, 20));
});

Deno.test(
  "a trip refused with the function's own 404 or 409 is skipped; PostgREST's 404 is a failure",
  async () => {
    const mine = await sweep(fakeApi({ ctx: ok({ code: 'PT404', message: 'not_found' }, 404) }));
    assert.deepEqual(mine.json, { candidates: 1, applied: 0, dropped: 0, skipped: 1, failed: 0 });
    const theirs = await sweep(
      fakeApi({ ctx: ok({ code: 'PGRST202', message: 'no function' }, 404) }),
    );
    assert.deepEqual(theirs.json, { candidates: 1, applied: 0, dropped: 0, skipped: 0, failed: 1 });
    const other409 = await sweep(fakeApi({ ctx: ok({ code: '23505', message: 'x' }, 409) }));
    assert.deepEqual(other409.json, {
      candidates: 1,
      applied: 0,
      dropped: 0,
      skipped: 0,
      failed: 1,
    });
  },
);

Deno.test(
  'without the service URL or key a valid wake is a 500 not_configured, nothing called',
  async () => {
    for (const config of [
      { ...CONFIG, supabaseUrl: undefined },
      { ...CONFIG, supabaseUrl: '' },
      { ...CONFIG, serverKey: undefined },
      { ...CONFIG, serverKey: '' },
    ]) {
      const api = fakeApi();
      const r = await sweep(api, legOsrm, undefined, config);
      assert.equal(r.response.status, 500);
      assert.deepEqual(r.json, { message: 'not_configured' });
      assert.equal(api.calls.length, 0);
    }
  },
);

Deno.test('a store that finds the route moved (a lost race) is skipped, not failed', async () => {
  const lost = ok(
    {
      code: 'PT400',
      message: 'invalid_input',
      details: JSON.stringify({ field: 'route_version', rule: 'stale' }),
    },
    400,
  );
  const r = await sweep(fakeApi({ store: lost }));
  assert.deepEqual(r.json, { candidates: 1, applied: 0, dropped: 0, skipped: 1, failed: 0 });
  const other = ok(
    {
      code: 'PT400',
      message: 'invalid_input',
      details: JSON.stringify({ field: 'stops', rule: 'order' }),
    },
    400,
  );
  const bad = await sweep(fakeApi({ store: other }));
  assert.deepEqual(bad.json, { candidates: 1, applied: 0, dropped: 0, skipped: 0, failed: 1 });
});

Deno.test('OSRM down: a ready route is never replaced by an estimate', async () => {
  const api = fakeApi({ ctx: ok(ctxOf(T1, { route_status: 'ready' })) });
  const r = await sweep(api, downOsrm);
  assert.deepEqual(
    api.calls.map((c) => c.path.split('/').pop()),
    ['recompute_candidates', 'recompute_context'],
  );
  assert.deepEqual(r.json, { candidates: 1, applied: 0, dropped: 0, skipped: 1, failed: 0 });
});

Deno.test(
  'OSRM found down once: the other trips that are not stale do not ask it again in that wake',
  async () => {
    let routes = 0;
    const counting: Osrm = {
      nearest: downOsrm.nearest,
      route: (points) => {
        routes += 1;
        return downOsrm.route(points);
      },
    };
    const api = fakeApi({
      candidates: ok([T1, T2, T3]),
      ctx: (body) =>
        ok(
          ctxOf(String(body.p_trip_id), {
            route_status: body.p_trip_id === T3 ? 'stale' : 'estimated',
          }),
        ),
    });
    const r = await sweep(api, counting);
    assert.deepEqual(r.json, { candidates: 3, applied: 1, dropped: 0, skipped: 2, failed: 0 });
    assert.equal(
      routes,
      2,
      'T1 finds it down; T2 is not asked; the stale T3 still needs its estimate',
    );
  },
);

Deno.test(
  'OSRM found down by a stale trip: the estimated trips after it are not asked either',
  async () => {
    let routes = 0;
    const counting: Osrm = {
      nearest: downOsrm.nearest,
      route: (points) => {
        routes += 1;
        return downOsrm.route(points);
      },
    };
    const api = fakeApi({
      candidates: ok([T1, T2, T3]),
      ctx: (body) =>
        ok(
          ctxOf(String(body.p_trip_id), {
            route_status: body.p_trip_id === T1 ? 'stale' : 'estimated',
          }),
        ),
    });
    const r = await sweep(api, counting);
    assert.deepEqual(r.json, { candidates: 3, applied: 1, dropped: 0, skipped: 2, failed: 0 });
    assert.equal(routes, 1, 'the stale T1 finds it down; T2 and T3 are not asked');
  },
);

Deno.test(
  'a trip with no road route (OSRM up, no_route) does not make the wake think OSRM is down',
  async () => {
    let routes = 0;
    const picky: Osrm = {
      nearest: legOsrm.nearest,
      route: (points) => {
        routes += 1;
        // The first trip has no road; OSRM answers the others.
        return routes === 1 ? Promise.reject(new OsrmError('no_route')) : legOsrm.route(points);
      },
    };
    for (const route_status of ['estimated', 'ready']) {
      routes = 0;
      const api = fakeApi({
        candidates: ok([T1, T2, T3]),
        ctx: (body) => ok(ctxOf(String(body.p_trip_id), { route_status })),
      });
      const r = await sweep(api, picky);
      // 'ready' is the dataset refresh: the real answers replace the route, the one with no road waits.
      assert.deepEqual(
        r.json,
        { candidates: 3, applied: 2, dropped: 0, skipped: 1, failed: 0 },
        `${route_status}: the two trips with a road are applied`,
      );
      assert.equal(routes, 3, `${route_status}: OSRM is asked for every trip`);
    }
  },
);

Deno.test(
  'the answer and the one log line hold counts only: no id, coordinate or key',
  async () => {
    const r = await sweep();
    assert.equal(r.lines.length, 1);
    const text = r.lines[0]! + JSON.stringify(r.json);
    for (const secret of [T1, QUOTE, ME, STOP(1), '35.5', '33.9', SECRET, 'sb_secret_fixture'])
      assert.ok(!text.includes(secret), `${secret} must not be logged or answered`);
    assert.match(r.lines[0]!, /^trip-quote: recompute /);
  },
);
