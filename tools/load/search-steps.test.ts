// B101: the stepped first-search run on staging (5, 10, 20, then the same 20 again), part 1: its plan and arguments.
// Nothing here touches a network or a file.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { personaNames } from './tokens.ts';
import {
  IDLE_SECONDS,
  RunRefused,
  STEP_SIZES,
  cli,
  formatStep,
  type StepResult,
  parseSearchArgs,
  planSearchSteps,
  realFetcher,
  runSearchSteps,
  runSeconds,
  type Fetcher,
} from './search-steps.ts';

const API = 'https://api.cousj-staging.duckdns.org';
const noon = new Date('2026-12-24T12:00:00Z');
const names = personaNames(40).slice(0, 20);
const jwt = (i: number): string => `aaa${String(i)}.bbb${String(i)}.ccc${String(i)}`;
const rows = names.map((user, i) => ({ user, token: jwt(i) }));
const env = { COUSJ_LOAD_APIKEY: 'public-key', COUSJ_STEPS_GO: 'yes' };
const file =
  (r: unknown): ((path: string) => string) =>
  () =>
    JSON.stringify(r);
const args = ['--api', API, '--tokens', '/tmp/outside/tokens.json'];
const plan = (
  a = args,
  e: Record<string, string | undefined> = env,
  now = noon,
  r: unknown = rows,
) => planSearchSteps(parseSearchArgs(a), e, now, file(r));

