// trip-quote's second refine form (B32 part 5b; 04 §2.6): one trip of the caller's, up to ten passenger pins named by
// id. The handler holds no coordinate of a pin: the member's own call (begin_pin_refine) and svc.refine_pins_context
// carry ids only, the context brings each pin as the centre of its V-9 area, and what a member reads is bucketed.
import assert from 'node:assert/strict';
import { OsrmError, type Osrm, type OsrmCell, type OsrmMatrix } from '../_shared/osrm.ts';
import { tripQuoteHandler, type TripQuoteConfig } from './handler.ts';
import { toPinView, type RefinedTrip } from './refine.ts';

const CONFIG: TripQuoteConfig = {
  supabaseUrl: 'http://kong:8000',
  publicKey: 'sb_publishable_fixture',
  serverKey: 'sb_secret_fixture',
  osrmUrl: undefined,
};
const ME = '5b000000-0000-4000-8000-000000000001';
const NOW = Date.parse('2026-10-05T10:00:00Z');
const TOKEN = 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.sig';
const TRIP = '7a000000-0000-4000-8000-000000000001';
const TRIP_B = '7a000000-0000-4000-8000-000000000002';
const P1 = '9e000000-0000-4000-8000-000000000011';
const P2 = '9e000000-0000-4000-8000-000000000012';
const P3 = '9e000000-0000-4000-8000-000000000013';
const CAMPUS_POINT: [number, number] = [35.5635, 33.8654];

/** The size of a V-9 cell in a busy area; the fake of `private.point_area` snaps to its centre. */
const CELL = [0.0045, 0.0037] as const;
const centreOf = (p: [number, number]): [number, number] => [
  (Math.floor(p[0] / CELL[0]) + 0.5) * CELL[0],
  (Math.floor(p[1] / CELL[1]) + 0.5) * CELL[1],
];

const SETTINGS = {
  tod_factors: { windows: [], otherwise: 1 },
  slice_s: 900,
  dwell_s: 60,
  max_snap_m: 500,
  min_distance_m: 1000,
  simplify_tolerance_m: 10,
  dataset_version: 'unset',
  max_detour_s: 1200,
  detour_bucket_s: 120,
};

const stop = (seq: number, kind: string, point: number[], id: string) => ({
  id,
  seq,
  kind,
  point,
  label: kind,
  planned_eta_at: null,
  promised_at: null,
  leg_distance_m: null,
  leg_duration_s: null,
});

/** A trip of the caller's: its two ends (exact), going to the campus or from it. */
const tripOf = (id: string, origin: number[], direction = 'to_campus') => ({
  trip_id: id,
  route_version: 1,
  direction,
  departure_at: '2026-10-06T04:00:00+00:00',
  latest_arrival_at: direction === 'to_campus' ? '2026-10-06T05:00:00+00:00' : null,
  route_distance_m: null,
  route_duration_s: null,
  stops:
    direction === 'to_campus'
      ? [
          stop(0, 'origin', origin, '50000000-0000-4000-8000-000000000000'),
          stop(1, 'destination', CAMPUS_POINT, '50000000-0000-4000-8000-000000000009'),
        ]
      : [
          stop(0, 'origin', CAMPUS_POINT, '50000000-0000-4000-8000-000000000000'),
          stop(1, 'destination', origin, '50000000-0000-4000-8000-000000000009'),
        ],
});

const ctxOf = (trip: ReturnType<typeof tripOf>, pins: { id: string; point: number[] }[]) => ({
  campus: { point: CAMPUS_POINT, label: 'CST Mar Roukoz' },
  settings: SETTINGS,
  holidays: [],
  trips: [trip],
  pins: pins.map((p) => ({ passenger_request_id: p.id, point: p.point })),
});

const PINS = [
  { id: P1, point: centreOf([35.595, 33.923]) },
  { id: P2, point: centreOf([35.58, 33.9]) },
];

