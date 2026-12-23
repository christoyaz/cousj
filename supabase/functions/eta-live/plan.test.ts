// plan.ts (B38b; 04 §5.6): the pure part of eta-live: the body's shape, who the token is, whether the session still
// runs, which stops the legs are asked for, and the answer's shape.
import assert from 'node:assert/strict';
import {
  EtaLiveError,
  legsAnswer,
  readNavTiming,
  parseRequest,
  planRoute,
  readNavStops,
  readSession,
  sessionGate,
  tokenSubject,
  type NavStop,
} from './plan.ts';

const SESSION = 'a3a00000-0000-4000-8000-000000000001';
const DRIVER = 'd0000000-0000-4000-8000-000000000001';
const NOW = Date.parse('2026-12-18T07:00:00Z');

const body = (over: Record<string, unknown> = {}) => ({
  session_id: SESSION,
  pos: { lat: 33.923534, lng: 35.595124 },
  remaining_seqs: [2, 4],
  ...over,
});

function refused(run: () => unknown, status: number, code: string, detail: object): void {
  assert.throws(run, (e: unknown) => {
    assert.ok(e instanceof EtaLiveError);
    assert.equal(e.status, status);
    assert.equal(e.code, code);
    assert.deepEqual(e.detail, detail);
    return true;
  });
}

Deno.test('parseRequest: the position is rounded to 5 decimals, the session id lower-cased', () => {
  const r = parseRequest(body({ session_id: SESSION.toUpperCase() }));
  assert.equal(r.sessionId, SESSION);
  assert.deepEqual(r.pos, [35.59512, 33.92353]);
  assert.deepEqual(r.remainingSeqs, [2, 4]);
  assert.deepEqual(parseRequest(body({ remaining_seqs: [] })).remainingSeqs, []);
  // the limit itself is allowed
  const twelve = Array.from({ length: 12 }, (_, i) => i);
  assert.deepEqual(parseRequest(body({ remaining_seqs: twelve })).remainingSeqs, twelve);
});

Deno.test('parseRequest refuses every other shape with the field and the rule', () => {
  const cases: [unknown, string, string][] = [
    [null, 'body', 'object'],
    [[], 'body', 'object'],
    [body({ extra: 1 }), 'extra', 'unknown_key'],
    [body({ session_id: 'nope' }), 'session_id', 'uuid'],
    [body({ session_id: 5 }), 'session_id', 'uuid'],
    [body({ pos: null }), 'pos', 'lat_lng'],
    [body({ pos: { lat: 33.9 } }), 'pos', 'lat_lng'],
    [body({ pos: { lat: 33.9, lng: 35.5, acc: 3 } }), 'pos', 'lat_lng'],
    [body({ pos: { lat: '33.9', lng: 35.5 } }), 'pos', 'lat_lng'],
    [body({ pos: { lat: 91, lng: 35.5 } }), 'pos', 'lat_lng'],
    [body({ pos: { lat: 33.9, lng: 181 } }), 'pos', 'lat_lng'],
    [body({ pos: { lat: Number.NaN, lng: 35.5 } }), 'pos', 'lat_lng'],
    [body({ remaining_seqs: 'x' }), 'remaining_seqs', 'array'],
    [body({ remaining_seqs: [1.5] }), 'remaining_seqs', 'seq'],
    [body({ remaining_seqs: [-1] }), 'remaining_seqs', 'seq'],
    [body({ remaining_seqs: ['1'] }), 'remaining_seqs', 'seq'],
    [body({ remaining_seqs: [1, 1] }), 'remaining_seqs', 'unique'],
    [
      body({ remaining_seqs: Array.from({ length: 13 }, (_, i) => i) }),
      'remaining_seqs',
      'max_length',
    ],
  ];
  for (const [raw, field, rule] of cases) {
    refused(() => parseRequest(raw), 400, 'invalid_input', { field, rule });
  }
  const noPos: Record<string, unknown> = body();
  delete noPos.pos;
  refused(() => parseRequest(noPos), 400, 'invalid_input', { field: 'pos', rule: 'lat_lng' });
  const noSeqs: Record<string, unknown> = body();
  delete noSeqs.remaining_seqs;
  refused(() => parseRequest(noSeqs), 400, 'invalid_input', {
    field: 'remaining_seqs',
    rule: 'array',
  });
});