describe('planSearchSteps: what it refuses', () => {
  it('runs on our staging API with 20 invented members at a quiet hour', () => {
    const p = plan();
    expect(p.members).toHaveLength(20);
    expect(p.idleSeconds).toBe(IDLE_SECONDS);
    expect(p.searchDate).toBe('2026-12-25');
    expect(STEP_SIZES).toEqual([5, 10, 20, 20]);
  });

  it('needs the go flag to be exactly yes, the public key and the staging API, whole', () => {
    for (const go of ['no', '', 'YES', 'true']) {
      expect(() => plan(args, { ...env, COUSJ_STEPS_GO: go })).toThrow(/COUSJ_STEPS_GO/);
    }
    expect(() => plan(args, { COUSJ_STEPS_GO: 'yes' })).toThrow(/COUSJ_LOAD_APIKEY/);
    for (const api of [
      'http://127.0.0.1:54321',
      'https://cousj-staging.duckdns.org',
      'https://idp.cousj-staging.duckdns.org',
      'https://api.cousj-staging.duckdns.org.evil.test',
      `${API}/`,
    ]) {
      expect(() => plan(['--api', api, '--tokens', '/tmp/o/t.json'])).toThrow(/our staging API/);
    }
  });

  it('refuses the backup window, the nightly, and a run that would reach one before it ends (review M1)', () => {
    for (const time of ['00:30', '03:46', '04:45']) {
      expect(() => plan(args, env, new Date(`2026-12-24T${time}:00Z`))).toThrow(
        /no run against staging now/,
      );
    }
    // The run lasts about 5 and a half minutes (10 with the longest quiet spell): 23:56 ends after 00:00.
    expect(() => plan(args, env, new Date('2026-12-24T23:56:00Z'))).toThrow(/would reach/);
    expect(() => plan(args, env, new Date('2026-12-24T03:25:30Z'))).toThrow(/would reach/);
    expect(() => plan([...args, '--idle', '300'], env, new Date('2026-12-24T23:51:00Z'))).toThrow(
      /would reach/,
    );
    expect(() => plan(args, env, new Date('2026-12-24T23:50:00Z'))).not.toThrow();
  });

  it('refuses a token file inside the repository and a short, foreign, repeated or malformed file', () => {
    expect(() => plan(['--api', API, '--tokens', 'tools/load/x.json'])).toThrow(
      /outside the repository/,
    );
    expect(() => plan(args, env, noon, rows.slice(0, 19))).toThrow(/20 members/);
    const foreign = [...rows.slice(0, 19), { user: 'ADM-staff', token: jwt(99) }];
    expect(() => plan(args, env, noon, foreign)).toThrow(/not an invented member/);
    const same = Array.from({ length: 20 }, () => rows[0]);
    expect(() => plan(args, env, noon, same)).toThrow(/20 different members/);
    const sameToken = rows.map((r) => ({ ...r, token: jwt(1) }));
    expect(() => plan(args, env, noon, sameToken)).toThrow(/20 different members/);
    const sameUser = [...rows.slice(0, 19), { user: names[0] ?? '', token: jwt(98) }];
    expect(() => plan(args, env, noon, sameUser)).toThrow(/20 different members/);
    const badToken = [...rows.slice(0, 19), { user: names[19], token: 'tok\nSECRET' }];
    expect(() => plan(args, env, noon, badToken)).toThrow(/token file/);
    expect(() => plan(args, { ...env, COUSJ_LOAD_APIKEY: 'k\ney' })).toThrow(/COUSJ_LOAD_APIKEY/);
  });

  it('names no token text when the file is not JSON (review M3)', () => {
    let message = '';
    try {
      planSearchSteps(parseSearchArgs(args), env, noon, () => 'eyJhbGciOiJIUzI1NiJ9.secret');
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }
    expect(message).toMatch(/not valid JSON/);
    expect(message).not.toContain('eyJ');
  });

  it('hands the plan its api, key, idle time and members, and takes the first 20 of a longer file', () => {
    const longer = [...rows, { user: names[0] ?? '', token: jwt(77) }];
    const p = plan([...args, '--idle', '45'], env, noon, longer);
    expect(p.api).toBe(API);
    expect(p.key).toBe('public-key');
    expect(p.idleSeconds).toBe(45);
    expect(p.members).toEqual(rows);
    expect(() => plan(args, { ...env, COUSJ_LOAD_APIKEY: '' })).toThrow(/COUSJ_LOAD_APIKEY/);
  });

  it('refuses a null or non-object row, a user or token of another type, and a token with text around it, as its own refusal', () => {
    const base = rows.slice(0, 19);
    for (const bad of [
      null,
      7,
      'x',
      { user: 5, token: jwt(50) },
      { user: names[19], token: 5 },
      { user: names[19], token: `x ${jwt(50)}` },
      { user: names[19], token: `${jwt(50)} x` },
      { user: names[19], token: `${jwt(50)}\n` },
    ]) {
      expect(() => plan(args, env, noon, [...base, bad])).toThrow(RunRefused);
    }
    expect(() => plan(args, env, noon, { user: names[0], token: jwt(1) })).toThrow(RunRefused);
  });

  it('wraps the path refusal in its own error type, and never prints an argument it does not know', () => {
    expect(() => plan(['--api', API, '--tokens', 'tools/load/x.json'])).toThrow(RunRefused);
    let message = '';
    for (const stray of ['eyJhbGciOi.PAYLOADSECRET.SIG', '--tokens=eyJ.SECRET.SIG']) {
      try {
        parseSearchArgs([...args, stray]);
      } catch (error) {
        message = error instanceof Error ? error.message : '';
      }
      expect(message).toMatch(/unknown argument/);
      expect(message).not.toMatch(/SECRET/);
    }
    expect(() => parseSearchArgs([...args, '--force'])).toThrow(/unknown argument --force/);
  });

  it('refuses a secret key and a JWT whose role is not anon, where the public key is asked for', () => {
    const jwtWith = (role: string): string =>
      `x.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.y`;
    for (const key of ['sb_secret_abcdef', jwtWith('service_role'), jwtWith('authenticated')]) {
      expect(() => plan(args, { ...env, COUSJ_LOAD_APIKEY: key })).toThrow(/public key/);
    }
    expect(plan(args, { ...env, COUSJ_LOAD_APIKEY: jwtWith('anon') }).key).toContain('x.');
    expect(plan(args, { ...env, COUSJ_LOAD_APIKEY: 'public-anon-key' }).key).toBe(
      'public-anon-key',
    );
  });

  it('takes an idle time of 30 to 300 seconds only', () => {
    for (const bad of ['0', '29', '301', 'x']) {
      expect(() => parseSearchArgs([...args, '--idle', bad])).toThrow(/--idle/);
    }
    expect(parseSearchArgs([...args, '--idle', '30']).idle).toBe(30);
  });
});