interface Call {
  path: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function fakeApi(
  over: { begin?: Response; ctx?: unknown; beginTrip?: string; read?: Response } = {},
) {
  const calls: Call[] = [];
  const fetcher = ((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({
      path: url.pathname,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    });
    switch (url.pathname) {
      case '/rest/v1/rpc/begin_pin_refine':
        return Promise.resolve(
          over.begin ?? Response.json({ requested_by: ME, trip_id: over.beginTrip ?? TRIP }),
        );
      case '/rest/v1/rpc/refine_pins_context':
        return Promise.resolve(
          over.read ?? Response.json(over.ctx ?? ctxOf(tripOf(TRIP, [35.6, 33.95]), PINS)),
        );
      default:
        return Promise.resolve(new Response('no', { status: 404 }));
    }
  }) as typeof fetch;
  return { calls, fetcher };
}

const osrm: Osrm = {
  nearest: () => Promise.resolve(10),
  route: () => Promise.reject(new Error('not used')),
};

/** Drive time from the plane distance (10 m/s), so a pin that moves changes every number it is in. */
function fakeMatrix(fail = false) {
  const calls: number[] = [];
  const matrix: OsrmMatrix = {
    matrix(points) {
      calls.push(points.length);
      if (fail) return Promise.reject(new OsrmError('unavailable'));
      return Promise.resolve(
        points.map((a) =>
          points.map((b): OsrmCell => {
            const m = Math.hypot((a[0] - b[0]) * 92_000, (a[1] - b[1]) * 111_000);
            return { durationS: Math.ceil(m / 10), distanceM: Math.round(m) };
          }),
        ),
      );
    },
  };
  return { matrix, calls };
}

const bodyOf = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ mode: 'refine', trip_id: TRIP, passenger_request_ids: [P1, P2], ...over });

const post = (text: string, auth: string | null = TOKEN) =>
  new Request('http://fn/trip-quote', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) },
    body: text,
  });

function run(
  text: string,
  api = fakeApi(),
  matrix: OsrmMatrix = fakeMatrix().matrix,
  budget?: number,
) {
  const logs: string[] = [];
  const handler = tripQuoteHandler({
    config: CONFIG,
    fetch: api.fetcher,
    osrm,
    matrix,
    now: () => NOW,
    log: (l) => logs.push(l),
    ...(budget === undefined ? {} : { refineBudgetMs: budget }),
  });
  return handler(post(text)).then((response) => ({ response, logs, calls: api.calls }));
}

Deno.test(
  'a pin refine: begin_pin_refine with the member token, the context with the server key, ids only',
  async () => {
    const m = fakeMatrix();
    const { response, logs, calls } = await run(bodyOf(), fakeApi(), m.matrix);
    assert.equal(response.status, 200);
    const text = await response.text();
    const out = JSON.parse(text) as { mode: string; results: Record<string, unknown>[] };
    assert.equal(out.mode, 'refined');
    // in the order asked, one row per pin, with the five fields and nothing else
    assert.deepEqual(
      out.results.map((r) => r.passenger_request_id),
      [P1, P2],
    );
    for (const r of out.results) {
      assert.deepEqual(Object.keys(r).sort(), [
        'breaks_promise',
        'campus_eta_at',
        'detour_min_display',
        'detour_s',
        'passenger_request_id',
      ]);
      assert.equal((r.detour_s as number) % SETTINGS.detour_bucket_s, 0);
      assert.match(String(r.campus_eta_at), /:00(\.000)?Z$/);
    }
    // never a point, a label, a stop id or an exact number that places a stop
    for (const word of [
      'point',
      'label',
      '50000000-0000',
      'insert_after_seq',
      '"detour_m"',
      'stop_eta_at',
    ])
      assert.equal(text.includes(word), false, word);
    assert.deepEqual(
      calls.map((c) => c.path),
      ['/rest/v1/rpc/begin_pin_refine', '/rest/v1/rpc/refine_pins_context'],
    );
    assert.equal(calls[0]!.headers.authorization, TOKEN);
    assert.equal(calls[0]!.headers.apikey, CONFIG.publicKey);
    assert.deepEqual(calls[0]!.body, { p_trip_id: TRIP, p_passenger_request_ids: [P1, P2] });
    assert.equal(calls[1]!.headers.apikey, CONFIG.serverKey);
    assert.equal(calls[1]!.headers['content-profile'], 'svc');
    // the caller is the one the member's own call named, the trip the one it checked
    assert.deepEqual(calls[1]!.body, {
      p_caller: ME,
      p_trip_id: TRIP,
      p_passenger_request_ids: [P1, P2],
    });
    // two pins and the trip's two stops: one call
    assert.deepEqual(m.calls, [4]);
    assert.deepEqual(logs, ['trip-quote: ok 200']);
  },
);

