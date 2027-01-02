// The host scripts of infra/scripts (design 01 §5.4; B16a), run with bash against a scratch host folder and
// stub commands, so no Docker, network or real host is touched. What they guard: preflight refuses an unsafe
// environment file and never prints a value; deploy.sh deploys only a commit of main; dns-update.sh keeps the
// DuckDNS token off the command line; smoke.sh fails on any broken check; gen-secrets.sh writes no file.
import { spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, posix, relative } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { OVERRIDE, services } from './compose-guard.ts';
import { parseEnvNames } from './env-check.ts';
import { read, repoRoot, walk } from './lib/repo.ts';

const SCRIPTS = join(repoRoot, 'infra/scripts');
// The whole-run deploy tests start about 500 processes (bash, git, stub Docker) per test. That takes 1.5 s on an idle
// machine and over 5 s, Vitest's default, on a loaded CI runner. The scripts hold no sleep or retry (the smoke test's
// wait is already 0), so the only slow part is process start: the limit grows, no assertion changes.
const RUN_MS = 30_000;
// Every test of this file starts shell scripts (bash, git, stub Docker), so the same limit is the default for all of
// them, not only for the describe blocks that name it: CI's unit job failed on 22 Dec when a test outside those blocks
// took over 5 s on a loaded runner. Only the limit grows; no assertion, wait or retry is added.
vi.setConfig({ testTimeout: RUN_MS });
const DOMAIN = 'cousj-staging.duckdns.org';
const TENANT = '00000000-0000-4000-8000-000000000001';
// Our own Entra test directory on staging (01 §8.3): a fictitious tenant id and directory name.
const TEST_DIRECTORY = '00000000-0000-4000-8000-000000000002';
// USJ's Entra tenant id is public (its OpenID metadata; 08 §5.1); production allows it alone.
const USJ_TENANT = ['2ad96934-43e5-41c2-', '9761-f335fe214cc3'].join('');
/** A good production file: staging's, with USJ's Entra as the only way in (08 §5.1, 01 §8.4). */
function productionEnv(overrides: Record<string, string> = {}): Record<string, string> {
  return stagingEnv({
    APP_ENV: 'production',
    COMPOSE_PROFILES: 'core,pooler,edge',
    CADDY_IDP_SITE: 'off',
    AUTH_PROVIDER: 'azure',
    AUTH_ALLOWED_PROVIDERS: 'azure',
    AUTH_ALLOWED_TIDS: USJ_TENANT,
    AUTH_ALLOWED_EMAIL_DOMAINS: 'usj.edu.lb,net.usj.edu.lb',
    KEYCLOAK_ENABLED: 'false',
    AZURE_ENABLED: 'true',
    AZURE_CLIENT_ID: TENANT,
    AZURE_SECRET: SECRET,
    AZURE_TENANT_URL: `https://login.microsoftonline.com/${USJ_TENANT}`,
    ADDITIONAL_REDIRECT_URLS: `cousj://auth/callback,https://console.${DOMAIN}/auth/callback`,
    ...overrides,
  });
}
// Fictitious values, 32+ characters where the script asks for it; never real secrets.
const SECRET = 'fictitious-test-value-0123456789abcdef';
// The one key the console may carry (06 R-1): a publishable key, public by design.
const PUBLISHABLE = 'sb_publishable_0000000000000000';

function bash(): string {
  const git = join(process.env['ProgramFiles'] ?? 'C:\\Program Files', 'Git', 'bin', 'bash.exe');
  return process.platform === 'win32' && existsSync(git) ? git : 'bash';
}

/**
 * A good staging environment file, as the student fills it, with fictitious values: every name of
 * infra/compose/.env.example gets a value, then the ones with a required shape get theirs.
 */
function stagingEnv(overrides: Record<string, string> = {}): Record<string, string> {
  const names = parseEnvNames(read('infra/compose/.env.example'));
  return {
    ...Object.fromEntries(names.map((name, index) => [name, `${SECRET}-${String(index)}`])),
    APP_ENV: 'staging',
    COMPOSE_PROFILES: 'core,pooler,studio,edge,idp-dev',
    PUBLIC_BASE_DOMAIN: DOMAIN,
    PUBLIC_HOST_MODE: 'subdomains',
    CADDY_IDP_SITE: 'on',
    COUSJ_DATA_DIR: '/opt/cousj/data',
    ACME_EMAIL: 'ops@example.test',
    DASHBOARD_USERNAME: 'admin',
    SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE,
    SUPABASE_PUBLIC_URL: `https://api.${DOMAIN}`,
    API_EXTERNAL_URL: `https://api.${DOMAIN}/auth/v1`,
    SITE_URL: `https://www.${DOMAIN}`,
    POSTGRES_HOST: 'db',
    POSTGRES_DB: 'postgres',
    POSTGRES_PORT: '5432',
    JWT_EXPIRY: '3600',
    ADDITIONAL_REDIRECT_URLS: `cousj-staging://auth/callback,https://console.${DOMAIN}/auth/callback`,
    PGRST_DB_SCHEMAS: 'public',
    STORAGE_TENANT_ID: 'stub',
    REGION: 'local',
    GLOBAL_S3_BUCKET: 'stub',
    POOLER_PROXY_PORT_TRANSACTION: '6543',
    POOLER_TENANT_ID: 'cousj',
    POOLER_DEFAULT_POOL_SIZE: '20',
    POOLER_MAX_CLIENT_CONN: '100',
    POOLER_DB_POOL_SIZE: '5',
    AUTH_PROVIDER: 'keycloak',
    AUTH_ALLOWED_PROVIDERS: 'keycloak',
    AUTH_ALLOWED_TIDS: TENANT,
    AUTH_ALLOWED_EMAIL_DOMAINS: 'demo.usj.test',
    GOTRUE_SESSIONS_TIMEBOX: '720h',
    KEYCLOAK_ENABLED: 'true',
    AZURE_ENABLED: 'false',
    KEYCLOAK_CLIENT_ID: 'cousj-supabase',
    KEYCLOAK_ISSUER_URL: `https://idp.${DOMAIN}/realms/usj-dev`,
    KC_DB_URL: 'jdbc:postgresql://db:5432/keycloak',
    KC_DB_USERNAME: 'keycloak',
    KC_BOOTSTRAP_ADMIN_USERNAME: 'kcadmin',
    ENABLE_EMAIL_SIGNUP: 'false',
    ENABLE_PHONE_SIGNUP: 'false',
    ENABLE_ANONYMOUS_USERS: 'false',
    ENABLE_EMAIL_AUTOCONFIRM: 'false',
    ENABLE_PHONE_AUTOCONFIRM: 'false',
    OPENAI_API_KEY: '',
    TRUSTED_PROXY_CIDRS: '',
    EDGE_TLS_MODE: '',
    EDGE_BIND_ADDRESS: '',
    EDGE_SITE_SCHEME: '',
    EDGE_RATE_AUTH_PER_MIN: '30',
    EDGE_RATE_REALTIME_PER_MIN: '60',
    EDGE_RATE_API_PER_MIN: '600',
    ...overrides,
  };
}

interface Host {
  root: string;
  bin: string;
  log: string;
  run: (
    script: string,
    args?: string[],
    env?: Record<string, string>,
    input?: string | Buffer,
  ) => { status: number | null; out: string };
}

/** A scratch host: COUSJ_ROOT with an environment file, and a stubs folder of stub commands first on PATH. */
function host(values: Record<string, string>, stubs: Record<string, string> = {}): Host {
  const root = mkdtempSync(join(tmpdir(), 'cousj-host-'));
  // The stub commands live beside, not in, the host's own bin folder that deploy.sh now swaps (B16b).
  const bin = join(root, 'stubs');
  const log = join(root, 'calls.log');
  mkdirSync(bin);
  // A host with plenty of memory, whatever the machine running the tests has (deploy.sh's console build checks it).
  writeFileSync(join(root, 'meminfo'), 'MemTotal: 16000000 kB\nMemAvailable: 12000000 kB\n');
  writeFileSync(
    join(root, '.env'),
    Object.entries(values)
      .map(([name, value]) => `${name}=${value}`)
      .join('\n'),
  );
  for (const [name, body] of Object.entries({
    docker: `echo "docker $*" >> "${log}"; exit 1`,
    ...stubs,
  })) {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  }
  return {
    root,
    bin,
    log,
    run: (script, args = [], env = {}, input) => {
      const result = spawnSync(bash(), [join(SCRIPTS, script), ...args], {
        encoding: 'utf8',
        input,
        env: {
          ...process.env,
          PATH: `${bin}${process.platform === 'win32' ? ';' : ':'}${process.env['PATH'] ?? ''}`,
          COUSJ_ROOT: root,
          COUSJ_MEMINFO: join(root, 'meminfo'),
          SMOKE_WAIT_SECONDS: '0',
          ...env,
        },
      });
      return { status: result.status, out: `${result.stdout}${result.stderr}` };
    },
  };
}

describe('lib/common.sh env_get: reads the file, never runs it', () => {
  it('takes plain, double-quoted and single-quoted values, the last one, and CRLF line ends', () => {
    const h = host({});
    writeFileSync(
      join(h.root, '.env'),
      'A=one\r\nB="two words"\nC=\'three\'\nA=last\nD=$(touch pwned)\n',
    );
    const script = join(h.root, 'read.sh');
    writeFileSync(
      script,
      `. "${join(SCRIPTS, 'lib/common.sh').split('\\').join('/')}"\nfor n in A B C D E; do printf '%s|' "$(env_get $n)"; done\n`,
    );
    const result = spawnSync(bash(), [script], {
      encoding: 'utf8',
      cwd: h.root,
      env: { ...process.env, COUSJ_ROOT: h.root },
    });
    expect(result.stdout).toBe('last|two words|three|$(touch pwned)||');
    expect(existsSync(join(h.root, 'pwned'))).toBe(false);
  });
});

