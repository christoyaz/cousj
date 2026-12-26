// B101's target guard (design 08 §25.2: load and burst tests run only against our own local stack and our own
// staging host, never against a third party): what it lets through and, above all, every way of naming a host that
// it must refuse.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import { checkTarget, K6_ALLOWED_TARGET } from './target-guard.ts';

describe('the local stack', () => {
  it.each([
    'http://127.0.0.1:54321',
    'http://localhost:54321',
    'http://[::1]:54321',
    'http://127.0.0.1:8000/',
  ])('lets %s through, without any staging flag', (target) => {
    expect(checkTarget(target, { staging: false })).toEqual({
      ok: true,
      kind: 'local',
      origin: new URL(target).origin,
    });
  });

  it('reads another spelling of the loopback address as the loopback address', () => {
    expect(checkTarget('http://2130706433:54321', { staging: false })).toMatchObject({ ok: true });
    expect(checkTarget('http://0x7f.1:54321', { staging: false })).toMatchObject({ ok: true });
  });
});

describe('our staging host', () => {
  it.each(['https://cousj-staging.duckdns.org', 'https://api.cousj-staging.duckdns.org/'])(
    'lets %s through only with the staging flag',
    (target) => {
      expect(checkTarget(target, { staging: true })).toMatchObject({ ok: true, kind: 'staging' });
      const refused = checkTarget(target, { staging: false });
      expect(refused.ok).toBe(false);
      expect(refused.ok ? '' : refused.reason).toMatch(/staging/);
    },
  );

  it.each([
    'http://cousj-staging.duckdns.org', // cleartext
    'https://cousj-staging.duckdns.org:8443', // another port
    'https://cousj-staging.duckdns.org.', // a trailing dot is another name
    'https://waf-api.cousj-staging.duckdns.org', // the WAF lane is its own test (08 §25.2)
    'https://other.cousj-staging.duckdns.org', // a name we never listed
    'https://www.cousj-staging.duckdns.org', // only the API is a load target
    'https://evil-cousj-staging.duckdns.org',
    'https://cousj-staging.duckdns.org.evil.example',
    'https://xn--cousj-staging-9ib.duckdns.org',
  ])('refuses %s even with the staging flag', (target) => {
    expect(checkTarget(target, { staging: true }).ok).toBe(false);
  });
});

describe('everything else', () => {
  it.each([
    'https://example.com',
    'https://usj.edu.lb',
    'http://192.168.1.10:54321',
    'http://10.0.0.5',
    'http://0.0.0.0:54321',
    'http://127.0.0.1.example.com',
    'http://localhost.example.com',
    'http://user:pass@127.0.0.1:54321',
    'http://127.0.0.1@evil.example',
    'http://127.0.0.1:54321@evil.example',
    'http://127.0.0.1\\@evil.example',
    'http://127.0.0.1:54321/path',
    'http://127.0.0.1:54321/?x=1',
    'http://127.0.0.1:54321/#frag',
    'https://127.0.0.1:54321', // the local stack is plain http
    'http://127.0.0.1', // the port is part of the target: the script needs it written out
    'http://127.0.0.1:80',
    'ftp://127.0.0.1',
    'file:///etc/passwd',
    'javascript:alert(1)',
    '127.0.0.1:54321',
    '',
    ' http://127.0.0.1:54321',
    'not a url',
  ])('refuses %j', (target) => {
    expect(checkTarget(target, { staging: true }).ok).toBe(false);
    expect(checkTarget(target, { staging: false }).ok).toBe(false);
  });
});

