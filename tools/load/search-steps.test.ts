// B101: the stepped first-search run on staging (5, 10, 20, then the same 20 again), part 1: its plan and arguments.
// Nothing here touches a network or a file.
import { describe, expect, it } from 'vitest';
import { personaNames } from './tokens.ts';
import {
  IDLE_SECONDS,
  RunRefused,
  STEP_SIZES,
  parseSearchArgs,
  planSearchSteps,
  runSeconds,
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
