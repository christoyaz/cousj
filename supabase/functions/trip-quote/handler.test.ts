// handler.ts (B15 part 3d; 03 §4.3): the HTTP shell, with a fake PostgREST and a fake OSRM. Checks the order (the
// body, the member's own call, the context, the store), whose key each call carries, the error bodies, and that
// the one log line never holds a coordinate.
import assert from 'node:assert/strict';
import { OsrmError, type Osrm, type OsrmCell, type OsrmMatrix } from '../_shared/osrm.ts';
import { REFINE_BUDGET_MS, tripQuoteHandler, type TripQuoteConfig } from './handler.ts';
import type { PinRouter } from './pin.ts';

const CONFIG: TripQuoteConfig = {
  supabaseUrl: 'http://kong:8000',
  publicKey: 'sb_publishable_fixture',
  serverKey: 'sb_secret_fixture',
  osrmUrl: undefined,
};
const ME = '5b000000-0000-4000-8000-000000000001';
const CAMPUS = 'c0000000-0000-4000-8000-000000000001';
const NOW = Date.parse('2026-10-05T10:00:00Z');
const TOKEN = 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.sig';
const TRIP = '7a000000-0000-4000-8000-000000000001';
const REQ = '9e000000-0000-4000-8000-000000000001';
// svc.insert_quote_context's answer for a trip with no rider yet (B15 part 5b).
const INSERT_CTX = {
  campus: { point: [35.5635, 33.8654], label: 'CST Mar Roukoz' },
  settings: {
    tod_factors: { windows: [], otherwise: 1 },
    slice_s: 900,
    dwell_s: 60,
    max_snap_m: 500,
    min_distance_m: 1000,
    simplify_tolerance_m: 10,
    dataset_version: 'unset',
  },
  holidays: [],
  trip_id: TRIP,
  route_version: 1,
  direction: 'to_campus',
  departure_at: '2026-10-06T04:00:00+00:00',
  latest_arrival_at: '2026-10-06T05:00:00+00:00',
  route_distance_m: 15_000,
  route_duration_s: 1_500,
  stops: [
    {
      id: '50000000-0000-4000-8000-000000000000',
      seq: 0,
      kind: 'origin',
      point: [35.6, 33.95],
      label: 'Fixture O',
      planned_eta_at: '2026-10-06T04:00:00+00:00',
      promised_at: null,
      leg_distance_m: null,
      leg_duration_s: null,
    },
    {
      id: '50000000-0000-4000-8000-000000000009',
      seq: 1,
      kind: 'destination',
      point: [35.5635, 33.8654],
      label: 'CST Mar Roukoz',
      planned_eta_at: '2026-10-06T04:25:00+00:00',
      promised_at: null,
      leg_distance_m: 15_000,
      leg_duration_s: 1_500,
    },
  ],
  request: { id: REQ, point: [35.595, 33.935], label: 'Fixture Pickup' },
};

// svc.refine_context's answer: the settings and the trips once, no request (B30 part 1b). Public points only, and no
// stored leg, route total or planned time: the read does not send them.
const REFINE_CTX = {
  campus: INSERT_CTX.campus,
  settings: { ...INSERT_CTX.settings, max_detour_s: 1200, detour_bucket_s: 120 },
  holidays: [],
  trips: [
    {
      trip_id: TRIP,
      route_version: INSERT_CTX.route_version,
      direction: INSERT_CTX.direction,
      departure_at: INSERT_CTX.departure_at,
      latest_arrival_at: INSERT_CTX.latest_arrival_at,
      route_distance_m: null,
      route_duration_s: null,
      stops: INSERT_CTX.stops.map((x) => ({
        ...x,
        planned_eta_at: null,
        leg_distance_m: null,
        leg_duration_s: null,
      })),
    },
  ],
};

const PIN = '9e000000-0000-4000-8000-000000000002';
// svc.invite_quote_context's answer: the same trip, the pin as the new stop with its area's locality, the bucket.
const INVITE_CTX = {
  ...INSERT_CTX,
  detour_bucket_s: 120,
  request: { id: PIN, point: [35.595, 33.935], label: 'Dbayeh' },
};

// svc.edit_quote_context's answer: the insert context's trip and stops, no request (B36 part 3c).
const { request: _request, ...EDIT_CTX } = INSERT_CTX;

interface Call {
  path: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function fakeApi(
  over: {
    begin?: Response;
    ctx?: Response;
    store?: Response;
    beginInsert?: Response;
    insertCtx?: Response;
    beginInvite?: Response;
    beginInviteForRequest?: Response;
    inviteCtx?: Response;
    pinCtx?: Response;
    refineCtx?: Response;
    beginEdit?: Response;
    editCtx?: Response;
    storeEdit?: Response;
  } = {},
) {
  const calls: Call[] = [];
  const respond = (input: string | URL | Request, init?: RequestInit): Response => {
    const url = new URL(String(input));
    calls.push({
      path: url.pathname,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    });
    switch (url.pathname) {
      case '/rest/v1/rpc/begin_trip_quote':
        return over.begin ?? Response.json({ requested_by: ME });
      case '/rest/v1/rpc/quote_context':
        return (
          over.ctx ??
          Response.json({
            campus: { point: [35.5635, 33.8654], label: 'CST Mar Roukoz' },
            home_label: 'Fixture Near',
            settings: {
              tod_factors: { windows: [], otherwise: 1.05 },
              slice_s: 900,
              dwell_s: 60,
              max_snap_m: 500,
              min_distance_m: 1000,
              simplify_tolerance_m: 10,
              dataset_version: 'unset',
            },
            holidays: [],
          })
        );
      case '/rest/v1/rpc/begin_insert_quote':
        return over.beginInsert ?? Response.json({ requested_by: ME, trip_id: TRIP });
      case '/rest/v1/rpc/insert_quote_context':
        return over.insertCtx ?? Response.json(INSERT_CTX);
      case '/rest/v1/rpc/begin_invite_quote':
        return over.beginInvite ?? Response.json({ requested_by: ME, trip_id: TRIP, pin_id: PIN });
      case '/rest/v1/rpc/begin_invite_quote_for_request':
        return (
          over.beginInviteForRequest ??
          Response.json({ requested_by: ME, trip_id: TRIP, pin_id: PIN })
        );
      case '/rest/v1/rpc/invite_quote_context':
        return over.inviteCtx ?? Response.json(INVITE_CTX);
      case '/rest/v1/rpc/refine_context':
        return over.refineCtx ?? Response.json(REFINE_CTX);
      case '/rest/v1/rpc/pin_context':
        return (
          over.pinCtx ??
          Response.json({
            campus: { point: [35.5635, 33.8654], label: 'CST Mar Roukoz' },
            place_label: 'Fixture Near',
            settings: { max_snap_m: 500 },
            places: [
              {
                place_id: 'p0000000-0000-4000-8000-00000000000a',
                name: 'Fixture corner',
                point: [35.6, 33.925],
                distance_m: 450,
              },
            ],
          })
        );
      case '/rest/v1/rpc/begin_edit_quote':
        return over.beginEdit ?? Response.json({ requested_by: ME, trip_id: TRIP });
      case '/rest/v1/rpc/edit_quote_context':
        return over.editCtx ?? Response.json(EDIT_CTX);
      case '/rest/v1/rpc/store_edit_quote':
        return (
          over.storeEdit ??
          Response.json({
            quote_id: 'q0000000-0000-4000-8000-0000000000e1',
            expires_at: '2026-10-05T10:10:00+00:00',
          })
        );
      case '/rest/v1/rpc/store_route_quote':
        return (
          over.store ??
          Response.json({
            quote_id: 'q0000000-0000-4000-8000-000000000001',
            expires_at: '2026-10-05T10:10:00+00:00',
          })
        );
      default:
        return new Response('no', { status: 404 });
    }
  };
  const fetcher = ((input: string | URL | Request, init?: RequestInit) =>
    Promise.resolve(respond(input, init))) as typeof fetch;
  return { calls, fetcher };
}

const osrm: Osrm = {
  nearest: () => Promise.resolve(10),
  route: (points) =>
    Promise.resolve({
      distanceM: 9_000,
      durationS: 700,
      legs: [{ distanceM: 9_000, durationS: 700 }],
      line: points,
    }),
};

const body = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    mode: 'publish',
    campus_id: CAMPUS,
    direction: 'to_campus',
    point: { lat: 33.923534, lng: 35.595124 },
    departure_at: '2026-10-06T07:20:00+03:00',
    ...over,
  });

