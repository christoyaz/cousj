// B101 part 2: the k6 scripts, run for real under vitest with k6's modules replaced by recorders. What is pinned:
// each script refuses by itself every target but the local stack; the signed-in script sends every request with
// `redirects: 0`, counts a rate-limited answer apart and fails the check of an answer that is not what the read returns;
// the Realtime script's join that is never answered, refused or closed by the server each fail the run.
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
    expected: [] as number[][],
    sockets: [] as {
      url: string;
      sent: string[];
      closed: boolean;
      opened: boolean;
      listeners: Record<string, Listener[]>;
    }[],
    checks: [] as { name: string; ok: boolean }[],
    answers: [] as {
      status: number;
      body?: string;
      timings: { duration: number };
      json: () => unknown;
    }[],
    metrics: new Map<string, unknown[]>(),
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
  return {
    default: {
      get: record('get'),
      post: record('post'),
      expectedStatuses: (...codes: number[]) => {
        k6.state.expected.push(codes);
        return null;
      },
    },
  };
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
      this.record = { url, sent: [], closed: false, opened: false, listeners: {} };
      k6.state.sockets.push(this.record);
    }
    addEventListener(name: string, fn: Listener): void {
      (this.record.listeners[name] ??= []).push(fn);
    }
    send(text: string): void {
      // k6 throws InvalidStateError for a send on a socket that is not open yet.
      if (!this.record.opened) throw new Error('InvalidStateError');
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
  { user: 'm1', token: jwt('11111111-1111-4111-8111-111111111111') },
  { user: 'm2', token: jwt('22222222-2222-4222-8222-222222222222') },
  { user: 'm3', token: jwt('33333333-3333-4333-8333-333333333333') },
]);
const SESSION = '44444444-4444-4444-8444-444444444444';
const LIVE = JSON.stringify({
  sessions: [{ session: SESSION, driver: 'm1', riders: ['m2', 'm3'] }],
});
const LOCAL = 'http://127.0.0.1:54321';
const STAGING_API = 'https://api.cousj-staging.duckdns.org';
let tokenFile = TOKENS;
let liveFile = LIVE;

async function load(script: string, env: Record<string, string>): Promise<Record<string, unknown>> {
  vi.resetModules();
  vi.stubGlobal('__ENV', { COUSJ_LOAD_APIKEY: 'public', SEARCH_DATE: '2026-12-25', ...env });
  vi.stubGlobal('__VU', 1);
  vi.stubGlobal('open', (path: string) => (path.endsWith('live.json') ? liveFile : tokenFile));
  return (await import(`../../load/k6/${script}.js`)) as Record<string, unknown>;
}
const recorded = (name: string): unknown[] => k6.state.metrics.get(name) ?? [];

