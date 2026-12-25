// B101 part 2: the token minter signs in fictitious member personas of the local stack, and for Christo's one small
// staging run (23 Dec 2026) of our staging API only (ADR 0032).
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import {
  HOP_TIMEOUT_MS,
  LOCAL_API,
  STAFF_CODES,
  STAGING_API,
  cliEnv,
  hop,
  hopAllowed,
  redirectFor,
  parseTokenArgs,
  mint,
  personaNames,
  tokenFileText,
  viaLoopback,
} from './tokens.ts';

describe('parseTokenArgs', () => {
  it('needs an output file and a count, and defaults to the local API', () => {
    expect(parseTokenArgs(['--out', '/tmp/t.json', '--count', '12'])).toEqual({
      api: LOCAL_API,
      out: '/tmp/t.json',
      count: 12,
      pauseMs: 0,
    });
  });
  it('refuses a missing output file, a bad count and an unknown flag', () => {
    expect(() => parseTokenArgs(['--count', '3'])).toThrow(/--out/);
    expect(() => parseTokenArgs(['--out', 'x', '--count', '0'])).toThrow(/--count/);
    expect(() => parseTokenArgs(['--out', 'x', '--count', '99'])).toThrow(/--count/);
    expect(() => parseTokenArgs(['--out', 'x', '--bogus'])).toThrow(/unknown/);
  });
  it('refuses every API that is neither the local stack nor our staging API', () => {
    for (const api of [
      'https://api.cousj-staging.duckdns.org.evil.test',
      'https://cousj-staging.duckdns.org',
      'http://api.cousj-staging.duckdns.org',
      'http://example.com:54321',
      'http://127.0.0.2:54321',
      'http://localhost',
    ]) {
      expect(() => parseTokenArgs(['--out', 'x', '--count', '3', '--api', api])).toThrow(
        /local stack or our staging/,
      );
    }
  });
});

describe('personaNames', () => {
  it('lists active fictitious members only, drivers first, never a refused persona', () => {
    const names = personaNames(40);
    expect(names.length).toBeGreaterThan(20);
    expect(new Set(names).size).toBe(names.length);
    expect(names[0]).toBe('karim.haddad');
    expect(personaNames(3)).toHaveLength(3);
  });
});

describe('tokenFileText', () => {
  it('writes a JSON list of {user, token} and nothing else', () => {
    const text = tokenFileText([{ user: 'a.b', token: 'x.y.z' }]);
    expect(JSON.parse(text)).toEqual([{ user: 'a.b', token: 'x.y.z' }]);
  });
});

describe('viaLoopback', () => {
  it('sends the local issuer host to 127.0.0.1 and names the host it stood for', () => {
    expect(viaLoopback('http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev/x?a=1')).toEqual({
      url: 'http://127.0.0.1:8080/realms/usj-dev/x?a=1',
      host: 'idp.127.0.0.1.sslip.io:8080',
    });
  });
  it('leaves every other host alone, look-alikes included', () => {
    for (const u of [
      'http://127.0.0.1:54321/auth/v1',
      'https://example.com/a',
      'http://idp.127.0.0.1.sslip.io.evil.test/a',
      'http://evil.test/idp.127.0.0.1.sslip.io',
    ]) {
      expect(viaLoopback(u)).toEqual({ url: u, host: null });
    }
  });
});

describe('cliEnv', () => {
  it('switches the CLI telemetry off and keeps the rest of the environment', () => {
    expect(cliEnv({ PATH: '/bin' })).toEqual({
      PATH: '/bin',
      DO_NOT_TRACK: '1',
      SUPABASE_TELEMETRY_DISABLED: '1',
    });
  });
});

describe('hopAllowed (review L3)', () => {
  it('on the local stack lets a loopback URL through and refuses any other host', () => {
    expect(hopAllowed(LOCAL_API, 'http://127.0.0.1:8080/realms/x')).toBe(true);
    expect(hopAllowed(LOCAL_API, 'http://localhost:54321/auth/v1/token')).toBe(true);
    for (const url of [
      'https://idp.example.com/login',
      'http://127.0.0.1.evil.example/login',
      'http://evil.example/127.0.0.1',
      'https://cousj-staging.duckdns.org/x',
      'not a url',
      '',
    ]) {
      expect(hopAllowed(LOCAL_API, url), url).toBe(false);
    }
  });
  it('on staging lets only our API and identity provider through, over https and the default port', () => {
    expect(
      hopAllowed(STAGING_API, 'https://api.cousj-staging.duckdns.org/auth/v1/authorize?a=1'),
    ).toBe(true);
    expect(hopAllowed(STAGING_API, 'https://idp.cousj-staging.duckdns.org/realms/usj-dev/x')).toBe(
      true,
    );
    for (const url of [
      'http://api.cousj-staging.duckdns.org/auth/v1',
      'https://api.cousj-staging.duckdns.org:8443/x',
      'https://cousj-staging.duckdns.org/x',
      'https://console.cousj-staging.duckdns.org/x',
      'https://api.cousj-staging.duckdns.org.evil.test/x',
      'https://evil.test/api.cousj-staging.duckdns.org',
      'https://user@evil.test/',
      'http://127.0.0.1:54321/auth/v1',
      'login.microsoftonline.com',
      '',
    ]) {
      expect(hopAllowed(STAGING_API, url), url).toBe(false);
    }
  });
});