const jwt = (claims: unknown) =>
  `Bearer eyJhbGciOiJFUzI1NiJ9.${btoa(JSON.stringify(claims)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.sig`;

Deno.test('tokenSubject reads the sub claim of a token PostgREST already accepted', () => {
  assert.equal(tokenSubject(jwt({ sub: DRIVER.toUpperCase() })), DRIVER);
  assert.equal(tokenSubject(jwt({ sub: 'x' })), null);
  assert.equal(tokenSubject(jwt({ sub: 5 })), null);
  assert.equal(tokenSubject(jwt({})), null);
  assert.equal(tokenSubject('Bearer a.b'), null);
  assert.equal(tokenSubject('Bearer a.!!!.c'), null);
  assert.equal(tokenSubject('Bearer a.bm90IGpzb24.c'), null);
  assert.equal(tokenSubject(''), null);
});

const row = (over: Record<string, unknown> = {}) => ({
  trip_id: '7a000000-0000-4000-8000-000000000001',
  driver_id: DRIVER,
  expires_at: '2026-12-18T08:00:00+00:00',
  ended_at: null,
  ...over,
});

Deno.test('readSession: one row, or none, or a fault', () => {
  assert.equal(readSession([]), null);
  const s = readSession([row()])!;
  assert.equal(s.tripId, '7a000000-0000-4000-8000-000000000001');
  assert.equal(s.driverId, DRIVER);
  assert.equal(s.expiresAtMs, Date.parse('2026-12-18T08:00:00Z'));
  assert.equal(s.ended, false);
  assert.equal(readSession([row({ ended_at: '2026-12-18T07:30:00+00:00' })])!.ended, true);
  assert.equal(readSession([row({ driver_id: null })])!.driverId, null);
  for (const bad of [
    {},
    [row(), row()],
    [row({ trip_id: 'nope' })],
    [row({ driver_id: 'x' })],
    [row({ expires_at: 'soon' })],
    [row({ ended_at: 5 })],
    ['x'],
  ]) {
    assert.throws(() => readSession(bad), /session/);
  }
});

Deno.test('sessionGate: only the driver, only while the session is active', () => {
  const ok = readSession([row()])!;
  sessionGate(ok, DRIVER, NOW);
  sessionGate(ok, DRIVER.toUpperCase(), NOW);
  // a watcher, another member, or a token with no usable sub: not_found, never a hint that the session exists
  for (const sub of ['d0000000-0000-4000-8000-000000000002', null]) {
    refused(() => sessionGate(ok, sub, NOW), 404, 'not_found', { field: 'session_id' });
  }
  // ended, or past its expiry (the instant itself is past)
  const ended = readSession([row({ ended_at: '2026-12-18T06:59:00+00:00' })])!;
  refused(() => sessionGate(ended, DRIVER, NOW), 409, 'invalid_state', {
    state: 'ended',
    allowed: ['active'],
  });
  refused(() => sessionGate(ok, DRIVER, Date.parse('2026-12-18T08:00:00Z')), 409, 'invalid_state', {
    state: 'ended',
    allowed: ['active'],
  });
  sessionGate(ok, DRIVER, Date.parse('2026-12-18T07:59:59Z'));
  // the session of a deleted driver (driver_id null in the table) is nobody's
  const orphan = { ...ok, driverId: null };
  refused(() => sessionGate(orphan, DRIVER, NOW), 404, 'not_found', { field: 'session_id' });
});

const nav = (extra: Record<string, unknown>[] = []) => ({
  trip_id: '7a000000-0000-4000-8000-000000000001',
  direction: 'to_campus',
  stops: [
    { seq: 2, kind: 'pickup', label: 'A', lat: 33.95, lng: 35.6 },
    { seq: 3, kind: 'dropoff', label: 'B', lat: 33.94, lng: 35.59 },
    { seq: 4, kind: 'pickup', label: 'C', lat: 33.93, lng: 35.58 },
    { seq: null, kind: 'campus', label: 'CST', lat: 33.8654, lng: 35.5635 },
    ...extra,
  ],
});

