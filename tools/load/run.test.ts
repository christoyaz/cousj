// B101's runner (design 09 §4.13): what `node tools/load/run.ts` hands to Docker. The k6 image is pinned by digest,
// the script is mounted read-only, the target is checked first, the public key travels by name only (its value is
// never on a command line), and the profile and its size are fixed names, never free text.
import { describe, expect, it } from 'vitest';
import { K6_IMAGE, dockerArgs, parseArgs, plan } from './run.ts';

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