function run(
  request: Request,
  api = fakeApi(),
  config: TripQuoteConfig = CONFIG,
): Promise<{ response: Response; logs: string[]; calls: Call[] }> {
  const logs: string[] = [];
  const handler = tripQuoteHandler({
    config,
    fetch: api.fetcher,
    osrm,
    now: () => NOW,
    log: (l) => logs.push(l),
  });
  return handler(request).then((response) => ({ response, logs, calls: api.calls }));
}

const post = (text: string, auth: string | null = TOKEN) =>
  new Request('http://fn/trip-quote', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) },
    body: text,
  });

Deno.test(
  'a publish quote: the member call with the member token, then svc with the server key, then the answer',
  async () => {
    const { response, logs, calls } = await run(post(body()));
    assert.equal(response.status, 200);
    const out = (await response.json()) as Record<string, unknown>;
    assert.deepEqual(Object.keys(out).sort(), [
      'arrival_at',
      'campus_eta_at',
      'distance_m',
      'duration_s',
      'estimated',
      'expires_at',
      'quote_id',
      'route',
    ]);
    assert.equal(out.quote_id, 'q0000000-0000-4000-8000-000000000001');
    assert.equal(out.duration_s, 700);
    assert.deepEqual(
      calls.map((c) => c.path),
      [
        '/rest/v1/rpc/begin_trip_quote',
        '/rest/v1/rpc/quote_context',
        '/rest/v1/rpc/store_route_quote',
      ],
    );
    const [begin, ctx, store] = calls as [Call, Call, Call];
    assert.equal(begin.headers.authorization, TOKEN);
    assert.equal(begin.headers.apikey, 'sb_publishable_fixture');
    assert.deepEqual(begin.body, {
      p_mode: 'publish',
      p_campus_id: CAMPUS,
      p_direction: 'to_campus',
      p_pin_lat: 33.92353,
      p_pin_lng: 35.59512,
    });
    for (const c of [ctx, store]) {
      assert.equal(c.headers.apikey, 'sb_secret_fixture');
      assert.equal(c.headers['content-profile'], 'svc');
      assert.equal(
        c.headers.authorization,
        undefined,
        'the member token never goes with the server key',
      );
    }
    assert.equal(ctx.body.p_pin_lat, 33.92353);
    assert.equal(ctx.body.p_departure_at, '2026-10-06T04:20:00.000Z');
    const quote = store.body.p_quote as Record<string, unknown>;
    assert.equal(quote.requested_by, ME, 'requested_by is the id the member call answered');
    assert.deepEqual(
      (quote.stops as { point: number[] }[])[0]!.point,
      [35.59512, 33.92353],
      'the pin as publish_trip rounds it',
    );
    assert.deepEqual(logs, ['trip-quote: ok 200']);
  },
);

Deno.test(
  'the member call refuses: its status and its four fields pass through, nothing else is called',
  async () => {
    const refusal = Response.json(
      {
        code: 'PT403',
        message: 'account_inactive',
        details: '{"reason":"banned"}',
        hint: 'errors.account_inactive',
        extra: 'x',
      },
      { status: 403 },
    );
    const { response, calls, logs } = await run(post(body()), fakeApi({ begin: refusal }));
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), {
      code: 'PT403',
      message: 'account_inactive',
      details: '{"reason":"banned"}',
      hint: 'errors.account_inactive',
    });
    assert.equal(calls.length, 1);
    assert.deepEqual(logs, ['trip-quote: refused 403']);
  },
);

Deno.test('the body is checked before any call', async () => {
  const cases: [string, string, string][] = [
    ['not json', 'body', 'json'],
    ['[]', 'body', 'object'],
    [body({ mode: 'sideways' }), 'mode', 'one_of'],
    [body({ campus_id: 'CST' }), 'campus_id', 'uuid'],
    [body({ direction: 'campus' }), 'direction', 'one_of'],
    [body({ point: { lat: 'x', lng: 35.5 } }), 'pin', 'lat_lng'],
    [body({ point: { lat: 91, lng: 35.5 } }), 'pin', 'lat_lng'],
    [body({ point: { lat: 33.9, lng: 35.5, label: 'home' } }), 'pin', 'lat_lng'],
    [body({ departure_at: '2026-10-06 07:20' }), 'departure_at', 'timestamp'],
    [body({ departure_at: '2026-10-06T07:20:00' }), 'departure_at', 'timestamp'],
    [body({ departure_at: '2026-02-30T07:20:00Z' }), 'departure_at', 'timestamp'],
    [body({ departure_at: '2027-01-30T07:20:00Z' }), 'departure_at', 'range'],
    [body({ price_minor: 100 }), 'price_minor', 'unknown_key'],
    ['x'.repeat(5_000), 'body', 'max_length'],
  ];
  for (const [text, field, rule] of cases) {
    const { response, calls } = await run(post(text));
    assert.equal(response.status, 400, text.slice(0, 40));
    const out = (await response.json()) as Record<string, string>;
    assert.equal(out.message, 'invalid_input');
    assert.equal(out.hint, 'errors.invalid_input');
    assert.deepEqual(JSON.parse(out.details!), { field, rule }, text.slice(0, 40));
    assert.equal(calls.length, 0);
  }
});

// Review round 1 (B15 part 3d): with verify_jwt off, a body is read before the token is checked, so a large body
// is refused by its declared length without being read, and a body without one stops at the cap.
Deno.test('a large body is refused without being read whole', async () => {
  let pulled = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled += 1;
      if (pulled > 100) controller.close();
      else controller.enqueue(new Uint8Array(1_024).fill(32));
    },
  });
  const streamed = await run(
    new Request('http://fn/trip-quote', {
      method: 'POST',
      headers: { authorization: TOKEN, 'content-type': 'application/json' },
      body: stream,
    }),
  );
  assert.equal(streamed.response.status, 400);
  assert.deepEqual(
    JSON.parse(((await streamed.response.json()) as Record<string, string>).details!),
    {
      field: 'body',
      rule: 'max_length',
    },
  );
  assert.ok(pulled < 10, `read ${String(pulled)} chunks`);
  const declared = await run(
    new Request('http://fn/trip-quote', {
      method: 'POST',
      headers: {
        authorization: TOKEN,
        'content-type': 'application/json',
        'content-length': '100000',
      },
      body: '{}',
    }),
  );
  assert.equal(declared.response.status, 400);
  assert.equal(declared.calls.length, 0);
  const notUtf8 = await run(
    new Request('http://fn/trip-quote', {
      method: 'POST',
      headers: { authorization: TOKEN, 'content-type': 'application/json' },
      body: new Uint8Array([0x7b, 0xff, 0x7d]),
    }),
  );
  assert.equal(notUtf8.response.status, 400);
  assert.deepEqual(
    JSON.parse(((await notUtf8.response.json()) as Record<string, string>).details!),
    {
      field: 'body',
      rule: 'json',
    },
  );
});

Deno.test('POST only, a bearer token, and the configuration', async () => {
  const get = await run(new Request('http://fn/trip-quote', { headers: { authorization: TOKEN } }));
  assert.equal(get.response.status, 405);
  assert.equal(((await get.response.json()) as Record<string, string>).code, 'PT405');
  for (const auth of [null, 'Basic abc', 'Bearer ']) {
    const r = await run(post(body(), auth));
    assert.equal(r.response.status, 401);
    assert.equal(r.calls.length, 0);
  }
  const r = await run(post(body()), fakeApi(), { ...CONFIG, serverKey: undefined });
  assert.equal(r.response.status, 500);
  assert.equal(r.calls.length, 0);
});

Deno.test('a fault in svc is a bare 500 that says nothing of it', async () => {
  for (const over of [
    { ctx: new Response('boom', { status: 500 }) },
    { store: Response.json({ message: 'x' }, { status: 400 }) },
  ]) {
    const { response, logs } = await run(post(body()), fakeApi(over));
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { message: 'internal' });
    assert.deepEqual(logs, ['trip-quote: internal 500']);
  }
  const bad = await run(post(body()), fakeApi({ begin: Response.json({ requested_by: 'me' }) }));
  assert.equal(bad.response.status, 500);
});

Deno.test(
  'a refusal of the computation keeps 03 §1.3 shape; no log line holds a coordinate',
  async () => {
    const far: Osrm = { nearest: () => Promise.resolve(900), route: osrm.route };
    const logs: string[] = [];
    const handler = tripQuoteHandler({
      config: CONFIG,
      fetch: fakeApi().fetcher,
      osrm: far,
      now: () => NOW,
      log: (l) => logs.push(l),
    });
    const response = await handler(post(body()));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      code: 'PT400',
      message: 'pin_off_road',
      details: '{"field":"pin"}',
      hint: 'errors.pin_off_road',
    });
    assert.deepEqual(logs, ['trip-quote: pin_off_road 400']);
    assert.ok(!logs.join(' ').includes('33.9') && !logs.join(' ').includes('35.5'));
  },
);