Deno.test(
  'a pin refine body is checked before any call: three keys, one to ten distinct ids',
  async () => {
    const ids = (n: number) =>
      Array.from({ length: n }, (_, i) => `9e000000-0000-4000-8000-0000000000${String(i + 10)}`);
    const cases: [string, string, string][] = [
      [bodyOf({ campus_id: TRIP }), 'campus_id', 'unknown_key'],
      [bodyOf({ trip_ids: [TRIP] }), 'trip_ids', 'unknown_key'],
      [bodyOf({ trip_id: 'nope' }), 'trip_id', 'uuid'],
      [bodyOf({ trip_id: 7 }), 'trip_id', 'uuid'],
      [bodyOf({ passenger_request_ids: [] }), 'passenger_request_ids', 'one_to_ten'],
      [bodyOf({ passenger_request_ids: ids(11) }), 'passenger_request_ids', 'one_to_ten'],
      [bodyOf({ passenger_request_ids: undefined }), 'passenger_request_ids', 'one_to_ten'],
      [bodyOf({ passenger_request_ids: [P1, 5] }), 'passenger_request_ids', 'uuid'],
      [
        bodyOf({ passenger_request_ids: [P1, P1.toUpperCase()] }),
        'passenger_request_ids',
        'distinct',
      ],
    ];
    for (const [text, field, rule] of cases) {
      const { response, calls } = await run(text);
      assert.equal(response.status, 400, text);
      const out = (await response.json()) as { message: string; details: string };
      assert.equal(out.message, 'invalid_input');
      assert.deepEqual(JSON.parse(out.details), { field, rule });
      assert.deepEqual(calls, [], 'no call before the body is right');
    }
    // ten ids are fine
    assert.equal((await run(bodyOf({ passenger_request_ids: ids(10) }))).response.status, 200);
  },
);

Deno.test('the first form of refine (trip_ids and a point) is still parsed as before', async () => {
  const { response, calls } = await run(
    JSON.stringify({
      mode: 'refine',
      campus_id: 'c0000000-0000-4000-8000-000000000001',
      direction: 'to_campus',
      point: { lat: 33.9, lng: 35.5 },
      trip_ids: [TRIP],
      passenger_request_ids: [P1],
    }),
  );
  assert.equal(response.status, 400);
  assert.deepEqual(calls, []);
});

Deno.test('a refused member call goes back as it is and nothing is read', async () => {
  const refused = Response.json(
    { code: 'PT404', message: 'not_found', details: 'trip_id' },
    { status: 404 },
  );
  const api = fakeApi({ begin: refused });
  const { response, logs, calls } = await run(bodyOf(), api);
  assert.equal(response.status, 404);
  assert.deepEqual(
    calls.map((c) => c.path),
    ['/rest/v1/rpc/begin_pin_refine'],
  );
  assert.deepEqual(logs, ['trip-quote: refused 404']);
});