describe('the staging sign-in (Christo, 23 Dec 2026)', () => {
  const staging = ['--api', STAGING_API, '--out', '/tmp/t.json'];
  it('takes at most 20 members, one every 3 seconds at least, with the staging app redirect', () => {
    expect(parseTokenArgs([...staging, '--count', '20'])).toEqual({
      api: STAGING_API,
      out: '/tmp/t.json',
      count: 20,
      pauseMs: 3000,
    });
    expect(parseTokenArgs([...staging, '--count', '5', '--pause-ms', '5000']).pauseMs).toBe(5000);
    expect(() => parseTokenArgs([...staging, '--count', '21'])).toThrow(/--count/);
    expect(() => parseTokenArgs([...staging, '--count', '5', '--pause-ms', '500'])).toThrow(
      /--pause-ms/,
    );
    expect(redirectFor(STAGING_API)).toBe('cousj-staging://auth/callback');
    expect(redirectFor(LOCAL_API)).toBe('cousj-dev://auth/callback');
  });
  it('never signs a staff, banned or suspended persona in', () => {
    expect(STAFF_CODES).toEqual(expect.arrayContaining(['ADM', 'MOD', 'U-BAN', 'U-SUS']));
    const names = personaNames(44);
    expect(names.length).toBeGreaterThanOrEqual(20);
    const codes = JSON.parse(
      readFileSync(`${repoRoot}packages/test-fixtures/personas.json`, 'utf8'),
    ) as { personas: { username: string; code?: string }[] };
    for (const p of codes.personas) {
      if (p.code !== undefined && STAFF_CODES.includes(p.code))
        expect(names).not.toContain(p.username);
    }
  });
});

describe('hop, the only way a request leaves the minter (review LOW)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('refuses a host outside the run before anything is sent, and never follows a redirect', async () => {
    const fetchStub = vi.fn(() => Promise.resolve(new Response(null, { status: 302 })));
    vi.stubGlobal('fetch', fetchStub);
    await expect(hop(STAGING_API, 'https://evil.test/login', { method: 'POST' })).rejects.toThrow(
      /outside the run/,
    );
    await expect(hop(LOCAL_API, 'https://api.cousj-staging.duckdns.org/x')).rejects.toThrow(
      /outside the run/,
    );
    expect(fetchStub).not.toHaveBeenCalled();
    await hop(STAGING_API, 'https://idp.cousj-staging.duckdns.org/realms/usj-dev/x');
    const init = (fetchStub.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.redirect).toBe('manual');
  });
});