// B15 part 5b: mode `insert`, the driver's quote for one pending request (03 §3.7, §4.3).
const insertBody = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ mode: 'insert', request_id: REQ, ...over });

const legOsrm: Osrm = {
  nearest: () => Promise.resolve(10),
  route: (points) => {
    // The stops as they are (the origin straight to the campus) drive what the context stores.
    const current = points.length === 2 && points[0]![0] === 35.6;
    const leg = current
      ? { distanceM: 15_000, durationS: 1_500 }
      : { distanceM: 8_000, durationS: 800 };
    const legs = points.slice(1).map(() => leg);
    return Promise.resolve({
      distanceM: leg.distanceM * legs.length,
      durationS: leg.durationS * legs.length,
      legs,
      line: points,
    });
  },
};

function runInsert(text: string, api = fakeApi(), o: Osrm = legOsrm) {
  const logs: string[] = [];
  const handler = tripQuoteHandler({
    config: CONFIG,
    fetch: api.fetcher,
    osrm: o,
    now: () => NOW,
    log: (l) => logs.push(l),
  });
  return handler(post(text)).then((response) => ({ response, logs, calls: api.calls }));
}

Deno.test(
  'an insert quote: begin_insert_quote with the member token, then svc with the server key, then the answer',
  async () => {
    const { response, logs, calls } = await runInsert(insertBody());
    assert.equal(response.status, 200);
    const out = (await response.json()) as Record<string, unknown>;
    assert.deepEqual(Object.keys(out).sort(), [
      'breaks_promise',
      'campus_eta_at',
      'detour_m',
      'detour_s',
      'estimated',
      'expires_at',
      'late_by_s',
      'new_stop_eta_at',
      'quote_id',
      'route',
      'route_version',
      'shifts',
      'stops',
    ]);
    assert.equal(out.quote_id, 'q0000000-0000-4000-8000-000000000001');
    assert.equal(out.detour_s, 100, '1,600 s against 1,500 s');
    assert.equal(out.new_stop_eta_at, '2026-10-06T04:13:20.000Z');
    assert.deepEqual(
      calls.map((c) => c.path),
      [
        '/rest/v1/rpc/begin_insert_quote',
        '/rest/v1/rpc/insert_quote_context',
        '/rest/v1/rpc/store_route_quote',
      ],
    );
    const [begin, ctx, store] = calls as [Call, Call, Call];
    assert.equal(begin.headers.authorization, TOKEN);
    assert.equal(begin.headers.apikey, 'sb_publishable_fixture');
    assert.deepEqual(begin.body, { p_request_id: REQ });
    for (const c of [ctx, store]) {
      assert.equal(c.headers.apikey, 'sb_secret_fixture');
      assert.equal(c.headers['content-profile'], 'svc');
      assert.equal(c.headers.authorization, undefined);
    }
    assert.deepEqual(ctx.body, { p_request_id: REQ });
    const quote = store.body.p_quote as Record<string, unknown>;
    assert.equal(quote.mode, 'insert');
    assert.equal(quote.requested_by, ME);
    assert.equal(quote.trip_id, TRIP);
    assert.equal(quote.subject_request_id, REQ);
    assert.deepEqual(logs, ['trip-quote: ok 200']);
    assert.ok(!logs.join(' ').includes('33.9') && !logs.join(' ').includes('35.5'));
  },
);

Deno.test('an insert body: the mode and a request id, nothing else, before any call', async () => {
  const cases: [string, string, string][] = [
    [insertBody({ request_id: 'R1' }), 'request_id', 'uuid'],
    [JSON.stringify({ mode: 'insert' }), 'request_id', 'uuid'],
    [insertBody({ campus_id: '' }), 'campus_id', 'unknown_key'],
    [insertBody({ point: { lat: 33.9, lng: 35.5 } }), 'point', 'unknown_key'],
  ];
  for (const [text, field, rule] of cases) {
    const { response, calls } = await runInsert(text);
    assert.equal(response.status, 400, text);
    const out = (await response.json()) as Record<string, string>;
    assert.deepEqual(JSON.parse(out.details!), { field, rule }, text);
    assert.equal(calls.length, 0);
  }
});

Deno.test(
  'begin_insert_quote refuses: its four fields pass through, nothing else is called',
  async () => {
    const refusal = Response.json(
      {
        code: 'PT404',
        message: 'not_found',
        details: '{"field":"request_id"}',
        hint: 'errors.not_found',
        x: 1,
      },
      { status: 404 },
    );
    const { response, calls, logs } = await runInsert(
      insertBody(),
      fakeApi({ beginInsert: refusal }),
    );
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      code: 'PT404',
      message: 'not_found',
      details: '{"field":"request_id"}',
      hint: 'errors.not_found',
    });
    assert.equal(calls.length, 1);
    assert.deepEqual(logs, ['trip-quote: refused 404']);
  },
);

Deno.test(
  'the request changed between the two calls: the context refusal passes through, nothing is stored',
  async () => {
    const refusal = Response.json(
      {
        code: 'PT409',
        message: 'seat_unavailable',
        details: '{"trip_id":"x"}',
        hint: 'errors.seat_unavailable',
      },
      { status: 409 },
    );
    const { response, calls, logs } = await runInsert(
      insertBody(),
      fakeApi({ insertCtx: refusal }),
    );
    assert.equal(response.status, 409);
    assert.equal(((await response.json()) as Record<string, string>).message, 'seat_unavailable');
    assert.equal(calls.length, 2);
    assert.deepEqual(logs, ['trip-quote: refused 409']);
  },
);

Deno.test('the route moved before the store: route_changed, so the app quotes again', async () => {
  const stale = Response.json(
    {
      code: 'PT400',
      message: 'invalid_input',
      details: '{"field": "route_version", "rule": "stale"}',
      hint: 'errors.invalid_input',
    },
    { status: 400 },
  );
  const { response, logs } = await runInsert(insertBody(), fakeApi({ store: stale }));
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    code: 'PT409',
    message: 'route_changed',
    details: '{"field":"request_id"}',
    hint: 'errors.route_changed',
  });
  assert.deepEqual(logs, ['trip-quote: route_changed 409']);
});

Deno.test('the request closed before the store: invalid_state', async () => {
  const closed = Response.json(
    {
      code: 'PT400',
      message: 'invalid_input',
      details: '{"field": "subject_request_id", "rule": "pending_request_on_trip"}',
      hint: 'errors.invalid_input',
    },
    { status: 400 },
  );
  const { response } = await runInsert(insertBody(), fakeApi({ store: closed }));
  assert.equal(response.status, 409);
  assert.equal(((await response.json()) as Record<string, string>).message, 'invalid_state');
});

Deno.test(
  'an insert fault is a bare 500: another trip, a bad context, a store refusal',
  async () => {
    const other = { ...INSERT_CTX, trip_id: '7a000000-0000-4000-8000-000000000002' };
    const otherRequest = { ...INSERT_CTX, request: { ...INSERT_CTX.request, id: TRIP } };
    for (const over of [
      { insertCtx: Response.json(other) },
      { insertCtx: Response.json(otherRequest) },
      { insertCtx: Response.json({ ...INSERT_CTX, stops: [] }) },
      { insertCtx: new Response('boom', { status: 500 }) },
      {
        insertCtx: Response.json(
          { code: 'PGRST202', message: 'Could not find the function', details: null, hint: 'x' },
          { status: 404 },
        ),
      },
      { beginInsert: Response.json({ requested_by: ME }) },
      {
        store: Response.json(
          { code: 'PT400', message: 'invalid_input', details: '{"field":"stops","rule":"label"}' },
          { status: 400 },
        ),
      },
    ]) {
      const { response, logs } = await runInsert(insertBody(), fakeApi(over));
      assert.equal(response.status, 500, JSON.stringify(Object.keys(over)));
      assert.deepEqual(await response.json(), { message: 'internal' });
      assert.deepEqual(logs, ['trip-quote: internal 500']);
    }
  },
);

// B32 part 4: mode `invite`, the quote of an invite for a pin (03 §3.7, §4.3, §4.5; 08 V-3 as amended by S0-96).
const inviteBody = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ mode: 'invite', trip_id: TRIP, passenger_request_id: PIN, ...over });

const runInvite = (text: string, api = fakeApi(), o: Osrm = legOsrm) => runInsert(text, api, o);