Deno.test('readNavStops reads get_navigation_stops and refuses a shape it does not know', () => {
  const stops = readNavStops(nav());
  assert.equal(stops.length, 4);
  assert.deepEqual(stops[0], { seq: 2, kind: 'pickup', point: [35.6, 33.95] });
  assert.deepEqual(stops[3], { seq: null, kind: 'campus', point: [35.5635, 33.8654] });
  for (const bad of [
    null,
    { stops: 'x' },
    { stops: [{ seq: 1, kind: 'pickup', lat: 'a', lng: 35 }] },
    { stops: [{ seq: 1, kind: 'pickup', lat: 95, lng: 35 }] },
    { stops: [{ seq: 1, kind: 'pickup', lat: 33, lng: 181 }] },
    { stops: [{ seq: 1.5, kind: 'pickup', lat: 33, lng: 35 }] },
    { stops: [{ seq: -1, kind: 'pickup', lat: 33, lng: 35 }] },
    { stops: [{ seq: null, kind: 'pickup', lat: 33, lng: 35 }] },
    { stops: [{ seq: 4, kind: 'campus', lat: 33, lng: 35 }] },
    { stops: [{ seq: 1, kind: 'origin', lat: 33, lng: 35 }] },
    { stops: [null] },
  ]) {
    assert.throws(() => readNavStops(bad), /navigation stops/);
  }
});

Deno.test(
  'planRoute: the campus always, the other stops only if the device still counts them, in route order',
  () => {
    const stops = readNavStops(nav());
    let plan = planRoute(stops, [2, 4]);
    assert.deepEqual(plan.seqs, [2, 4, null]);
    assert.deepEqual(plan.points, [
      [35.6, 33.95],
      [35.58, 33.93],
      [35.5635, 33.8654],
    ]);
    // the device's order does not matter, and a seq the server no longer has pending is left out
    plan = planRoute(stops, [4, 3, 99]);
    assert.deepEqual(plan.seqs, [3, 4, null]);
    plan = planRoute(stops, []);
    assert.deepEqual(plan.seqs, [null]);
    // from-campus: the destination has a seq and goes in only when asked for
    const away: NavStop[] = [
      { seq: 5, kind: 'dropoff', point: [35.5, 33.9] },
      { seq: 6, kind: 'destination', point: [35.6, 33.95] },
    ];
    assert.deepEqual(planRoute(away, [5, 6]).seqs, [5, 6]);
    assert.deepEqual(planRoute(away, [5]).seqs, [5]);
    assert.deepEqual(planRoute(away, []).seqs, []);
    // only the campus is kept without a seq: a stop of another kind with no seq never is
    const odd: NavStop[] = [{ seq: null, kind: 'pickup', point: [35.5, 33.9] }];
    assert.deepEqual(planRoute(odd, []).seqs, []);
  },
);

Deno.test('legsAnswer: each leg with its stop and kind, then the factor and the dwell', () => {
  const stops = readNavStops(nav());
  const plan = planRoute(stops, [2, 4]);
  const timing = readNavTiming({ tod_factor: 1.3, dwell_s: 60 });
  assert.deepEqual(legsAnswer([300, 400, 500], plan, timing), {
    legs_s: [300, 400, 500],
    seqs: [2, 4, null],
    kinds: ['pickup', plan.kinds[1], 'campus'],
    tod_factor: 1.3,
    dwell_s: 60,
  });
  assert.throws(() => legsAnswer([300], plan, timing), /legs/);
});

Deno.test('readNavTiming refuses a factor or a dwell it cannot use', () => {
  assert.deepEqual(readNavTiming({ tod_factor: 1, dwell_s: 0 }), { todFactor: 1, dwellS: 0 });
  for (const bad of [
    null,
    { dwell_s: 60 },
    { tod_factor: 0, dwell_s: 60 },
    { tod_factor: '1.1', dwell_s: 60 },
    { tod_factor: 11, dwell_s: 60 },
    { tod_factor: 1.1 },
    { tod_factor: 1.1, dwell_s: -1 },
    { tod_factor: 1.1, dwell_s: 1.5 },
  ]) {
    assert.throws(() => readNavTiming(bad), /navigation timing/);
  }
});