beforeEach(() => {
  vi.useFakeTimers();
  k6.state.calls.length = 0;
  k6.state.sleeps.length = 0;
  k6.state.expected.length = 0;
  k6.state.sockets.length = 0;
  k6.state.checks.length = 0;
  k6.state.answers.length = 0;
  k6.state.metrics.clear();
  k6.state.exec.scenario.iterationInTest = 0;
  k6.state.exec.vu.idInTest = 1;
  k6.state.exec.vu.iterationInScenario = 0;
  k6.state.exec.scenario.startTime = Date.now();
  tokenFile = TOKENS;
  liveFile = LIVE;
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
    // The staging profile is refused with the local stack, and with our staging API unless the token file holds 20 members.
    for (const target of [LOCAL, 'https://api.cousj-staging.duckdns.org']) {
      await expect(load(script, { BASE_URL: target, PROFILE: 'staging' })).rejects.toThrow(
        /refused/,
      );
    }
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
    if (name === 'open') socket.opened = true;
    if (name === 'close') socket.opened = false;
    for (const fn of socket.listeners[name] ?? []) fn(event);
  };

  it('fails the run when too few joins succeeded, and when a join is refused, slow or closed early (review M2)', async () => {
    const mod = await load('realtime', { BASE_URL: LOCAL, PROFILE: 'smoke', CONNECTIONS: '5' });
    expect((mod['options'] as { thresholds: unknown }).thresholds).toEqual({
      join_ms: ['p(95)<1000'],
      join_failed: ['count==0'],
      closed_early: ['count==0'],
      joined: ['count>=5'],
      // A handshake that takes long to finish is a fault of its own: the join time starts at the open.
      ws_connecting: ['max<10000'],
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
  const TOPIC = 'realtime:user:11111111-1111-4111-8111-111111111111';
  const reply = (status: string, topic = TOPIC): Record<string, unknown> => ({
    data: JSON.stringify({ topic, event: 'phx_reply', payload: { status } }),
  });

  it('measures the time from the socket opening to the join answer (design 01 §15.2)', async () => {
    const socket = await start();
    fire(socket, 'open');
    await vi.advanceTimersByTimeAsync(300);
    fire(socket, 'message', reply('ok'));
    expect(recorded('join_ms')).toEqual([300]);
  });

  it('sends the join with the member token and the key in the URL, and counts the answer once', async () => {
    const socket = await start();
    expect(socket.url).toContain('apikey=public&');
    fire(socket, 'open');
    const join = JSON.parse(socket.sent[0] ?? '{}') as {
      event: string;
      payload: { access_token: string };
    };
    expect(join.event).toBe('phx_join');
    expect(join.payload.access_token).toBe((JSON.parse(TOKENS) as { token: string }[])[0]?.token);
    fire(socket, 'message', reply('ok'));
    fire(socket, 'message', reply('error'));
    expect(recorded('joined')).toEqual([1]);
    expect(recorded('join_failed')).toEqual([]);
  });

  it('does not take the answer to another topic, such as the heartbeat reply, for the join (review L5)', async () => {
    const socket = await start();
    fire(socket, 'open');
    fire(socket, 'message', reply('ok', 'phoenix'));
    expect(recorded('joined')).toEqual([]);
    fire(socket, 'message', {
      data: JSON.stringify({ topic: TOPIC, event: 'presence_state', payload: {} }),
    });
    expect(recorded('joined')).toEqual([]);
  });

  it('counts a channel the server closes or errors after a good join as a lost connection, once (review M2)', async () => {
    for (const event of ['phx_close', 'phx_error']) {
      k6.state.metrics.clear();
      k6.state.sockets.length = 0;
      const socket = await start();
      fire(socket, 'open');
      fire(socket, 'message', reply('ok'));
      // the socket itself stays open: only the channel frame says the join is gone
      fire(socket, 'message', { data: JSON.stringify({ topic: TOPIC, event, payload: {} }) });
      fire(socket, 'message', { data: JSON.stringify({ topic: TOPIC, event, payload: {} }) });
      expect(recorded('closed_early')).toEqual([1]);
      fire(socket, 'close');
      expect(recorded('closed_early')).toEqual([1]);
    }
  });

  it('does not count the channel frame that follows the harness closing its own socket', async () => {
    const socket = await start();
    fire(socket, 'open');
    fire(socket, 'message', reply('ok'));
    await vi.advanceTimersByTimeAsync(25_000);
    expect(socket.closed).toBe(true);
    fire(socket, 'message', {
      data: JSON.stringify({ topic: TOPIC, event: 'phx_close', payload: {} }),
    });
    fire(socket, 'close');
    expect(recorded('closed_early')).toEqual([]);
  });

  it('leaves a channel frame of another topic, and a non-reply event, out of the counts (review lows)', async () => {
    const socket = await start();
    fire(socket, 'open');
    fire(socket, 'message', {
      data: JSON.stringify({ topic: 'realtime:user:other', event: 'phx_close', payload: {} }),
    });
    fire(socket, 'message', {
      data: JSON.stringify({ topic: TOPIC, event: 'presence_state', payload: { status: 'ok' } }),
    });
    expect(recorded('closed_early')).toEqual([]);
    expect(recorded('joined')).toEqual([]);
    expect(recorded('join_failed')).toEqual([]);
  });

  it('sends no heartbeat after the server closed the socket', async () => {
    const mod = await load('realtime', { BASE_URL: LOCAL, PROFILE: 'peak', CONNECTIONS: '5' });
    (mod['default'] as () => void)();
    const socket = k6.state.sockets[0];
    if (socket === undefined) throw new Error('no socket');
    fire(socket, 'open');
    fire(socket, 'close');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(socket.sent.filter((text) => text.includes('"heartbeat"'))).toHaveLength(0);
  });

  it('counts a socket closed before any answer as a failed join as well (review L5)', async () => {
    const socket = await start();
    fire(socket, 'open');
    fire(socket, 'close');
    expect(recorded('join_failed')).toEqual([1]);
    expect(recorded('closed_early')).toEqual([1]);
  });

  it('logs a socket error without the key or any token, from the first virtual user (review L1, L2)', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const socket = await start();
    fire(socket, 'error', { error: 'connection refused' });
    expect(errors).toHaveBeenCalledTimes(1);
    const line = String(errors.mock.calls[0]?.[0]);
    expect(line).toContain('connection refused');
    expect(line).not.toContain('public');
    for (const member of JSON.parse(TOKENS) as { token: string }[]) {
      expect(line).not.toContain(member.token);
    }
    errors.mockRestore();
  });

  it('takes the member by the virtual user number, round and round the token file', async () => {
    vi.stubGlobal('__VU', 4);
    const mod = await load('realtime', { BASE_URL: LOCAL, PROFILE: 'smoke', CONNECTIONS: '5' });
    vi.stubGlobal('__VU', 4);
    (mod['default'] as () => void)();
    const socket = k6.state.sockets[0];
    if (socket === undefined) throw new Error('no socket');
    fire(socket, 'open');
    expect((JSON.parse(socket.sent[0] ?? '{}') as { topic: string }).topic).toBe(TOPIC);
  });
});

describe('live.js', () => {
  const start = async (
    id: number,
    env: Record<string, string> = {},
  ): Promise<(typeof k6.state.sockets)[number]> => {
    const mod = await load('live', {
      BASE_URL: LOCAL,
      PROFILE: 'smoke',
      POS_RATE: '10',
      ...env,
    });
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
    if (name === 'open') socket.opened = true;
    if (name === 'close') socket.opened = false;
    for (const fn of socket.listeners[name] ?? []) fn(event);
  };
  const TOPIC = `realtime:live:${SESSION}`;
  const pos = (seq: number, at = Date.now()): { data: string } => ({
    data: JSON.stringify({
      topic: TOPIC,
      event: 'broadcast',
      payload: { event: 'pos', payload: { seq, ts: at } },
    }),
  });
  const reply = (status: string, ref = '1'): { data: string } => ({
    data: JSON.stringify({ topic: TOPIC, event: 'phx_reply', ref, payload: { status } }),
  });
  const frame = (event: string): { data: string } => ({
    data: JSON.stringify({ topic: TOPIC, event, payload: { reason: 'limit' } }),
  });

  it('fails the run on a refused join, a lost channel, a missed position, a slow delivery or a rider short of positions', async () => {
    const mod = await load('live', { BASE_URL: LOCAL, PROFILE: 'smoke', POS_RATE: '10' });
    expect((mod['options'] as { thresholds: unknown }).thresholds).toEqual({
      join_failed: ['count==0'],
      joined_ok: ['count==3'],
      rider_complete: ['rate==1'],
      pos_missed: ['count==0'],
      delivery_ms: ['p(95)<1000'],
      realtime_refusals: ['count==0'],
      // the join time starts at the open: a handshake that stalls and then completes must fail the run too
      ws_connecting: ['max<10000'],
    });
  });

  it('one virtual user for each member of each session: the driver first, then its riders', async () => {
    const mod = await load('live', { BASE_URL: LOCAL, PROFILE: 'smoke', POS_RATE: '10' });
    expect(
      (mod['options'] as { scenarios: { live: { vus: number; iterations: number } } }).scenarios
        .live,
    ).toMatchObject({ vus: 3, iterations: 1 });
  });

  it('has the driver send positions on the session topic at the asked rate, and the riders send none', async () => {
    const driver = await start(1);
    fire(driver, 'open');
    await vi.advanceTimersByTimeAsync(5_000);
    const sends = driver.sent
      .map((text) => JSON.parse(text) as { topic: string; event: string })
      .filter((m) => m.event === 'broadcast');
    expect(sends.every((m) => m.topic === TOPIC)).toBe(true);
    // one session at 10 positions a second: one every 100 ms after the 4 s settle
    expect(recorded('pos_sent')).toHaveLength(10);
    k6.state.sockets.length = 0;
    const rider = await start(2);
    fire(rider, 'open');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(
      rider.sent.every((text) => (JSON.parse(text) as { event: string }).event !== 'broadcast'),
    ).toBe(true);
  });

  it('takes the rate from the sessions: two sessions at 10 a second send each every 200 ms', async () => {
    liveFile = JSON.stringify({
      sessions: [
        { session: SESSION, driver: 'm1', riders: ['m2', 'm3'] },
        { session: '55555555-5555-4555-8555-555555555555', driver: 'm2', riders: ['m1'] },
      ],
    });
    const driver = await start(1);
    fire(driver, 'open');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(recorded('pos_sent')).toHaveLength(5);
  });

  it('fails a rider that received nothing, even with no gap to count', async () => {
    const rider = await start(2);
    fire(rider, 'open');
    await vi.advanceTimersByTimeAsync(25_000);
    expect(recorded('rider_complete')).toEqual([false]);
    expect(recorded('pos_missed')).toEqual([]);
  });

  it('passes a rider that received its share, counts a gap in the numbering and times each delivery', async () => {
    const rider = await start(2);
    fire(rider, 'open');
    fire(rider, 'message', reply('ok'));
    expect(recorded('joined_ok')).toEqual([1]);
    fire(rider, 'message', pos(1, Date.now() - 40));
    expect(recorded('delivery_ms')).toEqual([40]);
    for (let seq = 2; seq <= 150; seq += 1) fire(rider, 'message', pos(seq === 50 ? 51 : seq));
    await vi.advanceTimersByTimeAsync(25_000);
    expect(recorded('rider_complete')).toEqual([true]);
    expect(recorded('pos_missed')).toEqual([1]);
    expect(recorded('pos_received')).toHaveLength(150);
  });

  it('counts a rider complete from 90 % of the positions of the run: 144 of 160 at smoke, not 143', async () => {
    for (const [got, expected] of [
      [143, false],
      [144, true],
    ] as const) {
      k6.state.metrics.clear();
      k6.state.sockets.length = 0;
      vi.clearAllTimers();
      const rider = await start(2);
      fire(rider, 'open');
      for (let seq = 1; seq <= got; seq += 1) fire(rider, 'message', pos(seq));
      await vi.advanceTimersByTimeAsync(25_000);
      expect(recorded('rider_complete')).toEqual([expected]);
    }
  });

  it('a driver counts no position as received, and a rider that ended cleanly counts no failed close', async () => {
    const driver = await start(1);
    fire(driver, 'open');
    fire(driver, 'message', pos(1));
    expect(recorded('pos_received')).toEqual([]);
    const rider = await start(2);
    fire(rider, 'open');
    await vi.advanceTimersByTimeAsync(25_000);
    fire(rider, 'close');
    expect(recorded('join_failed')).toEqual([]);
  });

  it('a driver whose socket the server closed sends no more positions and no heartbeat', async () => {
    const driver = await start(1);
    fire(driver, 'open');
    await vi.advanceTimersByTimeAsync(5_000);
    fire(driver, 'close');
    const before = driver.sent.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(driver.sent).toHaveLength(before);
  });

  it('counts a socket the server closes early as a failed join, and a refused join', async () => {
    const rider = await start(2);
    fire(rider, 'open');
    fire(rider, 'close');
    expect(recorded('join_failed')).toEqual([1]);
    fire(rider, 'message', reply('error'));
    expect(recorded('join_failed')).toEqual([1, 1]);
  });

  it('sends no heartbeat before the socket is open, and one every 25 s after it opens (the Realtime review M1)', async () => {
    const socket = await start(2, { PROFILE: 'peak' });
    await vi.advanceTimersByTimeAsync(40_000);
    expect(socket.sent).toEqual([]);
    fire(socket, 'open');
    await vi.advanceTimersByTimeAsync(24_000);
    expect(socket.sent.filter((text) => text.includes('"heartbeat"'))).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(socket.sent.filter((text) => text.includes('"heartbeat"'))).toHaveLength(1);
  });

  it('counts a word of Realtime about the topic, such as a closed channel or a limit, and shows the first two without any token', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const rider = await start(2);
    fire(rider, 'open');
    fire(rider, 'message', reply('ok'));
    for (const event of ['phx_close', 'phx_error', 'system']) fire(rider, 'message', frame(event));
    expect(recorded('realtime_refusals')).toEqual([1, 1, 1]);
    expect(errors).toHaveBeenCalledTimes(2);
    for (const call of errors.mock.calls) {
      expect(String(call[0])).toContain('limit');
      expect(String(call[0])).not.toContain('public');
      for (const member of JSON.parse(TOKENS) as { token: string }[]) {
        expect(String(call[0])).not.toContain(member.token);
      }
    }
    errors.mockRestore();
  });

  it('does not count a join answer, a presence state or a position as a refusal', async () => {
    const rider = await start(2);
    fire(rider, 'open');
    fire(rider, 'message', reply('ok'));
    fire(rider, 'message', pos(1));
    fire(rider, 'message', frame('presence_state'));
    expect(recorded('realtime_refusals')).toEqual([]);
  });

  it('counts a position of another topic or another kind as nothing', async () => {
    const rider = await start(2);
    fire(rider, 'open');
    fire(rider, 'message', {
      data: JSON.stringify({
        topic: 'realtime:live:other',
        event: 'broadcast',
        payload: { event: 'pos', payload: { seq: 1, ts: Date.now() } },
      }),
    });
    fire(rider, 'message', {
      data: JSON.stringify({
        topic: TOPIC,
        event: 'broadcast',
        payload: { event: 'other', payload: { seq: 1, ts: Date.now() } },
      }),
    });
    expect(recorded('pos_received')).toEqual([]);
  });

  it('joins with the member token and the session topic, privately, as its own member', async () => {
    const rider = await start(3);
    expect(rider.url).toContain('apikey=public&');
    fire(rider, 'open');
    const join = JSON.parse(rider.sent[0] ?? '{}') as {
      topic: string;
      event: string;
      payload: { access_token: string; config: { private: boolean } };
    };
    expect(join.topic).toBe(TOPIC);
    expect(join.event).toBe('phx_join');
    expect(join.payload.config.private).toBe(true);
    expect(join.payload.access_token).toBe((JSON.parse(TOKENS) as { token: string }[])[2]?.token);
  });

  it('refuses a sessions file that names a member without a token, one without sessions, one with a topic that is not a uuid', async () => {
    liveFile = JSON.stringify({
      sessions: [{ session: SESSION, driver: 'm1', riders: ['nobody'] }],
    });
    await expect(load('live', { BASE_URL: LOCAL })).rejects.toThrow(/refused/);
    liveFile = JSON.stringify({ sessions: [] });
    await expect(load('live', { BASE_URL: LOCAL })).rejects.toThrow(/refused/);
    liveFile = JSON.stringify({ sessions: [{ session: 'x/y', driver: 'm1', riders: ['m2'] }] });
    await expect(load('live', { BASE_URL: LOCAL })).rejects.toThrow(/refused/);
    tokenFile = JSON.stringify([{ user: 'm1' }, { user: 'm2' }, { user: 'm3' }]);
    liveFile = LIVE;
    await expect(load('live', { BASE_URL: LOCAL })).rejects.toThrow(/refused/);
  });

  it('refuses a session with no riders, and a rate so low that a rider would be owed no position (review L1, L2)', async () => {
    liveFile = JSON.stringify({ sessions: [{ session: SESSION, driver: 'm1', riders: [] }] });
    await expect(load('live', { BASE_URL: LOCAL })).rejects.toThrow(/refused/);
    liveFile = JSON.stringify({ sessions: [{ session: SESSION, driver: 'm1', riders: 'm2' }] });
    await expect(load('live', { BASE_URL: LOCAL })).rejects.toThrow(/refused/);
    const many = Array.from({ length: 16 }, (_, i) => ({
      session: `66666666-6666-4666-8666-${String(i).padStart(12, '0')}`,
      driver: 'm1',
      riders: ['m2'],
    }));
    liveFile = JSON.stringify({ sessions: many });
    await expect(load('live', { BASE_URL: LOCAL, POS_RATE: '1' })).rejects.toThrow(/POS_RATE/);
    await expect(load('live', { BASE_URL: LOCAL, POS_RATE: '10' })).resolves.toBeTruthy();
  });

  it('numbers the driver positions 1, 2, 3 and stamps each with the time it was sent (review L3)', async () => {
    const driver = await start(1);
    fire(driver, 'open');
    await vi.advanceTimersByTimeAsync(4_350);
    const sent = driver.sent
      .map(
        (text) =>
          JSON.parse(text) as { event: string; payload: { payload: { seq: number; ts: number } } },
      )
      .filter((m) => m.event === 'broadcast')
      .map((m) => m.payload.payload);
    expect(sent.map((p) => p.seq)).toEqual([1, 2, 3]);
    expect(sent.map((p) => p.ts - Date.now())).toEqual([-250, -150, -50]);
  });

  it('shows the text of a socket error, once or twice and never a token, and counts it as a failed join', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const rider = await start(2);
    for (let i = 0; i < 4; i += 1) fire(rider, 'error', { error: 'connection refused' });
    expect(recorded('join_failed')).toEqual([1, 1, 1, 1]);
    expect(errors).toHaveBeenCalledTimes(2);
    expect(String(errors.mock.calls[0]?.[0])).toContain('connection refused');
    errors.mockRestore();
  });

  it('is 20 s long at smoke and 120 s at peak, and closes every socket at the end', async () => {
    const shape = async (profile: string) => {
      const mod = await load('live', { BASE_URL: LOCAL, PROFILE: profile });
      return (mod['options'] as { scenarios: { live: { maxDuration: string } } }).scenarios.live
        .maxDuration;
    };
    expect(await shape('smoke')).toBe('80s');
    expect(await shape('peak')).toBe('180s');
    const rider = await start(2);
    fire(rider, 'open');
    await vi.advanceTimersByTimeAsync(19_000);
    expect(rider.closed).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(rider.closed).toBe(true);
  });

  it.each(['0', '1001', '1.5', 'x'])('refuses a rate of %j positions a second', async (rate) => {
    await expect(load('live', { BASE_URL: LOCAL, POS_RATE: rate })).rejects.toThrow(/POS_RATE/);
  });

  it('takes 1 and 1,000 positions a second, and 10 and 40 by default for smoke and peak', async () => {
    for (const rate of ['1', '1000']) {
      await expect(load('live', { BASE_URL: LOCAL, POS_RATE: rate })).resolves.toBeTruthy();
    }
    const seen = async (profile: string): Promise<number> => {
      const driver = await start(1, { PROFILE: profile, POS_RATE: '' });
      fire(driver, 'open');
      await vi.advanceTimersByTimeAsync(5_000);
      return recorded('pos_sent').length;
    };
    expect(await seen('smoke')).toBe(10);
    vi.clearAllTimers();
    k6.state.metrics.clear();
    k6.state.sockets.length = 0;
    expect(await seen('peak')).toBe(40);
  });
});