Deno.test(
  'an invite quote: begin_invite_quote with the member token, then svc with the server key, then the narrowed answer',
  async () => {
    const { response, logs, calls } = await runInvite(inviteBody());
    assert.equal(response.status, 200);
    const out = (await response.json()) as Record<string, unknown>;
    assert.deepEqual(Object.keys(out).sort(), [
      'arrival_at',
      'breaks_promise',
      'detour_s',
      'estimated',
      'expires_at',
      'late_by_s',
      'latest_arrival_at',
      'pickup_window',
      'quote_id',
      'route_version',
    ]);
    assert.equal(out.quote_id, 'q0000000-0000-4000-8000-000000000001');
    assert.equal(out.detour_s, 120, '100 s, in a bucket of 120 s');
    assert.deepEqual(out.pickup_window, {
      from: '2026-10-06T04:11:00.000Z',
      to: '2026-10-06T04:15:00.000Z',
    });
    assert.deepEqual(
      calls.map((c) => c.path),
      [
        '/rest/v1/rpc/begin_invite_quote',
        '/rest/v1/rpc/invite_quote_context',
        '/rest/v1/rpc/store_route_quote',
      ],
    );
    const [begin, ctx, store] = calls as [Call, Call, Call];
    assert.equal(begin.headers.authorization, TOKEN);
    assert.equal(begin.headers.apikey, 'sb_publishable_fixture');
    assert.deepEqual(begin.body, { p_trip_id: TRIP, p_passenger_request_id: PIN });
    for (const c of [ctx, store]) {
      assert.equal(c.headers.apikey, 'sb_secret_fixture');
      assert.equal(c.headers['content-profile'], 'svc');
      assert.equal(c.headers.authorization, undefined);
    }
    assert.deepEqual(ctx.body, { p_trip_id: TRIP, p_passenger_request_id: PIN });
    const quote = store.body.p_quote as Record<string, unknown>;
    assert.equal(quote.mode, 'invite');
    assert.equal(quote.requested_by, ME);
    assert.equal(quote.subject_passenger_request_id, PIN);
    assert.equal(quote.subject_request_id, undefined);
    assert.deepEqual(logs, ['trip-quote: ok 200']);
    const text = JSON.stringify(out) + logs.join(' ');
    assert.ok(!text.includes('33.9') && !text.includes('35.5'), 'no coordinate answered or logged');
  },
);

Deno.test(
  'an invite body: the mode, a trip id and a pin id, nothing else, before any call',
  async () => {
    const cases: [string, string, string][] = [
      [inviteBody({ trip_id: 'T1' }), 'trip_id', 'uuid'],
      [inviteBody({ passenger_request_id: 7 }), 'passenger_request_id', 'uuid'],
      [JSON.stringify({ mode: 'invite', trip_id: TRIP }), 'passenger_request_id', 'uuid'],
      [inviteBody({ request_id: REQ }), 'passenger_request_id', 'unknown_key'],
      [inviteBody({ point: { lat: 33.9, lng: 35.5 } }), 'point', 'unknown_key'],
    ];
    for (const [text, field, rule] of cases) {
      const { response, calls } = await runInvite(text);
      assert.equal(response.status, 400, text);
      const out = (await response.json()) as Record<string, string>;
      assert.deepEqual(JSON.parse(out.details!), { field, rule }, text);
      assert.equal(calls.length, 0);
    }
  },
);

Deno.test(
  'begin_invite_quote refuses: its four fields pass through, nothing else is called',
  async () => {
    const refusal = Response.json(
      {
        code: 'PT404',
        message: 'not_found',
        details: '{"field":"passenger_request_id"}',
        hint: 'errors.not_found',
        x: 1,
      },
      { status: 404 },
    );
    const { response, calls, logs } = await runInvite(
      inviteBody(),
      fakeApi({ beginInvite: refusal }),
    );
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      code: 'PT404',
      message: 'not_found',
      details: '{"field":"passenger_request_id"}',
      hint: 'errors.not_found',
    });
    assert.equal(calls.length, 1);
    assert.deepEqual(logs, ['trip-quote: refused 404']);
  },
);

Deno.test(
  'the pin or trip changed between the two calls: the context refusal passes through',
  async () => {
    const refusal = Response.json(
      {
        code: 'PT404',
        message: 'not_found',
        details: '{"field":"passenger_request_id"}',
        hint: 'errors.not_found',
      },
      { status: 404 },
    );
    const { response, calls } = await runInvite(inviteBody(), fakeApi({ inviteCtx: refusal }));
    assert.equal(response.status, 404);
    assert.equal(((await response.json()) as Record<string, string>).message, 'not_found');
    assert.equal(calls.length, 2);
  },
);

Deno.test('the route moved before the store: route_changed; the pin gone: not_found', async () => {
  const stale = Response.json(
    {
      code: 'PT400',
      message: 'invalid_input',
      details: '{"field": "route_version", "rule": "stale"}',
      hint: 'x',
    },
    { status: 400 },
  );
  const first = await runInvite(inviteBody(), fakeApi({ store: stale }));
  assert.equal(first.response.status, 409);
  assert.deepEqual(await first.response.json(), {
    code: 'PT409',
    message: 'route_changed',
    details: '{"field":"trip_id"}',
    hint: 'errors.route_changed',
  });
  const gone = Response.json(
    {
      code: 'PT400',
      message: 'invalid_input',
      details: '{"field": "subject_passenger_request_id", "rule": "open_pin_on_trip"}',
      hint: 'x',
    },
    { status: 400 },
  );
  const second = await runInvite(inviteBody(), fakeApi({ store: gone }));
  assert.equal(second.response.status, 404);
  assert.deepEqual(await second.response.json(), {
    code: 'PT404',
    message: 'not_found',
    details: '{"field":"passenger_request_id"}',
    hint: 'errors.not_found',
  });
});

Deno.test(
  'an invite fault is a bare 500: another trip or pin, a bad context, a store refusal',
  async () => {
    const otherTrip = { ...INVITE_CTX, trip_id: '7a000000-0000-4000-8000-000000000002' };
    const otherPin = { ...INVITE_CTX, request: { ...INVITE_CTX.request, id: TRIP } };
    for (const over of [
      { inviteCtx: Response.json(otherTrip) },
      { inviteCtx: Response.json(otherPin) },
      { inviteCtx: Response.json({ ...INVITE_CTX, detour_bucket_s: 0 }) },
      { inviteCtx: Response.json({ ...INVITE_CTX, stops: [] }) },
      { inviteCtx: new Response('boom', { status: 500 }) },
      { beginInvite: Response.json({ requested_by: ME, trip_id: TRIP }) },
      {
        store: Response.json(
          { code: 'PT400', message: 'invalid_input', details: '{"field":"stops","rule":"label"}' },
          { status: 400 },
        ),
      },
    ]) {
      const { response, logs } = await runInvite(inviteBody(), fakeApi(over));
      assert.equal(response.status, 500, JSON.stringify(Object.keys(over)));
      assert.deepEqual(await response.json(), { message: 'internal' });
      assert.deepEqual(logs, ['trip-quote: internal 500']);
    }
  },
);

Deno.test(
  'an invite quote by the request id of the invite: the server resolves the trip and the pin',
  async () => {
    const { response, calls, logs } = await runInvite(
      JSON.stringify({ mode: 'invite', request_id: REQ }),
    );
    assert.equal(response.status, 200);
    const out = (await response.json()) as Record<string, unknown>;
    assert.equal(out.quote_id, 'q0000000-0000-4000-8000-000000000001');
    assert.equal(out.route, undefined);
    assert.deepEqual(
      calls.map((c) => c.path),
      [
        '/rest/v1/rpc/begin_invite_quote_for_request',
        '/rest/v1/rpc/invite_quote_context',
        '/rest/v1/rpc/store_route_quote',
      ],
    );
    const [begin, ctx, store] = calls as [Call, Call, Call];
    assert.equal(begin.headers.authorization, TOKEN);
    assert.equal(begin.headers.apikey, 'sb_publishable_fixture');
    assert.deepEqual(begin.body, { p_request_id: REQ });
    assert.deepEqual(
      ctx.body,
      { p_trip_id: TRIP, p_passenger_request_id: PIN },
      'the ids begin answered',
    );
    assert.equal((store.body.p_quote as Record<string, unknown>).subject_passenger_request_id, PIN);
    assert.deepEqual(logs, ['trip-quote: ok 200']);
  },
);

Deno.test(
  'the request-id form takes no other key, and refuses a bad id before any call',
  async () => {
    const cases: [Record<string, unknown>, string, string][] = [
      [{ mode: 'invite', request_id: 'R1' }, 'request_id', 'uuid'],
      [{ mode: 'invite', request_id: REQ, trip_id: TRIP }, 'trip_id', 'unknown_key'],
      [
        { mode: 'invite', request_id: REQ, passenger_request_id: PIN },
        'passenger_request_id',
        'unknown_key',
      ],
    ];
    for (const [body, field, rule] of cases) {
      const { response, calls } = await runInvite(JSON.stringify(body));
      assert.equal(response.status, 400, JSON.stringify(body));
      const out = (await response.json()) as Record<string, string>;
      assert.deepEqual(JSON.parse(out.details!), { field, rule });
      assert.equal(calls.length, 0);
    }
  },
);

