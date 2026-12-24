import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { read } from '../checks/lib/repo.ts';
import {
  authSettingsProblems,
  DEFAULT_LAN_IP,
  keycloakSettingsProblems,
  parseLanIp,
  phoneValues,
  stackEnv,
  wrappedEnv,
} from './lan-env.ts';

// The local sign-in host (design 01 §5.2.3): GoTrue, Keycloak and the phone's browser must see one issuer.
// The Supabase CLI reads env(...) in config.toml and leaves an unset name as literal text, so the default
// issuer is given by tools/dev/lan-env.ts, which `pnpm dev:up` runs, and by the CI step that starts the stack.
describe('the LAN address (parseLanIp)', () => {
  it('defaults to the loopback host, which keeps the emulator and `adb reverse` set-up unchanged', () => {
    expect(DEFAULT_LAN_IP).toBe('127.0.0.1');
    expect(parseLanIp(undefined)).toBe('127.0.0.1');
    expect(parseLanIp('')).toBe('127.0.0.1');
  });

  it.each([
    '192.168.1.20',
    '192.168.43.1',
    '10.0.0.7',
    '10.255.255.254',
    '172.16.0.1',
    '172.31.9.9',
  ])('accepts the private address %s', (ip) => {
    expect(parseLanIp(ip)).toBe(ip);
  });

  // GoTrue trusts whatever issuer it is given, so only the owner's own private network may be named.
  it.each([
    '8.8.8.8',
    '172.15.0.1',
    '172.32.0.1',
    '192.169.1.1',
    '169.254.1.1',
    '127.0.0.2',
    '0.0.0.0',
    '255.255.255.255',
    '192.168.1',
    '192.168.1.256',
    '192.168.01.20',
    '192.168.1.20.evil.test',
    'idp.evil.test',
    '192.168.1.20:8080',
    '192.168.1.20/realms',
    ' 192.168.1.20',
    '192.168.1.20\n',
    '192-168-1-20',
    '::1',
    'fe80::1',
  ])('refuses %j', (value) => {
    expect(() => parseLanIp(value)).toThrow(/COUSJ_LAN_IP/);
  });
});

describe('the stack environment (stackEnv)', () => {
  it('is, for the default address, exactly what config.toml and the compose file hard-coded before', () => {
    expect(stackEnv(DEFAULT_LAN_IP)).toEqual({
      COUSJ_LAN_IP: '127.0.0.1',
      KEYCLOAK_ISSUER_URL: 'http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev',
      GOTRUE_CALLBACK_URL: 'http://api.127.0.0.1.sslip.io:54321/auth/v1/callback',
      KC_HOSTNAME: 'http://idp.127.0.0.1.sslip.io:8080',
      COUSJ_PUBLIC_API_URL: 'http://api.127.0.0.1.sslip.io:54321',
      COUSJ_STACK_APP_ENV: 'local',
    });
  });

  it('puts the LAN address in the issuer, the callback and Keycloak host, and nowhere else', () => {
    expect(stackEnv('192.168.1.20')).toEqual({
      COUSJ_LAN_IP: '192.168.1.20',
      KEYCLOAK_ISSUER_URL: 'http://idp.192.168.1.20.sslip.io:8080/realms/usj-dev',
      GOTRUE_CALLBACK_URL: 'http://api.192.168.1.20.sslip.io:54321/auth/v1/callback',
      KC_HOSTNAME: 'http://idp.192.168.1.20.sslip.io:8080',
      COUSJ_PUBLIC_API_URL: 'http://api.192.168.1.20.sslip.io:54321',
      COUSJ_STACK_APP_ENV: 'local',
    });
  });

  it('refuses an address that parseLanIp refuses', () => {
    expect(() => stackEnv('evil.test')).toThrow(/COUSJ_LAN_IP/);
  });

  it('gives the phone build its two public values for the same host', () => {
    expect(phoneValues('192.168.1.20')).toEqual({
      EXPO_PUBLIC_SUPABASE_URL: 'http://api.192.168.1.20.sslip.io:54321',
      EXPO_PUBLIC_IDP_END_SESSION_URL:
        'http://idp.192.168.1.20.sslip.io:8080/realms/usj-dev/protocol/openid-connect/logout',
    });
  });

  it("sets the stack variables over the caller's, from COUSJ_LAN_IP alone", () => {
    const env = wrappedEnv({
      PATH: '/bin',
      COUSJ_LAN_IP: '10.1.2.3',
      KEYCLOAK_ISSUER_URL: 'http://idp.evil.test/realms/usj-dev',
      KC_HOSTNAME: 'http://idp.evil.test',
      COUSJ_PUBLIC_API_URL: 'https://evil.test',
      COUSJ_STACK_APP_ENV: 'production',
    });
    expect(env['PATH']).toBe('/bin');
    expect(env['KEYCLOAK_ISSUER_URL']).toBe('http://idp.10.1.2.3.sslip.io:8080/realms/usj-dev');
    expect(env['KC_HOSTNAME']).toBe('http://idp.10.1.2.3.sslip.io:8080');
    expect(env['GOTRUE_CALLBACK_URL']).toBe('http://api.10.1.2.3.sslip.io:54321/auth/v1/callback');
    expect(env['COUSJ_PUBLIC_API_URL']).toBe('http://api.10.1.2.3.sslip.io:54321');
    expect(env['COUSJ_STACK_APP_ENV']).toBe('local');
  });

  it('refuses to run with a bad COUSJ_LAN_IP', () => {
    expect(() => wrappedEnv({ COUSJ_LAN_IP: '8.8.8.8' })).toThrow(/COUSJ_LAN_IP/);
  });
});