/** Runs lib/common.sh's env_lint on a file with exactly this content (raw, so CR, tabs and odd lines are kept). */
function lint(
  content: string,
  env: Record<string, string> = {},
): { status: number | null; out: string } {
  const h = host({});
  writeFileSync(join(h.root, '.env'), content);
  const script = join(h.root, 'lint.sh');
  writeFileSync(script, `. "${join(SCRIPTS, 'lib/common.sh').split('\\').join('/')}"\nenv_lint\n`);
  const result = spawnSync(bash(), [script], {
    encoding: 'utf8',
    cwd: h.root,
    env: { ...process.env, COUSJ_ROOT: h.root, ...env },
  });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

// A fictitious JWKS shaped like the output of upstream's utils/add-new-auth-keys.sh (JSON.stringify, no spaces).
const JWKS =
  '{"keys":[{"kty":"EC","kid":"00000000-0000-4000-8000-000000000002","use":"sig","key_ops":["verify"],"alg":"ES256","ext":true,"crv":"P-256","x":"fictitious_x-0123456789abcdefghijklmnopqrstuvwxy","y":"fictitious_y-0123456789abcdefghijklmnopqrstuvwxy"},{"kty":"oct","k":"ZmljdGl0aW91cy1vY3Qta2V5LTAxMjM0NTY3ODk","alg":"HS256"}]}';
// Built at run time (a literal of this shape is a secret to gitleaks): header.payload.signature, all fictitious.
const HEX = '0123456789abcdef';
const b64url = (text: string): string => Buffer.from(text).toString('base64url');
const JWT = [
  b64url('{"alg":"ES256","typ":"JWT"}'),
  b64url('{"role":"anon"}'),
  'fictitious-signature_0123456789',
].join('.');

describe('lib/common.sh compose: the scheme of the edge sites comes from the mode (01 §7.4)', () => {
  // The stub Docker prints what Compose would read from the shell; the env file's own value must lose.
  const scheme = (values: Record<string, string>): string => {
    const h = host(values, { docker: 'printf "scheme=[%s]\\n" "${EDGE_SITE_SCHEME-unset}"' });
    const script = join(h.root, 'compose.sh');
    writeFileSync(
      script,
      `. "${join(SCRIPTS, 'lib/common.sh').split('\\').join('/')}"\ncompose "${h.root}/release" config\n`,
    );
    const result = spawnSync(bash(), [script], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${h.bin}:${process.env['PATH'] ?? ''}`, COUSJ_ROOT: h.root },
    });
    return result.stdout.trim();
  };

  it('is http:// for the http mode only, empty (set, so the env file cannot fill it) for the others', () => {
    expect(scheme({ EDGE_TLS_MODE: 'http' })).toBe('scheme=[http://]');
    for (const mode of ['', 'acme', 'files', 'bogus']) {
      expect(scheme({ EDGE_TLS_MODE: mode, EDGE_SITE_SCHEME: 'http://' })).toBe('scheme=[]');
    }
    expect(scheme({})).toBe('scheme=[]');
  });
});

describe('lib/common.sh env_lint: one strict subset that preflight and Compose read the same way (B16a)', () => {
  it.each([
    [
      'a blank line, a full-line comment, plain values, and both quote forms',
      'A=one\n\n# a comment\nB="two words"\nC=\'three four\'\nD=\nE=""\nF=\'\'\n',
    ],
    ['a last line with no line end', 'A=one\nB=two'],
    [
      'base64 with + / = and a JWT with dots and dashes',
      `A=ab+cd/ef==\nB=${JWT}\nC=sb_publishable_AbCdEfGhIjKlMnOpQrStUv_AbCdEfGh\n`,
    ],
    [
      'the JWKS JSON, single-quoted as the runbook tells',
      `JWT_JWKS='${JWKS}'\nJWT_KEYS='[${JWKS}]'\n`,
    ],
    ['an empty file', ''],
  ])('accepts %s', (_what, content) => {
    expect(lint(content)).toEqual({ status: 0, out: '' });
  });

  it('accepts infra/compose/.env.example as it ships, and a file of every value gen-secrets.sh prints', () => {
    expect(lint(read('infra/compose/.env.example')).status).toBe(0);
    const secrets = [
      `POSTGRES_PASSWORD=${HEX.repeat(3)}`,
      'SECRET_KEY_BASE=AbCdEfGhIjKlMnOpQrStUvWxYz0123456789AbCdEfGhIjKlMnOpQrStUvWxYz01',
      'PG_META_CRYPTO_KEY=AbCdEfGhIjKlMnOpQrStUvWxYz012345',
      `KEYCLOAK_SECRET=${HEX.repeat(4)}`,
      'LOGFLARE_PUBLIC_ACCESS_TOKEN=fictitiousBase64+/Value0123456789abcdefghij==',
    ];
    expect(lint(`${secrets.join('\n')}\n`).status).toBe(0);
  });

  // One case per pattern of #476's Round 2 proof (Compose and env_get read these differently), then the rest.
  it.each([
    ['a trailing comment', 'A=weak #c\n', 'line 1', 'A'],
    ['a trailing space', 'A=weak \n', 'line 1', 'A'],
    ['a trailing tab', 'A=weak\t\n', 'line 1', 'A'],
    ['a quote closed on a later line', 'A="weak\nB=x"\n', 'line 1', 'A'],
    ['a ${B:-x} default', 'A=${B:-x}\n', 'line 1', 'A'],
    ['a $ inside double quotes', 'A="${B:-x}"\n', 'line 1', 'A'],
    ['a $ alone', 'A=pa$$word\n', 'line 1', 'A'],
    ['a duplicate name', 'A=one\nB=two\nA=three\n', 'line 3', 'A'],
    ['an export prefix', 'export A=one\n', 'line 1', 'A'],
    ['a CR line end', 'A=one\r\n', 'line 1', 'A'],
    ['a space before the name', ' A=one\n', 'line 1', ''],
    ['spaces around the equals sign', 'A = one\n', 'line 1', ''],
    ['an indented comment', '  # note\n', 'line 1', ''],
    ['a whitespace-only line', 'A=one\n \n', 'line 2', ''],
    ['a backslash', 'A=on\\e\n', 'line 1', 'A'],
    ['a quote in an unquoted value', 'A=on"e\n', 'line 1', 'A'],
    ['an apostrophe in an unquoted value', "A=on'e\n", 'line 1', 'A'],
    ['text after a closing quote', "A='one' two\n", 'line 1', 'A'],
    ['a quote inside single quotes', "A='on'e'\n", 'line 1', 'A'],
    ['a backtick inside double quotes', 'A="on`e"\n', 'line 1', 'A'],
    ['a backslash inside double quotes', 'A="on\\e"\n', 'line 1', 'A'],
    ['a hash inside an unquoted value', 'A=one#two\n', 'line 1', 'A'],
    ['raw JSON, unquoted', 'JWT_JWKS={"keys":[]}\n', 'line 1', 'JWT_JWKS'],
    ['a lower-case name', 'a=one\n', 'line 1', ''],
    ['a colon form (NAME: value)', 'A: one\n', 'line 1', ''],
    ['a backslash inside single quotes', "A='on\\e'\n", 'line 1', 'A'],
    // Compose reads \' as an escaped quote, so this value would run on into the lines below it (hides B)
    ['a single-quoted value ending in a backslash', "A='x\\'\nB=weak\n# '\n", 'line 1', 'A'],
    ['a name with no equals sign', 'justaword\n', 'line 1', ''],
    ['a non-ASCII value', 'A=caf\u00e9\n', 'line 1', 'A'],
    ['a control character', 'A=on\u0001e\n', 'line 1', 'A'],
  ])('refuses %s, naming the line number and the variable only', (_what, content, where, name) => {
    const { status, out } = lint(content);
    expect(status).toBe(1);
    expect(out).toContain(where);
    if (name) expect(out).toContain(name);
    // never a value: every fixture's value text is absent from the message
    for (const leaked of ['weak', 'three', 'pa$$word', 'justaword', 'one#two', 'keys']) {
      expect(out).not.toContain(leaked);
    }
  });

  it('refuses non-ASCII bytes whatever the locale of the caller (C.UTF-8 is the usual one on Ubuntu)', () => {
    for (const content of [
      'A=caf\u00e9\n',
      "A='caf\u00e9'\n",
      'A="caf\u00e9"\n',
      "A='on\u0001e'\n",
    ]) {
      expect(lint(content, { LC_ALL: 'C.UTF-8' }).status).toBe(1);
    }
  });

  it('refuses a directory in place of the file', () => {
    const h = host({});
    const script = join(h.root, 'dir.sh');
    writeFileSync(
      script,
      `. "${join(SCRIPTS, 'lib/common.sh').split('\\').join('/')}"\nenv_lint\n`,
    );
    mkdirSync(join(h.root, 'adir'));
    const result = spawnSync(bash(), [script], {
      encoding: 'utf8',
      env: { ...process.env, COUSJ_ROOT: h.root, COUSJ_ENV_FILE: join(h.root, 'adir') },
    });
    expect(result.status).toBe(1);
  });

  it('refuses a NUL byte, and says every bad line at once', () => {
    expect(lint('A=one\0two\n').status).toBe(1);
    const { status, out } = lint('A=x #c\nB=ok\nC=$D\n');
    expect(status).toBe(1);
    expect(out).toContain('line 1');
    expect(out).toContain('line 3');
    expect(out).not.toContain('line 2');
  });

  it('tells the student to single-quote a value that needs a quote or a brace', () => {
    expect(lint('JWT_KEYS=[{"kty":"EC"}]\n').out).toContain('single quotes');
  });

  // Vitest's 5 s default timed out in CI on 17 Dec: `docker compose config` starts the Compose binary, which is slow
  // on a loaded runner. The test holds no wait or retry, so only the limit grows (30 s, as RUN_MS); no assertion changes.
  it('agrees with docker compose on every value of an accepted file (when Docker Compose is installed)', () => {
    const compose = spawnSync('docker', ['compose', 'version', '--short'], { encoding: 'utf8' });
    if (compose.status !== 0) {
      // No Docker here: the PR says so. CI's runners have it.
      return;
    }
    const values: Record<string, string> = {
      PLAIN: 'ab+cd/ef==',
      JWT: JWT,
      DOUBLE: 'two words',
      SINGLE: 'three four',
      JSON_VALUE: JWKS,
      EMPTY: '',
      SINGLE_EMPTY: '',
    };
    const content = [
      '# a comment',
      '',
      'PLAIN=ab+cd/ef==',
      `JWT=${JWT}`,
      'DOUBLE="two words"',
      "SINGLE='three four'",
      `JSON_VALUE='${JWKS}'`,
      'EMPTY=',
      "SINGLE_EMPTY=''",
      '',
    ].join('\n');
    expect(lint(content).status).toBe(0);
    const h = host({});
    writeFileSync(join(h.root, '.env'), content);
    writeFileSync(
      join(h.root, 'compose.yml'),
      `services:\n  x:\n    image: scratch\n    environment:\n${Object.keys(values)
        .map((name) => `      ${name}: "\${${name}-}"`)
        .join('\n')}\n`,
    );
    const config = spawnSync(
      'docker',
      [
        'compose',
        '--env-file',
        join(h.root, '.env'),
        '-f',
        join(h.root, 'compose.yml'),
        'config',
        '--format',
        'json',
      ],
      { encoding: 'utf8' },
    );
    expect(config.status).toBe(0);
    const seen = (
      JSON.parse(config.stdout) as { services: { x: { environment: Record<string, string> } } }
    ).services.x.environment;
    const script = join(h.root, 'read.sh');
    writeFileSync(
      script,
      `. "${join(SCRIPTS, 'lib/common.sh').split('\\').join('/')}"\nfor n in ${Object.keys(values).join(' ')}; do printf '%s\\0' "$(env_get $n)"; done\n`,
    );
    const mine = spawnSync(bash(), [script], {
      encoding: 'utf8',
      cwd: h.root,
      env: { ...process.env, COUSJ_ROOT: h.root },
    }).stdout.split('\0');
    Object.keys(values).forEach((name, index) => {
      expect(seen[name]).toBe(values[name]);
      expect(mine[index]).toBe(values[name]);
    });
  }, 30_000);
});

describe('env_lint runs first in preflight.sh and deploy.sh', () => {
  const weak = (name: string): Record<string, string> => ({ [name]: 'weak #c' });

  it('preflight refuses a line Compose would read differently, before any of its own checks', () => {
    const { status, out } = host(stagingEnv(weak('KEYCLOAK_SECRET'))).run('preflight.sh');
    expect(status).toBe(1);
    expect(out).toContain('KEYCLOAK_SECRET');
    expect(out).toContain('line ');
    expect(out).not.toContain('weak');
    expect(out).not.toContain('preflight: OK');
  });

  it('preflight refuses a duplicate that would have hidden a weak first value from Compose', () => {
    const h = host(stagingEnv());
    const file = join(h.root, '.env');
    writeFileSync(file, `${readFileSync(file, 'utf8')}\nPOSTGRES_PASSWORD=${SECRET}-again\n`);
    const { status, out } = h.run('preflight.sh');
    expect(status).toBe(1);
    expect(out).toContain('POSTGRES_PASSWORD');
  });

  it('deploy.sh refuses the file before it reads APP_ENV, fetches or runs Docker', () => {
    const h = host(stagingEnv(weak('APP_ENV')));
    const sha = 'a'.repeat(40);
    const { status, out } = h.run('deploy.sh', [sha], { COUSJ_REPO_URL: join(h.root, 'nowhere') });
    expect(status).toBe(1);
    expect(out).toContain('APP_ENV');
    expect(out).toContain('line ');
    expect(existsSync(h.log)).toBe(false);
    expect(existsSync(join(h.root, 'repo.git'))).toBe(false);
  });
});

describe('preflight.sh (01 §5.4.4)', () => {
  it('accepts a complete staging file, and prints no value', () => {
    const { status, out } = host(stagingEnv()).run('preflight.sh');
    expect(out).toContain('preflight: OK (staging, profiles core,pooler,studio,edge,idp-dev)');
    expect(status).toBe(0);
    expect(out).not.toContain(SECRET);
  });

  it('refuses production with idp-dev, the idp site, Keycloak or a non-Entra provider', () => {
    const { status, out } = host(stagingEnv({ APP_ENV: 'production' })).run('preflight.sh');
    expect(status).toBe(1);
    for (const finding of [
      'production must not run the idp-dev profile',
      'production must not serve the idp site (CADDY_IDP_SITE=off)',
      'production signs in with azure only (AUTH_PROVIDER)',
      'production allows azure only (AUTH_ALLOWED_PROVIDERS)',
      'production must not enable Keycloak',
    ]) {
      expect(out).toContain(finding);
    }
  });

  it('refuses mockwallet and waf in production, and an idp site without its profile', () => {
    const { out } = host(
      stagingEnv({
        APP_ENV: 'production',
        COMPOSE_PROFILES: 'core,edge,mockwallet,waf',
        CADDY_IDP_SITE: 'off',
        AUTH_PROVIDER: 'azure',
        AUTH_ALLOWED_PROVIDERS: 'azure',
        KEYCLOAK_ENABLED: 'false',
        AZURE_CLIENT_ID: TENANT,
        AZURE_SECRET: SECRET,
        AZURE_TENANT_URL: `https://login.microsoftonline.com/${TENANT}`,
      }),
    ).run('preflight.sh');
    expect(out).toContain('production must not run the mockwallet profile');
    expect(out).toContain('production must not run the waf profile');
    expect(out).not.toContain('idp-dev');
    expect(host(stagingEnv({ COMPOSE_PROFILES: 'core,edge' })).run('preflight.sh').out).toContain(
      'CADDY_IDP_SITE=on needs the idp-dev profile',
    );
  });

  it('refuses an empty required value, a default secret and a placeholder, naming the variable only', () => {
    const { status, out } = host(
      stagingEnv({
        BAN_HASH_KEY: '',
        OPS_HEALTH_TOKEN: '', // B16a part 4, round 1: smoke.sh needs it, and ops-health answers nothing without it
        KEYCLOAK_SECRET: 'cousj-local-dev',
        POSTGRES_PASSWORD: 'your-super-secret-and-long-postgres-password',
      }),
    ).run('preflight.sh');
    expect(status).toBe(1);
    expect(out).toContain('BAN_HASH_KEY is empty');
    expect(out).toContain('OPS_HEALTH_TOKEN is empty');
    expect(out).toContain('KEYCLOAK_SECRET still holds a default value');
    expect(out).toContain('POSTGRES_PASSWORD still holds a default value');
    expect(out).not.toContain('cousj-local-dev');
    expect(out).not.toContain('your-super-secret');
  });

  it('refuses plain http, names off PUBLIC_BASE_DOMAIN, open sign-up and a trust-everyone proxy list', () => {
    const { out } = host(
      stagingEnv({
        SUPABASE_PUBLIC_URL: `http://api.${DOMAIN}`,
        API_EXTERNAL_URL: 'https://api.example.test/auth/v1',
        SITE_URL: 'http://localhost:3000',
        KEYCLOAK_ISSUER_URL: 'https://idp.example.test/realms/usj-dev',
        ENABLE_EMAIL_SIGNUP: 'true',
        TRUSTED_PROXY_CIDRS: "'10.0.0.0/8 0.0.0.0/0'",
        PUBLIC_HOST_MODE: 'single',
        OPENAI_API_KEY: SECRET,
      }),
    ).run('preflight.sh');
    for (const finding of [
      'SUPABASE_PUBLIC_URL must be https://api.<PUBLIC_BASE_DOMAIN>',
      'API_EXTERNAL_URL must be https://api.<PUBLIC_BASE_DOMAIN>/auth/v1',
      'SITE_URL must be https://',
      'KEYCLOAK_ISSUER_URL must be https://idp.<PUBLIC_BASE_DOMAIN>/realms/usj-dev',
      'ENABLE_EMAIL_SIGNUP must be false',
      'TRUSTED_PROXY_CIDRS must never trust every address',
      'PUBLIC_HOST_MODE must be subdomains (single is not built)',
      'OPENAI_API_KEY must stay empty (no data to an AI service)',
    ]) {
      expect(out).toContain(finding);
    }
    expect(out).not.toContain(SECRET);
  });

  it.each(['0.0.0.0/1', '::/1', '10.0.0.0/007', '10.0.0.0', 'anywhere', '2001:db8::/15'])(
    'refuses %s in TRUSTED_PROXY_CIDRS (only /8 or narrower, /16 for IPv6)',
    (cidr) => {
      const { status, out } = host(stagingEnv({ TRUSTED_PROXY_CIDRS: `'10.0.0.0/8 ${cidr}'` })).run(
        'preflight.sh',
      );
      expect(status).toBe(1);
      expect(out).toContain('TRUSTED_PROXY_CIDRS must never trust every address');
    },
  );

  it('refuses a psql-bound secret or the Keycloak role name with characters that could end their quotes', () => {
    const { status, out } = host(
      stagingEnv({
        KC_DB_PASSWORD: '"pa\'ss word"',
        BAN_HASH_KEY: `'${SECRET};x'`,
        KC_DB_USERNAME: "'Keycloak; drop'",
      }),
    ).run('preflight.sh');
    expect(status).toBe(1);
    for (const finding of [
      'KC_DB_PASSWORD must hold letters, digits and ._~+/=- only',
      'BAN_HASH_KEY must hold letters, digits and ._~+/=- only',
      'KC_DB_USERNAME must be a plain lower-case name',
    ]) {
      expect(out).toContain(finding);
    }
    expect(out).not.toContain(SECRET);
  });

  // B16a part 5: the host half of 08 §5.3's config check, where the .env lives (the host has no Node).
  it('accepts staging with Keycloak and our Entra test directory on disjoint domains, and production', () => {
    const both = host(
      stagingEnv({
        AUTH_ALLOWED_PROVIDERS: 'keycloak,azure',
        AUTH_ALLOWED_TIDS: `${TENANT},${TEST_DIRECTORY}`,
        AUTH_ALLOWED_EMAIL_DOMAINS: 'demo.usj.test,net.demo.usj.test,cousjtest.onmicrosoft.com',
        AZURE_ENABLED: 'true',
        AZURE_TENANT_URL: `https://login.microsoftonline.com/${TEST_DIRECTORY}`,
      }),
    ).run('preflight.sh');
    expect(both.out).toContain('preflight: OK (staging');
    expect(both.status).toBe(0);
    // A host with no database running yet: the production guard (02 §14.6) has nothing to ask.
    const production = host(productionEnv(), {
      docker: 'case "$*" in *" ps "*) ;; *) exit 1 ;; esac',
    }).run('preflight.sh');
    expect(production.out).toContain('preflight: OK (production, profiles core,pooler,edge)');
    expect(production.status).toBe(0);
  });

  it('refuses staging providers out of step, USJ tenant or domains, and domains no provider owns', () => {
    const { status, out } = host(
      stagingEnv({
        AUTH_ALLOWED_PROVIDERS: 'azure,google',
        AUTH_PROVIDER: 'keycloak',
        AUTH_ALLOWED_TIDS: `${TENANT},${USJ_TENANT},not-a-guid`,
        AUTH_ALLOWED_EMAIL_DOMAINS: 'demo.usj.test,usj.edu.lb,cousjtest.onmicrosoft.com',
        AZURE_ENABLED: 'false',
      }),
    ).run('preflight.sh');
    expect(status).toBe(1);
    for (const finding of [
      'AUTH_ALLOWED_PROVIDERS may hold keycloak and azure only',
      'AUTH_PROVIDER must be one of AUTH_ALLOWED_PROVIDERS',
      'KEYCLOAK_ENABLED must be true exactly when AUTH_ALLOWED_PROVIDERS holds keycloak',
      'AZURE_ENABLED must be true exactly when AUTH_ALLOWED_PROVIDERS holds azure',
      'staging must allow keycloak (AUTH_ALLOWED_PROVIDERS)',
      'AUTH_ALLOWED_TIDS must hold lower-case tenant GUIDs',
      "staging must never allow USJ's tenant (AUTH_ALLOWED_TIDS; 08 §5.1)",
      'AUTH_ALLOWED_EMAIL_DOMAINS on staging: each domain belongs to one enabled provider (demo.usj.test and net.demo.usj.test for keycloak, <directory>.onmicrosoft.com for azure)',
    ]) {
      expect(out).toContain(finding);
    }
  });

  it('refuses a staging Entra directory whose tenant or domain is missing from the allow lists', () => {
    const { status, out } = host(
      stagingEnv({
        AUTH_ALLOWED_PROVIDERS: 'keycloak,azure',
        AZURE_ENABLED: 'true',
        AZURE_TENANT_URL: 'https://login.microsoftonline.com/common/v2.0',
      }),
    ).run('preflight.sh');
    expect(status).toBe(1);
    expect(out).toContain(
      'AZURE_TENANT_URL must be https://login.microsoftonline.com/<a tenant of AUTH_ALLOWED_TIDS>',
    );
    expect(out).toContain(
      'AUTH_ALLOWED_EMAIL_DOMAINS on staging needs a domain for each enabled provider',
    );
  });

  it("refuses production with another tenant, a test domain, staging's app scheme or a wildcard", () => {
    const { status, out } = host(
      productionEnv({
        AUTH_ALLOWED_TIDS: `${USJ_TENANT},${TENANT}`,
        AZURE_TENANT_URL: `https://login.microsoftonline.com/${TENANT}`,
        AUTH_ALLOWED_EMAIL_DOMAINS: 'usj.edu.lb,demo.usj.test',
        ADDITIONAL_REDIRECT_URLS: 'cousj-staging://auth/callback,https://*.example.test/**',
      }),
    ).run('preflight.sh');
    expect(status).toBe(1);
    for (const finding of [
      "production allows USJ's tenant only (AUTH_ALLOWED_TIDS)",
      "AZURE_TENANT_URL must name USJ's tenant in production",
      'production allows usj.edu.lb and net.usj.edu.lb only (AUTH_ALLOWED_EMAIL_DOMAINS)',
      'ADDITIONAL_REDIRECT_URLS may hold cousj://auth/callback and https://console.<PUBLIC_BASE_DOMAIN>/auth/callback only',
    ]) {
      expect(out).toContain(finding);
    }
  });

  it("refuses a token lifetime or session time-box other than the design's, and a foreign redirect", () => {
    const { status, out } = host(
      stagingEnv({
        JWT_EXPIRY: '86400',
        GOTRUE_SESSIONS_TIMEBOX: '8760h',
        ADDITIONAL_REDIRECT_URLS: 'cousj-staging://auth/callback,cousj://auth/callback',
      }),
    ).run('preflight.sh');
    expect(status).toBe(1);
    for (const finding of [
      'JWT_EXPIRY must be 3600 (08 §5.3)',
      'GOTRUE_SESSIONS_TIMEBOX must be 720h (the 30-day re-SSO, 08 §5.3)',
      'ADDITIONAL_REDIRECT_URLS may hold cousj-staging://auth/callback and https://console.<PUBLIC_BASE_DOMAIN>/auth/callback only',
    ]) {
      expect(out).toContain(finding);
    }
  });

  // Second review (lows 1 and 4): GoTrue also redirects anywhere on SITE_URL's host; deploy.sh reads the raw lists.
  it('refuses a SITE_URL off this domain and a list with spaces or empty entries', () => {
    const { status, out } = host(
      stagingEnv({
        SITE_URL: 'https://www.example.test',
        AUTH_ALLOWED_EMAIL_DOMAINS: 'demo.usj.test,,net.demo.usj.test',
      }),
    ).run('preflight.sh');
    expect(status).toBe(1);
    expect(out).toContain('SITE_URL must be https://www.<PUBLIC_BASE_DOMAIN>');
    expect(out).toContain(
      'AUTH_ALLOWED_EMAIL_DOMAINS must be a comma-separated list without spaces or empty entries',
    );
  });

  // Auth gets the issuer whenever keycloak is on, with or without the profile that runs it here.
  it('refuses another issuer when keycloak is allowed without the idp-dev profile', () => {
    const { status, out } = host(
      stagingEnv({
        COMPOSE_PROFILES: 'core,pooler,edge',
        CADDY_IDP_SITE: 'off',
        KEYCLOAK_ISSUER_URL: 'https://idp.example.test/realms/x',
      }),
    ).run('preflight.sh');
    expect(status).toBe(1);
    expect(out).toContain(
      'KEYCLOAK_ISSUER_URL must be https://idp.<PUBLIC_BASE_DOMAIN>/realms/usj-dev',
    );
  });

  it('refuses a redirect list with an empty entry', () => {
    for (const urls of [
      `cousj-staging://auth/callback,,https://console.${DOMAIN}/auth/callback`,
      `cousj-staging://auth/callback,https://console.${DOMAIN}/auth/callback,`,
    ]) {
      const { status, out } = host(stagingEnv({ ADDITIONAL_REDIRECT_URLS: urls })).run(
        'preflight.sh',
      );
      expect(status).toBe(1);
      expect(out).toContain(
        'ADDITIONAL_REDIRECT_URLS must be a comma-separated list without spaces or empty entries',
      );
    }
  });

  // Review round 1 (lows 1 and 2): staging allows the realm's tenant and, with Entra, the directory's only;
  // the redirect list holds this environment's app scheme.
  it('refuses a third staging tenant and a redirect list without the app scheme', () => {
    const { status, out } = host(
      stagingEnv({
        AUTH_ALLOWED_TIDS: `${TENANT},${TEST_DIRECTORY}`,
        ADDITIONAL_REDIRECT_URLS: `https://console.${DOMAIN}/auth/callback`,
      }),
    ).run('preflight.sh');
    expect(status).toBe(1);
    expect(out).toContain(
      "AUTH_ALLOWED_TIDS on staging: the realm's tenant, and the test directory's with azure (no other)",
    );
    expect(out).toContain('ADDITIONAL_REDIRECT_URLS must hold cousj-staging://auth/callback');
  });

  // Security review (medium 1): GoTrue reads 1, t and TRUE as true, so a switch is true or false, nothing else.
  it('refuses a provider switch that is neither true nor false', () => {
    for (const env of [
      productionEnv({ KEYCLOAK_ENABLED: '1' }),
      stagingEnv({ AZURE_ENABLED: 'TRUE' }),
    ]) {
      const { status, out } = host(env).run('preflight.sh');
      expect(status).toBe(1);
      expect(out).toMatch(/(KEYCLOAK|AZURE)_ENABLED must be true or false/);
    }
  });

  it('accepts narrow proxy lists', () => {
    const { status } = host(
      stagingEnv({ TRUSTED_PROXY_CIDRS: "'10.0.0.0/8 192.168.1.10/32 2001:db8::/32'" }),
    ).run('preflight.sh');
    expect(status).toBe(0);
  });
});

/**
 * A fictitious certificate and key in `dir`, as STI would supply them (never a real one, never committed):
 * a self-signed EC pair whose names are `names`, valid for `days`, the key readable by its owner only.
 */
// 08 §5.1, the B16 card: the console staff personas' password on staging is the host's own.
describe('preflight.sh: the staff personas have a private password', () => {
  const NAME = 'STAFF_PERSONA_PASSWORD';
  const GOOD = 'fictitious-staff-value-0123456789';
  // undefined: the host's file has no such line at all, which is its state before the value is typed.
  const run = (value: string | undefined, args: string[] = []) => {
    const env = stagingEnv(value === undefined ? {} : { [NAME]: value });
    const file =
      value === undefined
        ? Object.fromEntries(Object.entries(env).filter(([name]) => name !== NAME))
        : env;
    return host(file).run('preflight.sh', args);
  };

  it('takes a private value', () => {
    for (const args of [[], ['staff-password']]) {
      const { status, out } = run(GOOD, args);
      expect(status, out).toBe(0);
      expect(out).toContain('preflight: OK');
      expect(out).not.toContain(NAME);
      expect(out).not.toContain(GOOD);
    }
  });

  it('refuses the public password, a value that holds it, a short one or odd characters, unprinted', () => {
    for (const value of [
      'cousj-demo',
      'my-cousj-demo-password-2027',
      'My-Cousj-Demo-password-2027',
      'fifteen-chars-x',
      'a-value-with-a!sign-in-it',
      'a'.repeat(129),
    ]) {
      for (const args of [[], ['staff-password']]) {
        const { status, out } = run(value, args);
        expect(status, value).not.toBe(0);
        expect(out).toContain(NAME);
        if (value !== 'cousj-demo') expect(out).not.toContain(value);
      }
    }
  });

  it('a missing value: a deploy goes on with a warning, and the staff check refuses', () => {
    for (const value of [undefined, '']) {
      const deploy = run(value);
      expect(deploy.status, deploy.out).toBe(0);
      expect(deploy.out).toContain('preflight: OK');
      expect(deploy.out).toMatch(/warning: STAFF_PERSONA_PASSWORD is empty/);
      const strict = run(value, ['staff-password']);
      expect(strict.status).not.toBe(0);
      expect(strict.out).toContain('STAFF_PERSONA_PASSWORD is empty');
    }
  });

  it('takes no other argument', () => {
    for (const args of [['other'], ['staff-password', 'x']]) {
      const { status, out } = run(GOOD, args);
      expect(status).not.toBe(0);
      expect(out).toContain('usage: preflight.sh [staff-password|signin-check]');
    }
  });
});

function makeCert(dir: string, names: string[], days = 30): void {
  mkdirSync(dir, { recursive: true });
  const key = join(dir, 'privkey.pem');
  const made = spawnSync(
    'openssl',
    [
      ...['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'],
      ...['-keyout', key, '-out', join(dir, 'fullchain.pem'), '-days', String(days)],
      ...[
        '-subj',
        '/CN=fictitious-sti-test',
        '-addext',
        `subjectAltName=${names.map((n) => `DNS:${n}`).join(',')}`,
      ],
    ],
    { encoding: 'utf8' },
  );
  expect(made.status, made.stderr).toBe(0);
  chmodSync(key, 0o600);
}

const EDGE_NAMES = ['api', 'console', 'tiles', 'www'].map((label) => `${label}.${DOMAIN}`);

describe('preflight.sh: the edge TLS mode (01 §7.4)', () => {
  const run = (overrides: Record<string, string>): { status: number | null; out: string } =>
    host(
      stagingEnv({
        CADDY_IDP_SITE: 'off',
        COMPOSE_PROFILES: 'core,pooler,studio,edge',
        ...overrides,
      }),
    ).run('preflight.sh');
  // File modes are POSIX: these tests need a POSIX file system (CI, WSL, Linux), like the scripts themselves.
  const certDir = (names: string[] = [...EDGE_NAMES], days = 30): string => {
    const data = mkdtempSync(join(tmpdir(), 'cousj-certs-'));
    makeCert(join(data, 'certs'), names, days);
    return data;
  };

  it("takes no mode, or acme, as today: the certificates are Caddy's own", () => {
    for (const mode of ['', 'acme']) {
      const { status, out } = run({ EDGE_TLS_MODE: mode, EDGE_BIND_ADDRESS: '' });
      expect(out).toContain('preflight: OK');
      expect(status).toBe(0);
    }
  });

  it.each(['file', 'FILES', 'plain', 'true', 'http '])('refuses the mode "%s"', (mode) => {
    const { status, out } = run({ EDGE_TLS_MODE: `'${mode}'` });
    expect(status).toBe(1);
    expect(out).toContain('EDGE_TLS_MODE must be acme, files or http');
  });

  it('refuses a typed EDGE_SITE_SCHEME: the host script derives it from the mode', () => {
    const { status, out } = run({ EDGE_SITE_SCHEME: 'http://' });
    expect(status).toBe(1);
    expect(out).toContain('EDGE_SITE_SCHEME is derived from EDGE_TLS_MODE: leave it empty');
  });

  it.each(['0.0.0.0', '::', '10.0.0', 'localhost', '10.0.0.1/8', '${X}', '10.0.0.999'])(
    'refuses the bind address "%s"',
    (address) => {
      const { status, out } = run({ EDGE_BIND_ADDRESS: `'${address}'` });
      expect(status).toBe(1);
      expect(out).toContain('EDGE_BIND_ADDRESS must be one IPv4 address of this host');
    },
  );

  it('files mode: accepts STI certificates that cover every name Caddy serves', () => {
    const data = certDir();
    const { status, out } = run({ EDGE_TLS_MODE: 'files', COUSJ_DATA_DIR: data });
    expect(out).toContain('preflight: OK');
    expect(status).toBe(0);
    expect(out).not.toContain(data);
  });

  it('files mode: the idp name counts too when the idp site is on', () => {
    const data = certDir();
    const { status, out } = host(stagingEnv({ EDGE_TLS_MODE: 'files', COUSJ_DATA_DIR: data })).run(
      'preflight.sh',
    );
    expect(status).toBe(1);
    expect(out).toContain(`the certificate does not cover idp.${DOMAIN}`);
  });

  it('files mode: refuses a missing certificate or key, naming the file but no path', () => {
    const data = mkdtempSync(join(tmpdir(), 'cousj-certs-'));
    const { status, out } = run({ EDGE_TLS_MODE: 'files', COUSJ_DATA_DIR: data });
    expect(status).toBe(1);
    expect(out).toContain('EDGE_TLS_MODE=files needs certs/fullchain.pem in the data folder');
    expect(out).toContain('EDGE_TLS_MODE=files needs certs/privkey.pem in the data folder');
    expect(out).not.toContain(data);
  });

  it('files mode: refuses a key that group or others can read', () => {
    const data = certDir();
    chmodSync(join(data, 'certs/privkey.pem'), 0o640);
    const { status, out } = run({ EDGE_TLS_MODE: 'files', COUSJ_DATA_DIR: data });
    expect(status).toBe(1);
    expect(out).toContain('certs/privkey.pem must be readable by its owner only (mode 600)');
  });

  it('files mode: refuses a name the certificate does not cover', () => {
    const data = certDir([`api.${DOMAIN}`, `www.${DOMAIN}`]);
    const { status, out } = run({ EDGE_TLS_MODE: 'files', COUSJ_DATA_DIR: data });
    expect(status).toBe(1);
    expect(out).toContain(`the certificate does not cover console.${DOMAIN}`);
    expect(out).toContain(`the certificate does not cover tiles.${DOMAIN}`);
    expect(out).not.toContain(`does not cover api.${DOMAIN}`);
  });

  it('files mode: accepts a wildcard certificate', () => {
    const data = certDir([`*.${DOMAIN}`]);
    expect(run({ EDGE_TLS_MODE: 'files', COUSJ_DATA_DIR: data }).status).toBe(0);
  });

  it('files mode: refuses a certificate that expires within a day', () => {
    const data = certDir([...EDGE_NAMES], 1);
    const { status, out } = run({ EDGE_TLS_MODE: 'files', COUSJ_DATA_DIR: data });
    expect(status).toBe(1);
    expect(out).toContain('the certificate has expired or expires within a day');
  });

  it("files mode: refuses a key that is not the certificate's, and a file that is no certificate", () => {
    const data = certDir();
    const other = certDir();
    writeFileSync(join(data, 'certs/privkey.pem'), readFileSync(join(other, 'certs/privkey.pem')));
    chmodSync(join(data, 'certs/privkey.pem'), 0o600);
    const mismatch = run({ EDGE_TLS_MODE: 'files', COUSJ_DATA_DIR: data });
    expect(mismatch.status).toBe(1);
    expect(mismatch.out).toContain('certs/privkey.pem is not the key of certs/fullchain.pem');
    writeFileSync(join(data, 'certs/fullchain.pem'), 'not a certificate\n');
    const junk = run({ EDGE_TLS_MODE: 'files', COUSJ_DATA_DIR: data });
    expect(junk.status).toBe(1);
    expect(junk.out).toContain('certs/fullchain.pem is not a readable certificate');
    expect(junk.out).not.toContain('is not the key of');
  });

  it('files mode: never prints the key or the certificate', () => {
    const data = certDir();
    chmodSync(join(data, 'certs/privkey.pem'), 0o644);
    const { out } = run({ EDGE_TLS_MODE: 'files', COUSJ_DATA_DIR: data });
    expect(out).not.toMatch(/BEGIN|PRIVATE KEY/);
    expect(out).not.toContain(
      readFileSync(join(data, 'certs/privkey.pem'), 'utf8').split('\n')[1] ?? 'x',
    );
  });

  it('http mode: needs a named proxy and a private bind address, and then passes', () => {
    const bare = run({ EDGE_TLS_MODE: 'http' });
    expect(bare.status).toBe(1);
    expect(bare.out).toContain(
      'EDGE_TLS_MODE=http needs TRUSTED_PROXY_CIDRS (the WAF is the only client)',
    );
    expect(bare.out).toContain(
      "EDGE_TLS_MODE=http needs EDGE_BIND_ADDRESS (the isolated network's address)",
    );
    const ok = run({
      EDGE_TLS_MODE: 'http',
      TRUSTED_PROXY_CIDRS: '10.20.0.0/24',
      EDGE_BIND_ADDRESS: '10.20.0.5',
    });
    expect(ok.out).toContain('preflight: OK');
    expect(ok.status).toBe(0);
  });

  it.each(['127.0.0.1', '8.8.8.8', '172.32.0.1', '192.169.0.1', '100.64.0.1'])(
    'http mode: refuses the address %s, which is not private (plain HTTP must not leave the isolated network)',
    (address) => {
      const { status, out } = run({
        EDGE_TLS_MODE: 'http',
        TRUSTED_PROXY_CIDRS: '10.20.0.0/24',
        EDGE_BIND_ADDRESS: address,
      });
      expect(status).toBe(1);
      expect(out).toContain('EDGE_BIND_ADDRESS must be a private address');
    },
  );

  it.each(['10.0.0.1', '172.16.9.9', '172.31.255.1', '192.168.1.1'])(
    'http mode: takes the private address %s',
    (address) => {
      const { status } = run({
        EDGE_TLS_MODE: 'http',
        TRUSTED_PROXY_CIDRS: '10.20.0.0/24',
        EDGE_BIND_ADDRESS: address,
      });
      expect(status).toBe(0);
    },
  );

  it('files mode: refuses a certificate with no subjectAltName, even when its common name matches', () => {
    const data = mkdtempSync(join(tmpdir(), 'cousj-certs-'));
    const dir = join(data, 'certs');
    mkdirSync(dir);
    writeFileSync(
      join(data, 'req.cnf'),
      `[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = *.${DOMAIN}\n`,
    );
    const made = spawnSync(
      'openssl',
      [
        ...['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'],
        ...['-keyout', join(dir, 'privkey.pem'), '-out', join(dir, 'fullchain.pem')],
        ...['-days', '30', '-config', join(data, 'req.cnf')],
      ],
      { encoding: 'utf8' },
    );
    expect(made.status, made.stderr).toBe(0);
    chmodSync(join(dir, 'privkey.pem'), 0o600);
    const { status, out } = run({ EDGE_TLS_MODE: 'files', COUSJ_DATA_DIR: data });
    expect(status).toBe(1);
    expect(out).toContain('the certificate has no subjectAltName');
  });

  it('files mode: refuses a linked certificate or key', () => {
    const data = certDir();
    const real = join(data, 'real.pem');
    writeFileSync(real, readFileSync(join(data, 'certs/privkey.pem')));
    chmodSync(real, 0o600);
    rmSync(join(data, 'certs/privkey.pem'));
    symlinkSync(real, join(data, 'certs/privkey.pem'));
    const { status, out } = run({ EDGE_TLS_MODE: 'files', COUSJ_DATA_DIR: data });
    expect(status).toBe(1);
    expect(out).toContain('certs/fullchain.pem and certs/privkey.pem must be files, not links');
    expect(out).not.toContain('mode 600');
  });

  it('files mode: refuses an encrypted key at once, without waiting for a pass phrase', () => {
    const data = certDir();
    const key = join(data, 'certs/privkey.pem');
    const sealed = spawnSync(
      'openssl',
      ['pkey', '-in', key, '-aes256', '-passout', 'pass:fictitious', '-out', `${key}.new`],
      { encoding: 'utf8' },
    );
    expect(sealed.status, sealed.stderr).toBe(0);
    writeFileSync(key, readFileSync(`${key}.new`));
    chmodSync(key, 0o600);
    const { status, out } = run({ EDGE_TLS_MODE: 'files', COUSJ_DATA_DIR: data });
    expect(status).toBe(1);
    expect(out).toContain('certs/privkey.pem is not the key of certs/fullchain.pem');
  });
});

describe('deploy.sh (01 §5.4.5, 09 §5.7)', () => {
  const sha = 'a'.repeat(40);

  it('takes only "deploy <40-hex sha>" from the forced SSH command, before touching anything', () => {
    for (const request of ['deploy main', `deploy ${sha}; rm -rf /`, `status ${sha}`, '']) {
      const h = host(stagingEnv());
      const { status, out } = h.run('deploy.sh', [], { SSH_ORIGINAL_COMMAND: request });
      expect(status).toBe(1);
      expect(out).toContain('usage: deploy.sh <40-character commit sha>');
      expect(existsSync(h.log)).toBe(false);
    }
  });

  it('takes the same request as one argument, the form the sudo line of the runbook passes', () => {
    for (const request of [
      `deploy ${sha}; rm -rf /`,
      'deploy main',
      `deploy  ${sha}`,
      `${sha} x`,
    ]) {
      const h = host(stagingEnv());
      const { status, out } = h.run('deploy.sh', [request]);
      expect(status).toBe(1);
      expect(out).toContain('usage: deploy.sh <40-character commit sha>');
      expect(existsSync(h.log)).toBe(false);
    }
    const h = host(stagingEnv());
    const missing = join(mkdtempSync(join(tmpdir(), 'cousj-none-')), 'absent.git');
    const { status, out } = h.run('deploy.sh', [`deploy ${sha}`], { COUSJ_REPO_URL: missing });
    expect(status).not.toBe(0);
    expect(out).not.toContain('usage:');
  });

  it('refuses a commit that is not on main, before preflight or Docker', () => {
    const origin = mkdtempSync(join(tmpdir(), 'cousj-origin-'));
    const git = (...args: string[]): string =>
      spawnSync('git', ['-C', origin, ...args], {
        encoding: 'utf8',
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 'Test',
          GIT_AUTHOR_EMAIL: 'test@example.test',
          GIT_COMMITTER_NAME: 'Test',
          GIT_COMMITTER_EMAIL: 'test@example.test',
        },
      }).stdout.trim();
    git('init', '--quiet', '--initial-branch=main');
    git('commit', '--quiet', '--allow-empty', '-m', 'on main');
    git('checkout', '--quiet', '-b', 'side');
    git('commit', '--quiet', '--allow-empty', '-m', 'not on main');
    const side = git('rev-parse', 'HEAD');
    git('checkout', '--quiet', 'main');
    const h = host(stagingEnv());
    const { status, out } = h.run('deploy.sh', [side], { COUSJ_REPO_URL: origin });
    expect(out).toContain(`commit ${side} is not on main`);
    expect(status).toBe(1);
    expect(existsSync(join(h.root, 'releases', side))).toBe(false);
    expect(existsSync(h.log)).toBe(false);
  });
});

const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
};

/**
 * The part of a stub `docker` that answers `docker run` (the console build, B18c): it logs the call, can fail on a
 * marker file, and writes a fake Vite build into the folder mounted at /work (a copy of the release, so the page it
 * writes names the release's marker). The `cousj-console-install` run only succeeds or fails (install-fails marker);
 * the `cousj-console-build` run writes the dist. DIST_MODE picks a bad build: noindex, symlink, linkdist.
 */
const DOCKER_RUN_STUB = [
  'if [[ "$1" == run ]]; then',
  '  echo "docker $*" >> "$COUSJ_ROOT/calls.log"',
  '  if [[ "$*" == *cousj-console-install* ]]; then [[ -s "$COUSJ_ROOT/install-fails" ]] && exit 1; exit 0; fi',
  '  [[ -s "$COUSJ_ROOT/build-fails" ]] && exit 1',
  '  work=""',
  '  for arg in "$@"; do [[ "$arg" == *:/work ]] && work="${arg%:/work}"; done',
  '  [[ -n "$work" ]] || exit 2',
  '  dist="$work/apps/console/dist"',
  '  version="$(cat "$work/supabase/functions/hello/version.txt")"',
  '  if [[ "${DIST_MODE:-ok}" == linkdist ]]; then',
  '    mkdir -p "$work/elsewhere/assets"; echo "<html>$version</html>" > "$work/elsewhere/index.html"',
  '    mkdir -p "$work/apps/console"; ln -s "$work/elsewhere" "$dist"; exit 0',
  '  fi',
  '  mkdir -p "$dist/assets"',
  '  case "${DIST_MODE:-ok}" in',
  '    noindex) echo x > "$dist/assets/a.js" ;;',
  '    symlink) echo "<html>$version</html>" > "$dist/index.html"; ln -s /etc "$dist/link" ;;',
  '    *)',
  '      echo "<html>$version</html>" > "$dist/index.html"',
  '      echo "// $version" > "$dist/assets/index-$version.js"',
  '      echo "// the build stub" > "$dist/config.js"',
  '      echo "x" > "$dist/assets/s.bin"; chmod 6755 "$dist/assets/s.bin"',
  '      ;;',
  '  esac',
  '  exit 0',
  'fi',
];

/** The node image the fixture releases pin (infra/compose/images.lock); the digest is fictitious. */
const NODE_IMAGE = `node:24.23.0-alpine3.23@sha256:${'1'.repeat(64)}`;

/** A file of a fixture release: its text, or a symbolic link to a path. */
type ReleaseFile = string | { symlink: string };

/**
 * An origin repository whose main holds a release with stub preflight and smoke scripts, and the host files
 * every release carries (B16b: deploy.sh, lib/common.sh, lib/host-install.sh and dns-update.sh). `commit` adds
 * or overrides files (a null removes one), writes the marker and commits.
 */
function origin(): {
  dir: string;
  commit: (marker: string, extra?: Record<string, ReleaseFile | null>) => string;
} {
  const dir = mkdtempSync(join(tmpdir(), 'cousj-origin-'));
  const git = (...args: string[]): string =>
    spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', env: gitEnv }).stdout.trim();
  git('init', '--quiet', '--initial-branch=main');
  const files: Record<string, string> = {
    'infra/scripts/preflight.sh': '#!/usr/bin/env bash\nexit 0\n',
    // Fails when this release's commit is listed in $COUSJ_ROOT/smoke-fails.
    'infra/scripts/smoke.sh':
      '#!/usr/bin/env bash\nrelease="$(basename "$(cd "$(dirname "$0")/../.." && pwd)")"\n' +
      'echo "smoke $release" >> "$COUSJ_ROOT/calls.log"\n' +
      '! grep -qx "$release" "$COUSJ_ROOT/smoke-fails" 2>/dev/null\n',
    'infra/scripts/deploy.sh': '#!/usr/bin/env bash\n# stub deploy.sh\nexit 0\n',
    'infra/scripts/lib/common.sh': '# stub common.sh\n',
    'infra/scripts/lib/host-install.sh': '# stub host-install.sh\n',
    'infra/scripts/lib/backup.sh': '# stub lib/backup.sh\n',
    'infra/scripts/dns-update.sh': '#!/usr/bin/env bash\nexit 0\n',
    'infra/compose/docker-compose.yml': 'name: cousj\n',
    'infra/compose/images.lock': `# fixture\n${NODE_IMAGE}\n`,
    'infra/supabase-docker/volumes/functions/main/index.ts': '// router\n',
    'infra/supabase-docker/volumes/functions/deno.jsonc': '{ "imports": {} }\n',
    'packages/push/src/index.ts': 'export {};\n',
    'packages/net/src/index.ts': 'export {};\n',
    'packages/i18n/index.ts': 'export {};\n',
    'packages/i18n/en.json': '{}\n',
    'infra/realtime/tenant.json': read('infra/realtime/tenant.json'),
    'supabase/migrations/20261201000000_b16a_stub.sql': 'select 1;\n',
  };
  const write = (path: string, body: ReleaseFile): void => {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    rmSync(join(dir, path), { force: true });
    if (typeof body === 'string') {
      writeFileSync(join(dir, path), body);
      if (path.endsWith('.sh')) chmodSync(join(dir, path), 0o755);
    } else {
      symlinkSync(body.symlink, join(dir, path));
    }
  };
  for (const [path, body] of Object.entries(files)) write(path, body);
  return {
    dir,
    commit: (marker, extra = {}) => {
      for (const [path, body] of Object.entries(extra)) {
        if (body === null) rmSync(join(dir, path), { force: true });
        else write(path, body);
      }
      mkdirSync(join(dir, 'supabase/functions/hello'), { recursive: true });
      writeFileSync(join(dir, 'supabase/functions/hello/version.txt'), marker);
      git('add', '-A');
      git('commit', '--quiet', '-m', marker);
      return git('rev-parse', 'HEAD');
    },
  };
}

/**
 * The part of a stub `docker` that answers deploy.sh's question whether Realtime's own migrations have made
 * realtime.messages, realtime.topic() and realtime.send() (B16c; 01 §5.4.5). They exist unless the marker file
 * `realtime-absent` is there (a fresh database); starting the realtime service creates them (removes the marker)
 * unless `realtime-stuck` is also there (its migrations never finish).
 */
const REALTIME_STUB = [
  'if [[ "$*" == *"to_regclass(\'realtime.messages\')"* ]]; then',
  '  echo "docker $*" >> "$COUSJ_ROOT/calls.log"',
  '  [[ -e "$COUSJ_ROOT/realtime-psql-fails" ]] && exit 1',
  '  if [[ -e "$COUSJ_ROOT/realtime-absent" ]]; then echo f; else echo t; fi',
  '  exit 0',
  'fi',
  'if [[ "$*" == *" up -d --wait realtime" && ! -e "$COUSJ_ROOT/realtime-stuck" ]]; then',
  '  rm -f "$COUSJ_ROOT/realtime-absent"',
  'fi',
];

/**
 * The same for the Storage service and its storage.buckets table, which a migration inserts into (01 §5.4.5): there
 * unless the marker `storage-absent` is (a fresh database); starting the storage service makes it, unless
 * `storage-stuck` is also there.
 */
const STORAGE_STUB = [
  'if [[ "$*" == *"table_schema = \'storage\'"* ]]; then',
  '  echo "docker $*" >> "$COUSJ_ROOT/calls.log"',
  '  [[ -e "$COUSJ_ROOT/storage-psql-fails" ]] && exit 1',
  '  if [[ -e "$COUSJ_ROOT/storage-absent" ]]; then echo f; else echo t; fi',
  '  exit 0',
  'fi',
  'if [[ "$*" == *" up -d --wait storage" && ! -e "$COUSJ_ROOT/storage-stuck" ]]; then',
  '  rm -f "$COUSJ_ROOT/storage-absent"',
  'fi',
];

/**
 * The same for Auth and its auth.sessions table, which a migration's SQL function reads (01 §5.4.5): there unless
 * the marker `auth-absent` is (a fresh database); starting the auth service makes it, unless `auth-stuck` is too.
 */
const AUTH_STUB = [
  'if [[ "$*" == *"to_regclass(\'auth.sessions\')"* ]]; then',
  '  echo "docker $*" >> "$COUSJ_ROOT/calls.log"',
  '  [[ -e "$COUSJ_ROOT/auth-psql-fails" ]] && exit 1',
  '  if [[ -e "$COUSJ_ROOT/auth-absent" ]]; then echo f; else echo t; fi',
  '  exit 0',
  'fi',
  'if [[ "$*" == *" up -d --wait auth" && ! -e "$COUSJ_ROOT/auth-stuck" ]]; then',
  '  rm -f "$COUSJ_ROOT/auth-absent"',
  'fi',
];