Deno.test(
  'the request-id form: a refusal passes through; a context for other ids is a fault',
  async () => {
    const refusal = Response.json(
      {
        code: 'PT404',
        message: 'not_found',
        details: '{"field":"request_id"}',
        hint: 'errors.not_found',
      },
      { status: 404 },
    );
    const refused = await runInvite(
      JSON.stringify({ mode: 'invite', request_id: REQ }),
      fakeApi({ beginInviteForRequest: refusal }),
    );
    assert.equal(refused.response.status, 404);
    assert.equal(refused.calls.length, 1);
    const other = { ...INVITE_CTX, trip_id: '7a000000-0000-4000-8000-000000000002' };
    const fault = await runInvite(
      JSON.stringify({ mode: 'invite', request_id: REQ }),
      fakeApi({ inviteCtx: Response.json(other) }),
    );
    assert.equal(fault.response.status, 500);
  },
);

// --- B15 pin mode (03 §4.3 `pin`, 04 §3.3.1, §3.3.6, 05 M17) --------------------------------------------------------

const pinRouter: PinRouter = {
  snap: (point) => Promise.resolve({ distanceM: 12.3, point: [point[0] + 0.0001, point[1]] }),
  drive: () => Promise.resolve({ distanceM: 9_000, durationS: 700 }),
};

const pinBody = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    mode: 'pin',
    campus_id: CAMPUS,
    direction: 'to_campus',
    purpose: 'pickup',
    point: { lat: 33.923534, lng: 35.595124 },
    ...over,
  });

function runPin(
  request: Request,
  api = fakeApi(),
): Promise<{ response: Response; logs: string[]; calls: Call[] }> {
  const logs: string[] = [];
  const handler = tripQuoteHandler({
    config: CONFIG,
    fetch: api.fetcher,
    osrm,
    pinRouter,
    now: () => NOW,
    log: (l) => logs.push(l),
  });
  return handler(request).then((response) => ({ response, logs, calls: api.calls }));
}

Deno.test(
  'a pin check: begin_trip_quote in mode pin with the member token, pin_context with the server key, nothing stored',
  async () => {
    const { response, logs, calls } = await runPin(post(pinBody()));
    assert.equal(response.status, 200);
    const out = (await response.json()) as Record<string, unknown>;
    assert.deepEqual(Object.keys(out).sort(), [
      'drive_to_campus_m',
      'drive_to_campus_s',
      'estimated',
      'place_label',
      'places',
      'snap_m',
      'snapped',
    ]);
    assert.deepEqual(out.snapped, { lat: 33.92353, lng: 35.59522 });
    assert.equal(out.snap_m, 12);
    assert.equal(out.drive_to_campus_s, 700);
    assert.deepEqual(
      calls.map((c) => c.path),
      ['/rest/v1/rpc/begin_trip_quote', '/rest/v1/rpc/pin_context'],
    );
    // The member's own call: the member's token, the publishable key, the pin rounded to 5 decimals.
    assert.equal(calls[0]!.headers.authorization, TOKEN);
    assert.equal(calls[0]!.headers.apikey, CONFIG.publicKey);
    assert.deepEqual(calls[0]!.body, {
      p_mode: 'pin',
      p_campus_id: CAMPUS,
      p_direction: 'to_campus',
      p_pin_lat: 33.92353,
      p_pin_lng: 35.59512,
    });
    // The service read: the server key, the svc profile, the same rounded pin.
    assert.equal(calls[1]!.headers.apikey, CONFIG.serverKey);
    assert.equal(calls[1]!.headers['content-profile'], 'svc');
    assert.deepEqual(calls[1]!.body, {
      p_campus_id: CAMPUS,
      p_pin_lat: 33.92353,
      p_pin_lng: 35.59512,
    });
    assert.deepEqual(logs, ['trip-quote: pin_ok 200']);
  },
);

Deno.test(
  'a pin check: the body is checked before any call; a refusal passes through',
  async () => {
    for (const [over, field, rule] of [
      [{ purpose: 'dropoff' }, 'purpose', 'direction'],
      [{ departure_at: '2026-10-06T07:20:00+03:00' }, 'departure_at', 'unknown_key'],
      [{ point: { lat: 'x', lng: 1 } }, 'pin', 'lat_lng'],
    ] as const) {
      const { response, calls } = await runPin(post(pinBody(over)));
      assert.equal(response.status, 400);
      const out = (await response.json()) as Record<string, string>;
      assert.equal(out.message, 'invalid_input');
      assert.deepEqual(JSON.parse(out.details!), { field, rule });
      assert.equal(calls.length, 0);
    }
    const refusal = Response.json(
      {
        code: 'PT400',
        message: 'pin_out_of_area',
        details: '{"field":"pin","rule":"too_close"}',
        hint: 'errors.pin_out_of_area',
      },
      { status: 400 },
    );
    const { response, calls, logs } = await runPin(post(pinBody()), fakeApi({ begin: refusal }));
    assert.equal(response.status, 400);
    assert.equal(((await response.json()) as Record<string, string>).message, 'pin_out_of_area');
    assert.equal(calls.length, 1);
    assert.deepEqual(logs, ['trip-quote: refused 400']);
  },
);

Deno.test(
  'a pin check: pin_off_road keeps 03 §1.3 shape; a svc fault is a bare 500; no coordinate logged',
  async () => {
    const logs: string[] = [];
    const handler = tripQuoteHandler({
      config: CONFIG,
      fetch: fakeApi().fetcher,
      osrm,
      pinRouter: {
        ...pinRouter,
        snap: () => Promise.resolve({ distanceM: 900, point: [35.5, 33.9] }),
      },
      now: () => NOW,
      log: (l) => logs.push(l),
    });
    const response = await handler(post(pinBody()));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      code: 'PT400',
      message: 'pin_off_road',
      details: '{"field":"pin"}',
      hint: 'errors.pin_off_road',
    });
    assert.deepEqual(logs, ['trip-quote: pin_off_road 400']);

    const faulty = await runPin(
      post(pinBody()),
      fakeApi({ pinCtx: new Response('{"message":"33.92353"}', { status: 500 }) }),
    );
    assert.equal(faulty.response.status, 500);
    assert.deepEqual(await faulty.response.json(), { message: 'internal' });
    assert.deepEqual(faulty.logs, ['trip-quote: internal 500']);
    assert.ok(!faulty.logs.join(' ').includes('33.9') && !logs.join(' ').includes('35.5'));
  },
);

Deno.test('a pin check with OSRM unset answers the estimate', async () => {
  const logs: string[] = [];
  const handler = tripQuoteHandler({
    config: CONFIG,
    fetch: fakeApi().fetcher,
    now: () => NOW,
    log: (l) => logs.push(l),
  });
  const response = await handler(post(pinBody()));
  assert.equal(response.status, 200);
  const out = (await response.json()) as Record<string, unknown>;
  assert.equal(out.estimated, true);
  assert.equal(out.snapped, null);
  assert.deepEqual(logs, ['trip-quote: pin_ok_estimated 200']);
});

Deno.test(
  'a pin check: OSRM gets the pin rounded to 5 decimals, the campus at the trip end in the direction',
  async () => {
    const seen: { snap: unknown[]; drive: unknown[] } = { snap: [], drive: [] };
    const recording: PinRouter = {
      snap: (point) => {
        seen.snap.push(point);
        return pinRouter.snap(point);
      },
      drive: (ends) => {
        seen.drive.push(ends);
        return pinRouter.drive(ends);
      },
    };
    for (const [direction, purpose] of [
      ['to_campus', 'pickup'],
      ['from_campus', 'dropoff'],
    ] as const) {
      seen.snap.length = 0;
      seen.drive.length = 0;
      const handler = tripQuoteHandler({
        config: CONFIG,
        fetch: fakeApi().fetcher,
        osrm,
        pinRouter: recording,
        now: () => NOW,
        log: () => {},
      });
      const response = await handler(
        post(pinBody({ direction, purpose, point: { lat: 33.92353449999, lng: 35.59512449999 } })),
      );
      assert.equal(response.status, 200);
      const pin = [35.59512, 33.92353];
      const campus = [35.5635, 33.8654];
      assert.deepEqual(seen.snap, [pin]);
      // The pin's own drive and the one place's, each in the trip's direction.
      const place = [35.6, 33.925];
      const order = (p: number[]) => (direction === 'to_campus' ? [p, campus] : [campus, p]);
      assert.deepEqual(
        [...seen.drive].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
        [order(pin), order(place)].sort((a, b) =>
          JSON.stringify(a).localeCompare(JSON.stringify(b)),
        ),
      );
    }
  },
);

