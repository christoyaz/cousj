// B101's runner (design 09 §4.13): what `node tools/load/run.ts` hands to Docker. The k6 image is pinned by digest,
// the script is mounted read-only, the target is checked first, the public key travels by name only (its value is
// never on a command line), and the profile and its size are fixed names, never free text.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { repoRoot } from '../checks/lib/repo.ts';
import {
  CONTAINER_NAME,
  K6_IMAGE,
  beirutTomorrow,
  caFileFrom,
  dockerArgs,
  parseArgs,
  plan,
  quietWindow,
} from './run.ts';

describe('parseArgs', () => {
  it('reads the target, the profile and the flags', () => {
    expect(parseArgs(['--target', 'http://127.0.0.1:54321'])).toEqual({
      target: 'http://127.0.0.1:54321',
      profile: 'smoke',
      staging: false,
      full: false,
      scenario: 'public',
      tokens: null,
      connections: null,
      live: null,
      rate: null,
      minutes: null,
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
      scenario: 'public',
      tokens: null,
      connections: null,
      live: null,
      rate: null,
      minutes: null,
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
  const args = dockerArgs(
    {
      origin: 'http://127.0.0.1:54321',
      profile: 'smoke',
      scenario: 'public',
      tokens: null,
      searchDate: null,
      connections: null,
      live: null,
      rate: null,
    },
    '/repo',
  );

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

describe('the signed-in scenario (B101 part 2)', () => {
  const env = { COUSJ_LOAD_APIKEY: 'public-key' };
  const local = ['--target', 'http://127.0.0.1:54321', '--scenario', 'signed-in'];

  it('reads the scenario and the token file, and knows two scenarios only', () => {
    expect(parseArgs([...local, '--tokens', '/tmp/t.json'])).toMatchObject({
      scenario: 'signed-in',
      tokens: '/tmp/t.json',
    });
    expect(() => parseArgs(['--target', 'http://127.0.0.1:54321', '--scenario', 'x'])).toThrow(
      /scenario/,
    );
  });

  it('needs a token file, outside the repository, and refuses every target but the local stack', () => {
    expect(() => plan(parseArgs(local), env)).toThrow(/--tokens/);
    expect(() => plan(parseArgs([...local, '--tokens', `${repoRoot}t.json`]), env)).toThrow(
      /outside the repository/,
    );
    expect(() =>
      plan(
        parseArgs([
          '--target',
          'https://api.cousj-staging.duckdns.org',
          '--staging',
          '--scenario',
          'signed-in',
          '--tokens',
          '/tmp/t.json',
        ]),
        env,
      ),
    ).toThrow(/only the staging profile/);
    expect(plan(parseArgs([...local, '--tokens', '/tmp/t.json']), env)).toMatchObject({
      scenario: 'signed-in',
      tokens: '/tmp/t.json',
    });
  });

  it('mounts the token file read-only and runs the signed-in script', () => {
    const args = dockerArgs(
      {
        origin: 'http://127.0.0.1:54321',
        profile: 'smoke',
        scenario: 'signed-in',
        tokens: '/tmp/t.json',
        searchDate: '2026-12-25',
        connections: null,
        live: null,
        rate: null,
      },
      '/repo',
    );
    expect(args).toContain('/tmp/t.json:/tokens/tokens.json:ro');
    expect(args).toContain('SEARCH_DATE=2026-12-25');
    expect(args.slice(-3)).toEqual(['run', '--no-usage-report', '/scripts/signed-in.js']);
    expect(args.join(' ')).not.toMatch(/public-key/);
  });

  it('runs k6 as the caller when it reads the 0600 token file', () => {
    const planned = {
      origin: 'http://127.0.0.1:54321',
      profile: 'smoke' as const,
      scenario: 'signed-in' as const,
      tokens: '/tmp/t.json',
      searchDate: '2026-12-25',
      connections: null,
      live: null,
      rate: null,
    };
    const args = dockerArgs(planned, '/repo', '1000:1000');
    expect(args.slice(args.indexOf('--user'), args.indexOf('--user') + 2)).toEqual([
      '--user',
      '1000:1000',
    ]);
    expect(dockerArgs({ ...planned, tokens: null }, '/repo', '1000:1000')).not.toContain('--user');
  });

  it('does not mount a token file for the public scenario', () => {
    const args = dockerArgs(
      {
        origin: 'http://127.0.0.1:54321',
        profile: 'smoke',
        scenario: 'public',
        tokens: null,
        searchDate: null,
        connections: null,
        live: null,
        rate: null,
      },
      '/repo',
    );
    expect(args.join(' ')).not.toContain('/tokens');
  });
});

describe('beirutTomorrow', () => {
  it('is the next Beirut calendar day, the day after at 22:00 UTC, when Beirut is already past midnight', () => {
    expect(beirutTomorrow(new Date('2026-12-23T12:00:00Z'))).toBe('2026-12-24');
    expect(beirutTomorrow(new Date('2026-12-23T22:30:00Z'))).toBe('2026-12-25');
  });
  it('plans a signed-in run with that day', () => {
    const planned = plan(
      parseArgs([
        '--target',
        'http://127.0.0.1:54321',
        '--scenario',
        'signed-in',
        '--tokens',
        '/tmp/t.json',
      ]),
      { COUSJ_LOAD_APIKEY: 'k' },
    );
    expect(planned.searchDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('the Realtime scenario (B101 part 2)', () => {
  const env = { COUSJ_LOAD_APIKEY: 'public-key' };
  const base = [
    '--target',
    'http://127.0.0.1:54321',
    '--scenario',
    'realtime',
    '--tokens',
    '/tmp/t.json',
  ];

  it('plans the default size of its profile and takes a --connections number up to the design 2,000', () => {
    expect(plan(parseArgs(base), env)).toMatchObject({ scenario: 'realtime', connections: 50 });
    expect(plan(parseArgs([...base, '--profile', 'peak', '--full']), env)).toMatchObject({
      connections: 500,
    });
    expect(plan(parseArgs([...base, '--connections', '2000']), env)).toMatchObject({
      connections: 2000,
    });
    for (const bad of ['0', '2001', 'x', '1.5']) {
      expect(() => plan(parseArgs([...base, '--connections', bad]), env)).toThrow(/connections/);
    }
  });

  it('is for the local stack only and needs the token file; --connections is for it alone', () => {
    expect(() =>
      plan(parseArgs(['--target', 'http://127.0.0.1:54321', '--scenario', 'realtime']), env),
    ).toThrow(/--tokens/);
    expect(() =>
      plan(
        parseArgs([
          '--target',
          'https://api.cousj-staging.duckdns.org',
          '--staging',
          '--scenario',
          'realtime',
          '--tokens',
          '/tmp/t.json',
        ]),
        env,
      ),
    ).toThrow(/only the staging profile/);
    expect(() =>
      plan(parseArgs(['--target', 'http://127.0.0.1:54321', '--connections', '10']), env),
    ).toThrow(/connections/);
  });

  it('hands the size to k6 as a plain value and runs the Realtime script', () => {
    const args = dockerArgs(
      plan(parseArgs([...base, '--connections', '300']), env),
      '/repo',
      '1:1',
    );
    expect(args).toContain('CONNECTIONS=300');
    expect(args).toContain('/tmp/t.json:/tokens/tokens.json:ro');
    expect(args.slice(-3)).toEqual(['run', '--no-usage-report', '/scripts/realtime.js']);
  });
});

describe('the live-location scenario (B101 part 2)', () => {
  const env = { COUSJ_LOAD_APIKEY: 'public-key' };
  const base = [
    '--target',
    'http://127.0.0.1:54321',
    '--scenario',
    'live',
    '--tokens',
    '/tmp/t.json',
    '--live',
    '/tmp/l.json',
  ];

  it('needs the sessions file, and plans the design rate of its profile (40 positions a second at the peak)', () => {
    expect(() => plan(parseArgs(base.slice(0, 6)), env)).toThrow(/--live/);
    expect(plan(parseArgs(base), env)).toMatchObject({
      scenario: 'live',
      live: '/tmp/l.json',
      rate: 10,
    });
    expect(plan(parseArgs([...base, '--profile', 'peak', '--full']), env)).toMatchObject({
      rate: 40,
    });
    expect(plan(parseArgs([...base, '--rate', '250']), env)).toMatchObject({ rate: 250 });
  });

  it('keeps the rate whole and sane, and the two new flags to this scenario', () => {
    for (const bad of ['0', '1001', 'x', '2.5']) {
      expect(() => plan(parseArgs([...base, '--rate', bad]), env)).toThrow(/rate/);
    }
    expect(() =>
      plan(parseArgs(['--target', 'http://127.0.0.1:54321', '--rate', '5']), env),
    ).toThrow(/rate/);
    expect(() =>
      plan(
        parseArgs([
          '--target',
          'http://127.0.0.1:54321',
          '--scenario',
          'signed-in',
          '--tokens',
          '/tmp/t.json',
          '--live',
          '/tmp/l.json',
        ]),
        env,
      ),
    ).toThrow(/--live/);
  });

  it('is local only, and keeps both files out of the repository', () => {
    expect(() =>
      plan(
        parseArgs([
          '--target',
          'https://api.cousj-staging.duckdns.org',
          '--staging',
          '--scenario',
          'live',
          '--tokens',
          '/tmp/t.json',
          '--live',
          '/tmp/l.json',
        ]),
        env,
      ),
    ).toThrow(/only the staging profile/);
    expect(() => plan(parseArgs([...base.slice(0, 7), `${repoRoot}l.json`]), env)).toThrow(
      /outside the repository/,
    );
  });

  it('mounts both files read-only and hands the rate to k6 as a plain value', () => {
    const args = dockerArgs(plan(parseArgs([...base, '--rate', '80']), env), '/repo', '1:1');
    expect(args).toContain('/tmp/t.json:/tokens/tokens.json:ro');
    expect(args).toContain('/tmp/l.json:/tokens/live.json:ro');
    expect(args).toContain('POS_RATE=80');
    expect(args.slice(-3)).toEqual(['run', '--no-usage-report', '/scripts/live.js']);
  });
});

describe('numbers are read as typed, not as converted (review L7)', () => {
  const env = { COUSJ_LOAD_APIKEY: 'public-key' };
  it.each(['1e3', '0x10', ' 5', '+5', '05x', '1_0'])('refuses --connections %j', (bad) => {
    expect(() =>
      plan(
        parseArgs([
          '--target',
          'http://127.0.0.1:54321',
          '--scenario',
          'realtime',
          '--tokens',
          '/tmp/t.json',
          '--connections',
          bad,
        ]),
        env,
      ),
    ).toThrow(/connections/);
  });
  it.each(['1e3', '0x10', ' 5', '+5', '05x'])('refuses --rate %j', (bad) => {
    expect(() =>
      plan(
        parseArgs([
          '--target',
          'http://127.0.0.1:54321',
          '--scenario',
          'live',
          '--tokens',
          '/tmp/t.json',
          '--live',
          '/tmp/l.json',
          '--rate',
          bad,
        ]),
        env,
      ),
    ).toThrow(/rate/);
  });
  it('keeps a file inside the repository whose name starts with two dots out as well (review L1)', () => {
    expect(() =>
      plan(
        parseArgs([
          '--target',
          'http://127.0.0.1:54321',
          '--scenario',
          'signed-in',
          '--tokens',
          `${repoRoot}..t.json`,
        ]),
        env,
      ),
    ).toThrow(/outside the repository/);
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
    const planned = plan(parseArgs([...staging, '--profile', 'staging']), env, noon);
    const args = dockerArgs(planned, '/repo');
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

describe('the staging profile with signed-in members (Christo, 23 Dec 2026)', () => {
  const env = { COUSJ_LOAD_APIKEY: 'public-key' };
  const noon = new Date('2026-12-24T12:00:00Z');
  const staging = [
    '--target',
    'https://api.cousj-staging.duckdns.org',
    '--staging',
    '--profile',
    'staging',
  ];

  it('runs the signed-in reads on staging, with the token file outside the repository', () => {
    expect(() => plan(parseArgs([...staging, '--scenario', 'signed-in']), env, noon)).toThrow(
      /--tokens/,
    );
    expect(() =>
      plan(
        parseArgs([...staging, '--scenario', 'signed-in', '--tokens', `${repoRoot}t.json`]),
        env,
        noon,
      ),
    ).toThrow(/outside the repository/);
    const planned = plan(
      parseArgs([...staging, '--scenario', 'signed-in', '--tokens', '/tmp/t.json']),
      env,
      noon,
    );
    expect(planned).toMatchObject({
      scenario: 'signed-in',
      profile: 'staging',
      tokens: '/tmp/t.json',
    });
    expect(planned.searchDate).toBe('2026-12-25');
    const args = dockerArgs(planned, '/repo', '1000:1000');
    expect(args).toContain('PROFILE=staging');
    expect(args).toContain('BASE_URL=https://api.cousj-staging.duckdns.org');
    expect(args).toContain('/repo/load/k6:/scripts:ro');
    expect(args.at(-1)).toBe('/scripts/signed-in.js');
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

  it('never runs the Realtime or live scenarios on staging, with the staging profile or without', () => {
    for (const profile of [[], ['--profile', 'staging']]) {
      expect(() =>
        plan(
          parseArgs([...staging, ...profile, '--scenario', 'realtime', '--tokens', '/tmp/t.json']),
          env,
          noon,
        ),
      ).toThrow(/run on the local stack/);
      expect(() =>
        plan(
          parseArgs([
            ...staging,
            ...profile,
            '--scenario',
            'live',
            '--tokens',
            '/tmp/t.json',
            '--live',
            '/tmp/l.json',
          ]),
          env,
          noon,
        ),
      ).toThrow(/run on the local stack/);
    }
  });

  it('takes --minutes only where a script reads it: the staging profile with the signed-in scenario', () => {
    expect(() =>
      plan(parseArgs([...staging, '--profile', 'staging', '--minutes', '1']), env, noon),
    ).toThrow(/--minutes belongs to the signed-in scenario/);
    expect(
      plan(
        parseArgs([
          ...staging,
          '--profile',
          'staging',
          '--scenario',
          'signed-in',
          '--tokens',
          '/tmp/t.json',
          '--minutes',
          '2',
        ]),
        env,
        noon,
      ).minutes,
    ).toBe(2);
  });
});

describe('the certificate authority file of a network with its own', () => {
  const planned = {
    origin: 'https://api.cousj-staging.duckdns.org',
    profile: 'staging' as const,
    scenario: 'signed-in' as const,
    tokens: '/tmp/t.json',
    searchDate: null,
    connections: null,
    live: null,
    rate: null,
  };

  it('is added to the container as a read-only file the TLS library trusts, verification staying on', () => {
    const args = dockerArgs(planned, '/repo', '1:1', '/root/.ccr/ca-bundle.crt');
    expect(args).toContain('/root/.ccr/ca-bundle.crt:/ca/ca.pem:ro');
    expect(args).toContain('SSL_CERT_FILE=/ca/ca.pem');
    expect(args.join(' ')).not.toMatch(/insecure|skip.?verify/i);
    expect(dockerArgs(planned, '/repo', '1:1')).not.toContain('SSL_CERT_FILE=/ca/ca.pem');
  });

  it('comes from COUSJ_LOAD_CA_FILE, an absolute plain path, or nothing', () => {
    expect(caFileFrom({})).toBeNull();
    expect(caFileFrom({ COUSJ_LOAD_CA_FILE: '' })).toBeNull();
    expect(caFileFrom({ COUSJ_LOAD_CA_FILE: '/root/.ccr/ca-bundle.crt' })).toBe(
      '/root/.ccr/ca-bundle.crt',
    );
    expect(() => caFileFrom({ COUSJ_LOAD_CA_FILE: 'ca.pem' })).toThrow(/absolute/);
    expect(() => caFileFrom({ COUSJ_LOAD_CA_FILE: '/a:/b' })).toThrow(/absolute/);
  });
});

describe('--minutes (the staging profile only, 1 to 5)', () => {
  const base = [
    '--target',
    'https://api.cousj-staging.duckdns.org',
    '--staging',
    '--profile',
    'staging',
    '--scenario',
    'signed-in',
    '--tokens',
    '/tmp/t.json',
  ];
  const at = new Date('2026-12-24T05:00:00Z');

  it('shortens the staging run and reaches the script as STAGING_MINUTES', () => {
    const planned = plan(parseArgs([...base, '--minutes', '2']), { COUSJ_LOAD_APIKEY: 'k' }, at);
    expect(planned.minutes).toBe(2);
    expect(dockerArgs(planned, '/repo', '1:1')).toContain('STAGING_MINUTES=2');
    expect(
      dockerArgs(plan(parseArgs(base), { COUSJ_LOAD_APIKEY: 'k' }, at), '/repo', '1:1').join(' '),
    ).not.toContain('STAGING_MINUTES');
  });

  it('refuses a length that is not 1 to 5 whole minutes, and any other profile', () => {
    for (const bad of ['0', '6', '2.5', 'abc'])
      expect(() =>
        plan(parseArgs([...base, '--minutes', bad]), { COUSJ_LOAD_APIKEY: 'k' }, at),
      ).toThrow(/1 to 5/);
    expect(() =>
      plan(
        parseArgs(['--target', 'http://127.0.0.1:54321', '--minutes', '2']),
        { COUSJ_LOAD_APIKEY: 'k' },
        at,
      ),
    ).toThrow(/staging profile/);
    expect(() => parseArgs([...base, '--minutes'])).toThrow(/needs a value/);
  });
});