describe('parseSearchArgs: what it refuses', () => {
  it('refuses an unknown argument and a missing --api or --tokens', () => {
    expect(() => parseSearchArgs([...args, '--force'])).toThrow(/unknown argument --force/);
    expect(() => parseSearchArgs(['--tokens', '/tmp/outside/tokens.json'])).toThrow(
      /--api is required/,
    );
    expect(() => parseSearchArgs(['--api', API])).toThrow(/--tokens <file> is required/);
  });
});

describe('runSeconds', () => {
  it('is the waits between the steps plus a margin, longer with a longer idle time', () => {
    expect(runSeconds(150)).toBe(2 * 150 + 10 + 40);
    expect(runSeconds(300)).toBeGreaterThan(runSeconds(30));
  });
});

interface Answer {
  status: number;
  body: unknown;
}
/**
 * The first search (the one before step 1) is answered by `probe` and kept in `probes`, so that `answer` and `calls`
 * are about the steps.
 */
function fakeFetcher(
  answer: (url: string, auth: string) => Answer | 'unreadable',
  probe: (url: string) => Answer = (url) => okAnswer(url),
): {
  fetcher: Fetcher;
  calls: { url: string; auth: string; key: string }[];
  probes: { url: string; auth: string; key: string }[];
} {
  const calls: { url: string; auth: string; key: string }[] = [];
  const probes: { url: string; auth: string; key: string }[] = [];
  const fetcher: Fetcher = (url, init) => {
    const auth = init.headers['authorization'] ?? '';
    const search = url.includes('search-trips');
    const first = search && probes.length === 0;
    (first ? probes : calls).push({ url, auth, key: init.headers['apikey'] ?? '' });
    const a = first ? probe(url) : answer(url, auth);
    if (a === 'unreadable')
      return Promise.resolve({
        status: 200,
        json: () => Promise.reject(new Error('body timeout')),
      });
    return Promise.resolve({ status: a.status, json: () => Promise.resolve(a.body) });
  };
  return { fetcher, calls, probes };
}
const okAnswer = (url: string): Answer =>
  url.includes('/campuses')
    ? { status: 200, body: [{ id: 'c-1', code: 'CFDSS' }] }
    : { status: 200, body: { mode: 'estimates_only', results: [{ trip_id: 't-1' }] } };
const emptyAnswer = (url: string): Answer =>
  url.includes('/campuses')
    ? okAnswer(url)
    : { status: 200, body: { mode: 'refined', results: [] } };
const noSleep = (): Promise<void> => Promise.resolve();
const fixed = (): Date => new Date('2026-12-24T12:00:00.250Z');