Deno.test('the mode picks the keys: purpose only in pin, request_id only in insert', async () => {
  const publish = JSON.stringify({
    mode: 'publish',
    campus_id: CAMPUS,
    direction: 'to_campus',
    purpose: 'pickup',
    point: { lat: 33.9, lng: 35.5 },
    departure_at: '2026-10-06T07:20:00+03:00',
  });
  for (const [text, field] of [
    [publish, 'purpose'],
    [pinBody({ request_id: REQ }), 'request_id'],
    [insertBody({ purpose: 'pickup' }), 'purpose'],
  ] as const) {
    const { response, calls } = await runPin(post(text));
    assert.equal(response.status, 400);
    const out = (await response.json()) as Record<string, string>;
    assert.deepEqual(JSON.parse(out.details!), { field, rule: 'unknown_key' });
    assert.equal(calls.length, 0);
  }
});

// B36 part 3c: mode `edit`, the driver's quote for moving a scheduled trip's departure (03 §3.8, §4.3).
const editBody = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    mode: 'edit',
    trip_id: TRIP,
    departure_at: '2026-10-06T03:50:00+00:00',
    ...over,
  });

Deno.test(
  'an edit quote: begin_edit_quote with the member token, then svc with the server key, then the answer',
  async () => {
    const { response, logs, calls } = await runInsert(editBody());
    assert.equal(response.status, 200);
    const out = (await response.json()) as Record<string, unknown>;
    assert.deepEqual(Object.keys(out).sort(), [
      'arrival_at',
      'breaks_promise',
      'campus_eta_at',
      'departure_at',
      'estimated',
      'expires_at',
      'late_by_s',
      'quote_id',
      'route',
      'route_version',
      'shifts',
      'stops',
    ]);
    assert.equal(out.quote_id, 'q0000000-0000-4000-8000-0000000000e1');
    assert.equal(out.departure_at, '2026-10-06T03:50:00.000Z');
    assert.deepEqual(
      calls.map((c) => c.path),
      [
        '/rest/v1/rpc/begin_edit_quote',
        '/rest/v1/rpc/edit_quote_context',
        '/rest/v1/rpc/store_edit_quote',
      ],
    );
    const [begin, ctx, store] = calls as [Call, Call, Call];
    assert.equal(begin.headers.authorization, TOKEN);
    assert.equal(begin.headers.apikey, 'sb_publishable_fixture');
    assert.deepEqual(begin.body, { p_trip_id: TRIP });
    for (const c of [ctx, store]) {
      assert.equal(c.headers.apikey, 'sb_secret_fixture');
      assert.equal(c.headers['content-profile'], 'svc');
      assert.equal(c.headers.authorization, undefined);
    }
    assert.deepEqual(ctx.body, { p_trip_id: TRIP, p_departure_at: '2026-10-06T03:50:00.000Z' });
    const quote = store.body.p_quote as Record<string, unknown>;
    assert.equal(quote.mode, 'edit');
    assert.equal(quote.requested_by, ME);
    assert.equal(quote.trip_id, TRIP);
    assert.equal(quote.campus_eta_at, (quote.stops as { eta_at: string }[]).at(-1)!.eta_at);
    assert.deepEqual(logs, ['trip-quote: ok 200']);
    assert.ok(!logs.join(' ').includes('33.9') && !logs.join(' ').includes('35.5'));
  },
);

Deno.test(
  'an edit body: the mode, a trip and a departure, nothing else, before any call',
  async () => {
    const cases: [string, string, string][] = [
      [editBody({ trip_id: 'T1' }), 'trip_id', 'uuid'],
      [JSON.stringify({ mode: 'edit', departure_at: '2026-10-06T03:50:00Z' }), 'trip_id', 'uuid'],
      [JSON.stringify({ mode: 'edit', trip_id: TRIP }), 'departure_at', 'timestamp'],
      [editBody({ departure_at: '2026-10-06T03:50:00' }), 'departure_at', 'timestamp'],
      [editBody({ departure_at: '2026-12-31T03:50:00Z' }), 'departure_at', 'range'],
      [editBody({ point: { lat: 33.9, lng: 35.5 } }), 'point', 'unknown_key'],
      [editBody({ pin: null }), 'pin', 'lat_lng'],
      [editBody({ pin: { lat: 33.9 } }), 'pin', 'lat_lng'],
      [editBody({ pin: { lat: '33.9', lng: 35.5 } }), 'pin', 'lat_lng'],
      [editBody({ pin: { lat: 91, lng: 35.5 } }), 'pin', 'lat_lng'],
      [editBody({ pin: { lat: 33.9, lng: 181 } }), 'pin', 'lat_lng'],
      [editBody({ pin: { lat: 33.9, lng: 35.5, accuracy: 5 } }), 'pin', 'lat_lng'],
      [editBody({ request_id: REQ }), 'request_id', 'unknown_key'],
      [editBody({ campus_id: '' }), 'campus_id', 'unknown_key'],
      [editBody({ requested_by: ME }), 'requested_by', 'unknown_key'],
      [editBody({ latest_arrival_at: '2026-10-06T04:10:00Z' }), 'latest_arrival_at', 'unknown_key'],
    ];
    for (const [text, field, rule] of cases) {
      const { response, calls } = await runInsert(text);
      assert.equal(response.status, 400, text);
      const out = (await response.json()) as Record<string, string>;
      assert.deepEqual(JSON.parse(out.details!), { field, rule }, text);
      assert.equal(calls.length, 0);
    }
  },
);

Deno.test(
  'an edit quote with a pin: the stored quote moves the start and carries the base route',
  async () => {
    const { response, calls } = await runInsert(
      editBody({ pin: { lat: 33.955004, lng: 35.605004 } }),
    );
    assert.equal(response.status, 200);
    const store = calls.find((c) => c.path === '/rest/v1/rpc/store_edit_quote')!;
    const quote = store.body.p_quote as {
      stops: { point: [number, number] }[];
      base_distance_m?: number;
      base_duration_s?: number;
    };
    assert.deepEqual(quote.stops[0]!.point, [35.605, 33.955], 'five decimals');
    assert.equal(typeof quote.base_distance_m, 'number');
    assert.equal(typeof quote.base_duration_s, 'number');
  },
);

Deno.test('an edit quote without a pin stores no base keys', async () => {
  const { calls } = await runInsert(editBody());
  const store = calls.find((c) => c.path === '/rest/v1/rpc/store_edit_quote')!;
  assert.ok(!('base_distance_m' in (store.body.p_quote as object)));
});

Deno.test('the edit departure window: a day back to 31 days ahead, edges included', async () => {
  const at = (ms: number) => editBody({ departure_at: new Date(ms).toISOString() });
  const DAY = 86_400_000;
  for (const [ms, status] of [
    [NOW - DAY - 1_000, 400],
    [NOW - DAY, 200],
    [NOW + 31 * DAY, 200],
    [NOW + 31 * DAY + 1_000, 400],
  ] as const)
    assert.equal((await runInsert(at(ms))).response.status, status, new Date(ms).toISOString());
});

Deno.test(
  'begin_edit_quote refuses: its four fields pass through, nothing else is called',
  async () => {
    const refusal = {
      code: 'PT404',
      message: 'not_found',
      details: '{"field": "trip_id"}',
      hint: 'errors.not_found',
    };
    const { response, calls, logs } = await runInsert(
      editBody(),
      fakeApi({ beginEdit: Response.json(refusal, { status: 404 }) }),
    );
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), refusal);
    assert.equal(calls.length, 1);
    assert.deepEqual(logs, ['trip-quote: refused 404']);
  },
);

Deno.test(
  'the ids come from begin_edit_quote: another trip or a bad shape is a fault',
  async () => {
    for (const begun of [
      { requested_by: ME, trip_id: '7a000000-0000-4000-8000-0000000000ff' },
      { requested_by: 'me', trip_id: TRIP },
      { requested_by: ME },
    ]) {
      const { response, calls } = await runInsert(
        editBody(),
        fakeApi({ beginEdit: Response.json(begun) }),
      );
      assert.equal(response.status, 500, JSON.stringify(begun));
      assert.deepEqual(await response.json(), { message: 'internal' });
      assert.equal(calls.length, 1, 'no svc call with an id the member did not get');
    }
  },
);