/** deploy.sh's question whether BAN_HASH_KEY differs from the Vault's while bans stand: no, unless a case says so. */
const BAN_GUARD_STUB = [
  'if grep -q "private.banned_subjects" <<<"$input"; then',
  '  echo "BAN-KEY-CHECK" >> "$COUSJ_ROOT/calls.log"',
  '  [[ -e "$COUSJ_ROOT/ban-check-fails" ]] && exit 1',
  '  if [[ -e "$COUSJ_ROOT/ban-key-changed" ]]; then echo t; else echo f; fi',
  '  exit 0',
  'fi',
];

/**
 * The files of this repository a function needs on the host: the functions, the packages they import, and upstream's
 * router and import map (deploy 50810846294: none of the last three was staged, so no function could start).
 */
function functionsRuntimeFiles(): Record<string, string> {
  const listed = spawnSync(
    'git',
    [
      '-C',
      repoRoot,
      'ls-files',
      'supabase/functions',
      'packages/push',
      'packages/net',
      'packages/i18n',
      'infra/supabase-docker/volumes/functions',
    ],
    { encoding: 'utf8' },
  );
  return Object.fromEntries(
    listed.stdout
      .split('\n')
      .filter((file) => file !== '')
      .map((file) => [file, readFileSync(join(repoRoot, file), 'utf8')]),
  );
}

/**
 * Every import of the staged functions folder that the runtime could not load, given the mounts of the `functions`
 * service in docker-compose.cousj.yml (a folder of the data directory to a path in the container): a relative
 * import must land on a staged file inside a mounted folder, a bare one must be named in the import map, and the
 * import map (main/index.ts's importMapPath) must be staged. Tests and their helpers are never loaded by the runtime.
 */
function unloadableImports(dataDir: string): string[] {
  const mounts = (services(read(OVERRIDE)).get('functions')?.volumes ?? [])
    // `${COUSJ_DATA_DIR:?}` holds a colon itself, so it is replaced before the volume is split.
    .map((volume) => volume.replace('${COUSJ_DATA_DIR:?}', '@data@').split(':'))
    .filter(([source]) => source?.startsWith('@data@'))
    .map(([source = '', target = '/']) => ({
      target,
      host: join(dataDir, ...source.replace('@data@', '').split('/')),
    }))
    .sort((a, b) => b.target.length - a.target.length);
  const toHost = (path: string): string | undefined => {
    const mount = mounts.find((m) => path === m.target || path.startsWith(`${m.target}/`));
    return mount === undefined
      ? undefined
      : join(mount.host, ...path.slice(mount.target.length).split('/'));
  };
  const problems: string[] = [];
  const root = mounts.find((m) => m.target === '/home/deno/functions');
  if (root === undefined) return ['the functions service mounts no folder at /home/deno/functions'];
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
    );
  const router = join(root.host, 'main/index.ts');
  const mapPath = /importMapPath = `([^`]+)`/.exec(
    existsSync(router) ? readFileSync(router, 'utf8') : '',
  )?.[1];
  const mapHost = mapPath === undefined ? undefined : toHost(mapPath);
  let names: string[] = [];
  if (mapHost === undefined || !existsSync(mapHost)) {
    problems.push(`the import map ${String(mapPath)} is not staged`);
  } else {
    const map = JSON.parse(readFileSync(mapHost, 'utf8')) as { imports?: Record<string, string> };
    names = Object.keys(map.imports ?? {});
  }
  // An import statement starts its line (a word `import` inside a comment or a string does not), a dynamic one is a call.
  const specifier =
    /^\s*(?:import|export)\s[\w\s*{},$]*?from\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/gm;
  for (const file of walk(root.host)) {
    const inContainer = posix.join(root.target, ...relative(root.host, file).split(/[\\/]/));
    if (!/\.(ts|js)$/.test(file) || /\.test\.ts$|\/testing\//.test(inContainer)) continue;
    for (const match of readFileSync(file, 'utf8').matchAll(specifier)) {
      const wanted = match[1] ?? match[2] ?? match[3] ?? '';
      const shown = `${inContainer.slice(root.target.length + 1)} imports ${wanted}`;
      if (wanted.startsWith('.')) {
        const target = toHost(posix.join(posix.dirname(inContainer), wanted));
        if (target === undefined) problems.push(`${shown}: outside every mounted folder`);
        else if (!existsSync(target)) problems.push(`${shown}: not staged`);
      } else if (!/^(node|jsr|npm):/.test(wanted) && !names.includes(wanted)) {
        problems.push(`${shown}: not in the import map`);
      }
    }
  }
  return problems;
}

describe('deploy.sh: the whole run, with a stub Docker (01 §5.4.5)', { timeout: RUN_MS }, () => {
  /** A host whose stub Docker logs its arguments and its standard input, and fails on a listed pattern. */
  function deployHost(overrides: Record<string, string> = {}): Host {
    const root = mkdtempSync(join(tmpdir(), 'cousj-deploy-'));
    const h = host(
      stagingEnv({
        COUSJ_DATA_DIR: join(root, 'data'),
        REALTIME_TENANT_MAX_CONCURRENT_USERS: '',
        ...overrides,
      }),
      {
        docker: [
          'if [[ "$*" == "compose version --short" ]]; then echo "${COMPOSE_STUB_VERSION:-2.30.1}"; exit 0; fi',
          ...DOCKER_RUN_STUB,
          ...REALTIME_STUB,
          ...STORAGE_STUB,
          ...AUTH_STUB,
          'echo "docker $*" >> "$COUSJ_ROOT/calls.log"',
          'input="$(cat)"; printf "%s\\n" "$input" >> "$COUSJ_ROOT/stdin.log"',
          ...BAN_GUARD_STUB,
          // A marker in the call log where a statement writes the Realtime tenant row, to read the order of the run.
          'if grep -q "update _realtime.tenants" <<<"$input"; then echo "TENANT-ROW-WRITTEN" >> "$COUSJ_ROOT/calls.log"; fi',
          'if [[ -s "$COUSJ_ROOT/docker-fails" ]] && grep -qEf "$COUSJ_ROOT/docker-fails" <<<"$*"; then exit 1; fi',
          'exit 0',
        ].join('\n'),
      },
    );
    return h;
  }

  it('unpacks the edge files with the release and a rollback returns to the release without them (B50, 08 §15.6)', () => {
    const overlay = read('infra/compose/docker-compose.cousj.yml');
    const mounted = [...overlay.matchAll(/^\s*- \.\.\/(envoy\/[\w.-]+):\/cousj-envoy\//gm)].map(
      (match) => match[1] ?? '',
    );
    expect(mounted.sort()).toEqual(['envoy/entrypoint.sh', 'envoy/request-id.sed']);
    const repo = origin();
    const a = repo.commit('A');
    const b = repo.commit('B', {
      'infra/compose/docker-compose.cousj.yml': overlay,
      ...Object.fromEntries(mounted.map((name) => [`infra/${name}`, read(`infra/${name}`)])),
    });
    const h = deployHost();
    const env = { COUSJ_REPO_URL: repo.dir };
    const calls = (): string => readFileSync(h.log, 'utf8');
    const releases = join(h.root, 'releases');

    expect(h.run('deploy.sh', [a], env).status).toBe(0);
    expect(existsSync(join(releases, a, 'infra/envoy'))).toBe(false);

    // B's smoke test fails: B was unpacked whole (the overlay's mounts exist, readable by the container's root and
    // by anyone), and the rollback runs the previous release's own compose file, which has no wrapper.
    writeFileSync(join(h.root, 'smoke-fails'), `${b}\n`);
    const failed = h.run('deploy.sh', [b], env);
    expect(failed.status).toBe(1);
    for (const name of mounted) {
      const file = join(releases, b, 'infra/compose', '..', name);
      expect(existsSync(file), name).toBe(true);
      expect(statSync(file).mode & 0o444, name).toBe(0o444);
    }
    expect(calls()).toContain(`releases/${b}/infra/compose/docker-compose.yml up -d --wait`);
    expect(
      calls().lastIndexOf(
        `releases/${a}/infra/compose/docker-compose.yml up -d --wait --remove-orphans`,
      ),
    ).toBeGreaterThan(
      calls().indexOf(`releases/${b}/infra/compose/docker-compose.yml up -d --wait`),
    );
    expect(existsSync(join(releases, a, 'infra/envoy'))).toBe(false);
    expect(
      spawnSync('readlink', ['-f', join(h.root, 'current')], { encoding: 'utf8' }).stdout.trim(),
    ).toBe(join(releases, a));
  });

  it('deploys, then puts the previous release back when a step, a refused value or the smoke test fails', () => {
    const repo = origin();
    const a = repo.commit('A');
    const b = repo.commit('B');
    const h = deployHost();
    const env = { COUSJ_REPO_URL: repo.dir };
    const dataDir = (): string =>
      readFileSync(join(h.root, '.env'), 'utf8').match(/^COUSJ_DATA_DIR=(.*)$/m)?.[1] ?? '';
    const version = (): string =>
      readFileSync(join(dataDir(), 'functions/hello/version.txt'), 'utf8');
    const current = (): string =>
      spawnSync('readlink', ['-f', join(h.root, 'current')], { encoding: 'utf8' }).stdout.trim();
    const calls = (): string => readFileSync(h.log, 'utf8');

    expect(h.run('deploy.sh', [a], env).status).toBe(0);
    expect(current()).toBe(join(h.root, 'releases', a));
    expect(calls()).toContain(`releases/${a}/infra/compose/docker-compose.yml exec -T db pg_dump`);
    // 01 §14.1: log_min_messages is raised for the postgres database after the db is up (its init scripts hold the
    // database password, so the db command itself keeps fatal), before any migration runs as postgres.
    const raise =
      "-U supabase_admin -d postgres -c alter database postgres set log_min_messages = 'log'";
    expect(calls()).toContain(raise);
    expect(
      calls().indexOf(`releases/${a}/infra/compose/docker-compose.yml up -d --wait db`),
    ).toBeLessThan(calls().indexOf(raise));
    expect(calls().indexOf(raise)).toBeLessThan(calls().indexOf('-U postgres'));
    expect(version()).toBe('A');
    expect(calls()).toContain(
      `releases/${a}/infra/compose/docker-compose.yml restart realtime auth rest functions`,
    );

    // 1. `up` fails for B: A's functions and stack come back, and `current` stays on A.
    writeFileSync(join(h.root, 'docker-fails'), `releases/${b}/.* up -d --wait --remove-orphans\n`);
    writeFileSync(h.log, '');
    let run = h.run('deploy.sh', [b], env);
    expect(run.status).toBe(1);
    expect(run.out).toContain(`rolling back to ${a}`);
    // The dump went through the running release A, before B touched the database container.
    expect(
      calls().indexOf(`releases/${a}/infra/compose/docker-compose.yml exec -T db pg_dump`),
    ).toBeLessThan(
      calls().indexOf(`releases/${b}/infra/compose/docker-compose.yml up -d --wait db`),
    );
    expect(current()).toBe(join(h.root, 'releases', a));
    expect(version()).toBe('A');
    expect(calls()).toContain(
      `releases/${a}/infra/compose/docker-compose.yml up -d --wait --remove-orphans`,
    );
    // The rollback restarts PostgREST too (its pooled connections died with the database container B recreated), then
    // waits for health, then smoke-tests: `restart` alone does not wait, and the smoke test asks PostgREST once.
    const composeA = `releases/${a}/infra/compose/docker-compose.yml`;
    const rollbackUp = calls().indexOf(`${composeA} up -d --wait --remove-orphans`);
    const rollbackRestart = calls().indexOf(`${composeA} restart rest functions`);
    const rollbackWait = calls().indexOf(`${composeA} up -d --wait\n`, rollbackRestart);
    expect(rollbackUp).toBeGreaterThan(-1);
    expect(rollbackRestart).toBeGreaterThan(rollbackUp);
    expect(rollbackWait).toBeGreaterThan(rollbackRestart);
    expect(calls().indexOf(`smoke ${a}`, rollbackRestart)).toBeGreaterThan(rollbackWait);

    // 2. B's smoke test fails: the same rollback.
    writeFileSync(join(h.root, 'docker-fails'), '');
    writeFileSync(join(h.root, 'smoke-fails'), `${b}\n`);
    run = h.run('deploy.sh', [b], env);
    expect(run.status).toBe(1);
    expect(run.out).toContain(`the smoke test failed for ${b}`);
    expect(run.out).toContain(`rolling back to ${a}`);
    expect(current()).toBe(join(h.root, 'releases', a));
    expect(version()).toBe('A');

    // 3. A value refused after the database was touched: the same rollback.
    writeFileSync(join(h.root, 'smoke-fails'), '');
    writeFileSync(
      join(h.root, '.env'),
      readFileSync(join(h.root, '.env'), 'utf8').replace(
        /^AUTH_ALLOWED_PROVIDERS=.*$/m,
        'AUTH_ALLOWED_PROVIDERS=github',
      ),
    );
    run = h.run('deploy.sh', [b], env);
    expect(run.status).toBe(1);
    expect(run.out).toContain('AUTH_ALLOWED_PROVIDERS: keycloak and azure only');
    expect(run.out).toContain(`rolling back to ${a}`);
    expect(version()).toBe('A');

    // The runs took a dump first (one a second at most, by name), readable by its owner alone.
    const dumps = spawnSync('bash', ['-c', `stat -c '%a' "${h.root}"/backups/pre-deploy/*.dump`], {
      encoding: 'utf8',
    })
      .stdout.trim()
      .split('\n');
    expect(dumps.length).toBeGreaterThan(0);
    expect(new Set(dumps)).toEqual(new Set(['600']));
  });

  it('refuses a Compose older than 2.24.4 before touching the stack', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    const run = h.run('deploy.sh', [a], {
      COUSJ_REPO_URL: repo.dir,
      COMPOSE_STUB_VERSION: '2.24.3',
    });
    expect(run.status).toBe(1);
    expect(run.out).toContain('docker compose 2.24.4 or later is needed');
    expect(existsSync(h.log)).toBe(false);
  });

  it('stops the stack, its data kept, when a first deploy fails', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    writeFileSync(join(h.root, 'docker-fails'), 'up -d --wait --remove-orphans\n');
    const run = h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir });
    expect(run.status).toBe(1);
    expect(run.out).toContain('no previous release: the stack is stopped, its data kept');
    expect(readFileSync(h.log, 'utf8')).toMatch(/docker-compose\.yml down$/m);
    expect(existsSync(join(h.root, 'current'))).toBe(false);
  });

  it('gives psql the secrets on its standard input, never on a command line', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    expect(h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir }).status).toBe(0);
    expect(readFileSync(h.log, 'utf8')).not.toContain(SECRET);
    const stdin = readFileSync(join(h.root, 'stdin.log'), 'utf8');
    for (const name of ['kc_password', 'fn_secret', 'ban_key']) {
      expect(stdin).toMatch(new RegExp(`^\\\\set ${name} '${SECRET}-\\d+'$`, 'm'));
    }
    expect(stdin).toContain('set log_min_error_statement = panic;');
  });

  it('asks for the demo legal texts once app.env is set, never over a text that is there (B43)', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    expect(h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir }).status).toBe(0);
    const stdin = readFileSync(join(h.root, 'stdin.log'), 'utf8');
    const first = stdin.indexOf(
      "select private.publish_demo_legal_texts()\n  where not exists (select 1 from public.legal_documents as d where d.kind in ('charter', 'privacy_notice'));",
    );
    expect(first).toBeGreaterThan(stdin.indexOf('alter database postgres set app.env'));
    const second = stdin.indexOf('select private.publish_demo_privacy_v2();');
    expect(second).toBeGreaterThan(first);
    const third = stdin.indexOf('select private.publish_demo_privacy_v3();');
    expect(third).toBeGreaterThan(second);
    const fourth = stdin.indexOf('select private.publish_demo_privacy_v4();');
    expect(fourth).toBeGreaterThan(third);
    const fifth = stdin.indexOf('select private.publish_demo_privacy_v5();');
    expect(fifth).toBeGreaterThan(fourth);
    expect(stdin.indexOf('select private.publish_demo_privacy_v6();')).toBeGreaterThan(fifth);
  });

  // The app opens the provider this setting names (01 §6.2); it is seeded keycloak, which production refuses.
  it('writes the sign-in provider the app opens, on production only', () => {
    const repo = origin();
    const a = repo.commit('A');
    const update =
      "update public.app_settings set value = to_jsonb(:'provider'::text)\n  where key = 'auth.provider' and value is distinct from to_jsonb(:'provider'::text);";
    // Only what production changes: the deploy host keeps its own data folder and tenant limit.
    const production = Object.fromEntries(
      Object.entries(productionEnv()).filter(([name, value]) => stagingEnv()[name] !== value),
    );
    for (const [overrides, written] of [
      [production, true],
      [{}, false],
    ] as const) {
      const h = deployHost(overrides);
      const run = h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir });
      expect(run.status, run.out).toBe(0);
      const stdin = readFileSync(join(h.root, 'stdin.log'), 'utf8');
      expect(stdin.includes(update)).toBe(written);
      expect(stdin.includes("'auth.provider'")).toBe(written);
      expect(readFileSync(h.log, 'utf8').includes('-v provider=azure')).toBe(written);
      if (written) {
        // After the last migration (the table is there on a first install), before the stack is up.
        expect(stdin.indexOf(update)).toBeGreaterThan(
          stdin.lastIndexOf('insert into supabase_migrations.schema_migrations'),
        );
        const calls = readFileSync(h.log, 'utf8');
        expect(calls.indexOf('-v provider=azure')).toBeLessThan(
          calls.indexOf('up -d --wait --remove-orphans'),
        );
        // A statement that fails stops the deploy.
        writeFileSync(join(h.root, 'docker-fails'), '-v provider=azure\n');
        expect(h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir }).status).toBe(1);
      }
    }
  });

  it('asks about the ban list before the first migration (B40)', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    expect(h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir }).status).toBe(0);
    const stdin = readFileSync(join(h.root, 'stdin.log'), 'utf8');
    expect(stdin.indexOf('private.banned_subjects')).toBeGreaterThan(-1);
    expect(stdin.indexOf('private.banned_subjects')).toBeLessThan(
      stdin.indexOf('schema_migrations'),
    );
  });

  it.each([
    ['ban-key-changed', 'BAN_HASH_KEY differs from the key of the standing bans'],
    ['ban-check-fails', 'could not check BAN_HASH_KEY against the ban list'],
  ])('stops before any migration or Vault write on %s (B40)', (marker, message) => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    writeFileSync(join(h.root, marker), '');
    const run = h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir });
    expect(run.status).toBe(1);
    expect(run.out).toContain(message);
    expect(run.out).not.toContain(SECRET);
    const stdin = readFileSync(join(h.root, 'stdin.log'), 'utf8');
    expect(stdin).not.toContain('schema_migrations');
    expect(stdin).not.toContain('vault.update_secret');
    expect(readFileSync(h.log, 'utf8')).not.toContain(SECRET);
  });

  it('starts Realtime before the migrations on a fresh database, where its tables are not there yet (B16c)', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    writeFileSync(join(h.root, 'realtime-absent'), '');
    const run = h.run('deploy.sh', [a], {
      COUSJ_REPO_URL: repo.dir,
      COUSJ_REALTIME_WAIT_SECONDS: '0',
    });
    expect(run.status, run.out).toBe(0);
    const calls = readFileSync(h.log, 'utf8');
    const compose = `releases/${a}/infra/compose/docker-compose.yml`;
    const up = calls.indexOf(`${compose} up -d --wait realtime`);
    expect(up).toBeGreaterThan(-1);
    // Once only, after the db is up and before the first migration is applied as postgres.
    expect(calls.indexOf(`${compose} up -d --wait realtime`, up + 1)).toBe(-1);
    expect(calls.indexOf(`${compose} up -d --wait db`)).toBeLessThan(up);
    expect(up).toBeLessThan(calls.indexOf('-U postgres'));
    // The three names are asked for together, and again after Realtime started.
    const asks = calls
      .split('\n')
      .filter((line) => line.includes("to_regclass('realtime.messages')"));
    expect(asks.length).toBeGreaterThanOrEqual(2);
    expect(asks[0]).toContain("to_regprocedure('realtime.topic()')");
    expect(asks[0]).toContain("to_regprocedure('realtime.send(jsonb,text,text,boolean)')");
    expect(calls.indexOf(asks[0] ?? '')).toBeLessThan(up);
    expect(calls.lastIndexOf(asks[asks.length - 1] ?? '')).toBeGreaterThan(up);
  });

  it('writes the Realtime tenant row after the last start of Realtime, which seeds it again every time (B16c)', () => {
    // Realtime upserts the tenant realtime-dev with upstream's defaults (private_only false) at every start, so a
    // row written before the restart of step 5 is lost: the smoke test found private_only false on a real stack.
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    const run = h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir });
    expect(run.status, run.out).toBe(0);
    const calls = readFileSync(h.log, 'utf8');
    const compose = `releases/${a}/infra/compose/docker-compose.yml`;
    const written = calls.indexOf('TENANT-ROW-WRITTEN');
    expect(written).toBeGreaterThan(-1);
    expect(calls.indexOf('TENANT-ROW-WRITTEN', written + 1)).toBe(-1);
    // The deploy that lands the pool setting still runs the OLD script, which restarts no `rest`: it is safe because the
    // whole stack comes up (`up -d --wait --remove-orphans`) after `db` is up and before the smoke test, and Compose
    // recreates `rest` there since its own definition changed (hash 9901225b... before, 7a907b65... after, B101 note). The order is the same in
    // the old script and the new one; this test pins it in the new one.
    const dbUp = calls.indexOf(`${compose} up -d --wait db`);
    const stackUp = calls.indexOf(`${compose} up -d --wait --remove-orphans`);
    expect(dbUp).toBeGreaterThan(-1);
    expect(stackUp).toBeGreaterThan(dbUp);
    expect(stackUp).toBeLessThan(calls.indexOf(`smoke ${a}`));
    // After the restart and the wait for the whole stack, and before the smoke test.
    const restart = calls.indexOf(`${compose} restart realtime auth rest functions`);
    expect(restart).toBeGreaterThan(stackUp);
    expect(written).toBeGreaterThan(calls.indexOf(`${compose} up -d --wait\n`, restart));
    expect(written).toBeLessThan(calls.indexOf(`smoke ${a}`));
  });

  it('installs a guard on the tenant row so that every later start of Realtime leaves it private (B16c)', () => {
    // Realtime upserts the tenant realtime-dev with upstream's defaults at every start, also outside a deploy (a crash,
    // a reboot). A BEFORE INSERT OR UPDATE trigger on the row forces the values, so no start can undo them.
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    const run = h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir });
    expect(run.status, run.out).toBe(0);
    const sql = readFileSync(join(h.root, 'stdin.log'), 'utf8');
    const guard =
      sql.match(/create or replace function _realtime\.cousj_tenant_guard\(\)[\s\S]*?\$\$;/)?.[0] ??
      '';
    expect(guard).toContain('returns trigger');
    expect(guard).toContain("set search_path = ''");
    expect(guard).toContain('new.private_only := true');
    for (const column of [
      'max_concurrent_users',
      'max_events_per_second',
      'max_joins_per_second',
      'max_bytes_per_second',
      'max_channels_per_client',
    ]) {
      expect(guard).toMatch(new RegExp(`new\\.${column} := `));
    }
    // The limits are the trigger's arguments (psql variables, never string-built SQL).
    expect(sql).toMatch(
      /drop trigger if exists cousj_tenant_guard on _realtime\.tenants;\s*create trigger cousj_tenant_guard\s+before insert or update on _realtime\.tenants\s+for each row when \(new\.external_id = 'realtime-dev'\)\s+execute function _realtime\.cousj_tenant_guard\(:'users', :'events', :'joins', :'bytes', :'channels'\);/,
    );
    // One statement run installs the guard and writes the row, after the last start of Realtime, before the smoke test.
    const calls = readFileSync(h.log, 'utf8');
    expect(calls.match(/TENANT-ROW-WRITTEN/g)).toHaveLength(1);
    expect(sql.indexOf('cousj_tenant_guard()')).toBeLessThan(
      sql.indexOf('update _realtime.tenants'),
    );
  });

  it('installs the guard and writes the row in one transaction, so a bad value leaves no trigger (B16c)', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    expect(h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir }).status).toBe(0);
    const sql = readFileSync(join(h.root, 'stdin.log'), 'utf8');
    const start = sql.indexOf('create or replace function _realtime.cousj_tenant_guard');
    const end = sql.indexOf('smoke', start);
    const block = sql.slice(start - 20, end > 0 ? end : undefined);
    expect(block).toMatch(/begin;\s*create or replace function _realtime\.cousj_tenant_guard/);
    expect(block).toMatch(/end \$\$;\s*commit;/);
  });

  it('refuses a Realtime limit that is not an int4 before it touches the database tenant row', () => {
    const repo = origin();
    const bad = JSON.parse(read('infra/realtime/tenant.json')) as {
      environments: { staging: { tenant: Record<string, number> } };
    };
    bad.environments.staging.tenant['max_events_per_second'] = 99999999999;
    const a = repo.commit('A', { 'infra/realtime/tenant.json': JSON.stringify(bad) });
    const h = deployHost();
    const run = h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir });
    expect(run.status).toBe(1);
    expect(run.out).toContain('the staging limits could not be read');
    expect(readFileSync(join(h.root, 'stdin.log'), 'utf8')).not.toContain('cousj_tenant_guard');
  });

  it('stops with its own message, and starts nothing, when psql cannot read the Realtime tables', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    writeFileSync(join(h.root, 'realtime-psql-fails'), '');
    const run = h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir });
    expect(run.status).toBe(1);
    expect(run.out).toContain('could not read the Realtime tables from the database');
    expect(readFileSync(h.log, 'utf8')).not.toContain('up -d --wait realtime');
    expect(readFileSync(join(h.root, 'stdin.log'), 'utf8')).not.toContain('schema_migrations');
  });

  // A migration inserts into storage.buckets, which only the Storage service's own migrations make: on a fresh host
  // the deploy stopped there (found by a fresh install, 24 Dec 2026).
  it('starts Storage before the first migration on a fresh database, and waits for its table', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    writeFileSync(join(h.root, 'storage-absent'), '');
    const run = h.run('deploy.sh', [a], {
      COUSJ_REPO_URL: repo.dir,
      COUSJ_STORAGE_WAIT_SECONDS: '0',
    });
    expect(run.status, run.out).toBe(0);
    const calls = readFileSync(h.log, 'utf8');
    const compose = `releases/${a}/infra/compose/docker-compose.yml`;
    const up = calls.indexOf(`${compose} up -d --wait storage`);
    expect(up).toBeGreaterThan(-1);
    expect(calls.indexOf(`${compose} up -d --wait storage`, up + 1)).toBe(-1);
    expect(calls.indexOf(`${compose} up -d --wait db`)).toBeLessThan(up);
    expect(up).toBeLessThan(calls.indexOf('-U postgres'));
    const asks = calls.split('\n').filter((line) => line.includes("table_schema = 'storage'"));
    expect(asks.length).toBeGreaterThanOrEqual(2);
    // The whole question, pinned: the five columns the migration writes, which Storage adds one migration at a time,
    // and postgres's right to insert, which a later Storage migration grants (a half-made schema answers no).
    expect(asks[0]?.split(' -At -c ')[1]).toBe(
      'select count(*) = 5 ' +
        "and coalesce(has_table_privilege('postgres', to_regclass('storage.buckets'), 'insert'), false) " +
        "from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' " +
        "and column_name in ('id', 'name', 'public', 'file_size_limit', 'allowed_mime_types')",
    );
    expect(calls.indexOf(asks[0] ?? '')).toBeLessThan(up);
    expect(calls.lastIndexOf(asks[asks.length - 1] ?? '')).toBeGreaterThan(up);
  });

  it('leaves Storage alone when its table is already there (a later deploy)', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    const run = h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir });
    expect(run.status, run.out).toBe(0);
    const calls = readFileSync(h.log, 'utf8');
    expect(calls).toContain("table_schema = 'storage'");
    expect(calls).not.toContain('up -d --wait storage');
  });

  it.each([
    ['never make their table', 'storage-stuck', 'Storage did not create storage.buckets'],
    [
      'cannot be asked about',
      'storage-psql-fails',
      'could not read the Storage tables from the database',
    ],
  ])('stops before any migration when the Storage tables %s', (_, marker, message) => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    writeFileSync(join(h.root, 'storage-absent'), '');
    writeFileSync(join(h.root, marker), '');
    const run = h.run('deploy.sh', [a], {
      COUSJ_REPO_URL: repo.dir,
      COUSJ_STORAGE_WAIT_SECONDS: '0',
    });
    expect(run.status).toBe(1);
    expect(run.out).toContain(message);
    expect(readFileSync(join(h.root, 'stdin.log'), 'utf8')).not.toContain('schema_migrations');
    expect(existsSync(join(h.root, 'current'))).toBe(false);
  });

  it('refuses a Storage wait that is not a number of seconds', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    const run = h.run('deploy.sh', [a], {
      COUSJ_REPO_URL: repo.dir,
      COUSJ_STORAGE_WAIT_SECONDS: 'soon',
    });
    expect(run.status).toBe(1);
    expect(run.out).toContain('COUSJ_STORAGE_WAIT_SECONDS must be a number of seconds');
  });

  // A migration's `language sql` function reads auth.sessions, which only Auth's own migrations make, and Postgres
  // checks such a body as it creates it: on a fresh host the deploy stopped there (a fresh install, 24 Dec 2026).
  it('starts Auth before the first migration on a fresh database, and waits for its table', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    writeFileSync(join(h.root, 'auth-absent'), '');
    const run = h.run('deploy.sh', [a], {
      COUSJ_REPO_URL: repo.dir,
      COUSJ_AUTH_WAIT_SECONDS: '0',
    });
    expect(run.status, run.out).toBe(0);
    const calls = readFileSync(h.log, 'utf8');
    const compose = `releases/${a}/infra/compose/docker-compose.yml`;
    const up = calls.indexOf(`${compose} up -d --wait auth`);
    expect(up).toBeGreaterThan(-1);
    expect(calls.indexOf(`${compose} up -d --wait auth`, up + 1)).toBe(-1);
    expect(calls.indexOf(`${compose} up -d --wait db`)).toBeLessThan(up);
    expect(up).toBeLessThan(calls.indexOf('-U postgres'));
    const asks = calls.split('\n').filter((line) => line.includes("to_regclass('auth.sessions')"));
    expect(asks.length).toBeGreaterThanOrEqual(2);
    // The whole question, pinned: the table the function reads, and postgres's right to delete from it, which the
    // function needs when it runs.
    expect(asks[0]?.split(' -At -c ')[1]).toBe(
      "select coalesce(has_table_privilege('postgres', to_regclass('auth.sessions'), 'delete'), false)",
    );
    expect(calls.indexOf(asks[0] ?? '')).toBeLessThan(up);
    expect(calls.lastIndexOf(asks[asks.length - 1] ?? '')).toBeGreaterThan(up);
  });

  it('leaves Auth alone when its table is already there (a later deploy)', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    const run = h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir });
    expect(run.status, run.out).toBe(0);
    const calls = readFileSync(h.log, 'utf8');
    expect(calls).toContain("to_regclass('auth.sessions')");
    expect(calls).not.toContain('up -d --wait auth');
  });

  it.each([
    ['never make their table', 'auth-stuck', 'Auth did not create auth.sessions'],
    [
      'cannot be asked about',
      'auth-psql-fails',
      'could not read the Auth tables from the database',
    ],
  ])('stops before any migration when the Auth tables %s', (_, marker, message) => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    writeFileSync(join(h.root, 'auth-absent'), '');
    writeFileSync(join(h.root, marker), '');
    const run = h.run('deploy.sh', [a], {
      COUSJ_REPO_URL: repo.dir,
      COUSJ_AUTH_WAIT_SECONDS: '0',
    });
    expect(run.status).toBe(1);
    expect(run.out).toContain(message);
    expect(readFileSync(join(h.root, 'stdin.log'), 'utf8')).not.toContain('schema_migrations');
    expect(existsSync(join(h.root, 'current'))).toBe(false);
  });

  it('refuses an Auth wait that is not a number of seconds', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    const run = h.run('deploy.sh', [a], {
      COUSJ_REPO_URL: repo.dir,
      COUSJ_AUTH_WAIT_SECONDS: 'soon',
    });
    expect(run.status).toBe(1);
    expect(run.out).toContain('COUSJ_AUTH_WAIT_SECONDS must be a number of seconds');
  });

  it('changes nothing when the Realtime tables are already there (a later deploy)', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    const run = h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir });
    expect(run.status, run.out).toBe(0);
    const calls = readFileSync(h.log, 'utf8');
    expect(calls).toContain("to_regclass('realtime.messages')");
    expect(calls).not.toContain('up -d --wait realtime');
  });

  it('stops with a clear message, before any migration, when the Realtime tables never come', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    writeFileSync(join(h.root, 'realtime-absent'), '');
    writeFileSync(join(h.root, 'realtime-stuck'), '');
    const run = h.run('deploy.sh', [a], {
      COUSJ_REPO_URL: repo.dir,
      COUSJ_REALTIME_WAIT_SECONDS: '0',
    });
    expect(run.status).toBe(1);
    expect(run.out).toContain('Realtime did not create realtime.messages');
    expect(run.out).toContain('no previous release: the stack is stopped, its data kept');
    expect(readFileSync(join(h.root, 'stdin.log'), 'utf8')).not.toContain('schema_migrations');
    expect(existsSync(join(h.root, 'current'))).toBe(false);
  });

  it('refuses a wait that is not a number of seconds', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost();
    const run = h.run('deploy.sh', [a], {
      COUSJ_REPO_URL: repo.dir,
      COUSJ_REALTIME_WAIT_SECONDS: 'soon',
    });
    expect(run.status).toBe(1);
    expect(run.out).toContain('COUSJ_REALTIME_WAIT_SECONDS must be a number of seconds');
  });

  // Deploy 50810846294: stage_functions copied only upstream's main and supabase/functions, but the router names
  // /home/deno/functions/deno.jsonc as its import map and our functions import ../../../packages/{push,net,i18n}.
  it('stages the import map and the packages the functions import, so that every import loads', () => {
    const repo = origin();
    const a = repo.commit('A', functionsRuntimeFiles());
    const b = repo.commit('B');
    const h = deployHost();
    const env = { COUSJ_REPO_URL: repo.dir };
    const dataDir = (): string =>
      readFileSync(join(h.root, '.env'), 'utf8').match(/^COUSJ_DATA_DIR=(.*)$/m)?.[1] ?? '';

    expect(h.run('deploy.sh', [a], env).status).toBe(0);
    expect(unloadableImports(dataDir())).toEqual([]);
    // Tests and node_modules of a package are not shipped.
    expect(existsSync(join(dataDir(), 'functions/_packages/push/src/index.ts'))).toBe(true);
    expect(existsSync(join(dataDir(), 'functions/_packages/push/src/expo.test.ts'))).toBe(false);
    expect(existsSync(join(dataDir(), 'functions/_packages/push/node_modules'))).toBe(false);

    // The same check proves itself: with a staged file or the import map gone, it names what would not load.
    rmSync(join(dataDir(), 'functions/_packages/net'), { recursive: true });
    expect(unloadableImports(dataDir()).join('\n')).toContain(
      '_shared/osrm.ts imports ../../../packages/net/src/index.ts: not staged',
    );
    rmSync(join(dataDir(), 'functions/deno.jsonc'));
    expect(unloadableImports(dataDir()).join('\n')).toContain(
      'the import map /home/deno/functions/deno.jsonc is not staged',
    );

    // The rollback stages the previous release's functions the same way (here `up` fails for B).
    writeFileSync(join(h.root, 'docker-fails'), `releases/${b}/.* up -d --wait --remove-orphans\n`);
    expect(h.run('deploy.sh', [b], env).status).toBe(1);
    expect(unloadableImports(dataDir())).toEqual([]);
  });

  it('fails the deploy, and swaps nothing in, when copying the packages fails half way', () => {
    const repo = origin();
    const a = repo.commit('A', functionsRuntimeFiles());
    const h = deployHost();
    // A tar that fails for the packages (a full disk, an unreadable file) and is the real one otherwise.
    writeFileSync(
      join(h.bin, 'tar'),
      '#!/usr/bin/env bash\n[[ "$*" == *--exclude=node_modules* ]] && exit 1\nexec /usr/bin/tar "$@"\n',
    );
    chmodSync(join(h.bin, 'tar'), 0o755);
    const run = h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir });
    expect(run.status).toBe(1);
    expect(run.out).toContain(`the functions of ${a} could not be staged`);
    expect(existsSync(join(h.root, 'current'))).toBe(false);
  });

  it('refuses a release whose functions are missing a package or the import map, before the stack changes', () => {
    for (const missing of [
      'packages/net/src/index.ts',
      'infra/supabase-docker/volumes/functions/deno.jsonc',
    ]) {
      const repo = origin();
      const a = repo.commit('A', { ...functionsRuntimeFiles(), [missing]: null });
      const h = deployHost();
      const run = h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir });
      expect(run.status).toBe(1);
      expect(run.out).toContain('the functions cannot be staged');
      expect(existsSync(join(h.root, 'current'))).toBe(false);
    }
  });

  it('refuses a secret that could end its quotes, before psql runs', () => {
    const repo = origin();
    const a = repo.commit('A');
    const h = deployHost({ BAN_HASH_KEY: '"abc\'; drop table x; --"' });
    const run = h.run('deploy.sh', [a], { COUSJ_REPO_URL: repo.dir });
    expect(run.status).toBe(1);
    expect(run.out).toContain('BAN_HASH_KEY must hold letters, digits and ._~+/=- only');
    expect(readFileSync(join(h.root, 'stdin.log'), 'utf8')).not.toContain('drop table');
  });
});

describe('host-audit.sh: who may sign in over SSH (01 §5.4.3)', () => {
  const allowed = (sshdOutput: string): string =>
    host(stagingEnv(), {
      docker: 'exit 0',
      sshd: `printf '%b' '${sshdOutput}'`,
      systemctl: 'exit 0',
    }).run('host-audit.sh').out;
  const line = 'ssh: only deploy and admin may sign in';

  it('passes deploy and admin as sshd prints them: one line per name, or one line for both', () => {
    expect(allowed('allowusers deploy\\nallowusers admin\\n')).toContain(`PASS ${line}`);
    expect(allowed('allowusers deploy admin\\n')).toContain(`PASS ${line}`);
  });

  it('fails a third user, a missing one and no AllowUsers at all', () => {
    for (const out of [
      'allowusers deploy\\nallowusers admin\\nallowusers ubuntu\\n',
      'allowusers deploy\\n',
      'permitrootlogin no\\n',
    ]) {
      expect(allowed(out)).toContain(`FAIL ${line}`);
    }
  });
});

describe('host-audit.sh: what deploy may run with sudo (01 §5.4.3; 09 §5.7)', () => {
  const line = 'sudo lets deploy run deploy.sh, log-scan.sh and the demo reset only';
  const deploy = '    (root) NOPASSWD: /opt/cousj/bin/deploy.sh';
  const reset = '    (root) NOPASSWD: /opt/cousj/bin/demo-reset.sh reset';
  const audit = (...rules: string[]): string =>
    host(stagingEnv(), {
      docker: 'exit 0',
      sshd: 'exit 0',
      systemctl: 'exit 0',
      sudo: `printf '%s\\n' 'User deploy may run the following commands on host:' ${rules
        .map((rule) => `'${rule}'`)
        .join(' ')}`,
    }).run('host-audit.sh').out;

  it('passes deploy.sh alone, and deploy.sh with the demo reset of the nightly key', () => {
    expect(audit(deploy)).toContain(`PASS ${line}`);
    expect(audit(deploy, reset)).toContain(`PASS ${line}`);
    expect(audit(reset, deploy)).toContain(`PASS ${line}`);
  });

  // The nightly log search and the nightly reset each add one rule; a host may have neither, one or both.
  const search = '    (root) NOPASSWD: /opt/cousj/bin/log-scan.sh ""';

  it.each([
    ['deploy.sh alone', [deploy]],
    ['deploy.sh and the log search', [deploy, search]],
    ['deploy.sh and the demo reset', [deploy, reset]],
    ['all three', [deploy, search, reset]],
    ['all three in another order', [reset, search, deploy]],
  ])('passes %s', (_, rules) => {
    expect(audit(...rules)).toContain(`PASS ${line}`);
  });

  it.each([
    ['a fourth rule beside all three', [deploy, search, reset, '    (root) NOPASSWD: /bin/bash']],
    ['the reset rule twice', [deploy, reset, reset]],
    ['both extra rules without deploy.sh', [search, reset]],
  ])('fails %s', (_, rules) => {
    expect(audit(...rules)).toContain(`FAIL ${line}`);
  });

  it('fails any other rule, the demo reset with any argument, and no deploy rule at all', () => {
    for (const rules of [
      [deploy, '    (root) NOPASSWD: /opt/cousj/bin/demo-reset.sh'],
      [deploy, reset, '    (root) NOPASSWD: /usr/bin/docker'],
      [deploy, '    (ALL) NOPASSWD: ALL'],
      [deploy, deploy],
      [reset],
    ]) {
      expect(audit(...rules), rules.join(' | ')).toContain(`FAIL ${line}`);
    }
  });
});

describe(
  'deploy.sh: the host scripts and timers update themselves (01 §5.4.2, §6.3; B16b)',
  { timeout: RUN_MS },
  () => {
    const UNIT_TEXT = (extra: string): string =>
      `[Service]\nType=oneshot\nExecStart=/bin/true\n${extra}\n`;
    const TIMER_TEXT = (extra: string): string =>
      `[Timer]\n${extra}\n[Install]\nWantedBy=timers.target\n`;
    const SCRIPT = (marker: string): string => `#!/usr/bin/env bash\n# ${marker}\nexit 0\n`;
    const backupUnits = (when: string): Record<string, string> => ({
      'infra/scripts/backup.sh': SCRIPT('backup'),
      'infra/systemd/cousj-backup.service': UNIT_TEXT(''),
      'infra/systemd/cousj-backup.timer': TIMER_TEXT(`OnCalendar=${when}`),
    });
    const dnsUnits: Record<string, string> = {
      'infra/systemd/cousj-dns-update.service': UNIT_TEXT(''),
      'infra/systemd/cousj-dns-update.timer': TIMER_TEXT('OnUnitActiveSec=5min'),
    };

    /** A host with a stub Docker and a stub systemctl, which logs its arguments and fails on a listed pattern. */
    function setup(): { h: Host; units: string; systemctlFails: string; calls: () => string } {
      const root = mkdtempSync(join(tmpdir(), 'cousj-selfupdate-'));
      const units = join(root, 'units');
      mkdirSync(units);
      const h = host(
        stagingEnv({
          COUSJ_DATA_DIR: join(root, 'data'),
          REALTIME_TENANT_MAX_CONCURRENT_USERS: '',
        }),
        {
          docker: [
            'if [[ "$*" == "compose version --short" ]]; then echo 2.30.1; exit 0; fi',
            ...DOCKER_RUN_STUB,
            ...REALTIME_STUB,
            ...STORAGE_STUB,
            ...AUTH_STUB,
            'echo "docker $*" >> "$COUSJ_ROOT/calls.log"',
            'input="$(cat)"; printf "%s\\n" "$input" >> "$COUSJ_ROOT/stdin.log"',
            ...BAN_GUARD_STUB,
            'exit 0',
          ].join('\n'),
          // Logs the swaps, then does them, so a test can see how the bin link changes.
          mv: [
            'echo "mv $*" >> "$COUSJ_ROOT/mv.log"',
            // A listed swap fails once: the rollback's own swap must work.
            'if [[ -s "$COUSJ_ROOT/mv-fails" ]] && grep -qEf "$COUSJ_ROOT/mv-fails" <<<"$*"; then : >"$COUSJ_ROOT/mv-fails"; exit 1; fi',
            'PATH=/usr/bin:/bin exec mv "$@"',
          ].join('\n'),
          systemctl: [
            'echo "systemctl $*" >> "$COUSJ_ROOT/calls.log"',
            'if [[ -s "$COUSJ_ROOT/systemctl-fails" ]] && grep -qEf "$COUSJ_ROOT/systemctl-fails" <<<"$*"; then exit 1; fi',
            'exit 0',
          ].join('\n'),
        },
      );
      return {
        h,
        units,
        systemctlFails: join(h.root, 'systemctl-fails'),
        calls: () => (existsSync(h.log) ? readFileSync(h.log, 'utf8') : ''),
      };
    }
    const link = (h: Host): string => readlinkSync(join(h.root, 'bin'));
    const runDeploy = (h: Host, repo: { dir: string }, sha: string, units: string) =>
      h.run('deploy.sh', [sha], { COUSJ_REPO_URL: repo.dir, COUSJ_SYSTEMD_DIR: units });

    it('installs the allowlisted scripts and the units whose script it has, then updates only what changed', () => {
      const repo = origin();
      const a = repo.commit('A', { ...dnsUnits, ...backupUnits('*-*-* 00:30:00 UTC') });
      const { h, units, calls } = setup();
      // The first copy was put there by hand (runbook step 5): a real folder, not a link.
      mkdirSync(join(h.root, 'bin'));
      writeFileSync(join(h.root, 'bin/first-copy.txt'), 'by hand');

      expect(runDeploy(h, repo, a, units).status).toBe(0);
      const bin = join(h.root, 'bin');
      expect(link(h)).toBe(join(h.root, 'bin-releases', a));
      for (const file of [
        'deploy.sh',
        'dns-update.sh',
        'backup.sh',
        'lib/common.sh',
        'lib/host-install.sh',
      ]) {
        expect(existsSync(join(bin, file)), file).toBe(true);
      }
      // Only the allowlist is copied: not preflight.sh, smoke.sh or anything else of infra/scripts.
      expect(existsSync(join(bin, 'preflight.sh'))).toBe(false);
      expect(existsSync(join(bin, 'smoke.sh'))).toBe(false);
      // Nobody but the owner can write there, and the by-hand copy is kept for a rollback.
      expect(
        spawnSync('find', [join(h.root, 'bin-releases', a), '-perm', '/022'], { encoding: 'utf8' })
          .stdout,
      ).toBe('');
      expect(readFileSync(join(h.root, 'bin-releases/initial/first-copy.txt'), 'utf8')).toBe(
        'by hand',
      );
      // The units whose script exists are installed, enabled and started; restore-drill has no script yet.
      expect(readdirSync(units).sort()).toEqual([
        'cousj-backup.service',
        'cousj-backup.timer',
        'cousj-dns-update.service',
        'cousj-dns-update.timer',
      ]);
      expect(calls()).toContain('systemctl daemon-reload');
      expect(calls()).toContain('systemctl enable --now cousj-dns-update.timer');
      expect(calls()).toContain('systemctl enable --now cousj-backup.timer');
      expect(calls()).not.toContain('restore-drill');

      // B changes the backup time only: the new folder is swapped in, A's is kept, one timer restarts.
      const b = repo.commit('B', backupUnits('*-*-* 01:00:00 UTC'));
      expect(runDeploy(h, repo, b, units).status).toBe(0);
      expect(link(h)).toBe(join(h.root, 'bin-releases', b));
      expect(existsSync(join(h.root, 'bin-releases', a, 'deploy.sh'))).toBe(true);
      expect(readFileSync(join(units, 'cousj-backup.timer'), 'utf8')).toContain('01:00:00');
      const second = calls().slice(calls().indexOf(`releases/${b}/`));
      expect(second).toContain('systemctl try-restart cousj-backup.timer');
      // The link changes with one rename over the old link (never a delete first), so bin is never missing.
      const swaps = readFileSync(join(h.root, 'mv.log'), 'utf8')
        .split('\n')
        .filter((line) => line.includes('bin.next'));
      expect(swaps.at(-1)).toBe(`mv -T ${bin}.next ${bin}`);
      expect(readdirSync(h.root)).not.toContain('bin.next');
      expect(second).not.toContain('try-restart cousj-dns-update.timer');
    });

    it('puts the previous scripts and units back when a step after the swap fails', () => {
      const repo = origin();
      const a = repo.commit('A', { ...dnsUnits, ...backupUnits('*-*-* 00:30:00 UTC') });
      const { h, units, systemctlFails, calls } = setup();
      expect(runDeploy(h, repo, a, units).status).toBe(0);

      // B changes the backup timer and adds restore-drill; enabling restore-drill, the last step, fails.
      const b = repo.commit('B', {
        ...backupUnits('*-*-* 01:00:00 UTC'),
        'infra/scripts/restore-drill.sh': SCRIPT('drill'),
        'infra/systemd/cousj-restore-drill.service': UNIT_TEXT(''),
        'infra/systemd/cousj-restore-drill.timer': TIMER_TEXT('OnCalendar=monthly'),
      });
      writeFileSync(systemctlFails, 'enable --now cousj-restore-drill.timer\n');
      const run = runDeploy(h, repo, b, units);
      expect(run.status).toBe(1);
      expect(run.out).toContain(`rolling back to ${a}`);
      expect(link(h)).toBe(join(h.root, 'bin-releases', a));
      expect(readFileSync(join(units, 'cousj-backup.timer'), 'utf8')).toContain('00:30:00');
      expect(existsSync(join(units, 'cousj-restore-drill.service'))).toBe(false);
      expect(existsSync(join(units, 'cousj-restore-drill.timer'))).toBe(false);
      expect(calls()).toContain('systemctl disable --now cousj-restore-drill.timer');
      // The changed backup timer was restarted once by the install and once more by the rollback.
      expect(calls().split('systemctl try-restart cousj-backup.timer').length - 1).toBe(2);
      expect(readlinkSync(join(h.root, 'current'))).toBe(join(h.root, 'releases', a));
    });

    it('keeps the units an earlier deploy installed when the bin swap itself fails', () => {
      const repo = origin();
      const a = repo.commit('A', { ...dnsUnits, ...backupUnits('*-*-* 00:30:00 UTC') });
      const { h, units, calls } = setup();
      expect(runDeploy(h, repo, a, units).status).toBe(0);
      const b = repo.commit('B', backupUnits('*-*-* 01:00:00 UTC'));
      writeFileSync(join(h.root, 'mv-fails'), '-T .*/bin\\.next .*/bin$\n');
      const run = runDeploy(h, repo, b, units);
      expect(run.status).toBe(1);
      expect(run.out).toContain(`rolling back to ${a}`);
      expect(link(h)).toBe(join(h.root, 'bin-releases', a));
      // A's units are still there: the rollback never replays the notes of A's own install.
      expect(readdirSync(units).sort()).toEqual([
        'cousj-backup.service',
        'cousj-backup.timer',
        'cousj-dns-update.service',
        'cousj-dns-update.timer',
      ]);
      expect(readFileSync(join(units, 'cousj-backup.timer'), 'utf8')).toContain('00:30:00');
      expect(calls()).not.toContain('systemctl disable --now');
    });

    it('puts the first by-hand folder back when the first swap fails, and refuses a bin that is a file', () => {
      const repo = origin();
      const a = repo.commit('A');
      const { h, units } = setup();
      mkdirSync(join(h.root, 'bin'));
      writeFileSync(join(h.root, 'bin/first-copy.txt'), 'by hand');
      writeFileSync(join(h.root, 'mv-fails'), '-T .*/bin\\.next .*/bin$\n');
      expect(runDeploy(h, repo, a, units).status).toBe(1);
      // The folder was moved to initial and the link did not follow; the rollback links bin to it again.
      expect(link(h)).toBe(join(h.root, 'bin-releases/initial'));
      expect(existsSync(join(h.root, 'bin/first-copy.txt'))).toBe(true);

      const other = setup();
      writeFileSync(join(other.h.root, 'bin'), 'not a folder');
      const run = runDeploy(other.h, repo, a, other.units);
      expect(run.status).toBe(1);
      expect(run.out).toContain('is not a folder or a link');
      expect(other.calls()).toBe('');
    });

    it('deploys the same commit twice without touching the folder in use', () => {
      const repo = origin();
      const a = repo.commit('A', { ...dnsUnits });
      const { h, units } = setup();
      expect(runDeploy(h, repo, a, units).status).toBe(0);
      writeFileSync(join(h.root, 'bin-releases', a, 'marker.txt'), 'kept');
      expect(runDeploy(h, repo, a, units).status).toBe(0);
      expect(link(h)).toBe(join(h.root, 'bin-releases', a));
      expect(readFileSync(join(h.root, 'bin-releases', a, 'marker.txt'), 'utf8')).toBe('kept');
    });

    it("installs this repository's own host scripts and units: they pass their own allowlist", () => {
      // The whole real tree, every file of infra/scripts/lib and infra/systemd and every host script that exists, copied
      // into a release: the allowlists, bash -n and the unit pairs hold for what main ships. A new file under lib/
      // that no list names (backup.sh and gen-values.sh were missed once) makes this test red, not the first deploy.
      const real: Record<string, string> = {};
      // Only the host scripts: the fixture's own preflight.sh and smoke.sh stay (the real ones need a real host).
      const hostScripts = [
        'deploy.sh',
        'dns-update.sh',
        'backup.sh',
        'restore.sh',
        'restore-drill.sh',
        'demo-reset.sh',
      ];
      const scripts = hostScripts.filter((f) => existsSync(join(SCRIPTS, f)));
      for (const file of scripts)
        real[`infra/scripts/${file}`] = readFileSync(join(SCRIPTS, file), 'utf8');
      for (const file of readdirSync(join(SCRIPTS, 'lib'))) {
        real[`infra/scripts/lib/${file}`] = readFileSync(join(SCRIPTS, 'lib', file), 'utf8');
      }
      for (const unit of readdirSync(join(repoRoot, 'infra/systemd'))) {
        real[`infra/systemd/${unit}`] = readFileSync(join(repoRoot, 'infra/systemd', unit), 'utf8');
      }
      const repo = origin();
      const a = repo.commit('A', real);
      const { h, units } = setup();
      const run = runDeploy(h, repo, a, units);
      expect(run.status, run.out).toBe(0);
      // A unit pair is installed when the script its service runs exists in the release.
      const pairs: Record<string, string> = {
        'cousj-dns-update': 'dns-update.sh',
        'cousj-backup': 'backup.sh',
        'cousj-restore-drill': 'restore-drill.sh',
      };
      const want = Object.entries(pairs)
        .filter(([, script]) => scripts.includes(script))
        .flatMap(([unit]) => [`${unit}.service`, `${unit}.timer`])
        .sort();
      expect(readdirSync(units).sort()).toEqual(want);
      expect(statSync(join(h.root, 'bin/deploy.sh')).mode & 0o111).not.toBe(0);
      // The lib files a host script sources are installed with it; the ones only a checkout uses are not.
      expect(existsSync(join(h.root, 'bin/lib/backup.sh'))).toBe(true);
      expect(existsSync(join(h.root, 'bin/lib/gen-values.sh'))).toBe(false);
    });

    // A link that points outside the release folder never reaches the check: tar saves it as a plain file. One that
    // points inside survives the unpacking, and the check refuses it.
    it.each([
      [
        'a file outside the unit allowlist',
        { 'infra/systemd/cousj-evil.service': UNIT_TEXT('') },
        'cousj-evil.service',
      ],
      [
        'a file outside the lib allowlist',
        { 'infra/scripts/lib/evil.sh': SCRIPT('evil') },
        'lib/evil.sh',
      ],
      [
        'a service without its timer',
        { 'infra/systemd/cousj-dns-update.service': UNIT_TEXT('') },
        'cousj-dns-update',
      ],
      [
        'a script that is a link',
        { 'infra/scripts/dns-update.sh': { symlink: 'deploy.sh' } },
        'dns-update.sh',
      ],
      [
        'a unit that is a link',
        {
          'infra/systemd/cousj-dns-update.timer': { symlink: 'cousj-dns-update.service' },
          'infra/systemd/cousj-dns-update.service': UNIT_TEXT(''),
        },
        'cousj-dns-update.timer',
      ],
      ['a script with a syntax error', { 'infra/scripts/backup.sh': 'if then\n' }, 'backup.sh'],
      ['a release without deploy.sh', { 'infra/scripts/deploy.sh': null }, 'deploy.sh'],
      ['a release without lib/backup.sh', { 'infra/scripts/lib/backup.sh': null }, 'lib/backup.sh'],
      [
        'a checkout-only lib file that is a link',
        { 'infra/scripts/lib/gen-values.sh': { symlink: 'common.sh' } },
        'lib/gen-values.sh',
      ],
      [
        'a checkout-only lib file with a syntax error',
        { 'infra/scripts/lib/gen-values.sh': 'if then\n' },
        'lib/gen-values.sh',
      ],
    ] as [string, Record<string, ReleaseFile | null>, string][])(
      'refuses %s before it touches the stack or the host',
      (_label, extra, named) => {
        const repo = origin();
        const a = repo.commit('A', extra);
        const { h, units, calls } = setup();
        const run = runDeploy(h, repo, a, units);
        expect(run.status).toBe(1);
        expect(run.out).toContain(named);
        expect(run.out).toContain('refusing to install');
        // No Docker call, no new bin folder, no stage leftover, no unit.
        expect(calls()).toBe('');
        expect(existsSync(join(h.root, 'bin'))).toBe(false);
        const leftovers = existsSync(join(h.root, 'bin-releases'))
          ? readdirSync(join(h.root, 'bin-releases'))
          : [];
        expect(leftovers).toEqual([]);
        expect(readdirSync(units)).toEqual([]);
      },
    );
  },
);

