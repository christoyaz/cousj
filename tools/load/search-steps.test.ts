// B101: the stepped first-search run on staging (5, 10, 20, then the same 20 again). Nothing here touches a network.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import { personaNames } from './tokens.ts';
import {
  IDLE_SECONDS,
  STEP_SIZES,
  formatStep,
  parseSearchArgs,
  planSearchSteps,
  runSearchSteps,
  type Fetcher,
} from './search-steps.ts';

const API = 'https://api.cousj-staging.duckdns.org';
const noon = new Date('2026-12-24T12:00:00Z');
const names = personaNames(40).slice(0, 20);
const rows = names.map((user, i) => ({ user, token: `tok-${String(i)}` }));
const env = { COUSJ_LOAD_APIKEY: 'public-key', COUSJ_STEPS_GO: 'yes' };
const file =
  (r: unknown): ((path: string) => string) =>
  () =>
    JSON.stringify(r);
const args = ['--api', API, '--tokens', '/tmp/outside/tokens.json'];

describe('planSearchSteps: what it refuses', () => {
  it('runs on our staging API with 20 invented members at a quiet hour', () => {
    const p = planSearchSteps(parseSearchArgs(args), env, noon, file(rows));
    expect(p.members).toHaveLength(20);
    expect(p.idleSeconds).toBe(IDLE_SECONDS);
    expect(p.searchDate).toBe('2026-12-25');
    expect(STEP_SIZES).toEqual([5, 10, 20, 20]);
  });

  it('needs the go flag, the public key and the staging API, whole', () => {
    expect(() =>
      planSearchSteps(parseSearchArgs(args), { COUSJ_LOAD_APIKEY: 'k' }, noon, file(rows)),
    ).toThrow(/COUSJ_STEPS_GO/);
    expect(() =>
      planSearchSteps(parseSearchArgs(args), { COUSJ_STEPS_GO: 'yes' }, noon, file(rows)),
    ).toThrow(/COUSJ_LOAD_APIKEY/);
    for (const api of [
      'http://127.0.0.1:54321',
      'https://cousj-staging.duckdns.org',
      'https://idp.cousj-staging.duckdns.org',
      'https://api.cousj-staging.duckdns.org.evil.test',
      `${API}/`,
    ]) {
      expect(() =>
        planSearchSteps(
          parseSearchArgs(['--api', api, '--tokens', '/tmp/o/t.json']),
          env,
          noon,
          file(rows),
        ),
      ).toThrow(/our staging API/);
    }
  });

  it('refuses the backup window, the nightly, a token file inside the repository and a short or foreign file', () => {
    for (const time of ['00:30', '03:46', '04:45']) {
      expect(() =>
        planSearchSteps(parseSearchArgs(args), env, new Date(`2026-12-24T${time}:00Z`), file(rows)),
      ).toThrow(/no run against staging now/);
    }
    expect(() =>
      planSearchSteps(
        parseSearchArgs(['--api', API, '--tokens', 'tools/load/x.json']),
        env,
        noon,
        file(rows),
      ),
    ).toThrow(/outside the repository/);
    expect(() =>
      planSearchSteps(parseSearchArgs(args), env, noon, file(rows.slice(0, 19))),
    ).toThrow(/20 members/);
    const foreign = [...rows.slice(0, 19), { user: 'ADM-staff', token: 't' }];
    expect(() => planSearchSteps(parseSearchArgs(args), env, noon, file(foreign))).toThrow(
      /not an invented member/,
    );
  });

  it('takes an idle time of 30 to 300 seconds only', () => {
    for (const bad of ['0', '29', '301', 'x']) {
      expect(() => parseSearchArgs([...args, '--idle', bad])).toThrow(/--idle/);
    }
    expect(parseSearchArgs([...args, '--idle', '30']).idle).toBe(30);
  });
});

function fakeFetcher(answer: (url: string, auth: string) => { status: number; body: unknown }): {
  fetcher: Fetcher;
  calls: { url: string; auth: string; key: string }[];
} {
  const calls: { url: string; auth: string; key: string }[] = [];
  const fetcher: Fetcher = (url, init) => {
    const auth = init.headers['authorization'] ?? '';
    calls.push({ url, auth, key: init.headers['apikey'] ?? '' });
    const a = answer(url, auth);
    return Promise.resolve({ status: a.status, json: () => Promise.resolve(a.body) });
  };
  return { fetcher, calls };
}
const okAnswer = (url: string): { status: number; body: unknown } =>
  url.includes('/campuses')
    ? { status: 200, body: [{ id: 'c-1', code: 'CFDSS' }] }
    : { status: 200, body: { mode: 'estimates_only', results: [] } };

describe('runSearchSteps', () => {
  const planned = planSearchSteps(parseSearchArgs(args), env, noon, file(rows));
  const clock = (): Date => new Date('2026-12-24T12:00:00.250Z');

  it('sends one search per member per step, to the function only, with the member token and the key', async () => {
    const { fetcher, calls } = fakeFetcher(okAnswer);
    const waits: number[] = [];
    const out = await runSearchSteps(planned, {
      fetcher,
      now: clock,
      sleep: (s) => {
        waits.push(s);
        return Promise.resolve();
      },
    });
    expect(out.map((s) => s.n)).toEqual([5, 10, 20, 20]);
    const searches = calls.filter((c) => c.url.endsWith('/functions/v1/search-trips'));
    expect(searches).toHaveLength(55);
    expect(calls.every((c) => c.url.startsWith(`${API}/`))).toBe(true);
    expect(searches.every((c) => c.key === 'public-key' && c.auth.startsWith('Bearer tok-'))).toBe(
      true,
    );
    // The 5 first members search in step 1, and every step starts with the first member.
    expect(searches.slice(0, 5).map((c) => c.auth)).toEqual(
      [0, 1, 2, 3, 4].map((i) => `Bearer tok-${String(i)}`),
    );
    expect(waits).toEqual([150, 150, 10]);
  });

  it('stops after a step when more than 1 % of 10 or more answers were not a 200', async () => {
    const { fetcher } = fakeFetcher((url, auth) =>
      url.includes('/campuses')
        ? okAnswer(url)
        : auth === 'Bearer tok-3'
          ? { status: 504, body: { code: 'PT504' } }
          : okAnswer(url),
    );
    // Step 1 has 5 answers (one wrong: under the rule's size), step 2 has 10 (one wrong: stops).
    const out = await runSearchSteps(planned, {
      fetcher,
      now: clock,
      sleep: () => Promise.resolve(),
    });
    expect(out.map((s) => s.n)).toEqual([5, 10]);
    expect(out[1]?.stopped).toBe(true);
  });

  it('prints times and counts only: no token, no key, no member name', async () => {
    const { fetcher } = fakeFetcher(okAnswer);
    const out = await runSearchSteps(planned, {
      fetcher,
      now: clock,
      sleep: () => Promise.resolve(),
    });
    const text = out.map(formatStep).join('\n');
    expect(text).toMatch(/step 1: 5 at once +start 12:00:00\.250Z end 12:00:00\.250Z/);
    expect(text).toContain('200:estimates_only');
    expect(text).not.toMatch(/tok-|public-key/);
    for (const name of names) expect(text).not.toContain(name);
  });
});

describe('the script itself', () => {
  it('follows no redirect and bounds every request, so a host cannot lead it elsewhere', () => {
    const text = readFileSync(`${repoRoot}tools/load/search-steps.ts`, 'utf8');
    expect(text).toContain("redirect: 'error'");
    expect(text).toContain('AbortSignal.timeout(REQUEST_TIMEOUT_MS)');
  });
});