describe('realtime.js: sizes, the hold and the heartbeat', () => {
  const sized = (connections: string, extra: Record<string, string> = {}) =>
    load('realtime', { BASE_URL: LOCAL, PROFILE: 'smoke', CONNECTIONS: connections, ...extra });

  it.each(['0', '2001', '1.5', 'x'])('refuses %j sockets', async (connections) => {
    await expect(sized(connections)).rejects.toThrow(/CONNECTIONS/);
  });

  it('takes 1 and 2,000 sockets, and asks for as many joins as sockets', async () => {
    for (const connections of ['1', '2000']) {
      const mod = await sized(connections);
      expect((mod['options'] as { thresholds: { joined: string[] } }).thresholds.joined).toEqual([
        `count>=${connections}`,
      ]);
    }
  });

  it('smoke ramps 10 s and holds 10 s; peak 60 s and 60 s; the default size is 50 and 500', async () => {
    const stages = async (profile: string, connections?: string) => {
      const env: Record<string, string> = { BASE_URL: LOCAL, PROFILE: profile };
      if (connections !== undefined) env['CONNECTIONS'] = connections;
      const mod = await load('realtime', env);
      return (mod['options'] as { scenarios: { realtime: { stages: unknown[] } } }).scenarios
        .realtime.stages;
    };
    expect(await stages('smoke')).toEqual([
      { target: 50, duration: '10s' },
      { target: 50, duration: '10s' },
      { target: 0, duration: '5s' },
    ]);
    expect(await stages('peak')).toEqual([
      { target: 500, duration: '60s' },
      { target: 500, duration: '60s' },
      { target: 0, duration: '5s' },
    ]);
  });

  it('opens nothing once the hold is over', async () => {
    const mod = await sized('5');
    k6.state.exec.scenario.startTime = Date.now() - 25_000;
    (mod['default'] as () => void)();
    expect(k6.state.sockets).toEqual([]);
    expect(k6.state.sleeps).toEqual([1]);
  });

  it('joins as the member its virtual user number lands on, and stops opening in the last second of the hold', async () => {
    const mod = await sized('5');
    vi.stubGlobal('__VU', 2);
    (mod['default'] as () => void)();
    // the join is sent when the socket opens
    const opening = k6.state.sockets[0];
    if (opening !== undefined) opening.opened = true;
    for (const fn of opening?.listeners['open'] ?? []) fn({});
    const sent = JSON.parse(k6.state.sockets[0]?.sent[0] ?? '{}') as { topic: string };
    expect(sent.topic).toBe('realtime:user:22222222-2222-4222-8222-222222222222');
    k6.state.sockets.length = 0;
    k6.state.exec.scenario.startTime = Date.now() - 19_500;
    (mod['default'] as () => void)();
    expect(k6.state.sockets).toEqual([]);
    k6.state.exec.scenario.startTime = Date.now() - 18_500;
    (mod['default'] as () => void)();
    expect(k6.state.sockets).toHaveLength(1);
  });

  it('sends no heartbeat before the socket is open, and starts them 25 s after it opens (review M1)', async () => {
    const mod = await sized('5', { PROFILE: 'peak' });
    (mod['default'] as () => void)();
    const socket = k6.state.sockets[0];
    // a handshake that stalls for 40 s: a heartbeat on a socket that is not open would throw in k6
    await vi.advanceTimersByTimeAsync(40_000);
    expect(socket?.sent).toEqual([]);
    for (const fn of socket?.listeners['open'] ?? []) {
      if (socket !== undefined) socket.opened = true;
      fn({});
    }
    await vi.advanceTimersByTimeAsync(24_000);
    expect((socket?.sent ?? []).filter((text) => text.includes('"heartbeat"'))).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2_000);
    expect((socket?.sent ?? []).filter((text) => text.includes('"heartbeat"'))).toHaveLength(1);
    // it opened but was never answered: at the end of the hold it counts as one failed join
    await vi.advanceTimersByTimeAsync(60_000);
    expect(recorded('join_failed')).toEqual([1]);
  });

  it('counts a socket that never opened as a failed join when the hold ends', async () => {
    const mod = await sized('5');
    (mod['default'] as () => void)();
    await vi.advanceTimersByTimeAsync(25_000);
    expect(recorded('join_failed')).toEqual([1]);
    expect(k6.state.sockets[0]?.closed).toBe(true);
  });

  it('sends a heartbeat every 25 s while the socket is held, and no more after it closes', async () => {
    const mod = await sized('5', { PROFILE: 'peak' });
    (mod['default'] as () => void)();
    const socket = k6.state.sockets[0];
    if (socket !== undefined) socket.opened = true;
    for (const fn of socket?.listeners['open'] ?? []) fn({});
    await vi.advanceTimersByTimeAsync(51_000);
    const beats = (socket?.sent ?? []).filter((text) => text.includes('"heartbeat"'));
    expect(beats).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(socket?.closed).toBe(true);
    expect((socket?.sent ?? []).filter((text) => text.includes('"heartbeat"'))).toHaveLength(4);
  });

  it('counts an error on a socket whose join is not answered as one failed join, however many errors follow', async () => {
    const mod = await sized('5');
    (mod['default'] as () => void)();
    const socket = k6.state.sockets[0];
    for (const fn of socket?.listeners['error'] ?? []) fn({ error: 'refused' });
    for (const fn of socket?.listeners['error'] ?? []) fn({ error: 'again' });
    expect(recorded('join_failed')).toEqual([1]);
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

describe('signed-in.js: what a run asks for and what it counts as wrong (review M1, L1)', () => {
  const tokens = (JSON.parse(TOKENS) as { token: string }[]).map((m) => m.token);
  const ids = { CST: 'c', CSM: 'c', CLN: 'c' };
  const start = async (env: Record<string, string> = {}) => {
    const mod = await load('signed-in', { BASE_URL: LOCAL, ...env });
    const turn = (n: number): void => {
      k6.state.exec.scenario.iterationInTest = n;
      (mod['default'] as (d: unknown) => void)({ ids });
    };
    return { mod, turn };
  };
  const names = (): string[] => k6.state.calls.map((c) => c.url.split('/').at(-1) as string);

  it('sends each request as the member the request number lands on, with the key, as bearer', async () => {
    const { turn } = await start();
    for (let n = 0; n < 6; n += 1) turn(n);
    k6.state.calls.forEach((call, n) => {
      const headers = call.params['headers'] as Record<string, string>;
      expect(headers['authorization']).toBe(`Bearer ${tokens[n % tokens.length] as string}`);
      expect(headers['apikey']).toBe('public');
    });
  });

  it('asks for the design mix: 10 searches, 4 home, 3 account state, 3 conversations in 20, and a to-campus search', async () => {
    const { turn } = await start();
    for (let n = 0; n < 20; n += 1) turn(n);
    const count = (name: string): number => names().filter((x) => x === name).length;
    expect(count('search_trips')).toBe(10);
    expect(count('get_home')).toBe(4);
    expect(count('get_my_account_state')).toBe(3);
    expect(count('list_conversations')).toBe(3);
    const search = k6.state.calls.find((c) => c.url.endsWith('/search_trips'));
    expect(JSON.parse(search?.body ?? '{}')).toMatchObject({
      p_direction: 'to_campus',
      p_local_date: '2026-12-25',
    });
  });

  it('writes no check for a rate-limited answer, and passes only 200 and 429 as expected statuses', async () => {
    const { turn } = await start();
    k6.state.answers.push({ status: 429, timings: { duration: 1 }, json: () => [] });
    turn(0);
    expect(k6.state.checks).toEqual([]);
    expect(k6.state.expected.length).toBeGreaterThan(0);
    for (const codes of k6.state.expected) expect(codes).toEqual([200, 429]);
  });

  it('fails the check of a 500 even when its body is a list, and times nothing for it', async () => {
    const { turn } = await start();
    k6.state.answers.push({ status: 500, timings: { duration: 9 }, json: () => [] });
    turn(0);
    k6.state.answers.push({ status: 500, timings: { duration: 9 }, json: () => ({}) });
    turn(2);
    expect(k6.state.checks.map((c) => c.ok)).toEqual([false, false]);
    expect(recorded('search_ms')).toEqual([]);
    expect(recorded('rpc_ms')).toEqual([]);
  });

  it('judges the run by the design: errors under 0.5 %, search p95 under 300 ms, other reads under 500 ms', async () => {
    const { mod } = await start();
    expect((mod['options'] as { thresholds: unknown }).thresholds).toEqual({
      http_req_failed: ['rate<0.005'],
      checks: ['rate>0.995'],
      search_ms: ['p(95)<300'],
      rpc_ms: ['p(95)<500'],
    });
  });

  it('smoke is 5 requests a second for 20 s; peak ramps to 10 a second, bursts to 100 and ends at 0', async () => {
    const smoke = (await start()).mod['options'] as { scenarios: { signed_in: unknown } };
    expect(smoke.scenarios.signed_in).toMatchObject({
      executor: 'constant-arrival-rate',
      rate: 5,
      duration: '20s',
    });
    const peak = (await start({ PROFILE: 'peak' })).mod['options'] as {
      scenarios: { signed_in: { stages: { target: number }[] } };
    };
    const targets = peak.scenarios.signed_in.stages.map((stage) => stage.target);
    expect(targets).toEqual([10, 10, 100, 100, 10, 0]);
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

  it('refuses 19 members, and 20 entries that are not 20 different members (one token twice)', async () => {
    const make = (tokens: string[]): string =>
      JSON.stringify(tokens.map((token, i) => ({ user: `m${String(i)}`, token })));
    const distinct = Array.from({ length: 20 }, (_, i) => jwt(`sub-${String(i)}`));
    tokenFile = make(distinct.slice(0, 19));
    await expect(load('signed-in', env)).rejects.toThrow(/20 different members/);
    tokenFile = make([...distinct.slice(0, 19), distinct[0] ?? '']);
    await expect(load('signed-in', env)).rejects.toThrow(/20 different members/);
    tokenFile = make(Array.from({ length: 20 }, () => distinct[0] ?? ''));
    await expect(load('signed-in', env)).rejects.toThrow(/20 different members/);
    tokenFile = make(distinct);
    await expect(load('signed-in', env)).resolves.toBeDefined();
  });

  it('judges the 20 members the run uses, not the whole file (critique B1), and the user as well as the token', async () => {
    interface Row {
      user: string;
      token: string;
    }
    const make = (list: Row[]): string => JSON.stringify(list);
    const rows: Row[] = Array.from({ length: 20 }, (_, i) => ({
      user: `m${String(i)}`,
      token: jwt(`sub-${String(i)}`),
    }));
    const spare: Row = { user: 'x', token: 'x' };
    const row = (i: number): Row => rows[i] ?? spare;
    // 21 entries, 20 different tokens in all, but the duplicate sits among the first 20: two users would share a member.
    tokenFile = make([
      ...rows.slice(0, 5),
      { user: row(5).user, token: row(4).token },
      ...rows.slice(6),
      row(5),
    ]);
    await expect(load('signed-in', env)).rejects.toThrow(/20 different members/);
    // A 21st entry that repeats one of the first 20 is never used: fine.
    tokenFile = make([...rows, row(3)]);
    await expect(load('signed-in', env)).resolves.toBeDefined();
    // One member signed in twice (the same user, two tokens) is one member.
    tokenFile = make([...rows.slice(0, 19), { user: 'm0', token: jwt('another') }]);
    await expect(load('signed-in', env)).rejects.toThrow(/20 different members/);
  });

  it('asks the search function to treat only 200 and 429 as expected, and writes no check for a 429', async () => {
    tokenFile = twenty;
    const mod = await load('signed-in', env);
    const run = mod['default'] as (data: unknown) => void;
    k6.state.answers.push(answer([], 429));
    run({ ids: { CFDSS: 'c1' } });
    expect(k6.state.expected).toEqual([[200, 429]]);
    expect(k6.state.checks).toEqual([]);
    expect(recorded('rate_limited')).toEqual([1]);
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