Deno.test(
  'the context checks: the trip changed under the quote, or is not the trip begun',
  async () => {
    const closed = Response.json(
      {
        code: 'PT409',
        message: 'invalid_state',
        details: '{"field": "trip"}',
        hint: 'errors.invalid_state',
      },
      { status: 409 },
    );
    const refused = await runInsert(editBody(), fakeApi({ editCtx: closed }));
    assert.equal(refused.response.status, 409);
    assert.equal(
      ((await refused.response.json()) as Record<string, string>).message,
      'invalid_state',
    );
    const other = await runInsert(
      editBody(),
      fakeApi({
        editCtx: Response.json({ ...EDIT_CTX, trip_id: '7a000000-0000-4000-8000-0000000000ff' }),
      }),
    );
    assert.equal(other.response.status, 500);
    const seven = await runInsert(
      editBody(),
      fakeApi({
        editCtx: Response.json({
          ...EDIT_CTX,
          stops: [...EDIT_CTX.stops, ...EDIT_CTX.stops, ...EDIT_CTX.stops, ...EDIT_CTX.stops],
        }),
      }),
    );
    assert.equal(
      seven.response.status,
      500,
      'a context with too many stops is a fault, not a refusal',
    );
  },
);

Deno.test(
  'the route moved before the store: route_changed on the trip; any other refusal is a fault',
  async () => {
    const stale = Response.json(
      {
        code: 'PT400',
        message: 'invalid_input',
        details: '{"field": "route_version", "rule": "stale"}',
        hint: 'errors.invalid_input',
      },
      { status: 400 },
    );
    const moved = await runInsert(editBody(), fakeApi({ storeEdit: stale }));
    assert.equal(moved.response.status, 409);
    assert.deepEqual(await moved.response.json(), {
      code: 'PT409',
      message: 'route_changed',
      details: '{"field":"trip_id"}',
      hint: 'errors.route_changed',
    });
    assert.deepEqual(moved.logs, ['trip-quote: route_changed 409']);
    const closed = Response.json(
      {
        code: 'PT409',
        message: 'invalid_state',
        details: '{"field": "trip"}',
        hint: 'errors.invalid_state',
      },
      { status: 409 },
    );
    const fault = await runInsert(editBody(), fakeApi({ storeEdit: closed }));
    assert.equal(
      fault.response.status,
      409,
      'the trip started in between: the store says so, the app reads it',
    );
    const bad = await runInsert(
      editBody(),
      fakeApi({ storeEdit: Response.json({ message: 'x' }, { status: 400 }) }),
    );
    assert.equal(bad.response.status, 500);
    // Only the route version's own staleness is a moved route: another field or rule is a fault.
    for (const details of [
      '{"field": "stops", "rule": "stale"}',
      '{"field": "route_version", "rule": "mismatch"}',
    ]) {
      const other = await runInsert(
        editBody(),
        fakeApi({
          storeEdit: Response.json(
            { code: 'PT400', message: 'invalid_input', details, hint: 'x' },
            { status: 400 },
          ),
        }),
      );
      assert.equal(other.response.status, 500, details);
    }
    const noCode = await runInsert(
      editBody(),
      fakeApi({ storeEdit: Response.json({ message: 'invalid_state' }, { status: 409 }) }),
    );
    assert.equal(noCode.response.status, 500, 'a 409 that is not the database`s PT409 is a fault');
  },
);

Deno.test('the context refusals: not_found passes through; anything else is a fault', async () => {
  const gone = Response.json(
    {
      code: 'PT404',
      message: 'not_found',
      details: '{"field": "trip_id"}',
      hint: 'errors.not_found',
    },
    { status: 404 },
  );
  assert.equal((await runInsert(editBody(), fakeApi({ editCtx: gone }))).response.status, 404);
  const missing = Response.json({ code: 'PGRST202', message: 'no function' }, { status: 404 });
  assert.equal((await runInsert(editBody(), fakeApi({ editCtx: missing }))).response.status, 500);
  const wrongCode = Response.json({ code: 'PT400', message: 'x' }, { status: 409 });
  assert.equal((await runInsert(editBody(), fakeApi({ editCtx: wrongCode }))).response.status, 500);
});

// --- B30 refine mode (04 §2.3): the search's refined detour, one `/table` call, nothing stored ------------------------

const refineBody = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    mode: 'refine',
    campus_id: CAMPUS,
    direction: 'to_campus',
    point: { lat: 33.923534, lng: 35.595124 },
    trip_ids: [TRIP],
    ...over,
  });

/** 900 s (9 000 m) between the pin and a stop either way, 1 500 s (15 000 m) between the two stops. */
function fakeMatrix(fail = false) {
  const calls: number[] = [];
  const matrix: OsrmMatrix = {
    matrix(points) {
      calls.push(points.length);
      if (fail) return Promise.reject(new OsrmError('unavailable'));
      return Promise.resolve(
        points.map((_, i) =>
          points.map((__, j): OsrmCell => {
            const s = i === j ? 0 : i === 0 || j === 0 ? 900 : 1_500;
            return { durationS: s, distanceM: s * 10 };
          }),
        ),
      );
    },
  };
  return { matrix, calls };
}

function runRefine(text: string, api = fakeApi(), matrix: OsrmMatrix = fakeMatrix().matrix) {
  const logs: string[] = [];
  const handler = tripQuoteHandler({
    config: CONFIG,
    fetch: api.fetcher,
    osrm,
    matrix,
    now: () => NOW,
    log: (l) => logs.push(l),
  });
  return handler(post(text)).then((response) => ({ response, logs, calls: api.calls }));
}

Deno.test(
  'a refine call: begin_trip_quote in mode pin with the member token, refine_context with the server key, nothing stored',
  async () => {
    const t = fakeMatrix();
    const { response, logs, calls } = await runRefine(refineBody(), fakeApi(), t.matrix);
    assert.equal(response.status, 200);
    const text = await response.text();
    const out = JSON.parse(text) as { mode: string; results: Record<string, unknown>[] };
    assert.equal(out.mode, 'refined');
    assert.deepEqual(out.results, [
      // exact: 300 s, 3 000 m, after seq 0, a stop at 04:15 and the campus at 04:31; the member reads the bucket
      {
        trip_id: TRIP,
        route_version: 1,
        detour_s: 360,
        detour_min_display: 6,
        breaks_promise: false,
      },
    ]);
    // Never a stop's point, label or id, nor the pin, nor a number that places a stop, in the answer.
    for (const word of [
      'point',
      'label',
      '50000000-0000',
      '33.92353',
      '35.59512',
      'Fixture O',
      'insert_after_seq',
      '"detour_m"',
      'stop_eta_at',
      'campus_eta_at',
    ])
      assert.equal(text.includes(word), false, word);
    assert.deepEqual(
      calls.map((c) => c.path),
      ['/rest/v1/rpc/begin_trip_quote', '/rest/v1/rpc/refine_context'],
    );
    assert.equal(calls[0]!.headers.authorization, TOKEN);
    assert.equal(calls[0]!.headers.apikey, CONFIG.publicKey);
    assert.deepEqual(calls[0]!.body, {
      p_mode: 'pin',
      p_campus_id: CAMPUS,
      p_direction: 'to_campus',
      p_pin_lat: 33.92353,
      p_pin_lng: 35.59512,
    });
    assert.equal(calls[1]!.headers.apikey, CONFIG.serverKey);
    assert.equal(calls[1]!.headers['content-profile'], 'svc');
    assert.deepEqual(calls[1]!.body, {
      p_caller: ME,
      p_campus_id: CAMPUS,
      p_direction: 'to_campus',
      p_pin_lat: 33.92353,
      p_pin_lng: 35.59512,
      p_trip_ids: [TRIP],
    });
    // The pin and the two stops: three points, one call.
    assert.deepEqual(t.calls, [3]);
    assert.deepEqual(logs, ['trip-quote: ok 200']);
  },
);

Deno.test(
  'a refine body is checked before any call: five keys, one to ten distinct trip ids',
  async () => {
    const ids = (n: number) =>
      Array.from({ length: n }, (_, i) => `7a000000-0000-4000-8000-0000000000${String(10 + i)}`);
    for (const [text, field, rule] of [
      [refineBody({ departure_at: '2026-10-06T07:20:00+03:00' }), 'departure_at', 'unknown_key'],
      [refineBody({ trip_ids: [] }), 'trip_ids', 'one_to_ten'],
      [refineBody({ trip_ids: ids(11) }), 'trip_ids', 'one_to_ten'],
      [refineBody({ trip_ids: ['nope'] }), 'trip_ids', 'uuid'],
      [refineBody({ trip_ids: [TRIP, TRIP.toUpperCase()] }), 'trip_ids', 'distinct'],
      [refineBody({ trip_ids: undefined }), 'trip_ids', 'one_to_ten'],
      [refineBody({ point: { lat: 91, lng: 35.5 } }), 'pin', 'lat_lng'],
      [refineBody({ point: { lat: 33.9, lng: 181 } }), 'pin', 'lat_lng'],
      [refineBody({ point: { lat: 33.9, lng: 35.5, alt: 1 } }), 'pin', 'lat_lng'],
      [refineBody({ direction: 'sideways' }), 'direction', 'one_of'],
      [refineBody({ campus_id: 'x' }), 'campus_id', 'uuid'],
    ] as const) {
      const { response, calls } = await runRefine(text);
      assert.equal(response.status, 400, `${field} ${rule}`);
      const out = (await response.json()) as Record<string, string>;
      assert.deepEqual(JSON.parse(out.details!), { field, rule });
      assert.equal(calls.length, 0);
    }
    // Ten ids are enough.
    assert.equal(
      (await runRefine(refineBody({ trip_ids: [TRIP, ...ids(9)] }))).response.status,
      200,
    );
  },
);

