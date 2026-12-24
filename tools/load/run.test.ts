// B101's runner (design 09 §4.13): what `node tools/load/run.ts` hands to Docker. The k6 image is pinned by digest,
// the script is mounted read-only, the target is checked first, the public key travels by name only (its value is
// never on a command line), and the profile and its size are fixed names, never free text.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CONTAINER_NAME, K6_IMAGE, dockerArgs, parseArgs, plan, quietWindow } from './run.ts';
import { repoRoot } from '../checks/lib/repo.ts';

describe('parseArgs', () => {
  it('reads the target, the profile and the flags', () => {
    expect(parseArgs(['--target', 'http://127.0.0.1:54321'])).toEqual({
      target: 'http://127.0.0.1:54321',
      profile: 'smoke',
      staging: false,
      full: false,
    });
    expect(
      parseArgs([
        '--target',
        'https://api.cousj-staging.duckdns.org',
        '--profile',
        'peak',
        '--staging',
        '--full',
      ]),
    ).toEqual({
      target: 'https://api.cousj-staging.duckdns.org',
      profile: 'peak',
      staging: true,
      full: true,
    });
  });

  it.each([
    [[], /--target/],
    [['--target'], /--target/],
    [['--target', 'http://127.0.0.1:54321', '--profile', 'huge'], /profile/],
    [['--target', 'http://127.0.0.1:54321', '--unknown'], /--unknown/],
    [['--target', 'http://127.0.0.1:54321', '--target', 'http://127.0.0.1:1'], /twice|--target/],
  ])('refuses %j', (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(message);
  });
});

describe('plan', () => {
  const env = { COUSJ_LOAD_APIKEY: 'public-key' };

  it('plans the small smoke run against the local stack', () => {
    expect(plan(parseArgs(['--target', 'http://127.0.0.1:54321']), env)).toMatchObject({
      origin: 'http://127.0.0.1:54321',
      profile: 'smoke',
    });
  });

  it('refuses a third party before anything runs', () => {
    expect(() => plan(parseArgs(['--target', 'https://example.com', '--staging']), env)).toThrow(
      /not allowed|refus/i,
    );
  });

  it('refuses staging without the staging flag, and the peak on the local stack without --full', () => {
    expect(() =>
      plan(parseArgs(['--target', 'https://api.cousj-staging.duckdns.org']), env),
    ).toThrow(/staging/);
    expect(() =>
      plan(parseArgs(['--target', 'http://127.0.0.1:54321', '--profile', 'peak']), env),
    ).toThrow(/--full/);
    expect(
      plan(parseArgs(['--target', 'http://127.0.0.1:54321', '--profile', 'peak', '--full']), env),
    ).toMatchObject({ profile: 'peak' });
  });

  it('needs the public key in the environment', () => {
    expect(() => plan(parseArgs(['--target', 'http://127.0.0.1:54321']), {})).toThrow(
      /COUSJ_LOAD_APIKEY/,
    );
  });
});

describe('dockerArgs', () => {
  const args = dockerArgs({ origin: 'http://127.0.0.1:54321', profile: 'smoke' }, '/repo');

  it('runs the pinned image, with the script mounted read-only and no shell', () => {
    expect(K6_IMAGE).toMatch(/^grafana\/k6:\d+\.\d+\.\d+@sha256:[0-9a-f]{64}$/);
    expect(args[0]).toBe('run');
    expect(args).toContain('--rm');
    expect(args).toContain(K6_IMAGE);
    expect(args).toContain('/repo/load/k6:/scripts:ro');
    // k6's anonymous usage report would contact Grafana on every run: switched off (CLAUDE.md, no vendor reports).
    expect(args.slice(-3)).toEqual(['run', '--no-usage-report', '/scripts/morning-peak.js']);
  });

  it('passes the key by name and the target and profile as plain values', () => {
    expect(args).toContain('COUSJ_LOAD_APIKEY');
    expect(args.join(' ')).not.toMatch(/public-key|COUSJ_LOAD_APIKEY=/);
    expect(args).toContain('BASE_URL=http://127.0.0.1:54321');
    expect(args).toContain('PROFILE=smoke');
  });
});