describe('the minter has no other way out than hop (second review)', () => {
  it('has exactly one fetch call in its source, the one inside hop', () => {
    const source = readFileSync(`${repoRoot}tools/load/tokens.ts`, 'utf8');
    expect(source.match(/\bfetch\(/g)).toHaveLength(1);
    expect(source).toMatch(
      /return fetch\(target\.url,[^;]*redirect: 'manual'[^;]*signal: AbortSignal\.timeout\(HOP_TIMEOUT_MS\)/s,
    );
  });
});

describe('personaNames keeps refused and not-yet-active personas out (review M3, L5)', () => {
  it('never lists a refused persona, a look-alike or a persona whose demo state is not active', () => {
    const personas = (
      JSON.parse(readFileSync(`${repoRoot}packages/test-fixtures/personas.json`, 'utf8')) as {
        personas: { username: string; code?: string; refused?: unknown }[];
      }
    ).personas;
    const demo = JSON.parse(readFileSync(`${repoRoot}supabase/seed/demo.json`, 'utf8')) as {
      states: Record<string, string>;
    };
    const names = personaNames(1000);
    const refused = personas.filter((p) => p.refused !== undefined);
    expect(refused.length).toBeGreaterThan(0);
    for (const p of refused) expect(names).not.toContain(p.username);
    const inactive = personas.filter(
      (p) => p.code !== undefined && (demo.states[p.code] ?? 'active') !== 'active',
    );
    expect(inactive.length).toBeGreaterThan(0);
    for (const p of inactive) expect(names).not.toContain(p.username);
  });
});

describe('mint (review M2, M3): the sign-in loop with its guards', () => {
  const staging = {
    api: STAGING_API,
    out: '/tmp/cousj-mint-test/tokens.json',
    count: 3,
    pauseMs: 3000,
  };
  const local = { api: LOCAL_API, out: '/tmp/cousj-mint-test/tokens.json', count: 3, pauseMs: 0 };
  const calls: string[] = [];
  const written: { path: string; text: string }[] = [];
  const deps = (now: () => Date) => ({
    key: 'k',
    names: (n: number): string[] => ['a.one', 'b.two', 'c.three'].slice(0, n),
    signIn: (_api: string, _key: string, user: string): Promise<string> => {
      calls.push(`signin ${user}`);
      return Promise.resolve(`tok-${user}`);
    },
    sleep: (ms: number): Promise<void> => {
      calls.push(`sleep ${String(ms)}`);
      return Promise.resolve();
    },
    now,
    write: (path: string, text: string): void => {
      written.push({ path, text });
    },
  });
  const at = (time: string) => () => new Date(`2026-12-24T${time}:00Z`);
  const reset = (): void => {
    calls.length = 0;
    written.length = 0;
  };

  it('refuses a staging sign-in in the backup window or near the nightly before the first sign-in', async () => {
    for (const time of ['00:30', '03:46', '04:45']) {
      reset();
      await expect(mint(staging, deps(at(time)))).rejects.toThrow(/no sign-in on staging now/);
      expect(calls).toEqual([]);
      expect(written).toEqual([]);
    }
  });

  it('checks the window again before each sign-in, so a slow run cannot slide into it', async () => {
    reset();
    const times = ['23:59', '23:59', '00:01'];
    let i = 0;
    const clock = (): Date => new Date(`2026-12-24T${times[Math.min(i++, 2)] ?? '00:01'}:00Z`);
    await expect(mint(staging, deps(clock))).rejects.toThrow(/no sign-in on staging now/);
    expect(calls.filter((c) => c.startsWith('signin'))).toHaveLength(2);
    expect(written).toEqual([]);
  });

  it('pauses 3 s between staging sign-ins, none on the local stack, and writes one private file at the end', async () => {
    reset();
    await mint(staging, deps(at('12:00')));
    expect(calls).toEqual([
      'signin a.one',
      'sleep 3000',
      'signin b.two',
      'sleep 3000',
      'signin c.three',
    ]);
    expect(written).toHaveLength(1);
    expect(JSON.parse(written[0]?.text ?? '[]')).toEqual([
      { user: 'a.one', token: 'tok-a.one' },
      { user: 'b.two', token: 'tok-b.two' },
      { user: 'c.three', token: 'tok-c.three' },
    ]);
    reset();
    await mint(local, deps(at('00:30')));
    expect(calls.every((c) => !c.startsWith('sleep'))).toBe(true);
  });

  it('refuses a token file inside the repository before signing anyone in', async () => {
    reset();
    await expect(
      mint({ ...local, out: `${repoRoot}tokens.json` }, deps(at('12:00'))),
    ).rejects.toThrow(/outside the repository/);
    expect(calls).toEqual([]);
  });
});

describe('review of the tokens part: limits and refusals', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives every request a time limit, so a stalled sign-in cannot slide into a quiet window', async () => {
    const fetchStub = vi.fn(() => Promise.resolve(new Response(null, { status: 302 })));
    vi.stubGlobal('fetch', fetchStub);
    await hop(LOCAL_API, `${LOCAL_API}/auth/v1/authorize`);
    const init = (fetchStub.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(HOP_TIMEOUT_MS).toBeGreaterThan(0);
    expect(HOP_TIMEOUT_MS).toBeLessThanOrEqual(30_000);
  });

  it('refuses a URL that carries a login or a password, on both stacks', () => {
    expect(
      hopAllowed(STAGING_API, 'https://user:sekret@idp.cousj-staging.duckdns.org/x?code=abc'),
    ).toBe(false);
    expect(hopAllowed(STAGING_API, 'https://user@idp.cousj-staging.duckdns.org/x')).toBe(false);
    expect(hopAllowed(LOCAL_API, 'http://user:sekret@127.0.0.1:54321/x')).toBe(false);
  });

  it('refuses a count the persona list cannot fill, and every count that is not a whole number in range', () => {
    const base = ['--out', '/tmp/t.json'];
    for (const count of ['36', '40', '1.5', 'abc', '-1', '0', 'NaN', '']) {
      expect(() => parseTokenArgs([...base, '--count', count])).toThrow(/whole number/);
    }
    expect(personaNames(35)).toHaveLength(35);
    expect(parseTokenArgs([...base, '--count', '35']).count).toBe(35);
  });

  it('stops when fewer personas than asked are available, never silently signing fewer in', async () => {
    const written: string[] = [];
    await expect(
      mint(
        { api: LOCAL_API, out: '/tmp/cousj-mint-test/tokens.json', count: 3, pauseMs: 0 },
        {
          key: 'k',
          names: () => ['a.one', 'b.two'],
          signIn: () => Promise.resolve('t'),
          sleep: () => Promise.resolve(),
          now: () => new Date('2026-12-24T12:00:00Z'),
          write: (path) => {
            written.push(path);
          },
        },
      ),
    ).rejects.toThrow(/only 2 of the 3/);
    expect(written).toEqual([]);
  });
});