describe('infra/systemd: the timers and services (01 §6.3; B16b)', () => {
  const dir = join(repoRoot, 'infra/systemd');
  const unit = (name: string): string => readFileSync(join(dir, name), 'utf8');

  it('holds exactly the six allowlisted units', () => {
    expect(readdirSync(dir).sort()).toEqual([
      'cousj-backup.service',
      'cousj-backup.timer',
      'cousj-dns-update.service',
      'cousj-dns-update.timer',
      'cousj-restore-drill.service',
      'cousj-restore-drill.timer',
    ]);
  });

  it('runs DNS every 5 minutes, the backup at 00:30 UTC (02:30 Beirut) and the drill monthly', () => {
    expect(unit('cousj-dns-update.timer')).toMatch(/^OnUnitActiveSec=5min$/m);
    expect(unit('cousj-backup.timer')).toMatch(/^OnCalendar=\*-\*-\* 00:30:00 UTC$/m);
    expect(unit('cousj-backup.timer')).toMatch(/^Persistent=true$/m);
    expect(unit('cousj-backup.service')).toMatch(/^TimeoutStartSec=3h$/m);
    expect(unit('cousj-restore-drill.timer')).toMatch(/^OnCalendar=\*-\*-01 05:00:00 UTC$/m);
    expect(unit('cousj-restore-drill.timer')).toMatch(/^Persistent=true$/m);
    expect(unit('cousj-dns-update.timer')).toMatch(/^OnBootSec=2min$/m);
    // After a long downtime both persistent timers fire at boot: the drill must wait for the backup.
    expect(unit('cousj-restore-drill.service')).toMatch(/^After=.*\bcousj-backup\.service\b/m);
  });

  it('runs each script from /opt/cousj/bin as a root one-shot with no token on a command line', () => {
    for (const name of ['dns-update', 'backup', 'restore-drill']) {
      const text = unit(`cousj-${name}.service`);
      expect(text).toMatch(/^Type=oneshot$/m);
      expect(text).toMatch(new RegExp(`^ExecStart=/opt/cousj/bin/${name}\\.sh$`, 'm'));
      expect(text).toMatch(/^NoNewPrivileges=true$/m);
      expect(text).toMatch(/^PrivateTmp=true$/m);
      expect(text).toMatch(/^ProtectHome=true$/m);
      expect(text).not.toMatch(/TOKEN|PASSWORD|KEY/);
      expect(unit(`cousj-${name}.timer`)).toMatch(/^WantedBy=timers\.target$/m);
    }
  });

  it('passes systemd-analyze verify and parses its calendars', () => {
    // verify wants the ExecStart files to exist: copy the units beside stub scripts and point them there.
    const scratch = mkdtempSync(join(tmpdir(), 'cousj-units-'));
    const stubs = join(scratch, 'bin');
    mkdirSync(stubs);
    const files: string[] = [];
    for (const name of readdirSync(dir)) {
      const text = unit(name).replaceAll('/opt/cousj/bin', stubs);
      const target = join(scratch, name);
      writeFileSync(target, text);
      files.push(target);
      for (const m of text.matchAll(/^ExecStart=(\S+)$/gm)) {
        writeFileSync(m[1] as string, '#!/bin/sh\nexit 0\n');
        chmodSync(m[1] as string, 0o755);
      }
    }
    const verify = spawnSync('systemd-analyze', ['verify', '--man=no', ...files], {
      encoding: 'utf8',
    });
    // The runner's own system units may warn too (CPUAccounting= on a CI image): only lines about our files count.
    const ours = `${verify.stdout}${verify.stderr}`
      .split('\n')
      .filter((line) => line.includes(scratch));
    expect(ours).toEqual([]);
    expect(verify.status).toBe(0);
    for (const when of ['*-*-* 00:30:00 UTC', '*-*-01 05:00:00 UTC']) {
      expect(spawnSync('systemd-analyze', ['calendar', when], { encoding: 'utf8' }).status).toBe(0);
    }
  });
});

describe('host-audit.sh: the sudo settings of deploy (01 §5.4.3; B16a)', () => {
  const line = 'sudo settings for deploy are the stock ones';
  const audit = (...above: string[]): string => {
    const h = host(stagingEnv(), { docker: 'exit 0', sshd: 'exit 0', systemctl: 'exit 0' });
    const listing = join(h.root, 'sudo-l');
    writeFileSync(
      listing,
      [
        ...above,
        'User deploy may run the following commands on staging:',
        '    (root) NOPASSWD: /opt/cousj/bin/deploy.sh',
        '',
      ].join('\n'),
    );
    writeFileSync(
      join(h.bin, 'sudo'),
      `#!/usr/bin/env bash\n[[ "$*" == '-l -U deploy' ]] && cat '${listing}'\n`,
    );
    chmodSync(join(h.bin, 'sudo'), 0o755);
    return h.run('host-audit.sh').out;
  };
  const header = 'Matching Defaults entries for deploy on staging:';
  // As sudo 1.9.15 prints the lines of Ubuntu 24.04's own /etc/sudoers.
  const path =
    'secure_path=/usr/local/sbin\\:/usr/local/bin\\:/usr/sbin\\:/usr/bin\\:/sbin\\:/bin\\:/snap/bin';
  const stock = `    env_reset, mail_badpass, ${path}, use_pty`;

  it('passes Ubuntu 24.04 as installed', () => {
    expect(audit(header, stock, '')).toContain(`PASS ${line}`);
  });

  it('fails any other setting, and a listing it cannot read', () => {
    for (const above of [
      [],
      [header, `${stock}, setenv`, ''],
      [header, `${stock}, !env_reset`, ''],
      [header, `${stock}, env_keep+=BASH_ENV`, ''],
      [header, `${stock}, env_file=/tmp/env`, ''],
      [header, '    env_reset, mail_badpass, use_pty', ''],
      [header, `    env_reset, secure_path=/tmp\\:/usr/bin`, ''],
      [header, `    env_reset, ${path}\\:/home/deploy/bin`, ''],
      [
        header,
        stock,
        '',
        'Runas and Command-specific defaults for deploy:',
        '    Defaults>root setenv',
        '',
      ],
      ['Sorry, a line this audit does not know', header, stock, ''],
      [header, `${stock}, exempt_group=deploy`, ''],
      [header, `${stock}, !secure_path`, ''],
      [header, `    env_reset, ${path}\\:`, ''],
      [header, `    env_reset, ${path}\\:/opt/x`, ''],
    ]) {
      expect(audit(...above), above.join(' | ')).toContain(`FAIL ${line}`);
    }
  });
});

