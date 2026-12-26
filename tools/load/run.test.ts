// B101's runner (design 09 §4.13): what `node tools/load/run.ts` hands to Docker. The k6 image is pinned by digest,
// the script is mounted read-only, the target is checked first, the public key travels by name only (its value is
// never on a command line), and the profile and its size are fixed names, never free text.
import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { repoRoot } from '../checks/lib/repo.ts';
import {
  CONTAINER_NAME,
  K6_IMAGE,
  PULL_TIMEOUT_MS,
  RUN_TIMEOUT_MS,
  beirutTomorrow,
  caFileFrom,
  dockerArgs,
  execute,
  isTimeout,
  parseArgs,
  plan,
  pullArgs,
  quietWindow,
  stopArgs,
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
      minutes: null,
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

  it('is exactly this list, so no mount, privilege, env file or extra variable can slip in unseen', () => {
    expect(args).toEqual([
      'run',
      '--rm',
      '--name',
      CONTAINER_NAME,
      '--network',
      'host',
      '-v',
      '/repo/load/k6:/scripts:ro',
      '-e',
      'COUSJ_LOAD_APIKEY',
      '-e',
      'BASE_URL=http://127.0.0.1:54321',
      '-e',
      'PROFILE=smoke',
      K6_IMAGE,
      'run',
      '--no-usage-report',
      '/scripts/morning-peak.js',
    ]);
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
        minutes: null,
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
      minutes: null,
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
        minutes: null,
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

describe('the certificate authority file of a network with its own', () => {
  const planned = {
    origin: 'http://127.0.0.1:54321',
    profile: 'smoke' as const,
    scenario: 'signed-in' as const,
    tokens: '/tmp/t.json',
    searchDate: '2026-12-26',
    connections: null,
    live: null,
    rate: null,
    minutes: null,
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

describe('the Docker daemon the run talks to', () => {
  const options = parseArgs(['--target', 'http://127.0.0.1:54321', '--profile', 'smoke']);
  const base = { COUSJ_LOAD_APIKEY: 'public-key-value' };

  it('is the local one: a remote DOCKER_HOST would make 127.0.0.1 another machine', () => {
    expect(() => plan(options, { ...base, DOCKER_HOST: 'ssh://ops@remote.example' })).toThrow(
      /docker/i,
    );
    expect(() => plan(options, { ...base, DOCKER_HOST: 'tcp://10.0.0.5:2375' })).toThrow(/docker/i);
  });

  it('is the local one: a named Docker context other than the default is refused too', () => {
    expect(() => plan(options, { ...base, DOCKER_CONTEXT: 'remote-box' })).toThrow(/docker/i);
  });

  it('accepts a local socket and the default context', () => {
    expect(() =>
      plan(options, { ...base, DOCKER_HOST: 'unix:///var/run/docker.sock' }),
    ).not.toThrow();
    expect(() => plan(options, { ...base, DOCKER_CONTEXT: 'default' })).not.toThrow();
  });
});

describe('limits and the stop command', () => {
  it('pulls the pinned image and stops the named container', () => {
    expect(pullArgs()).toEqual(['pull', K6_IMAGE]);
    expect(stopArgs()).toEqual(['stop', CONTAINER_NAME]);
  });

  it('gives the pull and the run a time limit longer than the longest profile', () => {
    expect(PULL_TIMEOUT_MS).toBeGreaterThan(0);
    expect(RUN_TIMEOUT_MS).toBeGreaterThan(10 * 60 * 1000);
  });

  it('the runbook gate loop itself names all five workflow statuses', () => {
    const runbook = readFileSync(`${repoRoot}docs/runbooks/load-test.md`, 'utf8');
    expect(runbook).toContain('for s in in_progress queued pending waiting requested; do');
  });

  it('the runbook never puts the key on a command line', () => {
    const runbook = readFileSync(`${repoRoot}docs/runbooks/load-test.md`, 'utf8');
    expect(runbook).not.toMatch(/COUSJ_LOAD_APIKEY=/);
  });
});

describe('execute: the order of the Docker calls, their limits and the stop', () => {
  const argv = ['--target', 'http://127.0.0.1:54321'];
  const env = { COUSJ_LOAD_APIKEY: 'public-key-value' };
  type Call = { args: string[]; timeout?: number; killSignal?: string };

  function harness(
    failOn?: { verb: string; error: unknown },
    clocks: Date[] = [new Date('2026-12-25T12:00:00Z')],
  ) {
    const calls: Call[] = [];
    let tick = 0;
    const deps = {
      root: '/repo',
      user: null,
      isFile: () => true,
      remove: () => undefined,
      isLink: () => false,
      warn: () => undefined,
      now: () => clocks[Math.min(tick++, clocks.length - 1)] as Date,
      exec: (_file: string, args: string[], options: { timeout?: number; killSignal?: string }) => {
        const verb = args[2] as string;
        calls.push({ args, ...options });
        if (failOn !== undefined && verb === failOn.verb) throw failOn.error;
      },
    };
    return { calls, deps };
  }

  it('pulls, then runs, each call pinned to the default Docker context and under a time limit', () => {
    const { calls, deps } = harness();
    execute(argv, env, deps);
    expect(calls.map((c) => c.args.slice(0, 3))).toEqual([
      ['--context', 'default', 'pull'],
      ['--context', 'default', 'run'],
    ]);
    expect(calls[0]?.timeout).toBe(PULL_TIMEOUT_MS);
    expect(calls[1]?.timeout).toBe(RUN_TIMEOUT_MS);
    expect(calls.every((c) => c.killSignal === 'SIGKILL')).toBe(true);
  });

  it('checks the quiet hours again after the pull: a slow pull cannot push a staging run into the backup', () => {
    const stagingArgv = [
      '--target',
      'https://api.cousj-staging.duckdns.org',
      '--staging',
      '--profile',
      'staging',
    ];
    const { calls, deps } = harness(undefined, [
      new Date('2026-12-25T23:58:00Z'),
      new Date('2026-12-26T00:03:00Z'),
    ]);
    expect(() => {
      execute(stagingArgv, env, deps);
    }).toThrow(/backup window/);
    expect(calls.map((c) => c.args[2])).toEqual(['pull']);
  });

  it('stops the container only when the run timed out', () => {
    const timeout = Object.assign(new Error('spawnSync docker ETIMEDOUT'), { code: 'ETIMEDOUT' });
    const timed = harness({ verb: 'run', error: timeout });
    expect(() => {
      execute(argv, env, timed.deps);
    }).toThrow(/ETIMEDOUT/);
    expect(timed.calls.map((c) => c.args.slice(2))).toEqual([
      ['pull', K6_IMAGE],
      expect.arrayContaining(['run']),
      ['stop', CONTAINER_NAME],
    ]);
  });

  it('never stops a run that is already going when its own start fails (a name conflict, exit 125)', () => {
    const conflict = Object.assign(new Error('Command failed: docker run'), { status: 125 });
    const failed = harness({ verb: 'run', error: conflict });
    expect(() => {
      execute(argv, env, failed.deps);
    }).toThrow(/Command failed/);
    expect(failed.calls.map((c) => c.args[2])).toEqual(['pull', 'run']);
  });

  it('tells a timeout from other failures', () => {
    expect(isTimeout(Object.assign(new Error('x'), { code: 'ETIMEDOUT' }))).toBe(true);
    expect(isTimeout(Object.assign(new Error('x'), { status: 125 }))).toBe(false);
    expect(isTimeout('ETIMEDOUT')).toBe(false);
  });
});

describe('the k6 script keeps the stop rule of the staging run', () => {
  it('aborts the run itself above 1 % failures: abortOnFail on, and the failed-requests threshold uses it', () => {
    const script = readFileSync(`${repoRoot}load/k6/morning-peak.js`, 'utf8');
    expect(script).toMatch(/ABORT = \{ abortOnFail: true/);
    expect(script).toMatch(/http_req_failed:\s*FAILED/);
  });
});

describe('review of the signed-in options: files, characters, wiring', () => {
  const env = { COUSJ_LOAD_APIKEY: 'public-key', COUSJ_LOAD_CA_FILE: '/etc/ca/proxy.pem' };
  const signedIn = [
    '--target',
    'http://127.0.0.1:54321',
    '--scenario',
    'signed-in',
    '--tokens',
    '/tmp/cousj-tokens.json',
  ];
  const at = new Date('2026-12-25T12:00:00Z');

  it('refuses a token file whose path holds a colon, a comma-free mount trick or a control character', () => {
    for (const bad of ['/tmp/a:rw', '/tmp/x:/etc:rw', '/tmp/a\nb', '/tmp/a\u0000b']) {
      expect(() =>
        plan(parseArgs([...signedIn.slice(0, -1), bad]), { COUSJ_LOAD_APIKEY: 'k' }, at),
      ).toThrow(/token file/);
    }
  });

  it('refuses --tokens with the public scenario', () => {
    expect(() =>
      plan(
        parseArgs(['--target', 'http://127.0.0.1:54321', '--tokens', '/tmp/t.json']),
        { COUSJ_LOAD_APIKEY: 'k' },
        at,
      ),
    ).toThrow(/--tokens belongs to the signed-in scenario/);
  });

  it('execute refuses a token file that is not a regular file, before any Docker call', () => {
    const calls: string[] = [];
    const deps = {
      root: '/repo',
      user: '1000:1000',
      isFile: () => false,
      remove: () => undefined,
      isLink: () => false,
      warn: () => undefined,
      now: () => at,
      exec: (_file: string, args: string[]) => {
        calls.push(args.join(' '));
      },
    };
    expect(() => {
      execute(signedIn, env, deps);
    }).toThrow(/not a file/);
    expect(calls).toEqual([]);
  });

  it('execute hands the caller and the CA file to Docker for a signed-in run, whole list', () => {
    const calls: string[][] = [];
    const deps = {
      root: '/repo',
      user: '1000:1000',
      isFile: (path: string) => path === '/tmp/cousj-tokens.json' || path === '/etc/ca/proxy.pem',
      remove: () => undefined,
      isLink: () => false,
      warn: () => undefined,
      now: () => at,
      exec: (_file: string, args: string[]) => {
        calls.push(args);
      },
    };
    execute(signedIn, env, deps);
    expect(calls[1]).toEqual([
      '--context',
      'default',
      'run',
      '--rm',
      '--user',
      '1000:1000',
      '--name',
      CONTAINER_NAME,
      '--network',
      'host',
      '-v',
      '/repo/load/k6:/scripts:ro',
      '-v',
      '/tmp/cousj-tokens.json:/tokens/tokens.json:ro',
      '-v',
      '/etc/ca/proxy.pem:/ca/ca.pem:ro',
      '-e',
      'SSL_CERT_FILE=/ca/ca.pem',
      '-e',
      'COUSJ_LOAD_APIKEY',
      '-e',
      'BASE_URL=http://127.0.0.1:54321',
      '-e',
      'PROFILE=smoke',
      '-e',
      'SEARCH_DATE=2026-12-26',
      K6_IMAGE,
      'run',
      '--no-usage-report',
      '/scripts/signed-in.js',
    ]);
  });
});

describe('the signed-in scenario stays on the local stack in this part', () => {
  const at = new Date('2026-12-25T12:00:00Z');
  const env = { COUSJ_LOAD_APIKEY: 'k' };

  it('refuses the Realtime and live scenarios on staging, with the staging profile or without', () => {
    for (const extra of [['--profile', 'staging'], []]) {
      for (const scenario of [
        ['--scenario', 'realtime'],
        ['--scenario', 'live', '--live', '/tmp/l.json'],
      ]) {
        expect(() =>
          plan(
            parseArgs([
              '--target',
              'https://api.cousj-staging.duckdns.org',
              '--staging',
              ...extra,
              ...scenario,
              '--tokens',
              '/tmp/t.json',
            ]),
            env,
            at,
          ),
        ).toThrow(/local stack|staging profile/);
      }
    }
  });

  it('refuses the signed-in reads on staging without the staging profile', () => {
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
        at,
      ),
    ).toThrow(/staging profile/);
  });

  it('refuses a relative path that resolves to a colon (a working directory named `w:rw`)', () => {
    const before = process.cwd();
    const base = mkdtempSync(join(tmpdir(), 'cousj-run-'));
    const odd = join(base, 'w:rw');
    mkdirSync(odd);
    try {
      process.chdir(odd);
      expect(() =>
        plan(
          parseArgs([
            '--target',
            'http://127.0.0.1:54321',
            '--scenario',
            'signed-in',
            '--tokens',
            't.json',
          ]),
          env,
          at,
        ),
      ).toThrow(/token file/);
    } finally {
      process.chdir(before);
      rmSync(base, { recursive: true, force: true });
    }
  });
});

describe('the CA file is checked like the token file, before Docker starts', () => {
  const at = new Date('2026-12-25T12:00:00Z');
  const base = ['--target', 'http://127.0.0.1:54321'];
  const make = (isFile: (path: string) => boolean, calls: string[]) => ({
    root: '/repo',
    user: null,
    isFile,
    remove: () => undefined,
    isLink: () => false,
    warn: () => undefined,
    now: () => at,
    exec: (_file: string, args: string[]) => {
      calls.push(args.join(' '));
    },
  });

  it('refuses a relative CA path before the image is pulled', () => {
    const calls: string[] = [];
    expect(() => {
      execute(
        base,
        { COUSJ_LOAD_APIKEY: 'k', COUSJ_LOAD_CA_FILE: 'rel.pem' },
        make(() => true, calls),
      );
    }).toThrow(/COUSJ_LOAD_CA_FILE/);
    expect(calls).toEqual([]);
  });

  it('refuses a CA path that is not a regular file, before any Docker call', () => {
    const calls: string[] = [];
    expect(() => {
      execute(
        base,
        { COUSJ_LOAD_APIKEY: 'k', COUSJ_LOAD_CA_FILE: '/tmp/nope.pem' },
        make(() => false, calls),
      );
    }).toThrow(/CA file is not a file/);
    expect(calls).toEqual([]);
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
          '--profile',
          'staging',
          '--scenario',
          'realtime',
          '--tokens',
          '/tmp/t.json',
        ]),
        env,
        new Date('2026-12-25T12:00:00Z'),
      ),
    ).toThrow(/local stack/);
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

  it('is local only, and keeps both files out of the repository, colon and control characters out too', () => {
    expect(() =>
      plan(
        parseArgs([
          '--target',
          'https://api.cousj-staging.duckdns.org',
          '--staging',
          '--profile',
          'staging',
          '--scenario',
          'live',
          '--tokens',
          '/tmp/t.json',
          '--live',
          '/tmp/l.json',
        ]),
        env,
        new Date('2026-12-25T12:00:00Z'),
      ),
    ).toThrow(/local stack/);
    expect(() => plan(parseArgs([...base.slice(0, 7), `${repoRoot}l.json`]), env)).toThrow(
      /outside the repository/,
    );
    for (const bad of ['/tmp/l:rw', '/tmp/l\nx']) {
      expect(() => plan(parseArgs([...base.slice(0, 7), bad]), env)).toThrow(/sessions file/);
    }
  });

  it('mounts both files read-only and hands the rate to k6 as a plain value', () => {
    const args = dockerArgs(plan(parseArgs([...base, '--rate', '80']), env), '/repo', '1:1');
    expect(args).toContain('/tmp/t.json:/tokens/tokens.json:ro');
    expect(args).toContain('/tmp/l.json:/tokens/live.json:ro');
    expect(args).toContain('POS_RATE=80');
    expect(args.slice(-3)).toEqual(['run', '--no-usage-report', '/scripts/live.js']);
  });

  it('checks that the sessions file is a file before Docker is called', () => {
    const calls: string[][] = [];
    const deps = {
      root: '/repo',
      user: '1:1',
      isFile: (path: string) => path !== '/tmp/l.json',
      remove: () => undefined,
      isLink: () => false,
      warn: () => undefined,
      now: () => new Date('2026-12-25T12:00:00Z'),
      exec: (_file: string, args: string[]) => {
        calls.push(args);
      },
    };
    expect(() => {
      execute(base, env, deps);
    }).toThrow(/sessions file is not a file/);
    expect(calls).toEqual([]);
  });
});

describe('numbers are read as typed, not as converted (review L7)', () => {
  const env = { COUSJ_LOAD_APIKEY: 'public-key' };
  const realtime = [
    '--target',
    'http://127.0.0.1:54321',
    '--scenario',
    'realtime',
    '--tokens',
    '/tmp/t.json',
  ];
  const live = [...realtime.slice(0, 3), 'live', ...realtime.slice(4), '--live', '/tmp/l.json'];

  it('accepts both ends of the allowed ranges', () => {
    for (const [argv, flag, low, high, key] of [
      [realtime, '--connections', '1', '2000', 'connections'],
      [live, '--rate', '1', '1000', 'rate'],
    ] as const) {
      expect(plan(parseArgs([...argv, flag, low]), env)).toMatchObject({ [key]: Number(low) });
      expect(plan(parseArgs([...argv, flag, high]), env)).toMatchObject({ [key]: Number(high) });
    }
  });

  it.each(['--connections', '--live', '--rate'])(
    'refuses %s as the last word, with no value',
    (flag) => {
      expect(() => parseArgs(['--target', 'http://127.0.0.1:54321', flag])).toThrow(
        new RegExp(`${flag} needs a value`),
      );
    },
  );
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
});

describe('the signed-in reads on staging (Christo, 23 Dec 2026 and 25 Dec 2026)', () => {
  const env = { COUSJ_LOAD_APIKEY: 'k' };
  const noon = new Date('2026-12-25T12:00:00Z');
  const staging = [
    '--target',
    'https://api.cousj-staging.duckdns.org',
    '--staging',
    '--profile',
    'staging',
    '--scenario',
    'signed-in',
  ];

  it('plans them for the staging profile only, with a token file outside the repository', () => {
    expect(() => plan(parseArgs(staging), env, noon)).toThrow(/--tokens/);
    expect(() => plan(parseArgs([...staging, '--tokens', `${repoRoot}t.json`]), env, noon)).toThrow(
      /outside the repository/,
    );
    const planned = plan(parseArgs([...staging, '--tokens', '/tmp/t.json']), env, noon);
    expect(planned).toMatchObject({
      scenario: 'signed-in',
      profile: 'staging',
      tokens: '/tmp/t.json',
      searchDate: '2026-12-26',
    });
    const args = dockerArgs(planned, '/repo', '1000:1000');
    expect(args).toContain('PROFILE=staging');
    expect(args).toContain('BASE_URL=https://api.cousj-staging.duckdns.org');
    expect(args.at(-1)).toBe('/scripts/signed-in.js');
  });

  it('is refused in the backup window and near the nightly, like every staging run', () => {
    expect(() =>
      plan(
        parseArgs([...staging, '--tokens', '/tmp/t.json']),
        env,
        new Date('2026-12-25T00:30:00Z'),
      ),
    ).toThrow(/no run against staging now/);
  });

  it('takes only the api. origin of our staging host, not the bare host or the identity provider', () => {
    for (const origin of [
      'https://cousj-staging.duckdns.org',
      'https://idp.cousj-staging.duckdns.org',
      'https://api.cousj-staging.duckdns.org.evil.test',
    ]) {
      expect(() =>
        plan(
          parseArgs([
            '--target',
            origin,
            '--staging',
            '--profile',
            'staging',
            '--scenario',
            'signed-in',
            '--tokens',
            '/tmp/t.json',
          ]),
          env,
          noon,
        ),
      ).toThrow(/not allowed|its address/);
    }
  });

  describe('--minutes (the staging profile with the signed-in scenario, 1 to 5)', () => {
    it('shortens the run and reaches the script as STAGING_MINUTES, and is absent otherwise', () => {
      const planned = plan(
        parseArgs([...staging, '--tokens', '/tmp/t.json', '--minutes', '2']),
        env,
        noon,
      );
      expect(planned.minutes).toBe(2);
      expect(dockerArgs(planned, '/repo', '1:1')).toContain('STAGING_MINUTES=2');
      const plain = plan(parseArgs([...staging, '--tokens', '/tmp/t.json']), env, noon);
      expect(dockerArgs(plain, '/repo', '1:1').join(' ')).not.toContain('STAGING_MINUTES');
    });

    it.each(['0', '6', '2.5', 'abc', '05', ' 2'])('refuses a length of %j', (bad) => {
      expect(() =>
        plan(parseArgs([...staging, '--tokens', '/tmp/t.json', '--minutes', bad]), env, noon),
      ).toThrow(/1 to 5/);
    });

    it('takes 1 and 5, and is refused with any other profile or scenario, or with no value', () => {
      for (const ok of ['1', '5']) {
        expect(
          plan(parseArgs([...staging, '--tokens', '/tmp/t.json', '--minutes', ok]), env, noon)
            .minutes,
        ).toBe(Number(ok));
      }
      expect(() =>
        plan(parseArgs(['--target', 'http://127.0.0.1:54321', '--minutes', '2']), env, noon),
      ).toThrow(/staging profile/);
      expect(() =>
        plan(
          parseArgs([
            '--target',
            'https://api.cousj-staging.duckdns.org',
            '--staging',
            '--profile',
            'staging',
            '--minutes',
            '2',
          ]),
          env,
          noon,
        ),
      ).toThrow(/signed-in scenario/);
      expect(() => parseArgs([...staging, '--minutes'])).toThrow(/needs a value/);
    });
  });

  describe('the token file is deleted when the run is over', () => {
    const harness = (failOn?: string, removeFails = false, link = false) => {
      const events: string[] = [];
      const warnings: string[] = [];
      const deps = {
        root: '/repo',
        user: null,
        isFile: () => true,
        now: () => noon,
        exec: (_file: string, args: string[]) => {
          events.push(args[2] as string);
          if (args[2] === failOn) throw new Error(`${String(failOn)} failed`);
        },
        isLink: () => link,
        remove: (path: string) => {
          events.push(`remove ${path}`);
          if (removeFails) throw new Error('busy');
        },
        warn: (text: string) => warnings.push(text),
      };
      return { deps, events, warnings };
    };
    const argv = [...staging, '--tokens', '/tmp/t.json'];

    it('removes it after a good run of the staging profile', () => {
      const { deps, events } = harness();
      execute(argv, env, deps);
      expect(events).toEqual(['pull', 'run', 'remove /tmp/t.json']);
    });

    it('removes it after a failed run and after a failed pull, and the failure still shows', () => {
      for (const failOn of ['run', 'pull']) {
        const { deps, events } = harness(failOn);
        expect(() => {
          execute(argv, env, deps);
        }).toThrow(/failed/);
        expect(events.at(-1)).toBe('remove /tmp/t.json');
      }
    });

    it('says so when it cannot delete the file, and the run result is not hidden', () => {
      const { deps, warnings } = harness(undefined, true);
      execute(argv, env, deps);
      expect(warnings.join('')).toMatch(/delete the token file by hand/);
      const failing = harness('run', true);
      expect(() => {
        execute(argv, env, failing.deps);
      }).toThrow(/run failed/);
      expect(failing.warnings.join('')).toMatch(/delete the token file by hand/);
    });

    it('refuses a symbolic link as the token file on staging, before anything runs (rm would delete the link only)', () => {
      const { deps, events } = harness(undefined, false, true);
      expect(() => {
        execute(argv, env, deps);
      }).toThrow(/token file must not be a symbolic link/);
      expect(events).toEqual([]);
    });

    it('leaves the file when the run is refused before it begins, and never touches it on the local stack', () => {
      const early = harness();
      expect(() => {
        execute(argv, env, { ...early.deps, now: () => new Date('2026-12-25T00:30:00Z') });
      }).toThrow(/no run against staging now/);
      expect(early.events).toEqual([]);
      const local = harness();
      execute(
        [
          '--target',
          'http://127.0.0.1:54321',
          '--scenario',
          'signed-in',
          '--tokens',
          '/tmp/t.json',
        ],
        env,
        local.deps,
      );
      expect(local.events).toEqual(['pull', 'run']);
    });
  });
});