describe('runSearchSteps', () => {
  const planned = plan();

  it('refuses to start when the campus list cannot be read, or has no CFDSS', async () => {
    const run = (answer: (url: string) => Answer | 'unreadable') =>
      runSearchSteps(planned, {
        fetcher: fakeFetcher(answer).fetcher,
        now: fixed,
        sleep: noSleep,
        log: () => undefined,
      });
    await expect(run(() => 'unreadable')).rejects.toThrow(/campus list could not be read/);
    await expect(run(() => ({ status: 200, body: { not: 'a list' } }))).rejects.toThrow(
      /has no CFDSS/,
    );
    await expect(run(() => ({ status: 200, body: [{ id: 'c', code: 'OTHER' }] }))).rejects.toThrow(
      /has no CFDSS/,
    );
  });

  it('sends one search per member per step, to the function only, with the member token and the key', async () => {
    const { fetcher, calls } = fakeFetcher(okAnswer);
    const waits: number[] = [];
    const out = await runSearchSteps(planned, {
      fetcher,
      now: fixed,
      sleep: (s) => {
        waits.push(s);
        return Promise.resolve();
      },
      log: () => undefined,
    });
    expect(out.halted).toBeNull();
    expect(out.steps.map((s) => s.n)).toEqual([5, 10, 20, 20]);
    const searches = calls.filter((c) => c.url.endsWith('/functions/v1/search-trips'));
    expect(searches).toHaveLength(55);
    expect(calls.every((c) => c.url.startsWith(`${API}/`))).toBe(true);
    expect(searches.every((c) => c.key === 'public-key' && c.auth.startsWith('Bearer aaa'))).toBe(
      true,
    );
    expect(searches.slice(0, 5).map((c) => c.auth)).toEqual(
      [0, 1, 2, 3, 4].map((i) => `Bearer ${jwt(i)}`),
    );
    expect(waits).toEqual([150, 150, 10]);
  });

  it('stops after a step when more than 1 % of the run so far was not a good answer (review M2)', async () => {
    // One wrong of 5 in step 1 (20 % but fewer than 10 answers: goes on), then step 2 brings 1 of 15 (6.7 %): stops.
    const { fetcher } = fakeFetcher((url, auth) =>
      url.includes('/campuses')
        ? okAnswer(url)
        : auth === `Bearer ${jwt(3)}`
          ? { status: 504, body: { code: 'PT504' } }
          : okAnswer(url),
    );
    const out = await runSearchSteps(planned, {
      fetcher,
      now: fixed,
      sleep: noSleep,
      log: () => undefined,
    });
    expect(out.steps.map((s) => s.n)).toEqual([5, 10]);
    expect(out.steps[1]?.stopped).toBe(true);
  });

  it('stops on one wrong answer in step 3 (1 of 35) and in step 4 (1 of 55): the limit is 1 %, not 2 or 3 %', async () => {
    for (const [wrongCall, lastStep] of [
      [20, 3],
      [40, 4],
    ] as const) {
      let searches = 0;
      const { fetcher } = fakeFetcher((url) => {
        if (url.includes('/campuses')) return okAnswer(url);
        searches += 1;
        return searches === wrongCall + 1
          ? { status: 504, body: { code: 'PT504' } }
          : okAnswer(url);
      });
      const out = await runSearchSteps(planned, {
        fetcher,
        now: fixed,
        sleep: noSleep,
        log: () => undefined,
      });
      expect(out.steps).toHaveLength(lastStep);
      expect(out.steps.at(-1)?.stopped).toBe(true);
      expect(out.steps.slice(0, -1).every((step) => !step.stopped)).toBe(true);
    }
  });

  it('does not take a 500 for a good answer because its body has a results list', async () => {
    const { fetcher } = fakeFetcher((url) =>
      url.includes('/campuses') ? okAnswer(url) : { status: 500, body: { mode: 'x', results: [] } },
    );
    const out = await runSearchSteps(planned, {
      fetcher,
      now: fixed,
      sleep: noSleep,
      log: () => undefined,
    });
    expect(out.steps).toHaveLength(1);
    expect(out.steps[0]?.stopped).toBe(true);
    expect(out.steps[0]?.by).toEqual({ '500:x': 5 });
  });

  it('keeps the count over the whole run: one wrong answer in step 1 only still stops the run after step 2 (round 2)', async () => {
    // Member 3 fails once, in step 1. 1 of 5 goes on (under 10 answers); 1 of 15 after step 2 is over 1 %: stops.
    // A rule that looked at one step alone would see 0 of 10 in step 2 and go on to step 3.
    let first = true;
    const { fetcher } = fakeFetcher((url, auth) => {
      if (url.includes('/campuses')) return okAnswer(url);
      if (auth === `Bearer ${jwt(3)}` && first) {
        first = false;
        return { status: 504, body: { code: 'PT504' } };
      }
      return okAnswer(url);
    });
    const out = await runSearchSteps(planned, {
      fetcher,
      now: fixed,
      sleep: noSleep,
      log: () => undefined,
    });
    expect(out.steps.map((s) => s.n)).toEqual([5, 10]);
    expect(out.steps[1]?.stopped).toBe(true);
  });

  it('does not take a 200 without a results list as a good answer (round 2)', async () => {
    const { fetcher } = fakeFetcher((url) =>
      url.includes('/campuses') ? okAnswer(url) : { status: 200, body: { error: 'boom' } },
    );
    const out = await runSearchSteps(planned, {
      fetcher,
      now: fixed,
      sleep: noSleep,
      log: () => undefined,
    });
    expect(out.steps[0]?.by).toEqual({ '200:no_results': 5 });
    expect(out.steps[0]?.stopped).toBe(true);
  });

  it('prints a server code only when it is a short plain word, never a text the server chose (round 2)', async () => {
    const { fetcher } = fakeFetcher((url) =>
      url.includes('/campuses')
        ? okAnswer(url)
        : { status: 500, body: { code: 'text the server chose, with Bearer abc' } },
    );
    const out = await runSearchSteps(planned, {
      fetcher,
      now: fixed,
      sleep: noSleep,
      log: () => undefined,
    });
    expect(out.steps[0]?.by).toEqual({ '500:other': 5 });
  });

  it('stops after step 1 when every answer failed', async () => {
    const { fetcher } = fakeFetcher((url) =>
      url.includes('/campuses') ? okAnswer(url) : { status: 500, body: { message: 'internal' } },
    );
    const out = await runSearchSteps(planned, {
      fetcher,
      now: fixed,
      sleep: noSleep,
      log: () => undefined,
    });
    expect(out.steps.map((s) => s.n)).toEqual([5]);
    expect(out.steps[0]?.stopped).toBe(true);
  });

  it('counts an answer whose body could not be read as a wrong one, not as a 200 (review L7)', async () => {
    const { fetcher } = fakeFetcher((url) =>
      url.includes('/campuses') ? okAnswer(url) : 'unreadable',
    );
    const out = await runSearchSteps(planned, {
      fetcher,
      now: fixed,
      sleep: noSleep,
      log: () => undefined,
    });
    expect(out.steps[0]?.by).toEqual({ '200:unreadable': 5 });
    expect(out.steps[0]?.stopped).toBe(true);
  });

  it('looks at the clock before every step and halts, and says why, when a quiet window has begun (review M1)', async () => {
    const times = ['23:57:00', '23:57:30', '00:00:01'];
    let i = 0;
    const clock = (): Date => new Date(`2026-12-24T${times[Math.min(i++, 2)] ?? '00:00:01'}Z`);
    const { fetcher } = fakeFetcher(okAnswer);
    const out = await runSearchSteps(planned, {
      fetcher,
      now: clock,
      sleep: noSleep,
      log: () => undefined,
    });
    expect(out.halted).toMatch(/no run against staging now/);
    expect(out.steps.length).toBeLessThan(4);
  });

  // 26 Dec 2026: the staging run searched a day with no demo trip and reported 55 good answers of an empty search.
  it('stops after a step in which no search returned a trip, and says why', async () => {
    const { fetcher } = fakeFetcher(emptyAnswer);
    const out = await runSearchSteps(planned, {
      fetcher,
      now: fixed,
      sleep: noSleep,
      log: () => undefined,
    });
    expect(out.steps).toHaveLength(1);
    expect(out.steps[0]?.withRows).toBe(0);
    expect(out.steps[0]?.stopped).toBe(true);
    expect(formatStep(out.steps[0] as StepResult)).toContain('with trips 0/5');
    expect(formatStep(out.steps[0] as StepResult)).toContain(
      'STOPPED: no search of this step returned a trip',
    );
  });

  // The PC manager's condition (pull request 1176): one search first, and no step when it finds no trip.
  it('makes one search before step 1 and starts no step when it finds no trip', async () => {
    const { fetcher, calls, probes } = fakeFetcher(okAnswer, emptyAnswer);
    const out = await runSearchSteps(planned, {
      fetcher,
      now: fixed,
      sleep: noSleep,
      log: () => undefined,
    });
    expect(out.steps).toEqual([]);
    expect(out.halted).toBe('the first search returned no trip: reset the demo data first');
    expect(calls.filter((c) => c.url.includes('search-trips'))).toHaveLength(0);
    // The last member, so that steps 1 and 2 stay the first searches of their members.
    expect(probes.map((p) => p.auth)).toEqual([`Bearer ${planned.members[19]?.token ?? ''}`]);
  });

  it('starts no step when the first search is refused', async () => {
    const { fetcher } = fakeFetcher(okAnswer, () => ({ status: 500, body: { code: 'internal' } }));
    const out = await runSearchSteps(planned, {
      fetcher,
      now: fixed,
      sleep: noSleep,
      log: () => undefined,
    });
    expect(out.steps).toEqual([]);
    expect(out.halted).toMatch(/the first search was not a good answer \(500\)/);
    expect(out.halted).not.toMatch(/reset/);
  });

  it('counts the answers that returned a trip, and goes on while a step has any', async () => {
    let n = 0;
    const { fetcher } = fakeFetcher((url) => {
      if (url.includes('/campuses')) return okAnswer(url);
      n += 1;
      return n === 1 ? okAnswer(url) : emptyAnswer(url);
    });
    const out = await runSearchSteps(planned, {
      fetcher,
      now: fixed,
      sleep: noSleep,
      log: () => undefined,
    });
    expect(out.steps[0]?.withRows).toBe(1);
    expect(out.steps[0]?.stopped).toBe(false);
    expect(formatStep(out.steps[0] as StepResult)).toContain('with trips 1/5');
    expect(out.steps[1]?.withRows).toBe(0);
    expect(out.steps[1]?.stopped).toBe(true);
  });

  it('prints each step as it starts and as it ends, times and counts only', async () => {
    const { fetcher } = fakeFetcher(okAnswer);
    const lines: string[] = [];
    const out = await runSearchSteps(planned, {
      fetcher,
      now: fixed,
      sleep: noSleep,
      log: (t) => lines.push(t),
    });
    expect(lines[0]).toMatch(/^first search +1 trip\(s\) listed/);
    expect(lines[1]).toMatch(/^step 1: 5 at once +starting 12:00:00\.250Z/);
    expect(lines[2]).toMatch(/step 1: 5 at once +start 12:00:00\.250Z end 12:00:00\.250Z/);
    expect(lines).toHaveLength(9);
    const text = [...lines, ...out.steps.map(formatStep)].join('\n');
    expect(text).toContain('200:estimates_only');
    expect(text).not.toMatch(/aaa\d|public-key/);
    for (const name of names) expect(text).not.toContain(name);
  });
});