describe('the staging profile (Christo, 23 Dec 2026: 20 virtual users, 5 minutes, one small run)', () => {
  const env = { COUSJ_LOAD_APIKEY: 'public-key' };
  const staging = ['--target', 'https://api.cousj-staging.duckdns.org', '--staging'];
  const noon = new Date('2026-12-24T12:00:00Z');

  it('is only for our staging host, and plans there at a quiet hour', () => {
    expect(parseArgs([...staging, '--profile', 'staging']).profile).toBe('staging');
    expect(() =>
      plan(parseArgs(['--target', 'http://127.0.0.1:54321', '--profile', 'staging']), env, noon),
    ).toThrow(/needs --staging/);
    expect(() =>
      plan(
        parseArgs(['--target', 'http://127.0.0.1:54321', '--staging', '--profile', 'staging']),
        env,
        noon,
      ),
    ).toThrow(/its address/);
    expect(plan(parseArgs([...staging, '--profile', 'staging']), env, noon)).toMatchObject({
      profile: 'staging',
    });
  });

  it('takes only the api. origin for the staging profile, not the bare host or the identity provider', () => {
    for (const origin of [
      'https://cousj-staging.duckdns.org',
      'https://idp.cousj-staging.duckdns.org',
      'https://api.cousj-staging.duckdns.org.evil.test',
    ]) {
      expect(() =>
        plan(parseArgs(['--target', origin, '--staging', '--profile', 'staging']), env, noon),
      ).toThrow(/not allowed|its address/);
    }
  });

  it('refuses to start in the backup window or near the nightly, and not on the local stack', () => {
    for (const time of [
      '00:00',
      '00:10',
      '00:15',
      '00:44',
      '01:15',
      '01:20',
      '03:30',
      '03:46',
      '04:15',
      '04:45',
    ]) {
      expect(quietWindow(new Date(`2026-12-24T${time}:00Z`)), time).not.toBeNull();
      expect(() =>
        plan(
          parseArgs([...staging, '--profile', 'staging']),
          env,
          new Date(`2026-12-24T${time}:00Z`),
        ),
      ).toThrow(/no run against staging now/);
    }
    for (const time of ['23:59', '01:21', '03:29', '04:46', '12:00']) {
      expect(quietWindow(new Date(`2026-12-24T${time}:00Z`)), time).toBeNull();
    }
    // The local stack is not the host: no window there.
    expect(
      plan(
        parseArgs(['--target', 'http://127.0.0.1:54321']),
        env,
        new Date('2026-12-24T00:30:00Z'),
      ),
    ).toMatchObject({ profile: 'smoke' });
  });

  it('refuses every other profile on staging until Christo allows a bigger run', () => {
    for (const profile of ['peak', 'smoke']) {
      expect(() =>
        plan(parseArgs([...staging, '--profile', profile, '--full']), env, noon),
      ).toThrow(/only the staging profile/);
    }
    expect(() => plan(parseArgs(staging), env, noon)).toThrow(/only the staging profile/);
  });

  it('names the container so one command stops it', () => {
    const args = dockerArgs({ origin: 'http://127.0.0.1:54321', profile: 'staging' }, '/repo');
    expect(CONTAINER_NAME).toBe('cousj-load-k6');
    expect(args.slice(args.indexOf('--name'), args.indexOf('--name') + 2)).toEqual([
      '--name',
      CONTAINER_NAME,
    ]);
    expect(args).toContain('PROFILE=staging');
  });

  it("the script keeps to Christo's limits: 20 users, 5 minutes, abort above 1 % errors", () => {
    const script = readFileSync(`${repoRoot}load/k6/morning-peak.js`, 'utf8');
    expect(script).toMatch(/executor: 'constant-vus',\s+vus: 20,\s+duration: '5m'/);
    expect(script).toMatch(/threshold: 'rate<0\.01', \.\.\.ABORT/);
    expect(script).toMatch(/PROFILE === 'staging'\) sleep\(1\)/);
    // The pieces are wired to the profile, not only present: the scenario, both aborts, the request timeout.
    expect(script).toMatch(/PROFILE === 'staging' \? STAGING/);
    expect(script).toMatch(/public_config: SCENARIO/);
    expect(script).toMatch(/http_req_failed: FAILED/);
    expect(script).toMatch(/const ABORT = \{ abortOnFail: true, delayAbortEval: '10s' \}/);
    expect(script).toMatch(
      /FAILED = PROFILE === 'staging' \? \[\{ threshold: 'rate<0\.01', \.\.\.ABORT \}\]/,
    );
    expect(script).toMatch(
      /PROFILE === 'staging'\s+\? \[\{ threshold: 'rate>0\.99', \.\.\.ABORT \}/,
    );
    expect(script).toMatch(/timeout: PROFILE === 'staging' \? '5s'/);
    expect(script).toMatch(/gracefulStop: '5s'/);
  });
});