describe('the running Keycloak (keycloakSettingsProblems)', () => {
  const env = stackEnv('192.168.1.20');

  it('finds nothing when KC_HOSTNAME is the expected host', () => {
    expect(
      keycloakSettingsProblems(env, ['KC_HOSTNAME=http://idp.192.168.1.20.sslip.io:8080']),
    ).toEqual([]);
  });

  it('names a Keycloak recreated for another host, or without one', () => {
    for (const lines of [['KC_HOSTNAME=http://idp.127.0.0.1.sslip.io:8080'], ['PATH=/bin']]) {
      const problems = keycloakSettingsProblems(env, lines);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('pnpm dev:down');
    }
  });
});

describe('the running GoTrue (authSettingsProblems)', () => {
  const env = stackEnv('192.168.1.20');
  const ok = [
    'PATH=/usr/bin',
    `GOTRUE_EXTERNAL_KEYCLOAK_URL=${env.KEYCLOAK_ISSUER_URL}`,
    `GOTRUE_EXTERNAL_KEYCLOAK_REDIRECT_URI=${env.GOTRUE_CALLBACK_URL}`,
  ];

  it('finds nothing when the container holds the expected issuer and callback', () => {
    expect(authSettingsProblems(env, ok)).toEqual([]);
  });

  it('names an unresolved env(...) as the cause (the stack was started without the variables)', () => {
    const problems = authSettingsProblems(env, [
      'GOTRUE_EXTERNAL_KEYCLOAK_URL=env(KEYCLOAK_ISSUER_URL)',
      'GOTRUE_EXTERNAL_KEYCLOAK_REDIRECT_URI=env(GOTRUE_CALLBACK_URL)',
    ]);
    expect(problems).toHaveLength(2);
    expect(problems.join('\n')).toContain('pnpm dev:up');
  });

  it('names a stale issuer (the stack was started for another address)', () => {
    const problems = authSettingsProblems(env, [
      'GOTRUE_EXTERNAL_KEYCLOAK_URL=http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev',
      `GOTRUE_EXTERNAL_KEYCLOAK_REDIRECT_URI=${env.GOTRUE_CALLBACK_URL}`,
    ]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('pnpm dev:down');
  });

  it('fails closed when a setting is missing', () => {
    expect(authSettingsProblems(env, ['PATH=/usr/bin'])).toHaveLength(2);
  });

  it('does not take a longer name for the setting', () => {
    const problems = authSettingsProblems(env, [
      `GOTRUE_EXTERNAL_KEYCLOAK_URL_EXTRA=${env.KEYCLOAK_ISSUER_URL}`,
      `GOTRUE_EXTERNAL_KEYCLOAK_REDIRECT_URI=${env.GOTRUE_CALLBACK_URL}`,
    ]);
    expect(problems).toHaveLength(1);
  });
});

// The three places that start the stack must agree with the defaults above.
describe('where the issuer host is set', () => {
  const defaults = stackEnv(DEFAULT_LAN_IP);

  it('config.toml reads the issuer and the callback from the environment, with no host of its own', () => {
    const toml = read('supabase/config.toml');
    const section = /\[auth\.external\.keycloak\]([\s\S]*?)(?:\n\[|$)/.exec(toml)?.[1] ?? '';
    expect(section).toMatch(/^url = "env\(KEYCLOAK_ISSUER_URL\)"$/m);
    expect(section).toMatch(/^redirect_uri = "env\(GOTRUE_CALLBACK_URL\)"$/m);
    expect(section).not.toContain('sslip.io');
  });

  it('`pnpm dev:up` runs the supabase start and the compose start through lan-env', () => {
    const scripts = (JSON.parse(read('package.json')) as { scripts: Record<string, string> })
      .scripts;
    const steps = (scripts['dev:up'] ?? '').split(' && ');
    const start = steps.find((step) => step.includes('supabase start'));
    const compose = steps.find((step) => step.includes('docker-compose.dev.yml up'));
    expect(start).toMatch(/^node tools\/dev\/lan-env\.ts supabase start /);
    expect(compose).toMatch(/^node tools\/dev\/lan-env\.ts docker compose /);
    // The check runs right after the start (a stack that was already up for another address is refused
    // before Keycloak is touched) and again after Keycloak, before the steps that need a working sign-in.
    const checks = steps.flatMap((step, index) =>
      step === 'node tools/dev/lan-env.ts --check' ? [index] : [],
    );
    expect(checks).toHaveLength(2);
    expect(checks[0]).toBe(steps.findIndex((step) => step === start) + 1);
    expect(checks[1]).toBe(steps.findIndex((step) => step === compose) + 1);
    expect(checks[1]).toBeLessThan(steps.findIndex((step) => step.includes('auth-gucs')));
  });

  it('`pnpm dev:down` takes the compose file down with the same variables', () => {
    const scripts = (JSON.parse(read('package.json')) as { scripts: Record<string, string> })
      .scripts;
    expect(scripts['dev:down']).toMatch(/^node tools\/dev\/lan-env\.ts docker compose /);
  });

  it('the CI step that starts the stack gives it the default issuer and callback', () => {
    const workflow = parse(read('.github/workflows/pr-checks.yml')) as {
      jobs: Record<string, { steps: { run?: string; env?: Record<string, string> }[] }>;
    };
    const starts = Object.values(workflow.jobs)
      .flatMap((job) => job.steps)
      .filter((step) => (step.run ?? '').includes('supabase start'));
    expect(starts.length).toBeGreaterThan(0);
    for (const step of starts) {
      expect(step.env?.['KEYCLOAK_ISSUER_URL']).toBe(defaults.KEYCLOAK_ISSUER_URL);
      expect(step.env?.['GOTRUE_CALLBACK_URL']).toBe(defaults.GOTRUE_CALLBACK_URL);
    }
  });

  it('the compose file takes the same variables, defaults as before, and an alias for the LAN name', () => {
    const compose = read('infra/compose/docker-compose.dev.yml');
    expect(compose).toContain(`KC_HOSTNAME: \${KC_HOSTNAME:-${defaults.KC_HOSTNAME}}`);
    expect(compose).toContain(
      `GOTRUE_CALLBACK_URL: \${GOTRUE_CALLBACK_URL:-${defaults.GOTRUE_CALLBACK_URL}}`,
    );
    // Containers reach the LAN name without leaving the Docker network (design 01 §5.2.3).
    expect(compose).toContain("aliases: ['idp.${COUSJ_LAN_IP:-127.0.0.1}.sslip.io']");
    expect(compose).not.toMatch(/KC_HOSTNAME and GOTRUE_CALLBACK_URL to the PC's LAN name/);
  });

  // The data export answered 500 'config' on the Android runner (core run of 24 Dec 2026): the functions of the local stack had no
  // public address of the API and no APP_ENV, and export-my-data refuses to run without them (its links are http only while
  // APP_ENV is local). The stack gives them through [edge_runtime.secrets]; staging gets SUPABASE_PUBLIC_URL from its own compose.
  it('config.toml hands the public API address and the local environment name to the functions', () => {
    const config = read('supabase/config.toml');
    expect(config).toContain('COUSJ_PUBLIC_API_URL = "env(COUSJ_PUBLIC_API_URL)"');
    expect(config).toContain('APP_ENV = "env(COUSJ_STACK_APP_ENV)"');
  });

  it('the staging functions get the public address from the host settings, which preflight requires to be https', () => {
    expect(read('infra/supabase-docker/docker-compose.yml')).toContain(
      'SUPABASE_PUBLIC_URL: ${SUPABASE_PUBLIC_URL}',
    );
    expect(read('infra/scripts/preflight.sh')).toContain(
      '"$(env_get SUPABASE_PUBLIC_URL)" == "https://api.$domain"',
    );
  });
});
