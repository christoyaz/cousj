// B101 part 2: the three signed-in k6 scripts, run for real under vitest with k6's modules replaced by recorders.
// What is pinned: each script refuses by itself every target but the local stack; every request goes out with
// `redirects: 0`; a rate-limited answer is counted apart; a join that is never answered, a socket the server closes,
// a rider that gets nothing and a member that never joins each fail the run (their metric is recorded).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (event: Record<string, unknown>) => void;

const k6 = vi.hoisted(() => {
  const state = {
    calls: [] as {
      method: string;
      url: string;
      params: Record<string, unknown>;
      body?: string | undefined;
    }[],
    sleeps: [] as number[],
    checks: [] as { name: string; ok: boolean }[],
    answers: [] as {
      status: number;
      body?: string;
      timings: { duration: number };
      json: () => unknown;
    }[],
    metrics: new Map<string, unknown[]>(),
    sockets: [] as {
      url: string;
      sent: string[];
      closed: boolean;
      listeners: Record<string, Listener[]>;
    }[],
    exec: {
      scenario: { iterationInTest: 0, startTime: 0 },
      vu: { idInTest: 1, iterationInScenario: 0 },
    },
  };
  const metric = class {
    private readonly name: string;
    constructor(name: string) {
      this.name = name;
    }
    add(value: unknown): void {
      const list = state.metrics.get(this.name) ?? [];
      list.push(value);
      state.metrics.set(this.name, list);
    }
  };
  return { state, metric };
});

vi.mock('k6/http', () => {
  const record =
    (method: string) =>
    (url: string, ...rest: unknown[]) => {
      const params = (method === 'post' ? rest[1] : rest[0]) as Record<string, unknown>;
      k6.state.calls.push({
        method,
        url,
        params,
        body: method === 'post' ? String(rest[0]) : undefined,
      });
      return (
        k6.state.answers.shift() ?? {
          status: 200,
          timings: { duration: 5 },
          // The search-trips function answers {mode, results} (its handler: rank.ts), the RPCs a list.
          json: () => (url.endsWith('/search-trips') ? { mode: 'refined', results: [] } : []),
        }
      );
    };
  return { default: { get: record('get'), post: record('post'), expectedStatuses: () => null } };
});
vi.mock('k6', () => ({
  check: (response: unknown, checks: Record<string, (r: unknown) => boolean>) => {
    for (const [name, fn] of Object.entries(checks))
      k6.state.checks.push({ name, ok: fn(response) });
  },
  sleep: (seconds: number) => {
    k6.state.sleeps.push(seconds);
  },
}));
vi.mock('k6/metrics', () => ({
  Counter: class extends k6.metric {},
  Trend: class extends k6.metric {},
  Rate: class extends k6.metric {},
}));
vi.mock('k6/data', () => ({
  SharedArray: class extends Array<unknown> {
    constructor(_name: string, make: () => unknown[]) {
      super();
      this.push(...make());
    }
  },
}));
vi.mock('k6/execution', () => ({ default: k6.state.exec }));
vi.mock('k6/encoding', () => ({
  default: { b64decode: (text: string) => Buffer.from(text, 'base64url').toString('utf8') },
}));
vi.mock('k6/websockets', () => ({
  WebSocket: class {
    private readonly record: (typeof k6.state.sockets)[number];
    constructor(url: string) {
      this.record = { url, sent: [], closed: false, listeners: {} };
      k6.state.sockets.push(this.record);
    }
    addEventListener(name: string, fn: Listener): void {
      (this.record.listeners[name] ??= []).push(fn);
    }
    send(text: string): void {
      this.record.sent.push(text);
    }
    close(): void {
      this.record.closed = true;
    }
  },
}));