describe('host-audit.sh: published ports (01 §5.4.3)', () => {
  const audit = (ports: string): string => {
    const h = host(stagingEnv(), {
      docker: `if [[ "$*" == *Ports* ]]; then printf '%b' '${ports}'; fi`,
      sshd: 'exit 0',
      systemctl: 'exit 0',
    });
    return h.run('host-audit.sh').out;
  };

  it("passes Caddy's 80 and 443 and loopback ports", () => {
    expect(
      audit(
        'cousj-caddy-1\\t0.0.0.0:80->80/tcp, [::]:80->80/tcp, 0.0.0.0:443->443/tcp, 443/udp\\n' +
          'cousj-studio-1\\t127.0.0.1:3000->3000/tcp\\ncousj-db-1\\t5432/tcp\\n',
      ),
    ).toContain('PASS docker: no public port but 80 and 443');
  });

  it("refuses a range, another container's 80, Caddy's UDP and a specific public address", () => {
    const out = audit(
      'cousj-evil-1\\t127.0.0.1:1->1/tcp, 0.0.0.0:80->80/tcp\\n' +
        'cousj-meta-1\\t0.0.0.0:8080-8081->8080-8081/tcp\\n' +
        'cousj-caddy-1\\t0.0.0.0:443->443/udp\\ncousj-rest-1\\t10.0.0.5:3000->3000/tcp\\n',
    );
    expect(out).toContain('FAIL docker: public ports:');
    for (const bad of [
      'cousj-evil-1 0.0.0.0:80->80/tcp',
      'cousj-meta-1 0.0.0.0:8080-8081->8080-8081/tcp',
      'cousj-caddy-1 0.0.0.0:443->443/udp',
      'cousj-rest-1 10.0.0.5:3000->3000/tcp',
    ]) {
      expect(out).toContain(bad);
    }
  });
});

describe('host-audit.sh: the bin link (01 §5.4.2; B16b)', () => {
  it('looks inside the folder /opt/cousj/bin links to', () => {
    const h = host(stagingEnv(), { docker: 'exit 0', sshd: 'exit 0', systemctl: 'exit 0' });
    const target = join(h.root, 'bin-releases/abc');
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, 'deploy.sh'), '#!/usr/bin/env bash\n');
    chmodSync(join(target, 'deploy.sh'), 0o777);
    symlinkSync(target, join(h.root, 'bin'));
    // The runner is not root, so the check fails either way: what matters is that it names the file inside.
    const out = h.run('host-audit.sh', [], { COUSJ_BIN_DIR: join(h.root, 'bin') }).out;
    expect(out).toContain(`FAIL writable by others or not root's:`);
    expect(out).toContain(join(h.root, 'bin/deploy.sh'));
  });
});

describe('host-audit.sh: what deploy may run through sudo (01 §5.4.3; B17)', () => {
  const line = 'sudo lets deploy run deploy.sh, log-scan.sh and the demo reset only';
  const audit = (...rules: string[]): string => {
    const h = host(stagingEnv(), { docker: 'exit 0', sshd: 'exit 0', systemctl: 'exit 0' });
    const listing = join(h.root, 'sudo-l');
    writeFileSync(
      listing,
      ['User deploy may run the following commands on staging:', ...rules, ''].join('\n'),
    );
    // Answers only the question the audit must ask: the rules of `deploy`, not of whoever runs it.
    writeFileSync(
      join(h.bin, 'sudo'),
      `#!/usr/bin/env bash\n[[ "$*" == '-l -U deploy' ]] && cat '${listing}'\n`,
    );
    chmodSync(join(h.bin, 'sudo'), 0o755);
    return h.run('host-audit.sh', [], { COUSJ_BIN_DIR: '/opt/cousj/bin' }).out;
  };
  const deploy = '    (root) NOPASSWD: /opt/cousj/bin/deploy.sh';
  // As sudo 1.9 prints a rule that allows no argument.
  const search = '    (root) NOPASSWD: /opt/cousj/bin/log-scan.sh ""';

  it('passes deploy.sh alone, and with the log search in either order', () => {
    expect(audit(deploy)).toContain(`PASS ${line}`);
    expect(audit(deploy, search)).toContain(`PASS ${line}`);
    expect(audit(search, deploy)).toContain(`PASS ${line}`);
  });

  it('fails any third or different rule', () => {
    for (const rules of [
      [],
      [search],
      [deploy, deploy],
      [deploy, search, '    (root) NOPASSWD: /usr/bin/docker'],
      [deploy, '    (root) NOPASSWD: /opt/cousj/bin/log-scan.sh'],
      [deploy, '    (root) NOPASSWD: /opt/cousj/bin/log-scan.sh *'],
      [deploy, '    (ALL) NOPASSWD: /opt/cousj/bin/log-scan.sh ""'],
      [deploy, '    (root) NOPASSWD: /tmp/log-scan.sh ""'],
      [deploy, '    (root) NOPASSWD: /opt/cousj/bin/demo-reset.sh'],
      [`${deploy}, /bin/bash`],
      ['    (ALL) NOPASSWD: ALL'],
      [deploy, search, '    (root) PASSWD: /bin/bash'],
    ]) {
      expect(audit(...rules), rules.join(' | ')).toContain(`FAIL ${line}`);
    }
  });
});

describe('dns-update.sh (01 §5.6.3)', () => {
  const token = '0123abcd-0000-4000-8000-00000000abcd';
  const curl = (answer: string, log: string): string =>
    `echo "argv: $*" >> "${log}"; cat >> "${log}"; printf '${answer}'`;

  it('sends the token on curl standard input only, never on its command line', () => {
    const scratch = mkdtempSync(join(tmpdir(), 'cousj-curl-'));
    const calls = join(scratch, 'curl.log');
    const h = host(stagingEnv({ DUCKDNS_TOKEN: token }), { curl: curl('OK', calls) });
    const { status, out } = h.run('dns-update.sh');
    expect(status).toBe(0);
    const logged = readFileSync(calls, 'utf8');
    const argv = logged.split('\n').find((line) => line.startsWith('argv: ')) ?? '';
    expect(argv).toBe('argv: -sS --max-time 20 --config -');
    expect(logged).toContain(`domains=cousj-staging&token=${token}&ip=`);
    expect(out).not.toContain(token);
  });

  it('fails on a refused update, a bad token or a name that is not DuckDNS, printing no token', () => {
    const scratch = mkdtempSync(join(tmpdir(), 'cousj-curl-'));
    const calls = join(scratch, 'curl.log');
    const refused = host(stagingEnv({ DUCKDNS_TOKEN: token }), { curl: curl('KO', calls) }).run(
      'dns-update.sh',
    );
    expect(refused.status).toBe(1);
    expect(refused.out).toContain('DuckDNS refused the update');
    expect(refused.out).not.toContain(token);
    expect(host(stagingEnv({ DUCKDNS_TOKEN: 'not-a-token' })).run('dns-update.sh').out).toContain(
      'DUCKDNS_TOKEN is empty or not a DuckDNS token',
    );
    expect(
      host(stagingEnv({ DUCKDNS_TOKEN: token, PUBLIC_BASE_DOMAIN: 'cousj.example.test' })).run(
        'dns-update.sh',
      ).out,
    ).toContain('PUBLIC_BASE_DOMAIN is not a <name>.duckdns.org name');
  });
});

// B23, 02 §14.6 (T-SEED): a production host refuses demo data. The database answers through private.production_guard().
describe(
  'the production guard in preflight.sh and smoke.sh (02 §14.6)',
  { timeout: RUN_MS },
  () => {
    // `running` is what `compose ps` prints for db; `exists` and `rules` are psql's two answers.
    const database = (running: string, exists: string, rules: string, status = 0): string => `
case "$*" in
  *" ps "*) printf '%s' '${running}' ;;
  *to_regprocedure*) echo '${exists}' ;;
  *production_guard*) echo '${rules}'; exit ${String(status)} ;;
  *) exit 1 ;;
esac`;
    const run = (script: string, appEnv: string, docker: string): string =>
      host(stagingEnv({ APP_ENV: appEnv }), { curl: 'exit 1', docker }).run(script).out;
    const refused = 'the production database holds demo data or a demo setting';

    it('preflight refuses a seeded production database, naming the rules only', () => {
      const out = run('preflight.sh', 'production', database('abc', 't', 'demo_profile:40'));
      expect(out).toContain(`${refused} (demo_profile:40)`);
    });

    it('preflight accepts a clean one, one not started yet and one without the guard yet', () => {
      for (const docker of [
        database('abc', 't', 'none'),
        database('', 't', 'demo_profile:40'),
        database('abc', 'f', 'demo_profile:40'),
      ]) {
        expect(run('preflight.sh', 'production', docker)).not.toContain('production database');
      }
    });

    it('preflight refuses when the running database cannot be asked', () => {
      for (const docker of [database('abc', 't', '', 1), database('abc', '', 'none'), 'exit 1']) {
        expect(run('preflight.sh', 'production', docker)).toContain(
          'the production database could not be checked for demo data',
        );
      }
    });

    // deploy.sh writes the database settings after preflight: a stale one must not stop the deploy that corrects it.
    it('preflight asks about the data only; smoke asks about the settings too', () => {
      const log = join(mkdtempSync(join(tmpdir(), 'cousj-guard-')), 'args.log');
      const docker = `printf '%s\\n' "$*" >> '${log.split('\\').join('/')}'\n${database('abc', 't', 'none')}`;
      run('preflight.sh', 'production', docker);
      expect(readFileSync(log, 'utf8')).toContain('from private.production_guard(false)');
      run('smoke.sh', 'production', docker);
      expect(readFileSync(log, 'utf8')).toContain('from private.production_guard()');
    });

    it('preflight refuses the demo tenant and demo domains in the environment file', () => {
      const out = host(
        stagingEnv({
          APP_ENV: 'production',
          AUTH_ALLOWED_TIDS: '11111111-1111-4111-8111-111111111111',
          AUTH_ALLOWED_EMAIL_DOMAINS: 'usj.edu.lb,NET.demo.usj.test',
        }),
        { curl: 'exit 1', docker: database('', 't', 'none') },
      ).run('preflight.sh').out;
      expect(out).toContain('production must not allow the demo tenant (AUTH_ALLOWED_TIDS)');
      expect(out).toContain('production must not allow a demo domain (AUTH_ALLOWED_EMAIL_DOMAINS)');
    });

    // A demo domain is demo.usj.test itself or anything under it, wherever it stands in the list.
    it.each([
      ['demo.usj.test', true],
      ['usj.edu.lb,DEMO.usj.test', true],
      ['net.demo.usj.test,usj.edu.lb', true],
      ['usj.edu.lb', false],
      ['mydemo.usj.test', false],
      ['demo.usj.test.example', false],
      ['demoxusj.test', false],
    ])('preflight reads %s as holding a demo domain: %s', (domains, refusedForIt) => {
      const out = host(stagingEnv({ APP_ENV: 'production', AUTH_ALLOWED_EMAIL_DOMAINS: domains }), {
        curl: 'exit 1',
        docker: database('', 't', 'none'),
      }).run('preflight.sh').out;
      expect(out.includes('production must not allow a demo domain')).toBe(refusedForIt);
    });

    it('preflight does not ask on staging, which holds the demo data', () => {
      const out = run('preflight.sh', 'staging', database('abc', 't', 'demo_profile:40'));
      expect(out).toContain('preflight: OK');
    });

    it('smoke fails a production database with demo data, and any answer but none', () => {
      for (const rules of ['demo_profile:40', '']) {
        const out = run('smoke.sh', 'production', database('abc', 't', rules));
        expect(out).toContain(`FAIL ${refused}`);
      }
      expect(run('smoke.sh', 'production', database('abc', 't', 'none'))).toContain(
        'PASS no demo data or demo setting in the production database',
      );
      expect(run('smoke.sh', 'staging', database('abc', 't', 'demo_profile:40'))).not.toContain(
        'demo data',
      );
    });
  },
);