Deno.test(
  'OSRM down is an answer: estimates_only, no result, and the trip is not touched',
  async () => {
    const { response, logs } = await runRefine(refineBody(), fakeApi(), fakeMatrix(true).matrix);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { mode: 'estimates_only', results: [] });
    assert.deepEqual(logs, ['trip-quote: ok_estimates_only 200']);
  },
);

Deno.test('with no OSRM configured the real client answers estimates_only', async () => {
  const handler = tripQuoteHandler({
    config: CONFIG,
    fetch: fakeApi().fetcher,
    osrm,
    now: () => NOW,
    log: () => undefined,
  });
  const response = await handler(post(refineBody()));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { mode: 'estimates_only', results: [] });
});

Deno.test('a refused member call goes back as it is and nothing is read', async () => {
  const api = fakeApi({
    begin: Response.json(
      {
        code: 'PT403',
        message: 'account_inactive',
        details: null,
        hint: 'errors.account_inactive',
      },
      { status: 403 },
    ),
  });
  const { response, calls } = await runRefine(refineBody(), api);
  assert.equal(response.status, 403);
  assert.equal(((await response.json()) as { message: string }).message, 'account_inactive');
  assert.deepEqual(
    calls.map((c) => c.path),
    ['/rest/v1/rpc/begin_trip_quote'],
  );
});

Deno.test(
  'a read that names a trip not asked for, or breaks the shape, is a bare 500',
  async () => {
    const stranger = {
      ...REFINE_CTX,
      trips: [{ ...REFINE_CTX.trips[0]!, trip_id: '7a000000-0000-4000-8000-0000000000ff' }],
    };
    for (const ctx of [stranger, { ...REFINE_CTX, trips: 'x' }]) {
      const { response, logs } = await runRefine(
        refineBody(),
        fakeApi({ refineCtx: Response.json(ctx) }),
      );
      assert.equal(response.status, 500);
      assert.deepEqual(await response.json(), { message: 'internal' });
      assert.deepEqual(logs, ['trip-quote: internal 500']);
    }
  },
);

Deno.test('a read that leaves a trip out answers without it', async () => {
  const api = fakeApi({ refineCtx: Response.json({ ...REFINE_CTX, trips: [] }) });
  const { response } = await runRefine(refineBody(), api);
  assert.deepEqual(await response.json(), { mode: 'refined', results: [] });
});

Deno.test('a refine call with a stalled OSRM answers estimates_only at its budget', async () => {
  const stalled: OsrmMatrix = { matrix: () => new Promise<OsrmCell[][]>(() => undefined) };
  const logs: string[] = [];
  const handler = tripQuoteHandler({
    config: CONFIG,
    fetch: fakeApi().fetcher,
    osrm,
    matrix: stalled,
    refineBudgetMs: 20,
    now: () => NOW,
    log: (l) => logs.push(l),
  });
  const response = await handler(post(refineBody()));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { mode: 'estimates_only', results: [] });
  assert.deepEqual(logs, ['trip-quote: ok_estimates_only 200']);
});

Deno.test('the real OSRM client, through the handler, with a fake /table answer', async () => {
  const seen: string[] = [];
  const api = fakeApi();
  const fetcher = ((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.host === 'osrm.test') {
      seen.push(url.pathname + url.search);
      const rows = [
        [0, 900, 900], // the pin, then the two stops
        [900, 0, 1_500],
        [900, 1_500, 0],
      ];
      return Promise.resolve(
        Response.json({
          code: 'Ok',
          durations: rows,
          distances: rows.map((r) => r.map((v) => v * 10)),
        }),
      );
    }
    return api.fetcher(input, init);
  }) as typeof fetch;
  const handler = tripQuoteHandler({
    config: { ...CONFIG, osrmUrl: 'http://osrm.test' },
    fetch: fetcher,
    osrm,
    now: () => NOW,
    log: () => undefined,
  });
  const response = await handler(post(refineBody()));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    mode: 'refined',
    results: [
      {
        trip_id: TRIP,
        route_version: 1,
        detour_s: 360,
        detour_min_display: 6,
        breaks_promise: false,
      },
    ],
  });
  assert.equal(seen.length, 1);
  assert.ok(seen[0]!.startsWith('/table/v1/driving/35.595120,33.923530;'));
});

Deno.test(
  "refine asks both calls for the body's direction, and rounds to the setting's bucket",
  async () => {
    const fromCtx = {
      ...REFINE_CTX,
      trips: [{ ...REFINE_CTX.trips[0]!, direction: 'from_campus' }],
    };
    const from = await runRefine(
      refineBody({ direction: 'from_campus' }),
      fakeApi({ refineCtx: Response.json(fromCtx) }),
    );
    assert.equal(from.response.status, 200);
    // a trip of the other direction than asked is a fault, never an answer
    assert.equal((await runRefine(refineBody({ direction: 'from_campus' }))).response.status, 500);
    assert.equal(from.calls[0]!.body.p_direction, 'from_campus');
    assert.equal(from.calls[1]!.body.p_direction, 'from_campus');
    // the detour here is 300 s: a 600 s bucket makes it 600 s, 10 minutes
    const api = fakeApi({
      refineCtx: Response.json({
        ...REFINE_CTX,
        settings: { ...REFINE_CTX.settings, detour_bucket_s: 600 },
      }),
    });
    const wide = await runRefine(refineBody(), api);
    const out = (await wide.response.json()) as { results: Record<string, unknown>[] };
    assert.equal(out.results[0]!.detour_s, 600);
    assert.equal(out.results[0]!.detour_min_display, 10);
    // the budget is 04 §2.3's 4 s
    assert.equal(REFINE_BUDGET_MS, 4_000);
  },
);

Deno.test('a refused refine read or a begin without a caller is a bare 500', async () => {
  const refused = fakeApi({
    refineCtx: Response.json(
      { code: 'PT404', message: 'not_found', details: '{"field":"campus_id"}', hint: 'x' },
      { status: 404 },
    ),
  });
  const a = await runRefine(refineBody(), refused);
  assert.equal(a.response.status, 500);
  assert.deepEqual(await a.response.json(), { message: 'internal' });
  const noCaller = fakeApi({ begin: Response.json({ requested_by: 'nobody' }) });
  const b = await runRefine(refineBody(), noCaller);
  assert.equal(b.response.status, 500);
  assert.deepEqual(
    b.calls.map((c) => c.path),
    ['/rest/v1/rpc/begin_trip_quote'],
  );
});

Deno.test(
  'a publish quote reads a saved route with the server key and needs no route server',
  async () => {
    const context = await fakeApi().fetcher('http://api/rest/v1/rpc/quote_context', { body: '{}' });
    const ctx = (await context.json()) as { settings: { dataset_version: string } };
    ctx.settings.dataset_version = '2026-12-01';
    const api = fakeApi({ ctx: Response.json(ctx) });
    const fetcher = api.fetcher;
    const saved = {
      distance_m: 19_900,
      duration_s: 1_200,
      route_line: {
        type: 'LineString',
        coordinates: [
          [35.59512, 33.92353],
          [35.5635, 33.8654],
        ],
      },
    };
    const paths: string[] = [];
    const { response, calls } = await run(post(body()), {
      calls: api.calls,
      fetcher: (input, init) => {
        paths.push(new URL(String(input)).pathname);
        if (!String(input).endsWith('/rpc/read_route')) return fetcher(input, init);
        const headers = new Headers((init as { headers?: Record<string, string> }).headers);
        assert.equal(headers.get('apikey'), 'sb_secret_fixture');
        assert.match(String((init as { body?: string }).body), /^\{"p_key":"[0-9a-f]{64}"\}$/);
        return Promise.resolve(Response.json(saved));
      },
    });
    assert.equal(response.status, 200);
    assert.equal(((await response.json()) as { distance_m: number }).distance_m, 19_900);
    assert.ok(paths.includes('/rest/v1/rpc/read_route'));
    assert.ok(calls.some((c) => c.path === '/rest/v1/rpc/store_route_quote'));
  },
);