describe('the pattern inside the k6 script', () => {
  const allowed = (target: string) => K6_ALLOWED_TARGET.test(target);

  it('has the script follow no redirect and fail the run when a request does not answer 200', () => {
    const script = readFileSync(`${repoRoot}load/k6/morning-peak.js`, 'utf8');
    expect(script).toMatch(/redirects:\s*0/);
    expect(script).toMatch(/checks:\s*CHECKS/);
    expect(script).toMatch(/: \['rate>0\.995'\]/);
    // The staging run aborts itself above 1 % failed requests or checks (Christo, 23 Dec 2026), and a pass is a 200.
    expect(script).toMatch(/threshold: 'rate<0\.01', \.\.\.ABORT/);
    expect(script).toMatch(/threshold: 'rate>0\.99', \.\.\.ABORT/);
    expect(script).toMatch(/r\.status === 200/);
  });

  it('refuses by itself a profile that does not fit its target: staging runs only the staging profile', () => {
    const script = readFileSync(`${repoRoot}load/k6/morning-peak.js`, 'utf8');
    expect(script).toMatch(
      /if \(PROFILE !== 'staging' && BASE_URL\.startsWith\('https:\/\/'\)\) \{\s*throw new Error\(/,
    );
    expect(script).toMatch(
      /if \(PROFILE === 'staging' && !BASE_URL\.startsWith\('https:\/\/'\)\) \{\s*throw new Error\(/,
    );
  });

  it('is the same text as the one the script carries, so the script refuses by itself too', () => {
    const script = readFileSync(`${repoRoot}load/k6/morning-peak.js`, 'utf8');
    expect(script).toContain(K6_ALLOWED_TARGET.source);
  });

  it('is wired: the script throws when the target does not match, and never prints or logs the key', () => {
    const script = readFileSync(`${repoRoot}load/k6/morning-peak.js`, 'utf8');
    expect(script).toMatch(/if \(!ALLOWED_TARGET\.test\(BASE_URL\)\) \{\s*throw new Error\(/);
    expect(script).not.toMatch(/console\./);
  });

  it('accepts every origin the guard lets through: the script never refuses what the runner passed', () => {
    const targets = [
      'http://127.0.0.1:54321',
      'http://127.0.0.1:8000/',
      'http://localhost:54321',
      'http://[::1]:54321',
      'http://2130706433:54321',
      'https://cousj-staging.duckdns.org',
      'https://api.cousj-staging.duckdns.org/',
    ];
    for (const target of targets) {
      const checked = checkTarget(target, { staging: true });
      expect(checked.ok, target).toBe(true);
      expect(checked.ok && allowed(checked.origin), target).toBe(true);
    }
  });

  it('agrees with the guard on every origin the guard lets through, and on the worst look-alikes', () => {
    for (const ok of [
      'http://127.0.0.1:54321',
      'http://localhost:54321',
      'https://api.cousj-staging.duckdns.org',
    ]) {
      expect(allowed(ok)).toBe(true);
    }
    for (const no of [
      'https://example.com',
      'http://127.0.0.1.example.com:54321',
      'https://cousj-staging.duckdns.org.evil.example',
      'https://evilcousj-staging.duckdns.org',
      'http://user@127.0.0.1:54321',
      'http://127.0.0.1:54321/x',
    ]) {
      expect(allowed(no)).toBe(false);
    }
  });
});

describe('the signed-in k6 script', () => {
  const script = (): string => readFileSync(`${repoRoot}load/k6/signed-in.js`, 'utf8');

  it('refuses every target but the local stack, and our staging API only for the staging profile', () => {
    expect(script()).toContain('^http:\\/\\/(?:127\\.0\\.0\\.1|localhost|\\[::1\\]):\\d{1,5}$');
    // One staging origin, compared whole, and only with PROFILE=staging: no pattern that a look-alike host could match.
    expect(script()).toContain("const STAGING_ORIGIN = 'https://api.cousj-staging.duckdns.org';");
    expect(script()).toContain("PROFILE === 'staging' && BASE_URL === STAGING_ORIGIN");
    expect(script().match(/duckdns/g)).toHaveLength(1);
  });

  it('follows no redirect, counts a rate-limited answer apart and fails the run on any other answer', () => {
    expect(script()).toMatch(/redirects:\s*0/);
    expect(script()).toMatch(/checks:\s*CHECKS/);
    expect(script()).toMatch(/: \['rate>0\.995'\]/);
    expect(script()).toMatch(/rate_limited/);
  });

  it('stops a staging run above 1 % failed requests or failed checks, by k6 itself', () => {
    expect(script()).toMatch(/threshold: 'rate<0\.01', \.\.\.ABORT/);
    expect(script()).toMatch(/threshold: 'rate>0\.99', \.\.\.ABORT/);
  });

  it('reads the signed-in members from the token file the runner mounts, and from nowhere else', () => {
    expect(script()).toContain('/tokens/tokens.json');
  });

  it('logs only console.error lines of a status and a slice of an answer body, never a token or the key', () => {
    const calls = script().match(/console\.\w+\([^;]*;/gs) ?? [];
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      expect(call).toMatch(/^console\.error\(/);
      expect(call).not.toMatch(/token|KEY|apikey|authorization/i);
    }
  });
});

describe('the Realtime k6 script', () => {
  const script = (): string => readFileSync(`${repoRoot}load/k6/realtime.js`, 'utf8');

  it('refuses every target but the local stack by itself: no staging host in its pattern', () => {
    expect(script()).toContain('^http:\\/\\/(?:127\\.0\\.0\\.1|localhost|\\[::1\\]):\\d{1,5}$');
    expect(script()).not.toContain('duckdns');
  });

  it('reads the members from the mounted token file and joins private topics only', () => {
    expect(script()).toContain('/tokens/tokens.json');
    expect(script()).toMatch(/private:\s*true/);
  });

  it('fails the run when a join is refused or too slow (design 01 §15.2: join under 1 s)', () => {
    expect(script()).toMatch(/join_ms:\s*\['p\(95\)<1000'\]/);
    expect(script()).toMatch(/join_failed:\s*\['count==0'\]/);
  });
});

describe('the live-location k6 script', () => {
  const script = (): string => readFileSync(`${repoRoot}load/k6/live.js`, 'utf8');

  it('refuses every target but the local stack by itself: no staging host in its pattern', () => {
    expect(script()).toContain('^http:\\/\\/(?:127\\.0\\.0\\.1|localhost|\\[::1\\]):\\d{1,5}$');
    expect(script()).not.toContain('duckdns');
  });

  it('reads the mounted files only, joins private topics and fails the run on a lost position or a refused join', () => {
    expect(script()).toContain('/tokens/tokens.json');
    expect(script()).toContain('/tokens/live.json');
    expect(script()).toMatch(/private:\s*true/);
    expect(script()).toMatch(/pos_missed:\s*\['count==0'\]/);
    expect(script()).toMatch(/join_failed:\s*\['count==0'\]/);
    expect(script()).toMatch(/delivery_ms:\s*\['p\(95\)<1000'\]/);
  });
});