const jwt = (sub: string): string =>
  `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;
const TOKENS = JSON.stringify([
  { user: 'drv', token: jwt('11111111-1111-4111-8111-111111111111') },
  { user: 'r1', token: jwt('22222222-2222-4222-8222-222222222222') },
  { user: 'r2', token: jwt('33333333-3333-4333-8333-333333333333') },
]);
const LIVE = JSON.stringify({
  sessions: [
    { session: '44444444-4444-4444-8444-444444444444', driver: 'drv', riders: ['r1', 'r2'] },
  ],
});
const LOCAL = 'http://127.0.0.1:54321';
const STAGING_API = 'https://api.cousj-staging.duckdns.org';
let tokenFile = TOKENS;

async function load(script: string, env: Record<string, string>): Promise<Record<string, unknown>> {
  vi.resetModules();
  vi.stubGlobal('__ENV', { COUSJ_LOAD_APIKEY: 'public', SEARCH_DATE: '2026-12-25', ...env });
  vi.stubGlobal('__VU', 1);
  vi.stubGlobal('open', (path: string) => (path.endsWith('live.json') ? LIVE : tokenFile));
  return (await import(`../../load/k6/${script}.js`)) as Record<string, unknown>;
}
const recorded = (name: string): unknown[] => k6.state.metrics.get(name) ?? [];

beforeEach(() => {
  vi.useFakeTimers();
  k6.state.calls.length = 0;
  k6.state.sleeps.length = 0;
  k6.state.checks.length = 0;
  k6.state.answers.length = 0;
  k6.state.metrics.clear();
  k6.state.sockets.length = 0;
  k6.state.exec.scenario.iterationInTest = 0;
  k6.state.exec.vu.idInTest = 1;
  k6.state.exec.vu.iterationInScenario = 0;
  k6.state.exec.scenario.startTime = Date.now();
  tokenFile = TOKENS;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each(['signed-in', 'realtime', 'live'])('%s.js refuses by itself', (script) => {
  it.each([
    'https://example.com',
    'https://api.cousj-staging.duckdns.org',
    'https://cousj-staging.duckdns.org',
    'http://127.0.0.1.evil.example:54321',
    'http://127.0.0.1:54321/',
    'http://127.0.0.1',
    '',
  ])('the target %j', async (target) => {
    await expect(load(script, { BASE_URL: target })).rejects.toThrow(/refused/);
  });

  it('a missing key, and accepts the local stack', async () => {
    await expect(load(script, { BASE_URL: LOCAL, COUSJ_LOAD_APIKEY: '' })).rejects.toThrow(
      /refused/,
    );
    await expect(load(script, { BASE_URL: LOCAL, PROFILE: 'huge' })).rejects.toThrow(/refused/);
    await expect(load(script, { BASE_URL: LOCAL })).resolves.toBeTruthy();
  });
});

describe('signed-in.js', () => {
  const answer = (status: number, rows: unknown = []) => ({
    status,
    timings: { duration: 7 },
    json: () => rows,
  });

  it('sends every request, setup included, with redirects off, to the local stack, with the member as bearer', async () => {
    const mod = await load('signed-in', { BASE_URL: LOCAL });
    k6.state.answers.push(answer(200, [{ id: 'c1', code: 'CST' }]));
    const data = (mod['setup'] as () => { ids: Record<string, string> })();
    expect(data.ids).toEqual({ CST: 'c1' });
    for (let n = 0; n < 40; n += 1) {
      k6.state.exec.scenario.iterationInTest = n;
      (mod['default'] as (d: unknown) => void)({ ids: { CST: 'c1', CSM: 'c2' } });
    }
    expect(k6.state.calls.length).toBeGreaterThan(30);
    for (const call of k6.state.calls) {
      expect(call.params['redirects']).toBe(0);
      expect(call.url.startsWith(`${LOCAL}/rest/v1/`)).toBe(true);
    }
  });

  it('counts a rate-limited answer apart and times only the answers that came back 200', async () => {
    const mod = await load('signed-in', { BASE_URL: LOCAL });
    const run = (n: number): void => {
      k6.state.exec.scenario.iterationInTest = n;
      (mod['default'] as (d: unknown) => void)({ ids: { CST: 'c', CSM: 'c', CLN: 'c' } });
    };
    // iteration 0 is a search (pick 3); iteration 2 is not (pick 17).
    k6.state.answers.push(answer(429));
    run(0);
    expect(recorded('rate_limited')).toEqual([1]);
    expect(recorded('search_ms')).toEqual([]);
    k6.state.answers.push(answer(200, [{}, {}]));
    run(0);
    expect(recorded('search_ms')).toEqual([7]);
    expect(recorded('search_rows')).toEqual([2]);
    k6.state.answers.push(answer(200));
    run(2);
    expect(recorded('rpc_ms')).toEqual([7]);
    expect(recorded('search_ms')).toEqual([7]);
  });
});

describe('realtime.js', () => {
  const start = async (): Promise<(typeof k6.state.sockets)[number]> => {
    const mod = await load('realtime', { BASE_URL: LOCAL, PROFILE: 'smoke', CONNECTIONS: '5' });
    (mod['default'] as () => void)();
    const socket = k6.state.sockets[0];
    if (socket === undefined) throw new Error('no socket');
    return socket;
  };
  const fire = (
    socket: (typeof k6.state.sockets)[number],
    name: string,
    event: Record<string, unknown> = {},
  ): void => {
    for (const fn of socket.listeners[name] ?? []) fn(event);
  };

  it('fails the run when too few joins succeeded, and when a join is refused, slow or closed early (review M2)', async () => {
    const mod = await load('realtime', { BASE_URL: LOCAL, PROFILE: 'smoke', CONNECTIONS: '5' });
    expect((mod['options'] as { thresholds: unknown }).thresholds).toEqual({
      join_ms: ['p(95)<1000'],
      join_failed: ['count==0'],
      closed_early: ['count==0'],
      joined: ['count>=5'],
    });
  });

  it('refuses a token file whose members carry no token, instead of running with zero joins', async () => {
    tokenFile = JSON.stringify([{ user: 'a' }]);
    await expect(
      load('realtime', { BASE_URL: LOCAL, PROFILE: 'smoke', CONNECTIONS: '2' }),
    ).rejects.toThrow(/refused/);
  });

  it('joins its own private user topic over ws on the local stack, with the member token', async () => {
    const socket = await start();
    expect(socket.url.startsWith('ws://127.0.0.1:54321/realtime/v1/websocket?')).toBe(true);
    fire(socket, 'open');
    const join = JSON.parse(socket.sent[0] ?? '{}') as {
      topic: string;
      payload: { config: { private: boolean } };
    };
    expect(join.topic).toBe('realtime:user:11111111-1111-4111-8111-111111111111');
    expect(join.payload.config.private).toBe(true);
  });

  it('counts a join that is never answered as failed when the hold ends', async () => {
    const socket = await start();
    fire(socket, 'open');
    await vi.advanceTimersByTimeAsync(25_000);
    expect(recorded('join_failed')).toEqual([1]);
    expect(socket.closed).toBe(true);
    fire(socket, 'close');
    expect(recorded('closed_early')).toEqual([]);
  });

  it('counts an answered join, and then a clean end, as no failure', async () => {
    const socket = await start();
    fire(socket, 'open');
    fire(socket, 'message', {
      data: JSON.stringify({
        topic: 'realtime:user:11111111-1111-4111-8111-111111111111',
        event: 'phx_reply',
        payload: { status: 'ok' },
      }),
    });
    await vi.advanceTimersByTimeAsync(25_000);
    expect(recorded('joined')).toEqual([1]);
    expect(recorded('join_failed')).toEqual([]);
    expect(recorded('closed_early')).toEqual([]);
  });

  it('counts a refused join, and a socket the server closes early, as failures', async () => {
    const socket = await start();
    fire(socket, 'open');
    fire(socket, 'message', {
      data: JSON.stringify({
        topic: 'realtime:user:11111111-1111-4111-8111-111111111111',
        event: 'phx_reply',
        payload: { status: 'error' },
      }),
    });
    expect(recorded('join_failed')).toEqual([1]);
    fire(socket, 'close');
    expect(recorded('closed_early')).toEqual([1]);
  });
});

describe('live.js', () => {
  const start = async (id: number): Promise<(typeof k6.state.sockets)[number]> => {
    const mod = await load('live', { BASE_URL: LOCAL, PROFILE: 'smoke', POS_RATE: '10' });
    k6.state.exec.vu.idInTest = id;
    (mod['default'] as () => void)();
    const socket = k6.state.sockets[0];
    if (socket === undefined) throw new Error('no socket');
    return socket;
  };
  const fire = (
    socket: (typeof k6.state.sockets)[number],
    name: string,
    event: Record<string, unknown> = {},
  ): void => {
    for (const fn of socket.listeners[name] ?? []) fn(event);
  };
  const SESSION = '44444444-4444-4444-8444-444444444444';
  const pos = (seq: number): { data: string } => ({
    data: JSON.stringify({
      topic: `realtime:live:${SESSION}`,
      event: 'broadcast',
      payload: { event: 'pos', payload: { seq, ts: Date.now() } },
    }),
  });

  it('fails the run on a refused join, a missed position, a slow delivery or a rider short of positions', async () => {
    const mod = await load('live', { BASE_URL: LOCAL, PROFILE: 'smoke', POS_RATE: '10' });
    expect((mod['options'] as { thresholds: unknown }).thresholds).toEqual({
      join_failed: ['count==0'],
      joined_ok: ['count==3'],
      rider_complete: ['rate==1'],
      pos_missed: ['count==0'],
      delivery_ms: ['p(95)<1000'],
    });
  });

  it('has the driver send positions on the session topic, and the riders send none', async () => {
    const driver = await start(1);
    fire(driver, 'open');
    await vi.advanceTimersByTimeAsync(4_500);
    const sends = driver.sent.map((text) => JSON.parse(text) as { topic: string; event: string });
    expect(
      sends.some((m) => m.event === 'broadcast' && m.topic === `realtime:live:${SESSION}`),
    ).toBe(true);
    expect(recorded('pos_sent').length).toBeGreaterThan(0);
    k6.state.sockets.length = 0;
    const rider = await start(2);
    fire(rider, 'open');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(
      rider.sent.every((text) => (JSON.parse(text) as { event: string }).event !== 'broadcast'),
    ).toBe(true);
  });

  it('fails a rider that received nothing, even with no gap to count', async () => {
    const rider = await start(2);
    fire(rider, 'open');
    await vi.advanceTimersByTimeAsync(25_000);
    expect(recorded('rider_complete')).toEqual([false]);
    expect(recorded('pos_missed')).toEqual([]);
  });

  it('passes a rider that received its share, and counts a gap in the numbering', async () => {
    const rider = await start(2);
    fire(rider, 'open');
    fire(rider, 'message', {
      data: JSON.stringify({
        topic: `realtime:live:${SESSION}`,
        event: 'phx_reply',
        ref: '1',
        payload: { status: 'ok' },
      }),
    });
    expect(recorded('joined_ok')).toEqual([1]);
    for (let seq = 1; seq <= 150; seq += 1) fire(rider, 'message', pos(seq === 50 ? 51 : seq));
    await vi.advanceTimersByTimeAsync(25_000);
    expect(recorded('rider_complete')).toEqual([true]);
    expect(recorded('pos_missed').length).toBeGreaterThan(0);
  });

  it('counts a socket the server closes early as a failed join, and a refused join', async () => {
    const rider = await start(2);
    fire(rider, 'open');
    fire(rider, 'close');
    expect(recorded('join_failed')).toEqual([1]);
    fire(rider, 'message', {
      data: JSON.stringify({
        topic: `realtime:live:${SESSION}`,
        event: 'phx_reply',
        ref: '1',
        payload: { status: 'error' },
      }),
    });
    expect(recorded('join_failed')).toEqual([1, 1]);
  });
});

describe('signed-in.js on the local profiles judges the answer, not only the status (review M1)', () => {
  const run = async (n: number, answer: { status: number; json: () => unknown }) => {
    const mod = await load('signed-in', { BASE_URL: LOCAL });
    k6.state.exec.scenario.iterationInTest = n;
    k6.state.answers.push({ ...answer, timings: { duration: 3 } });
    const turn = (): void => {
      (mod['default'] as (d: unknown) => void)({ ids: { CST: 'c', CSM: 'c', CLN: 'c' } });
    };
    expect(turn).not.toThrow();
    return k6.state.checks.at(-1);
  };

  it('fails the check of a search answered 200 with something that is not a list, and of one that is not JSON', async () => {
    // iteration 0 is a search (pick 3).
    expect(await run(0, { status: 200, json: () => null })).toEqual({
      name: 'search_trips answers 200',
      ok: false,
    });
    expect(
      await run(0, {
        status: 200,
        json: () => {
          throw new Error('not json');
        },
      }),
    ).toEqual({ name: 'search_trips answers 200', ok: false });
    expect(await run(0, { status: 200, json: () => [] })).toEqual({
      name: 'search_trips answers 200',
      ok: true,
    });
  });

  it('fails the check of another read answered 200 with no JSON body', async () => {
    // iteration 2 is not a search (pick 17: list_conversations).
    const empty = await run(2, { status: 200, json: () => null });
    expect(empty?.ok).toBe(false);
    expect((await run(2, { status: 200, json: () => ({}) }))?.ok).toBe(true);
  });
});

describe('signed-in.js, the staging profile (Christo, 23 Dec 2026: 20 members, 5 minutes, reads only)', () => {
  const twenty = JSON.stringify(
    Array.from({ length: 20 }, (_, i) => ({
      user: `m${String(i)}`,
      token: jwt(`sub-${String(i)}`),
    })),
  );
  const env = { BASE_URL: STAGING_API, PROFILE: 'staging' };
  const answer = (json: unknown, status = 200): (typeof k6.state.answers)[number] => ({
    status,
    timings: { duration: 7 },
    json: () => json,
  });

  it('reaches our staging API only with the staging profile, and refuses every look-alike', async () => {
    tokenFile = twenty;
    await expect(load('signed-in', { BASE_URL: STAGING_API })).rejects.toThrow(/refused/);
    for (const target of [
      `${STAGING_API}.evil.test`,
      `${STAGING_API}/`,
      'http://api.cousj-staging.duckdns.org',
      'https://cousj-staging.duckdns.org',
      'https://example.com',
    ]) {
      await expect(load('signed-in', { ...env, BASE_URL: target })).rejects.toThrow(/refused/);
    }
    await expect(load('signed-in', env)).resolves.toBeDefined();
  });

  it('needs 20 different members, and is 20 users for 5 minutes with both aborts and a 5 s timeout', async () => {
    await expect(load('signed-in', env)).rejects.toThrow(/20 different members/);
    tokenFile = twenty;
    const mod = await load('signed-in', env);
    const options = mod['options'] as {
      scenarios: { signed_in: Record<string, unknown> };
      thresholds: Record<string, unknown[]>;
    };
    expect(options.scenarios.signed_in).toMatchObject({
      executor: 'constant-vus',
      vus: 20,
      duration: '5m',
    });
    expect(options.thresholds['http_req_failed']).toEqual([
      { threshold: 'rate<0.01', abortOnFail: true, delayAbortEval: '10s' },
    ]);
    expect(options.thresholds['checks']).toEqual([
      { threshold: 'rate>0.99', abortOnFail: true, delayAbortEval: '10s' },
      'rate>0.995',
    ]);
  });

  it('is as long as STAGING_MINUTES says, 1 to 5 whole minutes and never longer', async () => {
    tokenFile = twenty;
    const lengthOf = async (minutes: string): Promise<unknown> => {
      const mod = await load('signed-in', { ...env, STAGING_MINUTES: minutes });
      return (mod['options'] as { scenarios: { signed_in: { duration: string } } }).scenarios
        .signed_in.duration;
    };
    expect(await lengthOf('2')).toBe('2m');
    expect(await lengthOf('5')).toBe('5m');
    for (const bad of ['0', '6', '1.5', 'x', '-1'])
      await expect(load('signed-in', { ...env, STAGING_MINUTES: bad })).rejects.toThrow(
        /STAGING_MINUTES/,
      );
  });

  it('reads only: search, My trips, trip detail in turn, each member on its own token, 25 searches in the run', async () => {
    tokenFile = twenty;
    const mod = await load('signed-in', env);
    const run = mod['default'] as (data: unknown) => void;
    const data = {
      ids: {
        CFDSS: 'c1',
        CIS: 'c2',
        CLN: 'c3',
        CLS: 'c4',
        CSH: 'c5',
        CSM: 'c6',
        CST: 'c7',
        CZB: 'c8',
        'CZB-TAA': 'c9',
      },
    };
    const names: string[] = [];
    const seen = new Set<string>();
    for (let vu = 1; vu <= 20; vu += 1) {
      k6.state.exec.vu.idInTest = vu;
      for (let turn = 0; turn < 75; turn += 1) {
        k6.state.exec.vu.iterationInScenario = turn;
        if (turn % 3 === 1)
          k6.state.answers.push(answer([{ side: 'driving', trip_id: `trip-${String(vu)}` }]));
        run(data);
      }
    }
    for (const call of k6.state.calls) {
      expect(call.method).toBe('post');
      expect(
        call.url.startsWith(`${STAGING_API}/rest/v1/rpc/`) ||
          call.url === `${STAGING_API}/functions/v1/search-trips`,
      ).toBe(true);
      expect(call.params['redirects']).toBe(0);
      expect(call.params['timeout']).toBe('5s');
      names.push(call.url.split('/').pop() ?? '');
      seen.add(String((call.params['headers'] as Record<string, string>)['authorization']));
    }
    // The search goes through the search-trips function, as the app does since #784, never the direct RPC.
    expect([...new Set(names)].sort()).toEqual(['get_trip', 'list_my_trips', 'search-trips']);
    expect(seen.size).toBe(20);
    // One virtual user is one member: 75 turns of 4 s, a search in every third, far under 60 in 10 minutes.
    expect(names.filter((n) => n === 'search-trips')).toHaveLength(20 * 25);
    const detail = k6.state.calls.filter((c) => c.url.endsWith('/get_trip'));
    expect(detail.length).toBe(20 * 25);
  });

  it('pauses 4 seconds after every turn, and counts a rate-limited answer apart', async () => {
    tokenFile = twenty;
    const mod = await load('signed-in', env);
    const run = mod['default'] as (data: unknown) => void;
    k6.state.answers.push(answer([], 429));
    run({ ids: { CFDSS: 'c1' } });
    expect(k6.state.sleeps).toEqual([4]);
    expect(recorded('rate_limited')).toEqual([1]);
  });

  it('always pauses 4 s, and a 200 that is not a list is a failed check, never a hot loop (review HIGH)', async () => {
    tokenFile = twenty;
    const mod = await load('signed-in', env);
    const run = mod['default'] as (data: unknown) => void;
    const data = { ids: { CFDSS: 'c1' } };
    const bodies = [
      { status: 200, timings: { duration: 1 }, json: () => null },
      {
        status: 200,
        timings: { duration: 1 },
        json: () => {
          throw new Error('not json');
        },
      },
      { status: 500, timings: { duration: 1 }, json: () => ({}) },
      { status: 0, timings: { duration: 0 }, json: () => null },
    ];
    for (const body of bodies) {
      k6.state.sleeps.length = 0;
      k6.state.checks.length = 0;
      k6.state.exec.vu.iterationInScenario = 0;
      k6.state.answers.push(body);
      run(data);
      expect(k6.state.sleeps, JSON.stringify(body.status)).toEqual([4]);
      expect(k6.state.checks.some((c) => !c.ok)).toBe(true);
    }
    // And an answer that is fine passes both checks.
    k6.state.sleeps.length = 0;
    k6.state.checks.length = 0;
    k6.state.answers.push(answer({ mode: 'refined', results: [] }));
    run(data);
    expect(k6.state.sleeps).toEqual([4]);
    expect(k6.state.checks.every((c) => c.ok)).toBe(true);
  });

  it('logs the status and the first 120 characters of a failed answer, and nothing of a good one', async () => {
    tokenFile = twenty;
    const mod = await load('signed-in', env);
    const run = mod['default'] as (data: unknown) => void;
    const data = { ids: { CFDSS: 'c1' } };
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      k6.state.exec.vu.iterationInScenario = 0;
      k6.state.answers.push({
        status: 500,
        body: `{"code":"XX000","message":"${'m'.repeat(300)}"}`,
        timings: { duration: 1 },
        json: () => ({}),
      });
      run(data);
      expect(log).toHaveBeenCalledTimes(1);
      const line = String(log.mock.calls[0]?.[0]);
      expect(line).toMatch(/^search_trips answered 500: \{"code":"XX000"/);
      expect(line.length).toBeLessThan(160);
      k6.state.answers.push(answer([]));
      run(data);
      expect(log).toHaveBeenCalledTimes(1);
    } finally {
      log.mockRestore();
    }
  });

  it("times a member's first search apart from the later ones, so a cold start shows", async () => {
    tokenFile = twenty;
    const mod = await load('signed-in', env);
    const run = mod['default'] as (data: unknown) => void;
    const data = { ids: { CFDSS: 'c1', CIS: 'c2', CLN: 'c3' } };
    for (const iteration of [0, 3, 6]) {
      k6.state.exec.vu.iterationInScenario = iteration;
      k6.state.answers.push(answer({ mode: 'refined', results: [] }));
      run(data);
    }
    expect(recorded('search_first_ms')).toEqual([7]);
    expect(recorded('search_later_ms')).toEqual([7, 7]);
    expect(recorded('search_ms')).toEqual([7, 7, 7]);
  });

  it('takes the trip page from a trip the member may open: not a cancelled seat (review MEDIUM)', async () => {
    tokenFile = twenty;
    const mod = await load('signed-in', env);
    const run = mod['default'] as (data: unknown) => void;
    k6.state.exec.vu.iterationInScenario = 1;
    k6.state.answers.push(
      answer([
        { side: 'riding', status: 'cancelled_by_passenger', trip_id: 'gone' },
        { side: 'riding', status: 'confirmed', trip_id: 'mine' },
      ]),
    );
    run({ ids: {} });
    k6.state.exec.vu.iterationInScenario = 2;
    run({ ids: {} });
    const last = k6.state.calls.at(-1);
    expect(last?.url.endsWith('/get_trip')).toBe(true);
    expect(JSON.parse(last?.body ?? '{}')).toEqual({ p_trip_id: 'mine' });
    // A member whose only seat is cancelled makes no get_trip: the turn reads My trips again.
    k6.state.exec.vu.iterationInScenario = 1;
    k6.state.answers.push(
      answer([{ side: 'riding', status: 'cancelled_by_passenger', trip_id: 'gone' }]),
    );
    run({ ids: {} });
    k6.state.exec.vu.iterationInScenario = 2;
    run({ ids: {} });
    expect(k6.state.calls.at(-1)?.url.endsWith('/list_my_trips')).toBe(true);
  });

  it('one check a turn, and every wrong body or thrown error fails it (second review: the 1 % stop counts once)', async () => {
    tokenFile = twenty;
    const mod = await load('signed-in', env);
    const run = mod['default'] as (data: unknown) => void;
    const data = { ids: { CFDSS: 'c1' } };
    // search answers {mode, results} with a list of results (a bare list, an object without it, or the key `trips` fails: the
    // 04:57Z staging run marked 17 good answers failed by reading `trips`), My trips answers a list
    // with a null row, get_trip answers a page object.
    const cases: [number, ReturnType<typeof answer>, boolean][] = [
      [0, answer({ a: 1 }), false],
      [0, answer([]), false],
      [0, answer({ trips: [] }), false],
      [0, answer({ mode: 'refined', results: 'x' }), false],
      [0, answer({ mode: 'estimates_only', results: [] }), true],
      [1, answer([null]), true],
    ];
    for (const [turn, body, ok] of cases) {
      k6.state.checks.length = 0;
      k6.state.exec.vu.iterationInScenario = turn;
      k6.state.answers.push(body);
      run(data);
      expect(k6.state.checks).toHaveLength(1);
      expect(k6.state.checks[0]?.ok).toBe(ok);
    }
    k6.state.exec.vu.iterationInScenario = 1;
    k6.state.answers.push(answer([{ side: 'driving', trip_id: 't1' }]));
    run(data);
    for (const [body, ok] of [
      [answer([]), false],
      [answer(null), false],
      [answer({ trip: 1 }), true],
    ] as const) {
      k6.state.checks.length = 0;
      k6.state.exec.vu.iterationInScenario = 2;
      k6.state.answers.push(body);
      run(data);
      expect(k6.state.calls.at(-1)?.url.endsWith('/get_trip')).toBe(true);
      expect(k6.state.checks.map((c) => c.ok)).toEqual([ok]);
    }
    // A turn that throws (no campus ids at all) is a failed check and still pauses 4 s.
    k6.state.checks.length = 0;
    k6.state.sleeps.length = 0;
    k6.state.exec.vu.iterationInScenario = 0;
    run({});
    expect(k6.state.checks.map((c) => c.ok)).toEqual([false]);
    expect(k6.state.sleeps).toEqual([4]);
  });
});
