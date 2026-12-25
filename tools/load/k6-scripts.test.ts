// B101 part 2: the k6 scripts, run for real under vitest with k6's modules replaced by recorders. What is pinned for
// the signed-in script: it refuses by itself every target but the local stack; every request goes out with
// `redirects: 0`; a rate-limited answer is counted apart; an answer that is not what the read returns fails its check.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
const jwt = (sub: string): string =>
  `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;
const TOKENS = JSON.stringify([
  { user: 'm1', token: jwt('11111111-1111-4111-8111-111111111111') },
  { user: 'm2', token: jwt('22222222-2222-4222-8222-222222222222') },
  { user: 'm3', token: jwt('33333333-3333-4333-8333-333333333333') },
]);
const LOCAL = 'http://127.0.0.1:54321';
let tokenFile = TOKENS;

async function load(script: string, env: Record<string, string>): Promise<Record<string, unknown>> {
  vi.resetModules();
  vi.stubGlobal('__ENV', { COUSJ_LOAD_APIKEY: 'public', SEARCH_DATE: '2026-12-25', ...env });
  vi.stubGlobal('__VU', 1);
  vi.stubGlobal('open', (path: string) => tokenFile);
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

describe.each(['signed-in'])('%s.js refuses by itself', (script) => {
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
    // The staging read profile is a later part: here the staging profile is refused, with the staging API or with the local stack.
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