// Its tests run smoke.sh up to six times each; the same limit as the whole-run deploy tests (RUN_MS, above).
describe('smoke.sh (01 §5.4.5)', { timeout: RUN_MS }, () => {
  // smoke.sh's release is the folder it runs from: here the repository itself.
  const releaseName = basename(repoRoot);
  // A stub curl that answers like the healthy stack; `broken` names the paths that answer wrongly.
  const healthyCurl = (broken: string[] = []): string => `
url="\${@: -1}"
path="/\${url#https://*/}"
for b in ${broken.map((path) => `'${path}'`).join(' ')}; do [[ "$path" == "$b" ]] && { printf 'HTTP/2 200\\r\\nserver: Caddy\\r\\n\\r\\n'; exit 0; }; done
case "$path" in
  /healthz) printf 'HTTP/2 200\\r\\ncache-control: no-store\\r\\nstrict-transport-security: max-age=31536000\\r\\n\\r\\n{}' ;;
  /rest/v1/) printf 'HTTP/2 401\\r\\n\\r\\n' ;;
  /rest/v1/rpc/get_public_config) [[ "$*" == *"apikey: "* && "$*" == *"-X POST"* ]] && printf 'HTTP/2 200\\r\\n\\r\\n{}' || printf 'HTTP/2 401\\r\\n\\r\\n' ;;
  /functions/v1/push-receipts) printf 'HTTP/2 405\\r\\n\\r\\n{"code":"invalid_input"}' ;;
  /functions/v1/ops-health)
    if [[ "$*" == *"-H @-"* ]] && grep -q '^x-ops-token: .' ; then
      printf 'HTTP/2 503\\r\\n\\r\\n{"ok":false,"env":"staging","version":"%s","checks":{"db":true}}' "\${OPS_VERSION:-${releaseName}}"
    else printf 'HTTP/2 401\\r\\n\\r\\n{"error":"forbidden"}'; fi ;;
  /functions/v1/search-trips|/functions/v1/trip-quote) printf 'HTTP/2 401\\r\\n\\r\\n{"message":"BODYMARKER"}' ;;
  /auth/v1/settings) printf 'HTTP/2 200\\r\\n\\r\\n{"external":{"email":false,"phone":false,"anonymous_users":false,"keycloak":true,"azure":false},"disable_signup":false,"mailer_autoconfirm":false,"phone_autoconfirm":false,"saml_enabled":false,"passkeys_enabled":false}' ;;
  /realms/usj-dev/.well-known/openid-configuration) printf 'HTTP/2 200\\r\\n\\r\\n{"issuer":"https://idp.${DOMAIN}/realms/usj-dev"}' ;;
  *) printf 'HTTP/2 404\\r\\n\\r\\n' ;;
esac`;
  const healthyDocker = `
sql="\${@: -1}"
case "$sql" in
  *private_only*) echo t ;;
  *cousj_tenant_guard*) echo "\${FAKE_GUARD:-1}" ;;
  *app.env*) echo "\${FAKE_APP_ENV:-staging}" ;;
  # Staff MFA: an unset database setting reads as on.
  *staff_mfa_required*) echo "\${FAKE_MFA-on}" ;;
  *has_schema_privilege*) echo 0 ;;
  # The wake check: asked as postgres, the role that calls the functions.
  *"private.call_function"*) [[ "$*" == *"-U postgres"* ]] && printf 'BEGIN\\nwake %s\\nROLLBACK\\n' "\${FAKE_WAKE:-true}" || exit 1 ;;
  # The log-settings query also names auto_explain.log_parameter_max_length, so it is matched first.
  *log_min_duration_statement*) [[ "$*" == *"-U postgres"* ]] && echo "\${FAKE_LOG_SETTINGS:-5,0}" || exit 1 ;;
  *log_parameter_max_length*) echo "\${FAKE_PARAM_LIMITS_ZERO:-2,0}" ;;
  # The reference rows (B23): asked as postgres, the count of active campuses.
  *"from public.campuses"*) [[ "$*" == *"-U postgres"* ]] && echo "\${FAKE_CAMPUSES:-9}" || exit 1 ;;
  *) exit 1 ;;
esac`;

  it('passes a healthy stack', () => {
    const h = host(stagingEnv(), { curl: healthyCurl(), docker: healthyDocker });
    const { status, out } = h.run('smoke.sh');
    expect(out).toContain('smoke: OK');
    expect(out).not.toContain('FAIL');
    expect(status).toBe(0);
  });

  // 06 §4.5 (AC-3): staff MFA is on unless the database setting is exactly off; only production may turn it off.
  it.each([
    ['on', 'staging', 'PASS staff MFA is required', 0],
    ['anything else', 'staging', 'PASS staff MFA is required', 0],
    ['off', 'staging', 'FAIL staff MFA is off (app.staff_mfa_required)', 1],
    ['', 'staging', 'FAIL staff MFA could not be checked', 1],
  ])('reads app.staff_mfa_required = "%s" on %s', (value, appEnv, line, status) => {
    const docker = `FAKE_MFA='${value}'\n${healthyDocker}`;
    const h = host(stagingEnv({ APP_ENV: appEnv }), { curl: healthyCurl(), docker });
    const ran = h.run('smoke.sh');
    expect(ran.out).toContain(line);
    expect(ran.status).toBe(status);
  });

  it('warns about MFA off on production, where 06 §4.5 allows it, without failing on it', () => {
    const docker = `FAKE_MFA=off\n${healthyDocker}`;
    const h = host(stagingEnv({ APP_ENV: 'production' }), { curl: healthyCurl(), docker });
    const { out } = h.run('smoke.sh');
    expect(out).toContain('WARN staff MFA is off (app.staff_mfa_required)');
    expect(out).not.toContain('FAIL staff MFA');
  });

  // B101 (24 Dec 2026): the first search after a deploy met a cold functions runtime (its router loads a function and
  // its imports on the first call; the smoke test called only push-receipts and ops-health). One call each now loads search-trips and trip-quote, as nobody: the publishable key only.
  it('warms search-trips and trip-quote once each, with the publishable key and no member, and never fails on it', () => {
    const log = join(mkdtempSync(join(tmpdir(), 'cousj-curl-')), 'args.log');
    const logging = `printf '%s\\n' "$*" >> '${log.split('\\').join('/')}'\n${healthyCurl()}`;
    const h = host(stagingEnv(), { curl: logging, docker: healthyDocker });
    const { status, out } = h.run('smoke.sh');
    expect(status).toBe(0);
    expect(out).toContain('smoke: OK');
    expect(out).toMatch(/^WARM search-trips answered \d+$/m);
    expect(out).toMatch(/^WARM trip-quote answered \d+$/m);
    // Exactly these lines, and the body of an answer (it carries a marker here) and the key are never printed.
    expect(out.split('\n').filter((l) => l.startsWith('WARM '))).toEqual([
      'WARM search-trips answered 401',
      'WARM trip-quote answered 401',
    ]);
    expect(out).not.toContain(PUBLISHABLE);
    expect(out).not.toContain('BODYMARKER');
    const calls = readFileSync(log, 'utf8').split('\n');
    for (const fn of ['search-trips', 'trip-quote']) {
      const call = calls.filter((c) => c.includes(`/functions/v1/${fn}`));
      expect(call).toHaveLength(1);
      expect(call[0]).toContain('-X POST');
      expect(call[0]).toContain(`apikey: ${PUBLISHABLE}`);
      expect(call[0]).toContain(`Authorization: Bearer ${PUBLISHABLE}`);
      expect(call[0]).not.toMatch(/x-ops-token|cookie/i);
    }
    // After the functions runtime answers, before ops-health asks for its token.
    const at = (needle: string) => calls.findIndex((c) => c.includes(needle));
    expect(at('/functions/v1/search-trips')).toBeGreaterThan(at('/functions/v1/push-receipts'));
    expect(at('/functions/v1/search-trips')).toBeLessThan(at('/functions/v1/ops-health'));
  });

  it('does not fail the smoke test when the warm-up calls fail or hang', () => {
    const failing = `case "\${@: -1}" in */functions/v1/search-trips|*/functions/v1/trip-quote) exit 28 ;; esac\n${healthyCurl()}`;
    const h = host(stagingEnv(), { curl: failing, docker: healthyDocker });
    const { status, out } = h.run('smoke.sh');
    expect(status).toBe(0);
    expect(out).toContain('smoke: OK');
    expect(out).not.toContain('FAIL');
    expect(out).toContain('WARM search-trips answered nothing');
    expect(out).toContain('WARM trip-quote answered nothing');
  });

  // B18c: the console's origin. The CSP is the one sites/console.caddy sends (console-site.test.ts pins it).
  const consoleCsp = (
    /Content-Security-Policy "([^"]*)"/.exec(read('infra/caddy/sites/console.caddy'))?.[1] ?? ''
  )
    .replaceAll('{http.request.uuid}', 'n0nce')
    .replaceAll('{args[0]}', `https://api.${DOMAIN}`)
    .replaceAll('{$CSP_UPGRADE:upgrade-insecure-requests}', 'upgrade-insecure-requests');
  // What the console's origin answers; every other host answers like the healthy stack. `before` runs first.
  type ConsoleAnswer = {
    status?: string;
    hsts?: string;
    csp?: string;
    cspName?: string;
    hstsName?: string;
    body?: readonly string[];
    before?: string;
  };
  const consoleCurl = (answer: ConsoleAnswer): string => {
    const {
      status = '200',
      hsts = 'max-age=31536000; includeSubDomains',
      csp = consoleCsp,
      cspName = 'content-security-policy',
      hstsName = 'strict-transport-security',
      body = ['<!doctype html>'],
      before = '',
    } = answer;
    const lines = [
      `HTTP/2 ${status}`,
      ...(hsts === '' ? [] : [`${hstsName}: ${hsts}`]),
      ...(csp === '' ? [] : [`${cspName}: ${csp}`]),
      '',
      ...body,
    ];
    const printed = lines.map((line) => `'${line.replaceAll("'", `'\\''`)}'`).join(' ');
    return `url="\${@: -1}"
case "$url" in https://console.${DOMAIN}/ | http://console.${DOMAIN}/) ${before}printf '%s\\r\\n' ${printed}; exit 0 ;; esac\n${healthyCurl()}`;
  };
  // A data folder whose live console has files, or none yet (a first deploy).
  const consoleData = (built: boolean): string => {
    const data = mkdtempSync(join(tmpdir(), 'cousj-data-')).split('\\').join('/');
    mkdirSync(join(data, 'console'));
    if (built) writeFileSync(join(data, 'console/index.html'), '<!doctype html>\n');
    return data;
  };
  const consoleSmoke = (
    curl: string,
    data: string,
    { env = {}, wait = '0' }: { env?: Record<string, string>; wait?: string } = {},
  ) =>
    host(stagingEnv({ COUSJ_DATA_DIR: data, ...env }), { curl, docker: healthyDocker }).run(
      'smoke.sh',
      [],
      { SMOKE_WAIT_SECONDS: wait },
    );
  // Each check's line when it passes and when it fails.
  const consoleLines = {
    served: [
      'the console serves its page',
      'the console does not answer 200 (its Caddy site, or the files live now: console-rollback puts the previous ones back)',
    ],
    hsts: ['the console sends HSTS', 'the console sends no HSTS header'],
    csp: [
      'the console CSP allows no unsafe source and no framing',
      'the console has no CSP, or one that allows an unsafe source or framing',
    ],
  } as const;

  it('checks the console: it answers, with HSTS and a CSP with no unsafe source and no framing', () => {
    expect(consoleCsp).toContain("default-src 'none'");
    const { status, out } = consoleSmoke(consoleCurl({}), consoleData(true));
    for (const [line] of Object.values(consoleLines)) expect(out).toContain(`PASS ${line}`);
    expect(out).toContain('smoke: OK');
    expect(status).toBe(0);
  });

  it.each([
    ['answers 404', { status: '404' }, ['served']],
    ['answers 500', { status: '500' }, ['served']],
    ['answers 301', { status: '301' }, ['served']],
    ['sends no HSTS', { hsts: '' }, ['hsts']],
    ['switches HSTS off', { hsts: 'max-age=0; includeSubDomains' }, ['hsts']],
    [
      'only shows an HSTS line in the body',
      { hsts: '', body: ['strict-transport-security: max-age=60'] },
      ['hsts'],
    ],
    ['sends no CSP', { csp: '' }, ['csp']],
    ['only reports its CSP', { cspName: 'content-security-policy-report-only' }, ['csp']],
    [
      'only shows a CSP line in the body',
      { csp: '', body: ["content-security-policy: frame-ancestors 'none'"] },
      ['csp'],
    ],
    [
      "allows 'unsafe-inline'",
      { csp: "script-src 'unsafe-inline'; frame-ancestors 'none'" },
      ['csp'],
    ],
    ["allows 'UNSAFE-EVAL'", { csp: "script-src 'UNSAFE-EVAL'; frame-ancestors 'none'" }, ['csp']],
    [
      "allows 'unsafe-hashes'",
      { csp: "script-src 'unsafe-hashes'; frame-ancestors 'none'" },
      ['csp'],
    ],
    [
      'may be framed',
      { csp: "default-src 'none'; frame-ancestors https://x.example.test" },
      ['csp'],
    ],
    [
      'may be framed by its first rule',
      { csp: "frame-ancestors *; frame-ancestors 'none'" },
      ['csp'],
    ],
    [
      "names a site after 'none'",
      { csp: "frame-ancestors 'none' https://x.example.test" },
      ['csp'],
    ],
    ['names no frame-ancestors', { csp: "default-src 'none'" }, ['csp']],
  ] as const)('fails when the console %s', (_, answer, failed) => {
    const { status, out } = consoleSmoke(consoleCurl(answer), consoleData(true));
    for (const [key, [good, bad]] of Object.entries(consoleLines)) {
      const fails = (failed as readonly string[]).includes(key);
      expect(out).toContain(fails ? `FAIL ${bad}` : `PASS ${good}`);
    }
    expect(out).toContain(`smoke: ${String(failed.length)} check(s) failed`);
    expect(status).toBe(1);
  });

  it('reads the console headers in http mode, however they are capitalised', () => {
    const { status, out } = consoleSmoke(
      consoleCurl({
        hstsName: 'Strict-Transport-Security',
        cspName: 'Content-Security-Policy',
      }).replace('#https://*/', '#http://*/'),
      consoleData(true),
      { env: { EDGE_TLS_MODE: 'http', EDGE_BIND_ADDRESS: '10.20.0.5' } },
    );
    for (const [line] of Object.values(consoleLines)) expect(out).toContain(`PASS ${line}`);
    expect(status).toBe(0);
  });

  // A certificate or the stack may still be coming up: the first answer is a 502, the next one is the page.
  it('waits for a console that is still coming up', () => {
    const marker = join(mkdtempSync(join(tmpdir(), 'cousj-once-')), 'asked')
      .split('\\')
      .join('/');
    const { status, out } = consoleSmoke(
      consoleCurl({
        before: `if [[ ! -e '${marker}' ]]; then : > '${marker}'; printf 'HTTP/2 502\\r\\n\\r\\n'; exit 0; fi; `,
      }),
      consoleData(true),
      { wait: '5' },
    );
    expect(out).toContain('PASS the console serves its page');
    expect(status).toBe(0);
  });

  // deploy.sh installs the console after this test, so a first deploy has no file for Caddy to serve, and its 404
  // carries none of the headers: asking then would fail every first deploy.
  it('does not ask the console for a page before a first deploy has given it files', () => {
    const { status, out } = consoleSmoke(
      consoleCurl({ status: '404', hsts: '', csp: '' }),
      consoleData(false),
    );
    expect(out).toContain('SKIP the console has no files yet');
    for (const line of Object.values(consoleLines).flat()) expect(out).not.toContain(line);
    expect(out).toContain('smoke: OK');
    expect(status).toBe(0);
  });

  it('in http mode calls the bind address on port 80, never TLS, and still passes', () => {
    const log = join(mkdtempSync(join(tmpdir(), 'cousj-curl-')), 'args.log');
    const logging = `printf '%s\\n' "$*" >> '${log.split('\\').join('/')}'\n${healthyCurl().replace('#https://*/', '#http://*/')}`;
    const h = host(stagingEnv({ EDGE_TLS_MODE: 'http', EDGE_BIND_ADDRESS: '10.20.0.5' }), {
      curl: logging,
      docker: healthyDocker,
    });
    const { status, out } = h.run('smoke.sh');
    expect(out).toContain('smoke: OK');
    expect(status).toBe(0);
    const calls = readFileSync(log, 'utf8');
    expect(calls).toContain(`--resolve api.${DOMAIN}:80:10.20.0.5`);
    expect(calls).toContain(`http://api.${DOMAIN}/healthz`);
    expect(calls).not.toMatch(/https:|:443:/);
  });

  it('in the other modes calls port 443 on the bind address, or on this host when none is named', () => {
    for (const [mode, bind, target] of [
      ['', '', '127.0.0.1'],
      ['acme', '', '127.0.0.1'],
      ['files', '10.20.0.5', '10.20.0.5'],
      ['acme', '10.20.0.5', '10.20.0.5'],
    ] as const) {
      const log = join(mkdtempSync(join(tmpdir(), 'cousj-curl-')), 'args.log');
      const logging = `printf '%s\\n' "$*" >> '${log.split('\\').join('/')}'\n${healthyCurl()}`;
      const h = host(stagingEnv({ EDGE_TLS_MODE: mode, EDGE_BIND_ADDRESS: bind }), {
        curl: logging,
        docker: healthyDocker,
      });
      expect(h.run('smoke.sh').status).toBe(0);
      const calls = readFileSync(log, 'utf8');
      expect(calls).toContain(`--resolve api.${DOMAIN}:443:${target}`);
      expect(calls).not.toContain(':80:');
    }
  });

  it('fails when Studio or the Keycloak admin console answers, or pg_net is open', () => {
    const h = host(stagingEnv(), {
      curl: healthyCurl(['/', '/admin/']),
      docker: healthyDocker.replace('echo 0', 'echo 1'),
    });
    const { status, out } = h.run('smoke.sh');
    expect(status).toBe(1);
    expect(out).toContain('FAIL api / answers (Studio and its routes must stay private)');
    expect(out).toContain('FAIL idp /admin/ answers');
    expect(out).toContain('FAIL pg_net is open to members');
    expect(out).toContain('smoke: 3 check(s) failed');
  });

  // 25 Dec 2026: closing pg_net to members had taken the database's own right to call out, and nothing noticed.
  it('fails when the database cannot call its functions, or the question has no answer', () => {
    for (const docker of [
      healthyDocker.replace('${FAKE_WAKE:-true}', 'false'),
      healthyDocker.replace(
        '*"private.call_function"*)',
        '*"private.call_function"*) exit 1 ;; unused)',
      ),
    ]) {
      const h = host(stagingEnv(), { curl: healthyCurl(), docker });
      const { status, out } = h.run('smoke.sh');
      expect(status).toBe(1);
      expect(out).toContain(
        'FAIL the database cannot queue a call to its functions (no push can be sent; a host whose deploy.sh is older than this check needs the release before it deployed first)',
      );
      expect(out).toContain('smoke: 1 check(s) failed');
    }
  });

  it('asks that question inside a transaction it rolls back, so nothing is sent', () => {
    const smoke = read('infra/scripts/smoke.sh');
    expect(smoke).toContain(
      `sql_as postgres "begin; select 'wake ' || (private.call_function('notify-dispatch') is not null); rollback;"`,
    );
  });

  // B16c: Realtime seeds its tenant again at every start; the trigger that keeps the row private must be there.
  it('fails when the trigger that keeps the Realtime tenant private is missing or switched off', () => {
    for (const count of ['0', '']) {
      const h = host(stagingEnv(), {
        curl: healthyCurl(),
        docker: healthyDocker.replace('"${FAKE_GUARD:-1}"', `"${count}"`),
      });
      const { status, out } = h.run('smoke.sh');
      expect(status).toBe(1);
      expect(out).toContain('FAIL Realtime tenant guard trigger is missing or off');
    }
    const healthy = host(stagingEnv(), { curl: healthyCurl(), docker: healthyDocker }).run(
      'smoke.sh',
    );
    expect(healthy.out).toContain(
      'PASS Realtime tenant stays private across restarts (guard trigger on)',
    );
  });

  // 01 §14.1, AR-7: the running Postgres, not only the compose file, must keep bind values out of its logs.
  it('fails when Postgres still logs query parameters (a limit above 0, or one set for a role or database)', () => {
    for (const zero of ['1,0', '0,0', '2,1', '2', '']) {
      const h = host(stagingEnv(), {
        curl: healthyCurl(),
        docker: healthyDocker.replace('"${FAKE_PARAM_LIMITS_ZERO:-2,0}"', `"${zero}"`),
      });
      const { status, out } = h.run('smoke.sh');
      expect(status).toBe(1);
      expect(out).toContain('FAIL Postgres logs query parameters (log_parameter_max_length*)');
    }
    const healthy = host(stagingEnv(), { curl: healthyCurl(), docker: healthyDocker }).run(
      'smoke.sh',
    );
    expect(healthy.out).toContain('PASS Postgres logs no query parameters');
  });

  // B23 reference rows: a host with no active campus offers no trip (staging was deployed that way). The answer
  // must be a number of at least 1; zero, an empty answer (the query failed) and anything else fail the deploy.
  it('fails when the database has no active campus, or the count cannot be read', () => {
    for (const count of ['0', '', 'ERR', '-1', '1; x']) {
      const h = host(stagingEnv(), {
        curl: healthyCurl(),
        docker: healthyDocker.replace('"${FAKE_CAMPUSES:-9}"', `"${count}"`),
      });
      const { status, out } = h.run('smoke.sh');
      expect(status).toBe(1);
      expect(out).toContain('FAIL the database has no active campus');
    }
    for (const count of ['1', '9']) {
      const { out } = host(stagingEnv(), {
        curl: healthyCurl(),
        docker: healthyDocker.replace('"${FAKE_CAMPUSES:-9}"', `"${count}"`),
      }).run('smoke.sh');
      expect(out).toContain('PASS the database has at least one active campus');
    }
  });

  // 01 §14.1: slow queries from 1 s, DDL statements, session-level LOG lines and auto_explain's parameter limit
  // are really set in the running server, as the role the migrations use (the image sets log_statement=none for
  // its own three internal roles), and nothing else overrides them per role or database.
  it('fails when Postgres does not log slow queries and DDL (a setting off, or overridden for a role or database)', () => {
    for (const settings of ['4,0', '5,1', '0,0', '5', '']) {
      const h = host(stagingEnv(), {
        curl: healthyCurl(),
        docker: healthyDocker.replace('"${FAKE_LOG_SETTINGS:-5,0}"', `"${settings}"`),
      });
      const { status, out } = h.run('smoke.sh');
      expect(status).toBe(1);
      expect(out).toContain('FAIL Postgres does not log slow queries and DDL (01 §14.1)');
    }
    const healthy = host(stagingEnv(), { curl: healthyCurl(), docker: healthyDocker }).run(
      'smoke.sh',
    );
    expect(healthy.out).toContain('PASS Postgres logs slow queries and DDL statements');
  });

  // 01 §14.1 logs slow statements from 1 s; log_statement=none does not stop that, so the two blocks of deploy.sh
  // that hold a secret in their SQL also switch it and auto_explain's duration off for their session.
  it('keeps secret-bearing SQL out of the slow-statement log in deploy.sh', () => {
    const deploy = read('infra/scripts/deploy.sh');
    const blocks = deploy
      .split("cat <<'SQL'\n")
      .slice(1)
      .filter((block) => /password|secret/i.test(block.split('\nSQL\n')[0] ?? ''));
    expect(blocks.length).toBeGreaterThanOrEqual(2);
    for (const block of blocks) {
      const head = block.split('\n').slice(0, 6).join('\n');
      expect(head).toContain('set log_statement = none;');
      expect(head).toContain('set log_min_duration_statement = -1;');
      expect(head).toContain('set auto_explain.log_min_duration = -1;');
    }
  });

  it('fails when PostgREST or the functions runtime is down behind a healthy gateway', () => {
    const h = host(stagingEnv(), {
      curl: healthyCurl().replace(
        /\/rest\/v1\/rpc[^\n]*\n[^\n]*push-receipts[^\n]*\n/,
        "  /rest/v1/rpc/get_public_config) printf 'HTTP/2 503\\r\\n\\r\\n' ;;\n  /functions/v1/push-receipts) printf 'HTTP/2 502\\r\\n\\r\\n' ;;\n",
      ),
      docker: healthyDocker,
    });
    const { status, out } = h.run('smoke.sh');
    expect(status).toBe(1);
    expect(out).toContain(
      'FAIL PostgREST does not answer get_public_config() with the publishable key',
    );
    expect(out).toContain('FAIL the functions runtime does not serve our functions');
    expect(out).toContain('smoke: 2 check(s) failed');
  });

  // B16a part 4: ops-health refuses a caller without the token, and with it reports this release and a
  // database that answers. Its overall ok is not asked: a job that has not run yet on a new database is stale.
  it('fails when ops-health answers without the token, or reports another release or no database', () => {
    for (const [curl, line] of [
      [
        healthyCurl().replace(
          /if \[\[ "\$\*" == \*"-H @-"\* \]\] && grep -q '\^x-ops-token: \.' ; then/,
          'if true; then',
        ),
        'FAIL ops-health answers without its token',
      ],
      [
        healthyCurl().replace('${OPS_VERSION:-', '${OPS_VERSION_UNSET:-old'),
        'FAIL ops-health does not report this release with a database that answers',
      ],
      [
        healthyCurl().replace('"checks":{"db":true}', '"checks":{"db":false}'),
        'FAIL ops-health does not report this release with a database that answers',
      ],
    ] as const) {
      const { status, out } = host(stagingEnv(), { curl, docker: healthyDocker }).run('smoke.sh');
      expect(status).toBe(1);
      expect(out).toContain(line);
    }
  });

  // B16a part 5: the live half of 08 §5.3's config check, against Auth's public settings after each deploy.
  it("fails when Auth's live settings enable another provider, SAML or auto-confirm, or the wrong one", () => {
    const azure: [string, string][] = [
      ['"keycloak":true', '"keycloak":false'],
      ['"azure":false', '"azure":true'],
    ];
    const broken: [Record<string, string>, [string, string][]][] = [
      [stagingEnv(), [['"azure":false', '"azure":false,"google":true']]],
      [stagingEnv(), [['"saml_enabled":false', '"saml_enabled":true']]],
      [stagingEnv(), [['"mailer_autoconfirm":false', '"mailer_autoconfirm":true']]],
      [stagingEnv(), [['"phone_autoconfirm":false', '"phone_autoconfirm":true']]],
      [stagingEnv(), [['"passkeys_enabled":false', '"passkeys_enabled":true']]],
      [stagingEnv(), [['"email":false', '"email":"false"']]],
      [stagingEnv(), azure],
      [productionEnv(), []],
    ];
    // A field that is missing proves nothing: an Auth that renames one must fail here, not pass.
    for (const field of [
      'mailer_autoconfirm',
      'phone_autoconfirm',
      'saml_enabled',
      'passkeys_enabled',
    ]) {
      broken.push([stagingEnv(), [[`"${field}":false`, `"was_${field}":false`]]]);
    }
    for (const field of ['email', 'phone', 'anonymous_users']) {
      broken.push([stagingEnv(), [[`"${field}":false`, `"was_${field}":false`]]]);
    }
    for (const [env, changes] of broken) {
      let curl = healthyCurl();
      for (const [from, to] of changes) {
        expect(curl).toContain(from);
        curl = curl.replace(from, to);
      }
      const { status, out } = host(env, { curl, docker: healthyDocker }).run('smoke.sh');
      expect(status, JSON.stringify(changes)).toBe(1);
      expect(out).toContain(
        "FAIL Auth settings: only this environment's providers on (08 §5.1); e-mail, phone, anonymous, SAML, passkeys and auto-confirm off",
      );
    }
    const production = healthyCurl()
      .replace('"keycloak":true', '"keycloak":false')
      .replace('"azure":false', '"azure":true');
    const ok = host(productionEnv(), { curl: production, docker: healthyDocker }).run('smoke.sh');
    expect(ok.out).toContain(
      "PASS Auth settings: only this environment's providers on; e-mail, phone, anonymous, SAML, passkeys and auto-confirm off",
    );
  });

  // The student runs this on the host before the rules land: rule names only, and nothing changes.
  describe('preflight.sh signin-check', () => {
    const RULES = [
      'app-env',
      'list-format',
      'providers',
      'provider-switches',
      'tenants',
      'azure-tenant-url',
      'email-domains',
      'redirect-urls',
      'site-url',
      'issuer-url',
      'token-lifetime',
      'session-timebox',
      'live-settings',
    ];

    it('prints PASS for every rule and no value', () => {
      const { status, out } = host(stagingEnv(), { curl: healthyCurl() }).run('preflight.sh', [
        'signin-check',
      ]);
      expect(out.trim().split('\n')).toEqual(RULES.map((rule) => `PASS ${rule}`));
      expect(status).toBe(0);
    });

    // Targeted check: a PASS here must mean the deploy's sign-in rules pass.
    it.each([
      [stagingEnv({ AUTH_ALLOWED_TIDS: '' }), ['list-format']],
      [stagingEnv({ KEYCLOAK_ISSUER_URL: 'https://example.test' }), ['issuer-url']],
      [
        productionEnv({
          AUTH_ALLOWED_PROVIDERS: 'keycloak,azure',
          AUTH_PROVIDER: 'keycloak',
          KEYCLOAK_ENABLED: 'true',
        }),
        ['providers', 'provider-switches'],
      ],
    ])('fails what the deploy would refuse (%#)', (env, rules) => {
      const curl = healthyCurl().replace(
        '"keycloak":true,"azure":false',
        env['APP_ENV'] === 'production'
          ? '"keycloak":false,"azure":true'
          : '"keycloak":true,"azure":false',
      );
      const { status, out } = host(env, { curl }).run('preflight.sh', ['signin-check']);
      expect(status).toBe(1);
      expect(out.match(/^FAIL .*$/gm)).toEqual(rules.map((rule) => `FAIL ${rule}`));
    });

    // Auth appends /oauth2/v2.0 and /v2.0 to the tenant URL itself (GoTrue v2.199.0, provider/azure.go).
    it.each([`https://login.microsoftonline.com/${TEST_DIRECTORY}/v2.0`, TEST_DIRECTORY])(
      'refuses the tenant URL %s',
      (url) => {
        const { out } = host(
          stagingEnv({
            AUTH_ALLOWED_PROVIDERS: 'keycloak,azure',
            AUTH_ALLOWED_TIDS: `${TENANT},${TEST_DIRECTORY}`,
            AUTH_ALLOWED_EMAIL_DOMAINS: 'demo.usj.test,cousjtest.onmicrosoft.com',
            AZURE_ENABLED: 'true',
            AZURE_TENANT_URL: url,
          }),
          { curl: healthyCurl() },
        ).run('preflight.sh', ['signin-check']);
        expect(out).toContain('FAIL azure-tenant-url');
      },
    );

    it('marks only the rules that fail, whatever else is wrong with the file', () => {
      const { status, out } = host(
        stagingEnv({ JWT_EXPIRY: '86400', AZURE_ENABLED: 'yes', OPENAI_API_KEY: SECRET }),
        { curl: healthyCurl().replace('"azure":false', '"azure":false,"google":true') },
      ).run('preflight.sh', ['signin-check']);
      expect(status).toBe(1);
      const failed = ['provider-switches', 'token-lifetime', 'live-settings'];
      expect(out.trim().split('\n')).toEqual(
        RULES.map((rule) => `${failed.includes(rule) ? 'FAIL' : 'PASS'} ${rule}`),
      );
      expect(out).not.toContain(SECRET);
      expect(out).not.toContain('86400');
    });
  });

  it('sends the ops token on stdin, never on the command line, and prints no value', () => {
    const h = host(stagingEnv(), { curl: healthyCurl(), docker: healthyDocker });
    const { out } = h.run('smoke.sh');
    expect(out).toContain('PASS ops-health refuses a call without its token');
    expect(out).toContain('PASS ops-health reports this release and a database that answers');
    expect(out).not.toContain(SECRET);
    expect(read('infra/scripts/smoke.sh')).not.toMatch(/-H "x-ops-token/i);
  });

  // Deploy 50810846294 came up with the functions runtime, Caddy's certificate for idp and Keycloak still starting
  // on 2 CPUs. A check waits while its answer is empty or a 5xx (nothing serves yet), then judges the final
  // status exactly as before; the wait is bounded (SMOKE_WAIT_SECONDS, five seconds a round).
  describe('waits for what is still starting', () => {
    const sleepStub = { sleep: 'echo "sleep $*" >> "$COUSJ_ROOT/sleeps.log"; exit 0' };
    /**
     * A curl that answers `answer` ("empty" = no reply at all, as when a certificate is not ready) to the first
     * `times` calls of `path`, then like the healthy stack; every call of that path is counted.
     */
    const flaky = (path: string, times: number, answer: string, inner = healthyCurl()): string => `
url="\${@: -1}"
path="/\${url#https://*/}"
if [[ "$path" == '${path}' ]]; then
  n=$(( $(cat "$COUSJ_ROOT/n.count" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$COUSJ_ROOT/n.count"
  if (( n <= ${String(times)} )); then
    ${answer === 'empty' ? 'exit 28' : `printf 'HTTP/2 ${answer}\\r\\n\\r\\n{"code":"BOOT_ERROR"}'; exit 0`}
  fi
fi
${inner}`;
    const counted = (h: Host): number => {
      const file = join(h.root, 'n.count');
      return existsSync(file) ? Number(readFileSync(file, 'utf8')) : 0;
    };
    const slept = (h: Host): number => {
      const file = join(h.root, 'sleeps.log');
      return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').length : 0;
    };

    it('waits for the functions runtime while it answers 5xx or nothing, then checks the 405', () => {
      for (const answer of ['503', '502', 'empty']) {
        const h = host(stagingEnv(), {
          curl: flaky('/functions/v1/push-receipts', 3, answer),
          docker: healthyDocker,
          ...sleepStub,
        });
        const { status, out } = h.run('smoke.sh', [], { SMOKE_WAIT_SECONDS: '30' });
        expect(out).toContain('PASS the functions runtime serves our functions');
        expect(out).toContain('smoke: OK');
        expect(status).toBe(0);
        expect(counted(h)).toBe(4);
        expect(slept(h)).toBe(3);
      }
    });

    it('waits for ops-health (the same runtime) while it answers 5xx or nothing, then checks the 401', () => {
      const h = host(stagingEnv(), {
        curl: flaky('/functions/v1/ops-health', 2, '503'),
        docker: healthyDocker,
        ...sleepStub,
      });
      const { status, out } = h.run('smoke.sh', [], { SMOKE_WAIT_SECONDS: '30' });
      expect(out).toContain('PASS ops-health refuses a call without its token');
      expect(out).toContain('PASS ops-health reports this release and a database that answers');
      expect(status).toBe(0);
    });

    it('waits for idp (its own certificate, then Keycloak) before it reads the discovery document', () => {
      for (const answer of ['empty', '502']) {
        const h = host(stagingEnv(), {
          curl: flaky('/realms/usj-dev/.well-known/openid-configuration', 3, answer),
          docker: healthyDocker,
          ...sleepStub,
        });
        const { status, out } = h.run('smoke.sh', [], { SMOKE_WAIT_SECONDS: '30' });
        expect(out).toContain('PASS Keycloak publishes the public issuer');
        expect(status).toBe(0);
        expect(counted(h)).toBe(4);
      }
    });

    it('stops waiting at the bound and fails with the same lines as before', () => {
      const h = host(stagingEnv(), {
        curl: flaky('/functions/v1/push-receipts', 999, '503'),
        docker: healthyDocker,
        ...sleepStub,
      });
      const { status, out } = h.run('smoke.sh', [], { SMOKE_WAIT_SECONDS: '15' });
      expect(status).toBe(1);
      expect(out).toContain('FAIL the functions runtime does not serve our functions');
      // /healthz answered at once; 15 s is three rounds of five seconds, then one last look.
      expect(counted(h)).toBe(4);
      expect(slept(h)).toBe(3);
      const idp = host(stagingEnv(), {
        curl: flaky('/realms/usj-dev/.well-known/openid-configuration', 999, 'empty'),
        docker: healthyDocker,
        ...sleepStub,
      });
      const late = idp.run('smoke.sh', [], { SMOKE_WAIT_SECONDS: '15' });
      expect(late.status).toBe(1);
      expect(late.out).toContain('FAIL Keycloak does not publish');
      expect(counted(idp)).toBe(4);
    });

    // curl's own --max-time (15 s) is not part of the five-second rounds: the bound is a deadline, not a round count.
    it('counts the time the requests take against the bound', { timeout: 90_000 }, () => {
      const slow = `
url="\${@: -1}"
if [[ "$url" == */functions/v1/push-receipts ]]; then
  n=$(( $(cat "$COUSJ_ROOT/n.count" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$COUSJ_ROOT/n.count"
  sleep 6
  exit 28
fi
${healthyCurl()}`;
      const h = host(stagingEnv(), {
        curl: slow.replace(/^ {2}sleep 6$/m, '  /bin/sleep 6'),
        docker: healthyDocker,
        ...sleepStub,
      });
      const { status, out } = h.run('smoke.sh', [], { SMOKE_WAIT_SECONDS: '10' });
      expect(status).toBe(1);
      expect(out).toContain('FAIL the functions runtime does not serve our functions');
      // Two rounds would allow three calls; the first two take 12 s, which is past the 10 s deadline.
      expect(counted(h)).toBe(2);
    });

    it('does not wait for a wrong final status: a 200 or a 404 where a 405 is wanted fails at once', () => {
      for (const answer of ['200', '404', '401']) {
        const h = host(stagingEnv(), {
          curl: flaky('/functions/v1/push-receipts', 999, answer),
          docker: healthyDocker,
          ...sleepStub,
        });
        const { status, out } = h.run('smoke.sh', [], { SMOKE_WAIT_SECONDS: '30' });
        expect(status).toBe(1);
        expect(out).toContain('FAIL the functions runtime does not serve our functions');
        expect(counted(h)).toBe(1);
        expect(slept(h)).toBe(0);
      }
    });
  });
});

describe('deploy.sh push-test (B13c): one fixed test push, no free SQL', () => {
  const KARIM_SUB = '5b000000-0000-4000-8000-000000000001';
  const USER_ID = '9f000000-0000-4000-8000-0000000000aa';

  /** A host with a deployed release (`current`) and a stub Docker that answers the user and token lookups. */
  function pushHost(overrides: Record<string, string> = {}, tokens = '1'): Host {
    const h = host(stagingEnv(overrides), {
      docker: [
        'echo "docker $*" >> "$COUSJ_ROOT/calls.log"',
        'sql="$(cat)"',
        'printf "%s\\n" "$sql" >> "$COUSJ_ROOT/stdin.log"',
        `if grep -q 'auth.identities' <<<"$sql"; then echo ${USER_ID}; fi`,
        `if grep -q 'push_tokens' <<<"$sql"; then echo ${tokens}; fi`,
        'exit 0',
      ].join('\n'),
    });
    mkdirSync(join(h.root, 'releases', 'r1', 'infra/compose'), { recursive: true });
    symlinkSync(join(h.root, 'releases', 'r1'), join(h.root, 'current'));
    return h;
  }

  it('takes only "push-test <persona> <run id>-<attempt>" from the forced command, before touching Docker', () => {
    for (const request of [
      'push-test',
      'push-test karim.haddad',
      'push-test karim.haddad 12',
      'push-test nobody.here 12-1',
      "push-test karim.haddad 12-1'; drop table x; --",
      'push-test karim.haddad 12-1 extra',
      'push-test karim.haddad  12-1',
      'push-test KARIM.HADDAD 12-1',
      'push-test 5b000000-0000-4000-8000-000000000001 12-1',
    ]) {
      const h = pushHost();
      const { status, out } = h.run('deploy.sh', [], { SSH_ORIGINAL_COMMAND: request });
      expect(status, request).toBe(1);
      expect(out, request).toMatch(/usage: deploy.sh|push-test: unknown persona/);
      expect(existsSync(h.log), request).toBe(false);
    }
  });

  it('refuses a persona outside its fixed list by name, and a production host', () => {
    const unknown = pushHost().run('deploy.sh', ['push-test nour.salameh 12-1']);
    expect(unknown.status).toBe(1);
    expect(unknown.out).toContain('push-test: unknown persona');
    const production = pushHost({ APP_ENV: 'production' });
    const run = production.run('deploy.sh', ['push-test karim.haddad 12-1']);
    expect(run.status).toBe(1);
    expect(run.out).toContain('push-test runs on staging only');
    expect(existsSync(production.log)).toBe(false);
  });

  it('refuses an environment file outside the strict subset, as a deploy does, before touching Docker', () => {
    const h = pushHost();
    appendFileSync(join(h.root, '.env'), 'APP_ENV="staging"x\n');
    const { status, out } = h.run('deploy.sh', ['push-test karim.haddad 12-1']);
    expect(status).toBe(1);
    expect(out).toContain('env_lint:');
    expect(out).toContain('not in the strict subset');
    expect(existsSync(h.log)).toBe(false);
  });

  it('refuses before the first deploy (no current release)', () => {
    const h = host(stagingEnv());
    const { status, out } = h.run('deploy.sh', ['push-test karim.haddad 12-1']);
    expect(status).toBe(1);
    expect(out).toContain('push-test: no release is deployed yet');
    expect(existsSync(h.log)).toBe(false);
  });

  it("emits one request.created to the persona's user, with the run as its dedupe key and only fixed SQL", () => {
    const h = pushHost();
    const { status, out } = h.run('deploy.sh', ['push-test karim.haddad 4242-2']);
    expect(status, out).toBe(0);
    expect(out).toContain('push-test: queued one request.created for karim.haddad (run 4242-2)');
    const calls = readFileSync(h.log, 'utf8').trim().split('\n');
    expect(calls).toHaveLength(3);
    for (const call of calls) expect(call).toMatch(/^docker compose .* exec -T db psql /);
    // The persona and the run reach psql as variables, never inside the SQL text.
    expect(calls[0]).toContain(`-v sub=${KARIM_SUB}`);
    expect(calls[2]).toContain(`-v uid=${USER_ID}`);
    expect(calls[2]).toContain('-v key=push-test:4242-2');
    const sql = readFileSync(join(h.root, 'stdin.log'), 'utf8');
    expect(sql).toContain(
      "select private.emit('request.created', :'uid'::uuid, '{}'::jsonb, :'key', now());",
    );
    expect(sql).not.toMatch(/4242|karim|5b000000/);
    // Names only: no value of the environment file is printed.
    expect(out).not.toContain(SECRET);
  });

  it('fails, naming the step, when the persona has not signed in or has no push token yet', () => {
    const none = pushHost({}, '0').run('deploy.sh', ['push-test karim.haddad 1-1']);
    expect(none.status).toBe(1);
    expect(none.out).toContain('has no push token');
    const noUser = host(stagingEnv(), { docker: 'cat >/dev/null; exit 0' });
    mkdirSync(join(noUser.root, 'releases', 'r1'), { recursive: true });
    symlinkSync(join(noUser.root, 'releases', 'r1'), join(noUser.root, 'current'));
    const run = noUser.run('deploy.sh', ['push-test karim.haddad 1-1']);
    expect(run.status).toBe(1);
    expect(run.out).toContain('has not signed in on staging yet');
  });

  it('is refused while a deploy holds the lock, before any psql', () => {
    const h = pushHost();
    const held = join(h.root, 'lock-held');
    const lock = join(h.root, 'deploy.lock');
    const holder = spawn(bash(), ['-c', `exec 8>"${lock}"; flock 8; touch "${held}"; sleep 10`], {
      stdio: 'ignore',
    });
    try {
      const until = Date.now() + 5000;
      while (!existsSync(held) && Date.now() < until) {
        // wait for the holder to take the lock
      }
      expect(existsSync(held)).toBe(true);
      const { status, out } = h.run('deploy.sh', ['push-test karim.haddad 9-1']);
      expect(status).toBe(1);
      expect(out).toContain('another deploy is running');
      expect(existsSync(h.log)).toBe(false);
    } finally {
      holder.kill();
    }
  });

  it('keeps the list to fictitious students of packages/test-fixtures/personas.json, with their Keycloak ids', () => {
    const script = readFileSync(join(SCRIPTS, 'deploy.sh'), 'utf8');
    const entries = [...script.matchAll(/^ {2}\[([a-z]+\.[a-z]+)\]='([0-9a-f-]{36})'$/gm)];
    expect(entries.length).toBeGreaterThanOrEqual(2);
    const personas = (
      JSON.parse(read('packages/test-fixtures/personas.json')) as {
        personas: { username: string; group: string; sub: string }[];
      }
    ).personas;
    for (const [, name, sub] of entries) {
      const persona = personas.find((p) => p.username === name);
      expect(persona, name).toBeDefined();
      expect(persona?.group).toBe('student');
      expect(persona?.sub).toBe(sub);
    }
  });
});

describe('gen-secrets.sh (01 §6.4)', () => {
  it('prints only to a terminal, so its values never land in a file or a pipe', () => {
    const { status, out } = host({}).run('gen-secrets.sh');
    expect(status).toBe(1);
    expect(out).toContain('gen-secrets: prints to a terminal only');
  });
});