Deno.test(
  'a trip other than the one checked, or a context that does not fit the ask, is a fault',
  async () => {
    const good = ctxOf(tripOf(TRIP, [35.6, 33.95]), PINS);
    const faults: [string, unknown, string?][] = [
      ['another trip named by the begin', good, TRIP_B],
      ['another trip in the context', ctxOf(tripOf(TRIP_B, [35.6, 33.95]), PINS)],
      ['two trips', { ...good, trips: [good.trips[0], tripOf(TRIP_B, [35.6, 33.95])] }],
      [
        'a pin that was not asked',
        ctxOf(tripOf(TRIP, [35.6, 33.95]), [{ id: P3, point: [35.5, 33.9] }]),
      ],
      ['a pin twice', ctxOf(tripOf(TRIP, [35.6, 33.95]), [PINS[0]!, PINS[0]!])],
      ['a pin with no point', { ...good, pins: [{ passenger_request_id: P1, point: null }] }],
      ['a pin out of range', ctxOf(tripOf(TRIP, [35.6, 33.95]), [{ id: P1, point: [35.5, 91] }])],
      [
        'a pin point of the wrong length',
        ctxOf(tripOf(TRIP, [35.6, 33.95]), [{ id: P1, point: [35.5] }]),
      ],
      ['pins that are not a list', { ...good, pins: 'x' }],
      ['no settings', { ...good, settings: null }],
      ['pins without a trip', { ...good, trips: [] }],
    ];
    for (const [what, ctx, beginTrip] of faults) {
      const api = fakeApi(beginTrip === undefined ? { ctx } : { ctx, beginTrip });
      const { response, logs } = await run(bodyOf(), api);
      assert.equal(response.status, 500, what);
      assert.deepEqual(await response.json(), { message: 'internal' }, what);
      assert.deepEqual(logs, ['trip-quote: internal 500'], what);
    }
  },
);

Deno.test(
  'no live trip and no pin is an answer: refined, nothing to rank, no OSRM call',
  async () => {
    const m = fakeMatrix();
    const api = fakeApi({ ctx: { ...ctxOf(tripOf(TRIP, [35.6, 33.95]), []), trips: [] } });
    const { response } = await run(bodyOf(), api, m.matrix);
    assert.deepEqual(await response.json(), { mode: 'refined', results: [] });
    assert.deepEqual(m.calls, []);
  },
);

Deno.test('OSRM down is an answer: estimates_only, no result', async () => {
  const { response, logs } = await run(bodyOf(), fakeApi(), fakeMatrix(true).matrix);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { mode: 'estimates_only', results: [] });
  assert.deepEqual(logs, ['trip-quote: ok_estimates_only 200']);
});

Deno.test('a stalled OSRM answers estimates_only at its budget', async () => {
  const stalled: OsrmMatrix = { matrix: () => new Promise<OsrmCell[][]>(() => undefined) };
  const { response } = await run(bodyOf(), fakeApi(), stalled, 20);
  assert.deepEqual(await response.json(), { mode: 'estimates_only', results: [] });
});

Deno.test('a pin over max_detour_s is left out, the others stay, in the order asked', async () => {
  const far = { id: P2, point: [36.5, 34.5] }; // a long way off the line
  const api = fakeApi({ ctx: ctxOf(tripOf(TRIP, [35.6, 33.95]), [far, PINS[0]!]) });
  const { response } = await run(bodyOf({ passenger_request_ids: [P2, P1] }), api);
  const out = (await response.json()) as { results: { passenger_request_id: string }[] };
  assert.deepEqual(
    out.results.map((r) => r.passenger_request_id),
    [P1],
  );
});

Deno.test(
  'from a campus the campus time is null; to a campus it is a whole minute, rounded up',
  async () => {
    const to = (await (await run(bodyOf())).response.json()) as {
      results: { campus_eta_at: string }[];
    };
    for (const r of to.results) assert.match(r.campus_eta_at, /T[0-9]{2}:[0-9]{2}:00(\.000)?Z$/);
    const from = ctxOf(tripOf(TRIP, [35.6, 33.95], 'from_campus'), PINS);
    const out = (await (await run(bodyOf(), fakeApi({ ctx: from }))).response.json()) as {
      results: { campus_eta_at: string | null }[];
    };
    assert.equal(out.results.length, 2);
    for (const r of out.results) assert.equal(r.campus_eta_at, null);
  },
);

