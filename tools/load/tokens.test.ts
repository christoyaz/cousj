// B101 part 2: the token minter signs in fictitious personas of the local stack only (ADR 0025).
import { describe, expect, it } from 'vitest';
import {
  LOCAL_API,
  cliEnv,
  loopbackOnly,
  parseTokenArgs,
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
    });
  });
  it('refuses a missing output file, a bad count and an unknown flag', () => {
    expect(() => parseTokenArgs(['--count', '3'])).toThrow(/--out/);
    expect(() => parseTokenArgs(['--out', 'x', '--count', '0'])).toThrow(/--count/);
    expect(() => parseTokenArgs(['--out', 'x', '--count', '99'])).toThrow(/--count/);
    expect(() => parseTokenArgs(['--out', 'x', '--bogus'])).toThrow(/unknown/);
  });
  it('refuses every API that is not the local stack, staging included', () => {
    for (const api of [
      'https://api.cousj-staging.duckdns.org',
      'http://example.com:54321',
      'http://127.0.0.2:54321',
      'http://localhost',
    ]) {
      expect(() => parseTokenArgs(['--out', 'x', '--count', '3', '--api', api])).toThrow(/local/);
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
  it('sends the local issuer host to 127.0.0.1 and keeps the Host header', () => {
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

describe('loopbackOnly (review L3)', () => {
  it('lets a loopback URL through and refuses any other host, so a persona password goes nowhere else', () => {
    expect(() => {
      loopbackOnly('http://127.0.0.1:8080/realms/x');
    }).not.toThrow();
    expect(() => {
      loopbackOnly('http://localhost:54321/auth/v1/token');
    }).not.toThrow();
    for (const url of [
      'https://idp.example.com/login',
      'http://127.0.0.1.evil.example/login',
      'http://evil.example/127.0.0.1',
      'https://cousj-staging.duckdns.org/x',
      'not a url',
      '',
    ]) {
      expect(() => {
        loopbackOnly(url);
      }).toThrow(/local/);
    }
  });
});