// bootstrap-host.sh (01 §5.4.1 to §5.4.3, runbook steps 5 to 9; B16a). It runs as root on a real host, so
// the tests run it against a scratch folder (COUSJ_ROOT, COUSJ_HOST_PREFIX for /etc and /home) with stub commands
// first on PATH: nothing real is installed, started or written outside the scratch folder.
describe('bootstrap-host.sh (01 §5.4; runbook steps 5 to 9)', { timeout: RUN_MS }, () => {
  const KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJQOqfxOrX6SkIPem6S5tDVNaqtogy5DHTG/44v3RNsM';
  const FINGERPRINT = '9DC858229FC7DD38854AE2D88D81803C0EBFCD88';
  const SENTINEL = 'sentinel-secret-value-do-not-print-9f3a';

  interface Boot {
    root: string;
    prefix: string;
    log: string;
    deployKey: string;
    run: (
      args: string[],
      env?: Record<string, string>,
    ) => { status: number | null; out: string; stdout: string };
    read: (path: string) => string;
    calls: () => string[];
  }

  function boot(
    stubs: Record<string, string> = {},
    options: { adminKeys?: string; codename?: string } = {},
  ): Boot {
    const scratch = mkdtempSync(join(tmpdir(), 'cousj-boot-'));
    const prefix = join(scratch, 'host');
    const root = join(prefix, 'opt/cousj');
    const bin = join(scratch, 'bin');
    const log = join(scratch, 'calls.log');
    mkdirSync(bin);
    mkdirSync(join(prefix, 'etc/ssh/sshd_config.d'), { recursive: true });
    mkdirSync(join(prefix, 'etc/sudoers.d'), { recursive: true });
    mkdirSync(join(prefix, 'home/ubuntu/.ssh'), { recursive: true });
    mkdirSync(root, { recursive: true });
    writeFileSync(
      join(prefix, 'etc/os-release'),
      `ID=ubuntu\nVERSION_ID="24.04"\nVERSION_CODENAME=noble\n`,
    );
    writeFileSync(
      join(prefix, 'etc/fstab'),
      'LABEL=cloudimg-rootfs / ext4 defaults 0 1\nproc /proc proc defaults 0 0\n',
    );
    writeFileSync(
      join(prefix, 'home/ubuntu/.ssh/authorized_keys'),
      options.adminKeys ?? `${KEY} ubuntu@laptop\n`,
    );
    writeFileSync(join(root, '.env'), `DUCKDNS_TOKEN=${SENTINEL}\n`, { mode: 0o600 });
    const deployKey = join(scratch, 'deploy.pub');
    writeFileSync(deployKey, `${KEY} cousj-deploy\n`);
    const marks = join(scratch, 'marks');
    mkdirSync(marks);
    const defaults: Record<string, string> = {
      id: `if [ "$1" = -u ]; then echo "\${FAKE_UID:-0}"; exit 0; fi
if [ "$1" = -nG ]; then echo "\${FAKE_GROUPS:-deploy}"; exit 0; fi
[ -e "${marks}/user-$1" ]`,
      // `getent group NAME` answers for the groups in FAKE_EXISTING_GROUPS (Google's Ubuntu image already has `admin`).
      getent: `if [ "$1" = group ]; then [[ " \${FAKE_EXISTING_GROUPS:-} " == *" $2 "* ]]; exit; fi
echo "ubuntu:x:1000:1000::${prefix}/home/ubuntu:/bin/bash"`,
      // The real adduser refuses a new user whose own group already exists, unless it is told --ingroup.
      adduser: `if [[ " \${FAKE_EXISTING_GROUPS:-} " == *" \${!#} "* && "$*" != *--ingroup* ]]; then
  echo "adduser: The group already exists." >&2; exit 1
fi
echo "adduser $*" >> "${log}"; touch "${marks}/user-\${!#}"`,
      usermod: `echo "usermod $*" >> "${log}"`,
      chown: `echo "chown $*" >> "${log}"`,
      'apt-get': `echo "apt-get $*" >> "${log}"`,
      dpkg: `echo amd64`,
      curl: `echo "curl $*" >> "${log}"; out=""; while [ $# -gt 0 ]; do [ "$1" = -o ] && out="$2"; shift; done; [ -n "$out" ] && echo fake-key > "$out"; exit 0`,
      gpg: `echo "pub:-:4096:1:8D81803C0EBFCD88:::"; echo "fpr:::::::::\${FAKE_FPR:-${FINGERPRINT}}:"; [ -z "\${FAKE_EXTRA_KEY:-}" ] || echo "pub:-:4096:1:AAAAAAAAAAAAAAAA:::"`,
      docker: `echo "docker $*" >> "${log}"; echo "\${FAKE_COMPOSE:-2.29.7}"`,
      systemctl: `echo "systemctl $*" >> "${log}"`,
      mount: `echo "mount $*" >> "${log}"`,
      sshd: `echo "sshd $*" >> "${log}"; [ -z "\${FAKE_SSHD_FAIL:-}" ]`,
      visudo: `echo "visudo $*" >> "${log}"`,
      ...stubs,
    };
    for (const [name, body] of Object.entries(defaults)) {
      writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    }
    return {
      root,
      prefix,
      log,
      deployKey,
      run: (args, env = {}) => {
        const result = spawnSync(bash(), [join(SCRIPTS, 'bootstrap-host.sh'), ...args], {
          encoding: 'utf8',
          env: {
            ...process.env,
            PATH: `${bin}:${process.env['PATH'] ?? ''}`,
            COUSJ_ROOT: root,
            COUSJ_HOST_PREFIX: prefix,
            SUDO_USER: 'ubuntu',
            ...env,
          },
        });
        return {
          status: result.status,
          out: `${result.stdout}${result.stderr}`,
          stdout: result.stdout,
        };
      },
      read: (path) => readFileSync(join(prefix, path), 'utf8'),
      calls: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []),
    };
  }
  const good = (b: Boot): string[] => ['--deploy-key-file', b.deployKey];

  it('refuses to run as anyone but root, before touching anything', () => {
    const b = boot();
    const { status, out } = b.run(good(b), { FAKE_UID: '1000' });
    expect(status).toBe(1);
    expect(out).toContain('must run as root');
    expect(b.calls()).toEqual([]);
    expect(existsSync(join(b.root, 'bin'))).toBe(false);
  });

  it('refuses an unknown option, a missing key file and a bad deploy key, writing nothing', () => {
    const b = boot();
    expect(b.run([...good(b), '--provider', 'oracle']).out).toContain('usage: bootstrap-host.sh');
    // An option with no value is a usage error, never a silent exit (set -e on a failed shift).
    expect(b.run(['--deploy-key-file']).out).toContain('usage: bootstrap-host.sh');
    expect(b.run([...good(b), '--admin-key-file']).out).toContain('usage: bootstrap-host.sh');
    expect(b.run([]).out).toContain('--deploy-key-file');
    expect(b.run(['--deploy-key-file', '/nonexistent']).out).toContain(
      'cannot read the deploy key file',
    );
    const bad: Record<string, string> = {
      'an option before the key': `command="id" ${KEY}\n`,
      'two keys': `${KEY}\n${KEY}\n`,
      'an RSA key': `ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQDpITL968SWkdZ4XK48cD8Q\n`,
      'a short key': 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJQOqfx\n',
      'a quote in the key': `${KEY.slice(0, -4)}"\\"=\n`,
      'an empty file': '',
    };
    for (const [what, content] of Object.entries(bad)) {
      writeFileSync(b.deployKey, content);
      const result = b.run(good(b));
      expect(result.status, what).toBe(1);
      expect(result.out, what).toContain(
        'deploy key file must hold exactly one ssh-ed25519 public key',
      );
    }
    expect(b.calls()).toEqual([]);
    expect(existsSync(join(b.prefix, 'home/deploy'))).toBe(false);
    expect(existsSync(join(b.prefix, 'etc/ssh/sshd_config.d/10-cousj.conf'))).toBe(false);
  });

  it('sets up the host: users, SSH, the forced-command key, sudoers and the layout', () => {
    const b = boot();
    const { status, out } = b.run(good(b));
    expect(status, out).toBe(0);
    expect(b.read('etc/ssh/sshd_config.d/10-cousj.conf')).toBe(
      'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin no\nAllowUsers deploy admin\n',
    );
    // Runbook step 9's line, exactly: the key, without its comment.
    const forced = `command="sudo -n ${b.root}/bin/deploy.sh \\"$SSH_ORIGINAL_COMMAND\\"",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ${KEY}\n`;
    const authorized = join(b.prefix, 'home/deploy/.ssh/authorized_keys');
    expect(readFileSync(authorized, 'utf8')).toBe(forced);
    expect(statSync(authorized).mode & 0o777).toBe(0o600);
    expect(b.read('etc/sudoers.d/cousj-deploy')).toBe(
      `deploy ALL=(root) NOPASSWD: ${b.root}/bin/deploy.sh\n`,
    );
    expect(statSync(join(b.prefix, 'etc/sudoers.d/cousj-deploy')).mode & 0o777).toBe(0o440);
    expect(b.read('home/admin/.ssh/authorized_keys')).toBe(`${KEY}\n`);
    expect(b.read('etc/sudoers.d/cousj-admin')).toBe('admin ALL=(ALL) NOPASSWD:ALL\n');
    for (const dir of ['bin', 'data', 'releases']) {
      expect(statSync(join(b.root, dir)).isDirectory(), dir).toBe(true);
    }
    for (const file of ['deploy.sh', 'dns-update.sh', 'lib/common.sh']) {
      expect(readFileSync(join(b.root, 'bin', file), 'utf8')).toBe(
        readFileSync(join(SCRIPTS, file), 'utf8'),
      );
    }
    const calls = b.calls();
    expect(calls).toContain(`chown -R root:root ${b.root}/bin`);
    expect(calls).toContain('adduser --disabled-password --gecos  deploy');
    expect(calls).toContain('adduser --disabled-password --gecos  admin');
    expect(calls).toContain('usermod -aG sudo admin');
    expect(calls.filter((c) => /^(iptables|netfilter)/.test(c))).toEqual([]);
    const at = (call: string): number => calls.findIndex((c) => c.startsWith(call));
    expect(at('sshd -t')).toBeGreaterThan(-1);
    expect(at('systemctl reload ssh')).toBeGreaterThan(at('sshd -t'));
    expect(calls.filter((c) => c.startsWith('visudo -cf'))).toHaveLength(2);
    expect(readFileSync(join(b.root, '.env'), 'utf8')).toBe(`DUCKDNS_TOKEN=${SENTINEL}\n`);
    expect(out).not.toContain(SENTINEL);
    expect(out).not.toContain(KEY.split(' ')[1]);
  });

  it('leaves /opt/cousj/bin alone when a deploy has made it a link to its own copy', () => {
    const b = boot();
    const release = join(b.root, 'bin-releases/abc');
    mkdirSync(release, { recursive: true });
    writeFileSync(join(release, 'deploy.sh'), 'from the deploy\n');
    symlinkSync(release, join(b.root, 'bin'));
    const { status, out } = b.run(good(b));
    expect(status, out).toBe(0);
    expect(out).toContain('is a link kept current by deploy.sh');
    expect(readFileSync(join(release, 'deploy.sh'), 'utf8')).toBe('from the deploy\n');
    expect(existsSync(join(release, 'lib'))).toBe(false);
    expect(existsSync(join(b.prefix, 'etc/systemd/system/cousj-dns-update.timer'))).toBe(false);
    expect(b.calls().filter((c) => c.startsWith('chown -R root:root'))).toEqual([]);
  });

  it('mounts /proc with hidepid=2 in /etc/fstab, once, keeping the other lines, and remounts it now', () => {
    const b = boot();
    expect(b.run(good(b)).status).toBe(0);
    const fstab =
      'LABEL=cloudimg-rootfs / ext4 defaults 0 1\nproc /proc proc defaults,hidepid=2 0 0\n';
    expect(b.read('etc/fstab')).toBe(fstab);
    expect(b.calls()).toContain('mount -o remount,hidepid=2 /proc');
    expect(b.run(good(b)).status).toBe(0);
    expect(b.read('etc/fstab')).toBe(fstab);
    // A proc line spelled another way is replaced, not doubled.
    writeFileSync(
      join(b.prefix, 'etc/fstab'),
      '/dev/sda1 / ext4 defaults 0 1\n  none /proc proc defaults 0 0\n',
    );
    expect(b.run(good(b)).status).toBe(0);
    expect(b.read('etc/fstab')).toBe(
      '/dev/sda1 / ext4 defaults 0 1\nproc /proc proc defaults,hidepid=2 0 0\n',
    );
  });

  it('installs the repository’s DuckDNS timer units as they are: every 5 minutes, no token in them', () => {
    const b = boot();
    expect(b.run(good(b)).status).toBe(0);
    for (const unit of ['cousj-dns-update.service', 'cousj-dns-update.timer']) {
      expect(b.read(`etc/systemd/system/${unit}`)).toBe(read(`infra/systemd/${unit}`));
    }
    const timer = b.read('etc/systemd/system/cousj-dns-update.timer');
    expect(timer).toContain('OnUnitActiveSec=5min');
    expect(b.read('etc/systemd/system/cousj-dns-update.service')).not.toMatch(
      /token|curl|Environment|duckdns\.org/i,
    );
    const calls = b.calls();
    expect(calls).toContain('systemctl daemon-reload');
    expect(calls).toContain('systemctl enable --now cousj-dns-update.timer');
  });

  it('can run again: the same files, the environment file untouched', () => {
    const b = boot();
    expect(b.run(good(b)).status).toBe(0);
    const files = [
      'etc/ssh/sshd_config.d/10-cousj.conf',
      'etc/sudoers.d/cousj-deploy',
      'etc/sudoers.d/cousj-admin',
      'home/deploy/.ssh/authorized_keys',
      'home/admin/.ssh/authorized_keys',
      'etc/systemd/system/cousj-dns-update.service',
      'etc/systemd/system/cousj-dns-update.timer',
    ];
    const first = files.map((f) => b.read(f));
    const second = b.run(good(b));
    expect(second.status, second.out).toBe(0);
    expect(files.map((f) => b.read(f))).toEqual(first);
    expect(b.calls().filter((c) => c.startsWith('adduser'))).toHaveLength(2);
    expect(readFileSync(join(b.root, '.env'), 'utf8')).toBe(`DUCKDNS_TOKEN=${SENTINEL}\n`);
  });

  it('keeps the key of the admin the student names, and refuses an admin with no key (a lock-out)', () => {
    const b = boot();
    const adminFile = join(dirname(b.deployKey), 'admin.pub');
    writeFileSync(adminFile, `${KEY} laptop\n# a comment\n`);
    expect(b.run([...good(b), '--admin-key-file', adminFile]).status).toBe(0);
    expect(b.read('home/admin/.ssh/authorized_keys')).toBe(`${KEY}\n`);

    const none = boot(
      {},
      {
        adminKeys: `# no keys here\ncommand="id" ssh-rsa AAAA\n${KEY} google-ssh {"userName":"x","expireOn":"2026-12-17T18:00:00+0000"}\n`,
      },
    );
    const result = none.run(good(none));
    expect(result.status).toBe(1);
    expect(result.out).toContain('no usable public key for the admin account');
    expect(existsSync(join(none.prefix, 'etc/ssh/sshd_config.d/10-cousj.conf'))).toBe(false);
    // The lock-out check runs before any change: not one command was called, nothing was created.
    expect(none.calls()).toEqual([]);
    expect(existsSync(join(none.root, 'bin'))).toBe(false);
    expect(existsSync(join(none.prefix, 'home/deploy'))).toBe(false);
    expect(readdirSync(join(none.prefix, 'etc/sudoers.d'))).toEqual([]);
  });

  it('keeps the reset key of demo-reset.sh allow-key when it runs again, and no other added line', () => {
    // An admin key of its own, so that the guard for it is tried apart from the guard for the deploy key.
    const ADMIN_KEY = `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5${'A'.repeat(48)}`;
    const b = boot({}, { adminKeys: `${ADMIN_KEY} ubuntu@laptop\n` });
    expect(b.run(good(b)).status).toBe(0);
    const authorized = join(b.prefix, 'home/deploy/.ssh/authorized_keys');
    const forced = readFileSync(authorized, 'utf8');
    const RESET_KEY = `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5${'R'.repeat(48)}`;
    const reset = `command="sudo -n ${b.root}/bin/demo-reset.sh reset",restrict ${RESET_KEY}\n`;
    const others = [
      `${reset.trimEnd()} extra`,
      // The deploy key on a reset line: its first line wins, so the reset key would deploy. Dropped.
      `command="sudo -n ${b.root}/bin/demo-reset.sh reset",restrict ${KEY}`,
      // The admin key on a reset line: its private half would sign in as admin too. Dropped.
      `command="sudo -n ${b.root}/bin/demo-reset.sh reset",restrict ${ADMIN_KEY}`,
      `command="sudo -n ${b.root}/bin/demo-reset.sh reset" ${KEY}`,
      `command="sudo -n ${b.root}/bin/demo-reset.sh reset",restrict,pty ${KEY}`,
      `command="id",restrict ${KEY}`,
      KEY,
    ];
    writeFileSync(authorized, `${forced}${reset}${others.join('\n')}\n`);
    const { status, out } = b.run(good(b));
    expect(status, out).toBe(0);
    expect(readFileSync(authorized, 'utf8')).toBe(`${forced}${reset}`);
  });

  it('changes SSH last: sshd -t and the reload come after the keys, sudoers and the timer', () => {
    const b = boot();
    expect(b.run(good(b)).status).toBe(0);
    const calls = b.calls();
    const last = (prefix: string): number =>
      calls.map((c) => c.startsWith(prefix)).lastIndexOf(true);
    const test = calls.indexOf('sshd -t');
    expect(test).toBeGreaterThan(-1);
    for (const earlier of ['chown', 'visudo', 'systemctl enable --now cousj-dns-update.timer']) {
      expect(last(earlier), earlier).toBeGreaterThan(-1);
      expect(last(earlier), earlier).toBeLessThan(test);
    }
    expect(calls.findIndex((c) => c.startsWith('systemctl reload'))).toBeGreaterThan(test);
  });

  it('puts the old SSH settings back, and does not reload, when sshd refuses the new ones', () => {
    const b = boot();
    const config = join(b.prefix, 'etc/ssh/sshd_config.d/10-cousj.conf');
    writeFileSync(config, '# the earlier file\n');
    const { status, out } = b.run(good(b), { FAKE_SSHD_FAIL: '1' });
    expect(status).toBe(1);
    expect(out).toContain('sshd refused the new settings');
    expect(readFileSync(config, 'utf8')).toBe('# the earlier file\n');
    expect(b.calls().filter((c) => c.startsWith('systemctl reload'))).toEqual([]);
  });

  it('refuses a Docker repository key that is not Docker’s, before the repository is added', () => {
    const b = boot();
    const { status, out } = b.run(good(b), { FAKE_FPR: 'A'.repeat(40) });
    expect(status).toBe(1);
    expect(out).toContain('Docker repository key has an unexpected fingerprint');
    expect(existsSync(join(b.prefix, 'etc/apt/sources.list.d/docker.sources'))).toBe(false);
    expect(b.calls().filter((c) => c.includes('docker-ce'))).toEqual([]);
    // Docker's own key first and a second key after it: apt would trust both.
    expect(b.run(good(b), { FAKE_EXTRA_KEY: '1' }).status).toBe(1);
  });

  it('adds Docker’s apt repository, pinned to Ubuntu noble and the key it checked', () => {
    const b = boot();
    expect(b.run(good(b)).status).toBe(0);
    const source = b.read('etc/apt/sources.list.d/docker.sources');
    expect(source).toContain('URIs: https://download.docker.com/linux/ubuntu');
    expect(source).toContain('Suites: noble');
    expect(source).toContain('Architectures: amd64');
    expect(source).toContain('Signed-By: /etc/apt/keyrings/docker.asc');
    expect(
      b.calls().some((c) => c.includes('docker-ce') && c.includes('docker-compose-plugin')),
    ).toBe(true);
  });

  it('refuses a host that is not Ubuntu 24.04, and a Compose older than 2.24.4', () => {
    const wrong = boot();
    writeFileSync(join(wrong.prefix, 'etc/os-release'), 'ID=debian\nVERSION_ID="12"\n');
    expect(wrong.run(good(wrong)).out).toContain('Ubuntu 24.04 only');
    const old = boot();
    const { status, out } = old.run(good(old), { FAKE_COMPOSE: '2.24.3' });
    expect(status).toBe(1);
    expect(out).toContain('Docker Compose 2.24.4 or later is needed');
  });

  it('makes an account whose group already exists with --ingroup (Google\u2019s Ubuntu image has a group admin)', () => {
    // Found on the real staging host (21 Dec 2026): `adduser admin` stops with "The group `admin' already exists".
    const b = boot();
    const first = b.run(good(b), { FAKE_EXISTING_GROUPS: 'admin' });
    expect(first.status, first.out).toBe(0);
    const calls = b.calls();
    expect(calls).toContain('adduser --disabled-password --gecos  --ingroup admin admin');
    expect(calls).toContain('adduser --disabled-password --gecos  deploy');
    expect(calls.filter((c) => c.includes('--ingroup'))).toHaveLength(1);
    // A re-run finds both accounts and adds nobody.
    expect(b.run(good(b), { FAKE_EXISTING_GROUPS: 'admin' }).status).toBe(0);
    expect(b.calls().filter((c) => c.startsWith('adduser'))).toHaveLength(2);
  });

  it('refuses to take over an existing group deploy (it could carry sudo rights or other members)', () => {
    const b = boot();
    const { status, out } = b.run(good(b), { FAKE_EXISTING_GROUPS: 'deploy admin' });
    expect(status).toBe(1);
    expect(out).toContain('a group deploy already exists');
    expect(b.calls().filter((c) => c.includes('deploy deploy') || c.endsWith(' deploy'))).toEqual(
      [],
    );
  });

  it('refuses a deploy account that is in the sudo or docker group', () => {
    const b = boot();
    const { status, out } = b.run(good(b), { FAKE_GROUPS: 'deploy docker' });
    expect(status).toBe(1);
    expect(out).toContain('deploy must be in no group but its own');
    // Ubuntu's adduser also adds `users`, which grants nothing.
    expect(b.run(good(b), { FAKE_GROUPS: 'deploy users' }).status).toBe(0);
  });

  it('refuses to write through a symbolic link in an account’s own folder, and sets their owners', () => {
    const b = boot();
    expect(b.run(good(b)).status).toBe(0);
    expect(b.calls()).toContain(`chown -R deploy:deploy ${b.prefix}/home/deploy/.ssh`);
    expect(b.calls()).toContain(`chown -R admin:admin ${b.prefix}/home/admin/.ssh`);
    const dir = join(b.prefix, 'home/deploy/.ssh');
    rmSync(dir, { recursive: true });
    symlinkSync(join(b.prefix, 'home/admin/.ssh'), dir);
    const result = b.run(good(b));
    expect(result.status).toBe(1);
    expect(result.out).toContain('is a symbolic link');
  });

  it('never reads, prints or writes a value of the environment file', () => {
    const source = readFileSync(join(SCRIPTS, 'bootstrap-host.sh'), 'utf8');
    const code = source.split('\n').filter((line) => !/^\s*#/.test(line));
    expect(code.filter((line) => /env_get|ENV_FILE|\bsource\b|set -x|xtrace/.test(line))).toEqual(
      [],
    );
    expect(code.filter((line) => /\.env\b/.test(line))).toEqual([]);
  });

  it('is shellcheck clean', () => {
    const probe = spawnSync('shellcheck', ['--version'], { encoding: 'utf8' });
    // CI's runners ship shellcheck and a missing one fails there; a developer machine without it warns (no skipped test).
    if (probe.status !== 0) {
      if (process.env['CI']) throw new Error('shellcheck is not installed on this CI runner');
      console.warn('shellcheck is not installed: the bootstrap script was not checked here');
      return;
    }
    const result = spawnSync(
      'shellcheck',
      ['-x', '-P', 'SCRIPTDIR', join(SCRIPTS, 'bootstrap-host.sh'), join(SCRIPTS, 'lib/common.sh')],
      { encoding: 'utf8' },
    );
    expect(result.stdout + result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('is the runbook: its steps 5 to 9 and the timer point at the script', () => {
    const runbook = read('docs/runbooks/staging-host.md');
    expect(runbook).toContain('infra/scripts/bootstrap-host.sh --deploy-key-file');
    expect(runbook).not.toMatch(/--provider/);
    expect(runbook).toContain(
      'command="sudo -n /opt/cousj/bin/deploy.sh \\"$SSH_ORIGINAL_COMMAND\\"",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ssh-ed25519 <public key>',
    );
  });
});

describe(
  "deploy.sh builds the console on the host and puts it in Caddy's folder (B18c)",
  { timeout: RUN_MS },
  () => {
    /** A host and a repository of main; `deploy(commit)` runs a deploy with the stub Docker and the repository. */
    function consoleHost(extraEnv: Record<string, string> = {}): {
      h: Host;
      repo: ReturnType<typeof origin>;
      live: string;
      deploy: (
        commit: string,
        env?: Record<string, string>,
      ) => { status: number | null; out: string };
      calls: () => string;
    } {
      const repo = origin();
      const root = mkdtempSync(join(tmpdir(), 'cousj-console-'));
      const h = host(
        stagingEnv({
          COUSJ_DATA_DIR: join(root, 'data'),
          REALTIME_TENANT_MAX_CONCURRENT_USERS: '',
          ...extraEnv,
        }),
        {
          docker: [
            'if [[ "$*" == "compose version --short" ]]; then echo 2.30.1; exit 0; fi',
            ...DOCKER_RUN_STUB,
            ...REALTIME_STUB,
            ...STORAGE_STUB,
            ...AUTH_STUB,
            'if [[ "$1" == stats ]]; then [[ -e "$COUSJ_ROOT/stats" ]] || exit 1; cat "$COUSJ_ROOT/stats"; exit 0; fi',
            'echo "docker $*" >> "$COUSJ_ROOT/calls.log"',
            // The deploy's question for the latest published privacy notice and charter (B43): the lines in
            // $COUSJ_ROOT/legal-versions, or nothing.
            'if [[ "$*" == *"from public.legal_documents"* ]]; then [[ -e "$COUSJ_ROOT/legal-fails" ]] && exit 1; cat "$COUSJ_ROOT/legal-versions" 2>/dev/null; exit 0; fi',
            'input="$(cat)"; printf "%s\\n" "$input" >> "$COUSJ_ROOT/stdin.log"',
            ...BAN_GUARD_STUB,
            'exit 0',
          ].join('\n'),
        },
      );
      return {
        h,
        repo,
        live: join(root, 'data', 'console'),
        deploy: (commit, env = {}) =>
          h.run('deploy.sh', [commit], { COUSJ_REPO_URL: repo.dir, ...env }),
        calls: () => (existsSync(h.log) ? readFileSync(h.log, 'utf8') : ''),
      };
    }
    const record = (c: { h: Host }): string => join(c.h.root, 'console-record');
    const files = (dir: string): string[] =>
      existsSync(dir) ? readdirSync(dir, { recursive: true }).map(String).sort() : [];
    const index = (dir: string): string => readFileSync(join(dir, 'index.html'), 'utf8');

    it('takes only "console-rollback" as a console request: an upload "console <sha>" is gone', () => {
      for (const request of [`console ${'a'.repeat(40)}`, 'console', 'console-rollback now']) {
        const { h } = consoleHost();
        const { status, out } = h.run('deploy.sh', [request]);
        expect(status).toBe(1);
        expect(out).toContain('usage: deploy.sh <40-character commit sha>');
        expect(existsSync(h.log)).toBe(false);
      }
    });

    it('builds in two pinned, capped, unprivileged containers, install with the store and build without network, before the stack restarts', () => {
      const c = consoleHost();
      const a = c.repo.commit('A');
      const run = c.deploy(a);
      expect(run.status, run.out).toBe(0);
      const calls = c.calls();
      const runs = calls.split('\n').filter((line) => line.startsWith('docker run '));
      expect(runs).toHaveLength(2);
      const [install = '', build = ''] = runs;
      expect(install).toContain('cousj-console-install');
      expect(build).toContain('cousj-console-build');
      for (const line of runs) {
        expect(line).toContain(NODE_IMAGE);
        expect(line).toContain('--init');
        expect(line).toContain('--memory=');
        expect(line).toContain('--cap-drop=ALL');
        expect(line).toContain('--security-opt=no-new-privileges');
        expect(line).toContain('--read-only');
        expect(line).toMatch(/--user=\d+:\d+/);
        expect(line).toMatch(/NODE_OPTIONS=--max-old-space-size=\d+/);
        for (const forbidden of [
          '--privileged',
          'docker.sock',
          '--env-file',
          '--network=host',
          '/opt/cousj',
        ]) {
          expect(line, forbidden).not.toContain(forbidden);
        }
        expect(line).not.toContain('fictitious-test-value');
      }
      // The install has the package store and the network, and runs no dependency script, with copied files (no
      // hardlink into the store); the build has neither the store nor the network.
      expect(install).toContain(':/pnpm-store');
      expect(install).toContain('--ignore-scripts');
      expect(install).toContain('--config.package-import-method=copy');
      expect(install).not.toContain('--network=none');
      expect(install.match(/ -v /g)).toHaveLength(2);
      expect(build).toContain('--network=none');
      expect(build).not.toContain('pnpm-store');
      expect(build.match(/ -v /g)).toHaveLength(1);
      // A container left by an earlier run is removed before each run, then both runs come before the database
      // is touched and before the stack is brought up.
      for (const name of ['cousj-console-install', 'cousj-console-build']) {
        expect(calls.indexOf(`docker rm -f ${name}`), name).toBeGreaterThan(-1);
        expect(calls.indexOf(`docker rm -f ${name}`), name).toBeLessThan(
          calls.indexOf(`--name ${name}`),
        );
      }
      expect(calls.indexOf('--name cousj-console-install')).toBeLessThan(
        calls.indexOf('--name cousj-console-build'),
      );
      expect(calls.indexOf('--name cousj-console-build')).toBeLessThan(
        calls.indexOf('exec -T db pg_dump'),
      );
      expect(calls.indexOf('--name cousj-console-build')).toBeLessThan(
        calls.indexOf('up -d --wait --remove-orphans'),
      );
      // The build ran on this release's files, and its result is what Caddy serves, without a setuid bit.
      expect(index(c.live)).toBe('<html>A</html>\n');
      expect(files(c.live)).toEqual([
        'assets',
        'assets/index-A.js',
        'assets/s.bin',
        'config.js',
        'index.html',
      ]);
      expect(statSync(join(c.live, 'assets', 's.bin')).mode & 0o7000).toBe(0);
    });

    it('installs the new console after the smoke test, keeps the previous one, and leaves it on a failed smoke test', () => {
      const c = consoleHost();
      const a = c.repo.commit('A');
      const b = c.repo.commit('B');
      expect(c.deploy(a).status).toBe(0);
      writeFileSync(join(c.h.root, 'smoke-fails'), `${b}\n`);
      const failed = c.deploy(b);
      expect(failed.status).toBe(1);
      expect(index(c.live)).toBe('<html>A</html>\n');
      writeFileSync(join(c.h.root, 'smoke-fails'), '');
      expect(c.deploy(b).status).toBe(0);
      expect(index(c.live)).toBe('<html>B</html>\n');
      expect(index(join(c.h.root, 'console-previous'))).toBe('<html>A</html>\n');
      expect(statSync(join(c.live, 'index.html')).mode & 0o777).toBe(0o644);
    });

    // The public pages (B43): deploy.sh copies a release's www/ into Caddy's www folder on staging only.
    const wwwPage = (version: string, mark = ''): string =>
      `<!doctype html>\n<meta name="cousj-legal-version" content="${version}">\n<p>${mark}</p>\n`;
    const wwwFiles = (mark: string): Record<string, string> => ({
      'www/index.html': `<p>home ${mark}</p>\n`,
      'www/site.css': 'body{}\n',
      'www/privacy/index.html': wwwPage('privacy@v1', mark),
      'www/charter/index.html': wwwPage('charter@v1', mark),
    });
    const published = (c: { h: Host }, lines: string[]): void => {
      writeFileSync(join(c.h.root, 'legal-versions'), lines.map((l) => `${l}\n`).join(''));
    };
    const CURRENT = ['charter charter@v1', 'privacy_notice privacy@v1'];

    it('installs the public pages after the smoke test, on staging, and keeps the previous ones', () => {
      const c = consoleHost();
      published(c, CURRENT);
      const a = c.repo.commit('A', wwwFiles('A'));
      const b = c.repo.commit('B', wwwFiles('B'));
      const www = join(dirname(c.live), 'www');
      expect(c.deploy(a).status).toBe(0);
      expect(files(www)).toEqual([
        'charter',
        'charter/index.html',
        'index.html',
        'privacy',
        'privacy/index.html',
        'site.css',
      ]);
      expect(readFileSync(join(www, 'index.html'), 'utf8')).toBe('<p>home A</p>\n');
      writeFileSync(join(c.h.root, 'smoke-fails'), `${b}\n`);
      expect(c.deploy(b).status).toBe(1);
      expect(readFileSync(join(www, 'index.html'), 'utf8')).toBe('<p>home A</p>\n');
      writeFileSync(join(c.h.root, 'smoke-fails'), '');
      expect(c.deploy(b).status).toBe(0);
      expect(readFileSync(join(www, 'index.html'), 'utf8')).toBe('<p>home B</p>\n');
      expect(readFileSync(join(c.h.root, 'www-previous', 'index.html'), 'utf8')).toBe(
        '<p>home A</p>\n',
      );
      expect(statSync(join(www, 'privacy', 'index.html')).mode & 0o777).toBe(0o644);
      expect(statSync(join(www, 'privacy')).mode & 0o777).toBe(0o755);
    });

    it('asks the database for the latest published version of the two texts, and nothing else', () => {
      const c = consoleHost();
      published(c, CURRENT);
      expect(c.deploy(c.repo.commit('A', wwwFiles('A'))).status).toBe(0);
      const asks = c
        .calls()
        .split('\n')
        .filter((l) => l.includes('legal_documents'));
      expect(asks).toHaveLength(1);
      expect(asks[0]).toContain("kind in ('privacy_notice', 'charter')");
      expect(asks[0]).toContain('published_at <= now()');
      expect(asks[0]).toContain('order by kind, published_at desc');
      // After the smoke test, never before it.
      expect(c.calls().indexOf('smoke ')).toBeLessThan(c.calls().indexOf('legal_documents'));
      expect(asks[0]).toMatch(/-U postgres /);
    });

    it.each([
      ['a newer privacy notice is published', ['charter charter@v1', 'privacy_notice privacy@v2']],
      ['a newer charter is published', ['charter charter@v2', 'privacy_notice privacy@v1']],
      [
        'the version only starts like the one shown',
        ['charter charter@v1', 'privacy_notice privacy@v10'],
      ],
      ['the database has no published text', []],
      ['only one of the two texts is published', ['charter charter@v1']],
    ])('leaves the public pages as they are when %s, and the deploy goes on', (_name, lines) => {
      const c = consoleHost();
      const a = c.repo.commit('A', wwwFiles('A'));
      published(c, CURRENT);
      expect(c.deploy(a).status).toBe(0);
      const b = c.repo.commit('B', wwwFiles('B'));
      published(c, lines);
      const run = c.deploy(b);
      expect(run.status).toBe(0);
      expect(run.out).toContain('public pages: not installed');
      expect(readFileSync(join(dirname(c.live), 'www', 'index.html'), 'utf8')).toBe(
        '<p>home A</p>\n',
      );
      expect(index(c.live)).toBe('<html>B</html>\n');
    });

    it('stops, and puts the previous release back, when the database cannot be asked', () => {
      const c = consoleHost();
      published(c, CURRENT);
      const a = c.repo.commit('A', wwwFiles('A'));
      expect(c.deploy(a).status).toBe(0);
      writeFileSync(join(c.h.root, 'legal-fails'), '');
      const b = c.repo.commit('B', wwwFiles('B'));
      const run = c.deploy(b);
      expect(run.status).toBe(1);
      expect(run.out).toContain('the published texts could not be read from the database');
      expect(run.out).toContain(`rolling back to ${a}`);
      expect(readFileSync(join(dirname(c.live), 'www', 'index.html'), 'utf8')).toBe(
        '<p>home A</p>\n',
      );
    });

    it('puts the old pages back itself when they cannot be installed, and says so', () => {
      const c = consoleHost();
      published(c, CURRENT);
      const a = c.repo.commit('A', wwwFiles('A'));
      expect(c.deploy(a).status).toBe(0);
      const b = c.repo.commit('B', wwwFiles('B'));
      // A cp that fails once when it fills the live www folder.
      const stub = join(c.h.bin, 'cp');
      writeFileSync(
        stub,
        [
          '#!/usr/bin/env bash',
          'last="${*: -1}"',
          'if [[ "$last" == */data/www/ && "$1" == -a && ! -e "$COUSJ_ROOT/cp-failed" ]]; then',
          '  : > "$COUSJ_ROOT/cp-failed"; exit 1',
          'fi',
          'exec /bin/cp "$@"',
        ].join('\n'),
      );
      chmodSync(stub, 0o755);
      const run = c.deploy(b);
      expect(run.status).toBe(1);
      expect(run.out).toContain(
        'the public pages could not be installed; the previous ones are back',
      );
      expect(readFileSync(join(dirname(c.live), 'www', 'index.html'), 'utf8')).toBe(
        '<p>home A</p>\n',
      );
    });

    it('puts the old pages back itself when the saved copy cannot be kept, and says so', () => {
      const c = consoleHost();
      published(c, CURRENT);
      const a = c.repo.commit('A', wwwFiles('A'));
      expect(c.deploy(a).status).toBe(0);
      const b = c.repo.commit('B', wwwFiles('B'));
      // A mv that fails once on the saved copy of the pages, the last step of the swap.
      const stub = join(c.h.bin, 'mv');
      writeFileSync(
        stub,
        [
          '#!/usr/bin/env bash',
          'if [[ "$*" == *www-previous.new* && ! -e "$COUSJ_ROOT/mv-failed" ]]; then',
          '  : > "$COUSJ_ROOT/mv-failed"; exit 1',
          'fi',
          'exec /bin/mv "$@"',
        ].join('\n'),
      );
      chmodSync(stub, 0o755);
      const run = c.deploy(b);
      expect(run.status).toBe(1);
      expect(run.out).toContain('the previous public pages could not be kept; they are back');
      expect(readFileSync(join(dirname(c.live), 'www', 'index.html'), 'utf8')).toBe(
        '<p>home A</p>\n',
      );
    });

    it('refuses a link inside www/ that no listed name catches, and a www that is itself a link', () => {
      const c = consoleHost();
      published(c, CURRENT);
      const a = c.repo.commit('A', wwwFiles('A'));
      expect(c.deploy(a).status).toBe(0);
      const extra = c.repo.commit('B', {
        ...wwwFiles('B'),
        'www/extra': { symlink: 'index.html' },
      });
      const run = c.deploy(extra);
      expect(run.status).toBe(1);
      expect(run.out).toContain('neither a file nor a folder');
      expect(readFileSync(join(dirname(c.live), 'www', 'index.html'), 'utf8')).toBe(
        '<p>home A</p>\n',
      );

      // A release whose www is a link to a folder that holds the four files (a fresh repository, since a
      // folder cannot become a link in place).
      const d = consoleHost();
      published(d, CURRENT);
      const real: Record<string, ReleaseFile> = Object.fromEntries(
        Object.entries(wwwFiles('L')).map(([path, body]) => [
          path.replace('www/', 'www-real/'),
          body,
        ]),
      );
      const linked = d.repo.commit('L', { ...real, www: { symlink: 'www-real' } });
      const second = d.deploy(linked);
      expect(second.status).toBe(1);
      expect(second.out).toContain('the public pages folder is a link');
    });

    it('installs nothing in production, and says so', () => {
      const c = consoleHost({
        APP_ENV: 'production',
        COMPOSE_PROFILES: 'core,pooler,edge',
        CADDY_IDP_SITE: 'off',
        AUTH_PROVIDER: 'azure',
        AUTH_ALLOWED_PROVIDERS: 'azure',
        KEYCLOAK_ENABLED: 'false',
      });
      published(c, CURRENT);
      const run = c.deploy(c.repo.commit('A', wwwFiles('A')));
      expect(run.status).toBe(0);
      expect(run.out).toContain('public pages: not installed (APP_ENV=production)');
      expect(files(join(dirname(c.live), 'www'))).toEqual([]);
      expect(c.calls()).not.toContain('legal_documents');
    });

    it('says that a release without public pages has none, and the deploy goes on', () => {
      const c = consoleHost();
      published(c, CURRENT);
      const run = c.deploy(c.repo.commit('A'));
      expect(run.status).toBe(0);
      expect(run.out).toContain('public pages: this release has none');
      expect(files(join(dirname(c.live), 'www'))).toEqual([]);
    });

    it.each([
      ['a page that is not one of the three', { 'www/delete-account/index.html': '<p>x</p>\n' }],
      ['a stray file next to them', { 'www/privacy/notes.txt': 'x\n' }],
      ['a link', { 'www/site.css': { symlink: 'index.html' } }],
    ] as [string, Record<string, ReleaseFile>][])(
      'refuses a release whose www/ holds %s, and puts the previous release and pages back',
      (_name, extra) => {
        const c = consoleHost();
        published(c, CURRENT);
        const a = c.repo.commit('A', wwwFiles('A'));
        expect(c.deploy(a).status).toBe(0);
        const b = c.repo.commit('B', { ...wwwFiles('B'), ...extra });
        const run = c.deploy(b);
        expect(run.status).toBe(1);
        expect(run.out).toContain('the public pages folder holds');
        expect(run.out).toContain(`rolling back to ${a}`);
        expect(readFileSync(join(dirname(c.live), 'www', 'index.html'), 'utf8')).toBe(
          '<p>home A</p>\n',
        );
        expect(index(c.live)).toBe('<html>A</html>\n');
      },
    );

    it('refuses one file whose name is two of the allowed names on two lines', () => {
      // The list of names is compared line by line: a name with a line break must not pass for two files.
      const c = consoleHost();
      published(c, CURRENT);
      const rest = Object.fromEntries(
        Object.entries(wwwFiles('B')).filter(
          ([path]) => path !== 'www/index.html' && path !== 'www/site.css',
        ),
      );
      const run = c.deploy(
        c.repo.commit('B', { ...rest, 'www/index.html\nsite.css': '<p>x</p>\n' }),
      );
      expect(run.status).toBe(1);
      expect(run.out).toContain('the public pages folder holds a name with a line break');
      expect(files(join(dirname(c.live), 'www'))).toEqual([]);
    });

    it('puts the previous public pages back when the link switch fails after they went live', () => {
      const c = consoleHost();
      published(c, CURRENT);
      const a = c.repo.commit('A', wwwFiles('A'));
      const b = c.repo.commit('B', wwwFiles('B'));
      expect(c.deploy(a).status).toBe(0);
      const stub = join(c.h.bin, 'mv');
      writeFileSync(
        stub,
        [
          '#!/usr/bin/env bash',
          'if [[ "$*" == *current.next* && ! -e "$COUSJ_ROOT/mv-failed" ]]; then',
          '  : > "$COUSJ_ROOT/mv-failed"; exit 1',
          'fi',
          'exec /bin/mv "$@"',
        ].join('\n'),
      );
      chmodSync(stub, 0o755);
      expect(c.deploy(b).status).toBe(1);
      expect(readFileSync(join(dirname(c.live), 'www', 'index.html'), 'utf8')).toBe(
        '<p>home A</p>\n',
      );
      expect(readFileSync(join(dirname(c.live), 'www', 'privacy', 'index.html'), 'utf8')).toContain(
        'A',
      );
    });

    it('lists in deploy.sh the same files that www/ holds, so a new page is a decision made twice', () => {
      const script = read('infra/scripts/deploy.sh');
      const list = /^WWW_FILES=\(([^)]*)\)/m.exec(script)?.[1]?.trim().split(/\s+/) ?? [];
      expect([...list].sort()).toEqual(
        walk('www')
          .map((path) => path.slice('www/'.length))
          .sort(),
      );
    });

    it('stops a deploy whose install or build fails before anything changes, and removes the container', () => {
      for (const [marker, message, name] of [
        ['build-fails', 'the console build failed', 'cousj-console-build'],
        ['install-fails', 'the console packages could not be installed', 'cousj-console-install'],
      ] as const) {
        const c = consoleHost();
        const a = c.repo.commit('A');
        writeFileSync(join(c.h.root, marker), 'x');
        const run = c.deploy(a);
        expect(run.status, marker).toBe(1);
        expect(run.out, marker).toContain(message);
        const calls = c.calls();
        // A timed-out container outlives `timeout`: it is removed by name after the failed run, too.
        expect(calls.lastIndexOf(`docker rm -f ${name}`), marker).toBeGreaterThan(
          calls.indexOf(`--name ${name}`),
        );
        expect(calls, marker).not.toContain('pg_dump');
        expect(calls, marker).not.toContain('up -d');
        expect(existsSync(join(c.h.root, 'current')), marker).toBe(false);
        expect(files(c.live), marker).toEqual([]);
      }
    });

    it('refuses a build when the host has too little memory available, before anything changes', () => {
      const c = consoleHost();
      const a = c.repo.commit('A');
      const meminfo = join(c.h.root, 'meminfo');
      writeFileSync(meminfo, 'MemTotal: 8000000 kB\nMemAvailable: 1048576 kB\n');
      const run = c.deploy(a, { COUSJ_MEMINFO: meminfo });
      expect(run.status).toBe(1);
      expect(run.out).toContain('not enough memory');
      expect(c.calls()).not.toContain('docker run');
      expect(c.calls()).not.toContain('pg_dump');
      writeFileSync(meminfo, 'MemTotal: 8000000 kB\nMemAvailable: 4194304 kB\n');
      expect(c.deploy(a, { COUSJ_MEMINFO: meminfo }).status).toBe(0);
    });

    /** The files of a release that decide the console's build (issue 1439), as the fixture repository holds them. */
    const CONSOLE_INPUTS: Record<string, string> = {
      'apps/console/src/main.tsx': 'export {};\n',
      'apps/mobile/assets/map/cousj-light.json': '{}\n',
      'packages/api-client/src/index.ts': 'export {};\n',
      'patches/one.patch': 'patch\n',
      'package.json': '{}\n',
      'pnpm-lock.yaml': 'lockfileVersion: 9\n',
      'pnpm-workspace.yaml': 'packages: []\n',
      'tsconfig.base.json': '{}\n',
    };
    const builds = (c: ReturnType<typeof consoleHost>): number =>
      c.calls().split('--name cousj-console-build').length - 1;
    /** A console host with release A (with the build's inputs) already deployed. */
    function deployedA(): ReturnType<typeof consoleHost> {
      const c = consoleHost();
      expect(c.deploy(c.repo.commit('A', CONSOLE_INPUTS)).status).toBe(0);
      expect(builds(c)).toBe(1);
      return c;
    }

    it('keeps the live console when its inputs are byte for byte the same, and still writes config.js (issue 1439)', () => {
      const c = deployedA();
      writeFileSync(join(c.live, 'config.js'), 'stale\n');
      const meminfo = join(c.h.root, 'meminfo');
      writeFileSync(meminfo, 'MemTotal: 8000000 kB\nMemAvailable: 1048576 kB\n');
      const run = c.deploy(c.repo.commit('B'), { COUSJ_MEMINFO: meminfo });
      expect(run.status, run.out).toBe(0);
      expect(run.out).toContain('console unchanged');
      expect(builds(c)).toBe(1);
      expect(index(c.live)).toBe('<html>A</html>\n');
      expect(readFileSync(join(c.live, 'config.js'), 'utf8')).toContain('__COUSJ_CONFIG__');
      expect(existsSync(join(c.h.root, 'console-incoming', 'index.html'))).toBe(false);
    });

    it.each([
      ...Object.keys(CONSOLE_INPUTS),
      'apps/console/a-new-file.ts',
      'infra/compose/images.lock',
      // Read by the build or the install though nothing names them: Tailwind obeys a .gitignore above the console,
      // Vite looks for a PostCSS config up to the root, pnpm and corepack read their own files there.
      '.gitignore',
      'apps/.gitignore',
      'postcss.config.js',
      '.pnpmfile.mjs',
      '.corepack.env',
    ])('builds again when %s differs', (path) => {
      const c = deployedA();
      const body =
        path === 'infra/compose/images.lock'
          ? `${NODE_IMAGE.replace(/1{64}/, '2'.repeat(64))}\n`
          : 'changed\n';
      const run = c.deploy(c.repo.commit('B', { [path]: body }));
      expect(run.status, run.out).toBe(0);
      expect(builds(c)).toBe(2);
      expect(index(c.live)).toBe('<html>B</html>\n');
    });

    it('builds every time when an input holds a link, whose target could change unseen', () => {
      const c = deployedA();
      const linked = c.repo.commit('B', { 'packages/linked.ts': { symlink: '../README' } });
      expect(c.deploy(linked).status).toBe(0);
      expect(c.deploy(c.repo.commit('C')).status).toBe(0);
      expect(builds(c)).toBe(3);
    });

    it('builds again when an input is removed, or the build settings differ', () => {
      const c = deployedA();
      expect(c.deploy(c.repo.commit('B', { 'patches/one.patch': null })).status).toBe(0);
      expect(builds(c)).toBe(2);
      const d = c.repo.commit('C');
      expect(c.deploy(d, { COUSJ_CONSOLE_BUILD_HEAP_MB: '1400' }).status).toBe(0);
      expect(builds(c)).toBe(3);
    });

    it.each([
      [
        'there is no record',
        (c: ReturnType<typeof consoleHost>) => {
          rmSync(record(c));
        },
      ],
      [
        'the record is damaged',
        (c: ReturnType<typeof consoleHost>) => {
          writeFileSync(record(c), 'x\n');
        },
      ],
      [
        'the record is empty',
        (c: ReturnType<typeof consoleHost>) => {
          writeFileSync(record(c), '');
        },
      ],
      [
        'a live file was changed',
        (c: ReturnType<typeof consoleHost>) => {
          writeFileSync(join(c.live, 'index.html'), 'other\n');
        },
      ],
      [
        'a live file was added',
        (c: ReturnType<typeof consoleHost>) => {
          writeFileSync(join(c.live, 'extra.js'), 'x\n');
        },
      ],
      [
        'a live file is no longer readable by all',
        (c: ReturnType<typeof consoleHost>) => {
          chmodSync(join(c.live, 'index.html'), 0o600);
        },
      ],
      [
        'a live file is gone',
        (c: ReturnType<typeof consoleHost>) => {
          rmSync(join(c.live, 'assets', 's.bin'));
        },
      ],
    ])('builds again when %s', (_name, damage) => {
      const c = deployedA();
      damage(c);
      const run = c.deploy(c.repo.commit('B'));
      expect(run.status, run.out).toBe(0);
      expect(builds(c)).toBe(2);
      expect(index(c.live)).toBe('<html>B</html>\n');
    });

    it('a rollback after kept builds still puts the previous console back, and a failed smoke test leaves it', () => {
      const c = deployedA();
      const b = c.repo.commit('B', { 'apps/console/src/main.tsx': 'two\n' });
      expect(c.deploy(b).status).toBe(0);
      expect(c.deploy(c.repo.commit('C')).status).toBe(0);
      expect(builds(c)).toBe(2);
      const d = c.repo.commit('D');
      writeFileSync(join(c.h.root, 'smoke-fails'), `${d}\n`);
      expect(c.deploy(d).status).toBe(1);
      expect(index(c.live)).toBe('<html>B</html>\n');
      expect(c.h.run('deploy.sh', ['console-rollback']).status).toBe(0);
      expect(index(c.live)).toBe('<html>A</html>\n');
    });

    it('builds after a failure that came after the console went live, so console-previous is never a failed one', () => {
      const c = deployedA();
      const pages = Object.fromEntries(
        ['charter/index.html', 'index.html', 'privacy/index.html', 'site.css'].map((name) => [
          `www/${name}`,
          'x\n',
        ]),
      );
      const b = c.repo.commit('B', { ...pages, 'apps/console/src/main.tsx': 'two\n' });
      writeFileSync(join(c.h.root, 'legal-fails'), 'x');
      const failed = c.deploy(b);
      expect(failed.status, failed.out).toBe(1);
      expect(builds(c)).toBe(2);
      expect(index(c.live)).toBe('<html>A</html>\n');
      const back = c.repo.commit('C', {
        ...Object.fromEntries(Object.keys(pages).map((path) => [path, null])),
        'apps/console/src/main.tsx': CONSOLE_INPUTS['apps/console/src/main.tsx'] ?? '',
      });
      expect(c.deploy(back).status).toBe(0);
      expect(builds(c)).toBe(3);
      expect(index(join(c.h.root, 'console-previous'))).toBe('<html>A</html>\n');
    });

    it('records nothing for a deploy that failed, so the next one builds', () => {
      const c = deployedA();
      const b = c.repo.commit('B', { 'apps/console/src/main.tsx': 'two\n' });
      writeFileSync(join(c.h.root, 'smoke-fails'), `${b}\n`);
      expect(c.deploy(b).status).toBe(1);
      rmSync(join(c.h.root, 'smoke-fails'));
      expect(c.deploy(b).status).toBe(0);
      expect(builds(c)).toBe(3);
      expect(index(c.live)).toBe('<html>B</html>\n');
    });

    it('builds again when the deploy script itself differs', () => {
      const c = deployedA();
      const copy = mkdtempSync(join(tmpdir(), 'cousj-scripts-'));
      cpSync(SCRIPTS, copy, { recursive: true });
      appendFileSync(join(copy, 'deploy.sh'), '\n# changed\n');
      const run = c.h.run(relative(SCRIPTS, join(copy, 'deploy.sh')), [c.repo.commit('B')], {
        COUSJ_REPO_URL: c.repo.dir,
      });
      expect(run.status, run.out).toBe(0);
      expect(builds(c)).toBe(2);
    });

    it('a refused build lists available and total memory and the five largest containers, names and MB only', () => {
      const c = consoleHost();
      const stats = [
        'cousj-a\t100MiB / 7.6GiB',
        'cousj-b\t2GiB / 7.6GiB',
        'cousj-c\t512MiB / 1GiB',
        'cousj-d\t900kB / 7.6GiB',
        'cousj-e\t300MiB / 7.6GiB',
        'cousj-f\t50MiB / 7.6GiB',
        'cousj-g\t1.5GiB / 7.6GiB',
      ];
      writeFileSync(join(c.h.root, 'stats'), `${stats.join('\n')}\n`);
      const meminfo = join(c.h.root, 'meminfo');
      writeFileSync(meminfo, 'MemTotal: 8192000 kB\nMemAvailable: 1048576 kB\n');
      const run = c.deploy(c.repo.commit('A', CONSOLE_INPUTS), { COUSJ_MEMINFO: meminfo });
      expect(run.status).toBe(1);
      expect(run.out).toContain('not enough memory');
      expect(run.out).toContain('memory: 1024 MB available of 8000 MB');
      const listed = [...run.out.matchAll(/container (\S+): (\d+) MB/g)].map(
        (m) => `${m[1] ?? ''} ${m[2] ?? ''}`,
      );
      expect(listed).toEqual([
        'cousj-b 2048',
        'cousj-g 1536',
        'cousj-c 512',
        'cousj-e 300',
        'cousj-a 100',
      ]);
      expect(c.calls()).not.toContain('docker run');
    });

    it('a refused build still refuses, and says so, when the containers cannot be read', () => {
      const c = consoleHost();
      const meminfo = join(c.h.root, 'meminfo');
      writeFileSync(meminfo, 'MemTotal: 8192000 kB\nMemAvailable: 1048576 kB\n');
      const run = c.deploy(c.repo.commit('A'), { COUSJ_MEMINFO: meminfo });
      expect(run.status).toBe(1);
      expect(run.out).toContain('the memory of the containers could not be read');
      expect(run.out).toContain('not enough memory');
    });

    it('lists every folder the console imports from outside its own (a missed one would keep a stale build)', () => {
      const listed = [
        ...(
          /^CONSOLE_INPUTS_NEEDED=\(([^)]*)\)$/m.exec(read('infra/scripts/deploy.sh'))?.[1] ?? ''
        ).split(' '),
      ];
      expect(listed).toContain('apps/console');
      const top = join(repoRoot, 'apps/console');
      const outside: string[] = [];
      let seen = 0;
      // What a build reads: the sources, the build's scripts and its settings, not the tests' own.
      const built = ['src', 'scripts']
        .flatMap((folder) =>
          readdirSync(join(top, folder), { recursive: true }).map(
            (name) => `${folder}/${String(name)}`,
          ),
        )
        .concat('vite.config.ts', 'index.html', 'tsconfig.json')
        .filter((name) => /\.(tsx?|mjs|css|json|html)$/.test(name) && !/\.test\.tsx?$/.test(name));
      for (const name of built) {
        for (const [, path] of readFileSync(join(top, name), 'utf8').matchAll(
          /["'((](\.\.\/[^"'()\s]*)/g,
        )) {
          const target = relative(repoRoot, join(top, dirname(name), path ?? ''));
          // console-strings.ts names the repository's root, then reads folders under apps/console and packages.
          if (name === 'src/console-strings.ts' && target === '') continue;
          seen += 1;
          if (!listed.some((input) => target === input || target.startsWith(`${input}/`)))
            outside.push(`${name}: ${target}`);
        }
      }
      expect(seen).toBeGreaterThan(0);
      expect(outside).toEqual([]);
    });

    it('refuses a build with a link in it, a linked dist folder or no index.html, and a release that pins no node image', () => {
      for (const mode of ['symlink', 'noindex', 'linkdist']) {
        const c = consoleHost();
        const a = c.repo.commit('A');
        const run = c.deploy(a, { DIST_MODE: mode });
        expect(run.status, mode).toBe(1);
        expect(run.out, mode).toContain('error:');
        expect(c.calls(), mode).not.toContain('pg_dump');
        expect(files(c.live), mode).toEqual([]);
      }
      const c = consoleHost();
      const a = c.repo.commit('A', { 'infra/compose/images.lock': '# no node image here\n' });
      const run = c.deploy(a);
      expect(run.status).toBe(1);
      expect(run.out).toContain('pins no node image');
      expect(c.calls()).not.toContain('docker run');
      expect(c.calls()).not.toContain('pg_dump');
    });

    /** Runs the file the way a browser does and returns what it set on window. */
    function configOf(file: string): unknown {
      const window: Record<string, unknown> = {};
      vm.runInNewContext(readFileSync(file, 'utf8'), { window }, { timeout: 1000 });
      return window['__COUSJ_CONFIG__'];
    }

    it("replaces the build's stub with a config.js written from the host file's public names, and nothing else of it (06 §7.2)", () => {
      const c = consoleHost();
      const a = c.repo.commit('A');
      const file = join(c.live, 'config.js');
      // A first deploy: no live config.js to keep, so the stub must not be what goes live.
      expect(c.deploy(a).status).toBe(0);
      expect(configOf(file)).toEqual({
        apiUrl: `https://api.${DOMAIN}`,
        publishableKey: PUBLISHABLE,
        appEnv: 'staging',
        idpEndSessionUrls: {
          keycloak: `https://idp.${DOMAIN}/realms/usj-dev/protocol/openid-connect/logout`,
        },
      });
      // Every other value of the host file is fictitious but secret-shaped: none may reach a file Caddy serves.
      expect(readFileSync(file, 'utf8')).not.toContain('fictitious-test-value');
      expect(statSync(file).mode & 0o777).toBe(0o644);
      expect(files(c.live).filter((name) => name.includes('config.js'))).toEqual(['config.js']);
    });

    it('writes a new config.js at each deploy, over the live one, and a rollback keeps the live one', () => {
      const c = consoleHost();
      const a = c.repo.commit('A');
      mkdirSync(c.live, { recursive: true });
      writeFileSync(join(c.live, 'config.js'), 'window.__COUSJ_CONFIG__ = {old: true};\n');
      expect(c.deploy(a).status).toBe(0);
      expect(configOf(join(c.live, 'config.js'))).toMatchObject({
        apiUrl: `https://api.${DOMAIN}`,
      });
      const b = c.repo.commit('B');
      expect(c.deploy(b).status).toBe(0);
      writeFileSync(join(c.live, 'config.js'), 'window.__COUSJ_CONFIG__ = {host: true};\n');
      expect(c.h.run('deploy.sh', ['console-rollback']).status).toBe(0);
      expect(readFileSync(join(c.live, 'config.js'), 'utf8')).toContain('host: true');
    });

    it('refuses a value that does not fit, before the database or the live console is touched, and names the variable only', () => {
      const c = consoleHost();
      const a = c.repo.commit('A');
      expect(c.deploy(a).status).toBe(0);
      const file = join(c.live, 'config.js');
      const before = readFileSync(file, 'utf8');
      const b = c.repo.commit('B');
      const set = (name: string, value: string): void => {
        writeFileSync(
          join(c.h.root, '.env'),
          readFileSync(join(c.h.root, '.env'), 'utf8').replace(
            new RegExp(`^${name}=.*$`, 'm'),
            `${name}=${value}`,
          ),
        );
      };
      const good: Record<string, string> = {
        SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE,
        PUBLIC_BASE_DOMAIN: DOMAIN,
        KEYCLOAK_ISSUER_URL: `https://idp.${DOMAIN}/realms/usj-dev`,
      };
      for (const [name, value] of [
        ['SUPABASE_PUBLISHABLE_KEY', 'sb_secret_0000000000000000'],
        ['SUPABASE_PUBLISHABLE_KEY', 'a-legacy-anon-key-0000'],
        ['PUBLIC_BASE_DOMAIN', 'cousj.test"};alert(1);//'],
        ['KEYCLOAK_ISSUER_URL', 'https://idp.other.test/realms/usj-dev'],
        ['PUBLIC_BASE_DOMAIN', 'a..b'],
      ] as const) {
        set(name, value);
        writeFileSync(c.h.log, '');
        const run = c.deploy(b);
        expect(run.status).toBe(1);
        expect(run.out).toContain(name);
        expect(run.out).not.toContain(value);
        expect(c.calls()).not.toContain('pg_dump');
        expect(readFileSync(file, 'utf8')).toBe(before);
        set(name, good[name] ?? '');
      }
      expect(c.deploy(b).status).toBe(0);
    });

    it('omits the end-session URL when Keycloak is off', () => {
      const c = consoleHost();
      writeFileSync(
        join(c.h.root, '.env'),
        readFileSync(join(c.h.root, '.env'), 'utf8').replace(
          /^KEYCLOAK_ENABLED=.*$/m,
          'KEYCLOAK_ENABLED=false',
        ),
      );
      const a = c.repo.commit('A');
      expect(c.deploy(a).status).toBe(0);
      expect(configOf(join(c.live, 'config.js'))).toMatchObject({
        apiUrl: `https://api.${DOMAIN}`,
        idpEndSessionUrls: {},
      });
    });

    it('puts the previous release and console back when the console cannot be put in place', () => {
      const c = consoleHost();
      const a = c.repo.commit('A');
      const b = c.repo.commit('B');
      expect(c.deploy(a).status).toBe(0);
      // A cp that fails once when it writes into the live folder, then works (for the restore).
      const stub = join(c.h.bin, 'cp');
      writeFileSync(
        stub,
        [
          '#!/usr/bin/env bash',
          'last="${*: -1}"',
          'if [[ "$last" == */data/console/ && ! -e "$COUSJ_ROOT/cp-failed" ]]; then',
          '  : > "$COUSJ_ROOT/cp-failed"; exit 1',
          'fi',
          'exec /bin/cp "$@"',
        ].join('\n'),
      );
      chmodSync(stub, 0o755);
      const run = c.deploy(b);
      expect(run.status).toBe(1);
      expect(run.out).toContain('the previous one is back');
      expect(run.out).toContain(`rolling back to ${a}`);
      expect(index(c.live)).toBe('<html>A</html>\n');
      expect(readlinkSync(join(c.h.root, 'current'))).toBe(join(c.h.root, 'releases', a));
    });

    it('puts the previous console back with the previous release when the link switch fails after the swap', () => {
      const c = consoleHost();
      const a = c.repo.commit('A');
      const b = c.repo.commit('B');
      expect(c.deploy(a).status).toBe(0);
      // A mv that fails once on the `current` link, the last step after the console went live.
      const stub = join(c.h.bin, 'mv');
      writeFileSync(
        stub,
        [
          '#!/usr/bin/env bash',
          'if [[ "$*" == *current.next* && ! -e "$COUSJ_ROOT/mv-failed" ]]; then',
          '  : > "$COUSJ_ROOT/mv-failed"; exit 1',
          'fi',
          'exec /bin/mv "$@"',
        ].join('\n'),
      );
      chmodSync(stub, 0o755);
      const run = c.deploy(b);
      expect(run.status).toBe(1);
      expect(run.out).toContain(`rolling back to ${a}`);
      expect(index(c.live)).toBe('<html>A</html>\n');
      expect(readlinkSync(join(c.h.root, 'current'))).toBe(join(c.h.root, 'releases', a));
    });

    it('keeps the saved copy and says so when the restore fails too', () => {
      const c = consoleHost();
      const a = c.repo.commit('A');
      const b = c.repo.commit('B');
      expect(c.deploy(a).status).toBe(0);
      const stub = join(c.h.bin, 'cp');
      writeFileSync(
        stub,
        [
          '#!/usr/bin/env bash',
          'last="${*: -1}"',
          'if [[ "$last" == */data/console/ ]]; then exit 1; fi',
          'exec /bin/cp "$@"',
        ].join('\n'),
      );
      chmodSync(stub, 0o755);
      const run = c.deploy(b);
      expect(run.status).toBe(1);
      expect(run.out).not.toContain('the previous one is back');
      expect(run.out).toContain('by hand');
      expect(index(join(c.h.root, 'console-previous.new'))).toBe('<html>A</html>\n');
    });

    it('rolls back to the previous console, and rolling back again goes forward', () => {
      const c = consoleHost();
      const a = c.repo.commit('A');
      const b = c.repo.commit('B');
      const refused = c.h.run('deploy.sh', ['console-rollback']);
      expect(refused.status).toBe(1);
      expect(refused.out).toContain('no earlier console');
      expect(c.deploy(a).status).toBe(0);
      expect(c.deploy(b).status).toBe(0);
      expect(c.h.run('deploy.sh', ['console-rollback']).status).toBe(0);
      expect(index(c.live)).toBe('<html>A</html>\n');
      expect(c.h.run('deploy.sh', ['console-rollback']).status).toBe(0);
      expect(index(c.live)).toBe('<html>B</html>\n');
    });

    it('uses the node image pinned in images.lock, new enough for the console toolchain (24.15)', () => {
      const lock = read('infra/compose/images.lock')
        .split('\n')
        .filter((line) => line.startsWith('node:'));
      expect(lock.length).toBeGreaterThanOrEqual(1);
      // build_console takes the first `node:` line.
      expect(lock[0]).toMatch(/^node:24\.\d+\.\d+-[a-z0-9.-]+@sha256:[0-9a-f]{64}$/);
      expect(Number((lock[0] ?? '').split('.')[1])).toBeGreaterThanOrEqual(15);
    });

    it('runs every python3 of the host scripts isolated (python3 -I), so a file in the cwd is never imported', () => {
      for (const script of ['deploy.sh', 'smoke.sh']) {
        const calls = read(`infra/scripts/${script}`)
          .split('\n')
          .filter((line) => /\bpython3\b/.test(line) && !line.trimStart().startsWith('#'));
        expect(calls.length, script).toBeGreaterThan(0);
        for (const line of calls) expect(line, `${script}: ${line}`).toMatch(/python3 -I /);
      }
    });

    it('names the right runbook step for the first by-hand copy of the host scripts', () => {
      expect(read('infra/scripts/lib/host-install.sh')).toContain('(runbook step 5)');
    });
  },
);