// The rule of the student's 17 Dec decision: a driver with several trips must not narrow a passenger's area. The
// context holds a pin as its area's centre (pgTAP 83-refine-pins-context proves that on the database); here the handler
// is shown to add nothing finer: whatever the true point inside one cell, every trip answers the same, and the
// request never carries a coordinate at all.
Deno.test('several trips of one driver cannot narrow a pin below its area', async () => {
  const trips = [
    tripOf(TRIP, [35.6, 33.95]),
    tripOf(TRIP_B, [35.55, 33.97]),
    tripOf('7a000000-0000-4000-8000-000000000003', [35.62, 33.91], 'from_campus'),
  ];
  // three true points of one cell (a pin moved by a few hundred metres) and one of the next cell
  const inside: [number, number][] = [
    [35.5952, 33.9235],
    [35.5981, 33.9253 - 0.0001],
    [35.5989, 33.9218],
  ];
  const next: [number, number] = [35.5952 + 0.0046, 33.9235];
  assert.deepEqual(centreOf(inside[0]!), centreOf(inside[1]!));
  assert.deepEqual(centreOf(inside[0]!), centreOf(inside[2]!));
  assert.notDeepEqual(centreOf(inside[0]!), centreOf(next));
  const answers: string[][] = [];
  for (const trip of trips) {
    const per: string[] = [];
    for (const truePoint of [...inside, next]) {
      const api = fakeApi({
        ctx: ctxOf(trip, [{ id: P1, point: centreOf(truePoint) }]),
        beginTrip: trip.trip_id,
      });
      const { response, calls } = await run(
        bodyOf({ trip_id: trip.trip_id, passenger_request_ids: [P1] }),
        api,
      );
      per.push(JSON.stringify(await response.json()));
      // the request has no coordinate to leak: ids only, and the server's call repeats them
      for (const c of calls)
        assert.equal(JSON.stringify(c.body).match(/-?\d+\.\d+/), null, JSON.stringify(c.body));
    }
    // the three true points of one cell give one answer on this trip
    assert.equal(per[0], per[1]);
    assert.equal(per[0], per[2]);
    answers.push(per);
  }
  // the next cell is a real difference somewhere, so the test above is not vacuous
  assert.equal(
    answers.some((per) => per[0] !== per[3]),
    true,
  );
});

Deno.test(
  'a method other than POST and a missing token are refused as for every mode',
  async () => {
    const handler = tripQuoteHandler({
      config: CONFIG,
      fetch: fakeApi().fetcher,
      osrm,
      now: () => NOW,
      log: () => undefined,
    });
    assert.equal((await handler(new Request('http://fn/trip-quote'))).status, 405);
    assert.equal((await handler(post(bodyOf(), null))).status, 401);
  },
);

Deno.test(
  'toPinView: the bucket and the minute round UP, the minutes come from the bucket, the flag is kept',
  () => {
    const refined: RefinedTrip & { passenger_request_id: string } = {
      passenger_request_id: P1,
      trip_id: TRIP,
      route_version: 1,
      insert_after_seq: 0,
      detour_s: 121,
      detour_m: 1_234,
      detour_min_display: 3,
      tod_factor: 1.12,
      stop_eta_at: '2026-10-06T04:10:17.000Z',
      campus_eta_at: '2026-10-06T04:31:01.000Z',
      breaks_promise: true,
    };
    assert.deepEqual(toPinView([refined], 120), [
      {
        passenger_request_id: P1,
        detour_s: 240,
        detour_min_display: 5,
        campus_eta_at: '2026-10-06T04:32:00.000Z',
        breaks_promise: true,
      },
    ]);
    // an exact minute stays, a drive from a campus has no campus time
    assert.equal(
      toPinView([{ ...refined, campus_eta_at: '2026-10-06T04:31:00.000Z' }], 120)[0]!.campus_eta_at,
      '2026-10-06T04:31:00.000Z',
    );
    assert.equal(toPinView([{ ...refined, campus_eta_at: null }], 120)[0]!.campus_eta_at, null);
  },
);