const removed: string[] = [];
let removeFails = false;
let linked = false;
const removeFile = (path: string): void => {
  removed.push(path);
  if (removeFails) throw new Error('busy');
};

describe('cli: what a person sees and the exit code (review M3)', () => {
  afterEach(() => {
    removed.length = 0;
    removeFails = false;
    linked = false;
  });

  const deps = (fetcher: Fetcher) => ({
    fetcher,
    now: fixed,
    sleep: noSleep,
    readFile: file(rows),
    remove: removeFile,
    isLink: () => linked,
  });
  const run = async (fetcher: Fetcher, a = args, e = env) => {
    const out: string[] = [];
    const err: string[] = [];
    const code = await cli(a, e, {
      ...deps(fetcher),
      out: (t) => out.push(t),
      err: (t) => err.push(t),
    });
    return { code, out: out.join('\n'), err: err.join('\n') };
  };

  it('exits 0 after a good run and prints no key, token or name', async () => {
    const { fetcher } = fakeFetcher(okAnswer);
    const r = await run(fetcher);
    expect(r.code).toBe(0);
    expect(r.out).not.toMatch(/public-key|aaa\d/);
    for (const name of names) expect(r.out).not.toContain(name);
  });

  it('exits 1 with the reason when refused, and when a run stops on wrong answers', async () => {
    const { fetcher } = fakeFetcher(okAnswer);
    const refused = await run(fetcher, args, { ...env, COUSJ_STEPS_GO: 'no' });
    expect(refused.code).toBe(1);
    expect(refused.err).toMatch(/COUSJ_STEPS_GO/);
    const bad = fakeFetcher((url) =>
      url.includes('/campuses') ? okAnswer(url) : { status: 500, body: {} },
    );
    expect((await run(bad.fetcher)).code).toBe(1);
  });

  it('exits 1 when the run halts on a quiet window although no step was wrong (round 2)', async () => {
    const times = ['23:40:00', '23:40:00', '23:40:00', '00:00:01'];
    let i = 0;
    const { fetcher } = fakeFetcher(okAnswer);
    const out: string[] = [];
    const code = await cli(args, env, {
      fetcher,
      sleep: noSleep,
      readFile: file(rows),
      remove: removeFile,
      isLink: () => linked,
      now: () => new Date(`2026-12-24T${times[Math.min(i++, 3)] ?? '00:00:01'}Z`),
      out: (t) => out.push(t),
      err: () => undefined,
    });
    expect(out.join('\n')).toMatch(/not started: no run against staging now/);
    expect(code).toBe(1);
  });

  it('says why when the token file is inside the repository, not just that it failed (round 2)', async () => {
    const { fetcher } = fakeFetcher(okAnswer);
    const r = await run(fetcher, ['--api', API, '--tokens', 'tools/load/x.json']);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/search-steps: the token file must be outside the repository/);
  });

  it('prints only fixed text for an error it did not raise itself, never its message', async () => {
    const { fetcher } = fakeFetcher(okAnswer);
    const out: string[] = [];
    const err: string[] = [];
    const code = await cli(args, env, {
      fetcher,
      sleep: noSleep,
      readFile: file(rows),
      remove: removeFile,
      isLink: () => linked,
      now: () => {
        throw new Error(`Bearer ${jwt(0)} public-key leaked`);
      },
      out: (t) => out.push(t),
      err: (t) => err.push(t),
    });
    expect(code).toBe(1);
    expect(err.join('\n')).not.toMatch(/aaa\d|public-key|leaked/);
    expect(err.join('\n')).toMatch(/search-steps: failed \(Error\)/);
  });

  it('shows a failing request as a count, never its message', async () => {
    const boom = fakeFetcher((url) => {
      if (url.includes('/campuses')) return okAnswer(url);
      throw new Error(`Bearer ${jwt(0)} public-key leaked`);
    });
    const r = await run(boom.fetcher);
    expect(r.code).toBe(1);
    expect(r.out + r.err).not.toMatch(/aaa\d|public-key|leaked/);
    expect(r.out).toContain('0:Error');
  });

  describe('the token file is deleted when the run is over (Christo, 25 Dec 2026)', () => {
    const TOKENS = '/tmp/outside/tokens.json';

    it('deletes it after a good run, after a run that stopped on wrong answers, and after a thrown request', async () => {
      await run(fakeFetcher(okAnswer).fetcher);
      expect(removed).toEqual([TOKENS]);
      removed.length = 0;
      const bad = fakeFetcher((url) =>
        url.includes('/campuses') ? okAnswer(url) : { status: 500, body: {} },
      );
      expect((await run(bad.fetcher)).code).toBe(1);
      expect(removed).toEqual([TOKENS]);
      removed.length = 0;
      const unreadable = fakeFetcher(() => 'unreadable');
      expect((await run(unreadable.fetcher)).code).toBe(1);
      expect(removed).toEqual([TOKENS]);
    });

    it('deletes it when the run halts on a quiet window that began between steps', async () => {
      const times = ['23:40:00', '23:40:00', '23:40:00', '00:00:01'];
      let i = 0;
      const out: string[] = [];
      const code = await cli(args, env, {
        fetcher: fakeFetcher(okAnswer).fetcher,
        sleep: noSleep,
        readFile: file(rows),
        remove: removeFile,
        isLink: () => linked,
        now: () => new Date(`2026-12-24T${times[Math.min(i++, 3)] ?? '00:00:01'}Z`),
        out: (t) => out.push(t),
        err: () => undefined,
      });
      expect(code).toBe(1);
      expect(removed).toEqual([TOKENS]);
    });

    it('leaves it when the run is refused before it begins: no go, a look-alike API, a window, a file in the repository', async () => {
      const { fetcher } = fakeFetcher(okAnswer);
      await run(fetcher, args, { ...env, COUSJ_STEPS_GO: 'no' });
      await run(fetcher, ['--api', 'https://cousj-staging.duckdns.org', '--tokens', TOKENS]);
      await run(fetcher, ['--api', API, '--tokens', 'tools/load/x.json']);
      expect(removed).toEqual([]);
    });

    it('refuses a symbolic link as the token file before anything is sent (deleting the link would keep the tokens)', async () => {
      linked = true;
      const { fetcher, calls } = fakeFetcher(okAnswer);
      const r = await run(fetcher);
      expect(r.code).toBe(1);
      expect(r.err).toMatch(/token file must not be a symbolic link/);
      expect(calls).toEqual([]);
      expect(removed).toEqual([]);
    });

    it('leaves no signal handler behind when it is over, and holds one for each stop signal while it runs', async () => {
      const signals = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT'] as const;
      const before = signals.map((signal) => process.listenerCount(signal));
      const exitBefore = process.listenerCount('exit');
      const during: number[][] = [];
      const { fetcher } = fakeFetcher((url) => {
        during.push(signals.map((signal) => process.listenerCount(signal)));
        return okAnswer(url);
      });
      await run(fetcher);
      expect(signals.map((signal) => process.listenerCount(signal))).toEqual(before);
      expect(process.listenerCount('exit')).toBe(exitBefore);
      expect(during.at(-1)).toEqual(before.map((count) => count + 1));
    });

    it('still deletes the file when printing the reason fails', async () => {
      const code = await cli(args, env, {
        fetcher: fakeFetcher(() => 'unreadable').fetcher,
        sleep: noSleep,
        readFile: file(rows),
        remove: removeFile,
        isLink: () => linked,
        now: fixed,
        out: () => {
          throw new Error('closed');
        },
        err: () => {
          throw new Error('closed');
        },
      });
      expect(removed).toEqual([TOKENS]);
      expect(code).toBe(1);
    });

    it('keeps the stop-signal handler while the final delete runs: a signal then still ends with the file deleted', async () => {
      let calls = 0;
      const exits: number[] = [];
      const code = await cli(args, env, {
        fetcher: fakeFetcher(okAnswer).fetcher,
        sleep: noSleep,
        readFile: file(rows),
        isLink: () => linked,
        now: fixed,
        remove: (path) => {
          removed.push(path);
          calls += 1;
          // The final delete after the run: a stop signal arrives while it works.
          if (calls === 1) process.emit('SIGTERM');
        },
        out: () => undefined,
        err: () => undefined,
        exit: (status) => {
          exits.push(status);
        },
      });
      expect(exits).toEqual([1]);
      expect(removed).toEqual([TOKENS, TOKENS]);
      expect(code).toBe(0);
    });

    it('says so, with fixed text, and exits 1 when it cannot be deleted, even after a good run', async () => {
      removeFails = true;
      const r = await run(fakeFetcher(okAnswer).fetcher);
      expect(r.code).toBe(1);
      expect(r.err).toMatch(/delete the token file by hand/);
      expect(r.err).not.toMatch(/busy|aaa\d/);
    });
  });

  it('knows its own refusals by type', () => {
    expect(new RunRefused('x')).toBeInstanceOf(Error);
  });
});

describe('realFetcher: the one way a request leaves', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('follows no redirect and bounds every request', async () => {
    const stub = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: 200 })));
    vi.stubGlobal('fetch', stub);
    await realFetcher()(`${API}/x`, { method: 'GET', headers: {} });
    const init = stub.mock.calls[0]?.[1];
    expect(init?.redirect).toBe('error');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });
});