Deno.test(
  'a trip whose campus time passes the latest arrival says breaks_promise, and a calm one does not',
  async () => {
    const late = { ...tripOf(TRIP, [35.6, 33.95]), latest_arrival_at: '2026-10-06T04:05:00+00:00' };
    const tight = (await (
      await run(bodyOf(), fakeApi({ ctx: ctxOf(late, PINS) }))
    ).response.json()) as {
      results: { breaks_promise: boolean }[];
    };
    assert.deepEqual(
      tight.results.map((r) => r.breaks_promise),
      [true, true],
    );
    const calm = (await (await run(bodyOf())).response.json()) as {
      results: { breaks_promise: boolean }[];
    };
    assert.deepEqual(
      calm.results.map((r) => r.breaks_promise),
      [false, false],
    );
  },
);

Deno.test('the answer follows the order asked, whatever order the read gave', async () => {
  const api = fakeApi({ ctx: ctxOf(tripOf(TRIP, [35.6, 33.95]), [PINS[1]!, PINS[0]!]) });
  const out = (await (await run(bodyOf(), api)).response.json()) as {
    results: { passenger_request_id: string }[];
  };
  assert.deepEqual(
    out.results.map((r) => r.passenger_request_id),
    [P1, P2],
  );
});

Deno.test('upper-case ids are accepted and sent on in lower case', async () => {
  const { response, calls } = await run(
    bodyOf({ trip_id: TRIP.toUpperCase(), passenger_request_ids: [P1.toUpperCase(), P2] }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(calls[0]!.body, { p_trip_id: TRIP, p_passenger_request_ids: [P1, P2] });
});

Deno.test(
  'a caller that is not a uuid, a bad longitude, bad settings or a broken OSRM are faults, not answers',
  async () => {
    const good = ctxOf(tripOf(TRIP, [35.6, 33.95]), PINS);
    const cases: [string, ReturnType<typeof fakeApi>, OsrmMatrix?][] = [
      ['caller', fakeApi({ begin: Response.json({ requested_by: 'me', trip_id: TRIP }) })],
      [
        'longitude',
        fakeApi({ ctx: ctxOf(tripOf(TRIP, [35.6, 33.95]), [{ id: P1, point: [181, 33.9] }]) }),
      ],
      ['tod_factors', fakeApi({ ctx: { ...good, settings: { ...SETTINGS, tod_factors: {} } } })],
      [
        'matrix',
        fakeApi(),
        { matrix: () => Promise.reject(new Error('boom')) } satisfies OsrmMatrix,
      ],
    ];
    for (const [what, api, matrix] of cases) {
      const { response } = await run(bodyOf(), api, matrix);
      assert.equal(response.status, 500, what);
    }
  },
);

Deno.test(
  'the read refusing after the member call (the trip or driver changed) is passed on',
  async () => {
    for (const [status, code] of [
      [403, 'PT403'],
      [404, 'PT404'],
      [409, 'PT409'],
    ] as const) {
      const body = { code, message: 'refused', details: null, hint: null };
      const { response, logs } = await run(
        bodyOf(),
        fakeApi({ read: Response.json(body, { status }) }),
      );
      assert.equal(response.status, status);
      assert.deepEqual(await response.json(), body);
      assert.deepEqual(logs, [`trip-quote: refused ${String(status)}`]);
    }
    // PostgREST's own 404 ("no such function") is our fault, not the driver's.
    const missing = Response.json({ code: 'PGRST202', message: 'no function' }, { status: 404 });
    const { response } = await run(bodyOf(), fakeApi({ read: missing }));
    assert.equal(response.status, 500);
  },
);
