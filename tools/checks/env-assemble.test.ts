// infra/scripts/env-assemble.sh (design 01 §5.4, §6.4; B16a): fills the staging host's /opt/cousj/.env in one
// command. The tests run it with bash against a scratch copy of the files it reads, with a stub `docker` that
// runs the vendored key script locally (so no daemon, network or real host is touched). Fixture files are
// named `*.env.fixture`, never `.env`. What they guard: every name of .env.example ends up set, deliberately
// empty or on the type-by-hand list; preflight accepts the result once the typed names are in; no value is
// ever printed; an existing file is never overwritten without --force; the key scripts run in a container
// with no network, and their scratch folder is gone afterwards.
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseEnvNames } from './env-check.ts';
import { read, repoRoot } from './lib/repo.ts';

const POSIX = process.platform !== 'win32';
const HAND = [
  'DUCKDNS_TOKEN',
  'EXPO_ACCESS_TOKEN',
  'ACME_EMAIL',
  'STAFF_PERSONA_PASSWORD',
  'RESTIC_REPOSITORY',
  'AZURE_ACCOUNT_NAME',
  'AZURE_ACCOUNT_SAS',
  'AZURE_ACCOUNT_KEY',
];
// Empty by rule (preflight refuses a value); the script holds it, because a secret scanner flags the plain line.
const EMPTY = 'OPENAI_API_KEY';

/** A scratch copy of the files the script reads (the repo layout), so a test can change one of them. */
function tree(): string {
  const root = mkdtempSync(join(tmpdir(), 'cousj-assemble-tree-'));
  for (const path of [
    'infra/scripts',
    'infra/compose/.env.example',
    'infra/compose/staging.plain.env',
    'infra/compose/images.lock',
    'infra/supabase-docker/docker-compose.yml',
    'infra/supabase-docker/utils/generate-keys.sh',
    'infra/supabase-docker/utils/add-new-auth-keys.sh',
  ]) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    cpSync(join(repoRoot, path), join(root, path), { recursive: true });
  }
  return root;
}

/**
 * A stub `docker` for the key script's container: it records every call, and for `docker run` it runs the
 * command in the mounted folder with the local shell, as the container would (node is on the CI runner).
 */
const STUB_DOCKER = (log: string): string => `#!/usr/bin/env bash
echo "docker $*" >> "${log}"
case "$1" in
  image) exit 0 ;;
  run)
    shift
    mount=''
    while [[ $# -gt 0 ]]; do
      case "$1" in
        -v) mount="\${2%%:*}"; shift 2 ;;
        -w) shift 2; break ;;
        *) shift ;;
      esac
    done
    shift # the image
    cd "$mount" && exec "$@" ;;
  *) exit 1 ;;
esac
`;

interface Run {
  status: number | null;
  out: string;
  envFile: string;
  log: string;
  home: string;
}

function assemble(
  options: {
    root?: string;
    args?: string[];
    existing?: string;
    docker?: string;
  } = {},
): Run {
  const root = options.root ?? tree();
  const home = mkdtempSync(join(tmpdir(), 'cousj-assemble-host-'));
  const bin = join(home, 'bin');
  mkdirSync(bin);
  const log = join(home, 'calls.log');
  writeFileSync(join(bin, 'docker'), options.docker ?? STUB_DOCKER(log));
  chmodSync(join(bin, 'docker'), 0o755);
  const envFile = join(home, 'host.env.fixture');
  if (options.existing !== undefined) writeFileSync(envFile, options.existing, { mode: 0o600 });
  const result = spawnSync(
    'bash',
    [join(root, 'infra/scripts/env-assemble.sh'), ...(options.args ?? [])],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}:${process.env['PATH'] ?? ''}`,
        COUSJ_ROOT: home,
        COUSJ_ENV_FILE: envFile,
        COUSJ_ASSEMBLE_TEST: '1',
        TMPDIR: home,
      },
    },
  );
  return { status: result.status, out: `${result.stdout}${result.stderr}`, envFile, log, home };
}

// One real assembly shared by the tests that only read its result: each run starts openssl and node several times,
// and the unit job runs this file beside the others on one small runner (a slow neighbour timed out in CI).
let shared: Run | undefined;
function good(): Run {
  shared ??= assemble();
  return shared;
}

function parse(path: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (match?.[1] !== undefined) map.set(match[1], match[2] ?? '');
  }
  return map;
}

describe('staging.plain.env: the one source of the plain staging values', () => {
  const plain = parse(join(repoRoot, 'infra/compose/staging.plain.env'));
  const example = parseEnvNames(read('infra/compose/.env.example'));

  it('names only names of .env.example, once each', () => {
    const lines = read('infra/compose/staging.plain.env')
      .split('\n')
      .filter((line) => /^[A-Z]/.test(line))
      .map((line) => line.split('=')[0]);
    expect(new Set(lines).size).toBe(lines.length);
    expect([...plain.keys()].filter((name) => !example.includes(name))).toEqual([]);
  });

  it('holds no secret: no secret-looking name with a value, nothing the student types or the script makes', () => {
    const secretish = /SECRET|PASSWORD|TOKEN|PRIVATE|_KEY\b|JWT_KEYS|JWT_JWKS/;
    const filled = [...plain].filter(([name, value]) => value !== '' && secretish.test(name));
    expect(filled.map(([name]) => name)).toEqual([]);
    for (const name of HAND) expect(plain.has(name)).toBe(false);
  });

  it('is the staging profile of the runbook: Keycloak, no Azure sign-in', () => {
    expect(plain.get('APP_ENV')).toBe('staging');
    expect(plain.get('AUTH_PROVIDER')).toBe('keycloak');
    expect(plain.get('AUTH_ALLOWED_PROVIDERS')).toBe('keycloak');
    expect(plain.get('AZURE_ENABLED')).toBe('false');
    for (const name of [
      'AZURE_CLIENT_ID',
      'AZURE_SECRET',
      'AZURE_TENANT_URL',
      'TRUSTED_PROXY_CIDRS',
    ]) {
      expect(plain.get(name)).toBe('');
    }
    expect(plain.get('COMPOSE_PROFILES')).toBe('core,pooler,studio,edge,idp-dev');
  });
});

describe('env-assemble.sh', () => {
  it('fills every name of .env.example, leaves only the typed ones blank, and says which', () => {
    const run = good();
    expect(run.status, run.out).toBe(0);
    const names = parseEnvNames(read('infra/compose/.env.example'));
    const file = parse(run.envFile);
    expect([...file.keys()]).toEqual(names);
    const plain = parse(join(repoRoot, 'infra/compose/staging.plain.env'));
    const blank = names.filter((name) => file.get(name) === '');
    // The blank ones are the typed names and the plain file's own deliberately empty names.
    expect(
      blank.filter((name) => !HAND.includes(name) && name !== EMPTY && plain.get(name) !== ''),
    ).toEqual([]);
    for (const name of HAND) expect(file.get(name)).toBe('');
    for (const name of [
      'POSTGRES_PASSWORD',
      'SUPABASE_PUBLISHABLE_KEY',
      'SUPABASE_SECRET_KEY',
      'JWT_KEYS',
      'JWT_JWKS',
      'ANON_KEY_ASYMMETRIC',
      'SERVICE_ROLE_KEY_ASYMMETRIC',
      'KEYCLOAK_SECRET',
      'OPS_HEALTH_TOKEN',
      'RESTIC_PASSWORD',
    ]) {
      expect(file.get(name), name).not.toBe('');
    }
    expect(run.out).toMatch(
      /filled \d+ names; type these 8 by hand: DUCKDNS_TOKEN EXPO_ACCESS_TOKEN ACME_EMAIL STAFF_PERSONA_PASSWORD RESTIC_REPOSITORY AZURE_ACCOUNT_NAME AZURE_ACCOUNT_SAS AZURE_ACCOUNT_KEY/,
    );
  });

  it('writes a file preflight accepts once the typed names are in', () => {
    const run = good();
    expect(run.status, run.out).toBe(0);
    const typed = readFileSync(run.envFile, 'utf8')
      .replace('ACME_EMAIL=', 'ACME_EMAIL=ops@example.test')
      .replace('DUCKDNS_TOKEN=', 'DUCKDNS_TOKEN=00000000-0000-4000-8000-000000000000');
    const typedFile = join(run.home, 'typed.env.fixture');
    writeFileSync(typedFile, typed, { mode: 0o600 });
    const preflight = spawnSync('bash', [join(repoRoot, 'infra/scripts/preflight.sh')], {
      encoding: 'utf8',
      env: { ...process.env, COUSJ_ROOT: run.home, COUSJ_ENV_FILE: typedFile },
    });
    expect(`${preflight.stdout}${preflight.stderr}`).toContain('preflight: OK (staging, profiles');
    expect(preflight.status).toBe(0);
  });

  it('writes the strict subset of env_lint, with JSON and spaces in single quotes, so nothing is wrapped by hand', () => {
    const run = good();
    expect(run.status, run.out).toBe(0);
    const lint = spawnSync(
      'bash',
      ['-c', `. "${join(repoRoot, 'infra/scripts/lib/common.sh')}"; env_lint`],
      {
        encoding: 'utf8',
        env: { ...process.env, COUSJ_ROOT: run.home, COUSJ_ENV_FILE: run.envFile },
      },
    );
    expect(`${lint.stdout}${lint.stderr}`).toBe('');
    expect(lint.status).toBe(0);
    const file = parse(run.envFile);
    for (const name of ['JWT_KEYS', 'JWT_JWKS', 'SMTP_SENDER_NAME']) {
      expect(file.get(name), name).toMatch(/^'[^']+'$/);
    }
    const jwks: unknown = JSON.parse((file.get('JWT_JWKS') ?? '').slice(1, -1));
    expect(jwks).toHaveProperty('keys');
    expect(JSON.parse((file.get('JWT_KEYS') ?? '').slice(1, -1))).toBeInstanceOf(Array);
    // A bare value stays bare.
    expect(file.get('APP_ENV')).toBe('staging');
  });

  it('prints no value, only names and counts', () => {
    const run = good();
    expect(run.status, run.out).toBe(0);
    const plain = parse(join(repoRoot, 'infra/compose/staging.plain.env'));
    for (const [name, value] of parse(run.envFile)) {
      // Short plain values (a port, "true") may appear in a message by chance; secrets never.
      if (value.length >= 8 && !plain.has(name)) expect(run.out, name).not.toContain(value);
    }
    expect(run.out).not.toContain('sb_secret_');
    expect(run.out).not.toContain('eyJ');
  });

  it('makes each secret fresh: two runs share none', () => {
    const first = parse(good().envFile);
    const second = parse(assemble().envFile);
    for (const name of ['POSTGRES_PASSWORD', 'JWT_JWKS', 'SECRET_KEY_BASE', 'KEYCLOAK_SECRET']) {
      expect(first.get(name)).not.toBe(second.get(name));
    }
  });

  it('writes the file with mode 0600', () => {
    const run = good();
    // Windows has no POSIX modes: there the expectation is vacuous, never skipped (09 §3.2 C3).
    expect(POSIX ? statSync(run.envFile).mode & 0o777 : 0o600).toBe(0o600);
  });

  it('refuses to overwrite an existing file without --force, and leaves it as it was', () => {
    const run = assemble({ existing: 'KEEP=me\n' });
    expect(run.status).toBe(1);
    expect(run.out).toContain('already exists');
    expect(readFileSync(run.envFile, 'utf8')).toBe('KEEP=me\n');
    expect(existsSync(run.log)).toBe(false);
  });

  it('with --force keeps the old file beside the new one, never deleting a secret', () => {
    const run = assemble({ existing: 'KEEP=me\n', args: ['--force'] });
    expect(run.status, run.out).toBe(0);
    expect(parse(run.envFile).has('POSTGRES_PASSWORD')).toBe(true);
    const kept = readdirSync(run.home).filter((name) =>
      name.startsWith('host.env.fixture.replaced-'),
    );
    expect(kept).toHaveLength(1);
    const keptPath = join(run.home, kept[0] ?? '');
    expect(readFileSync(keptPath, 'utf8')).toBe('KEEP=me\n');
    expect(POSIX ? statSync(keptPath).mode & 0o777 : 0o600).toBe(0o600);
    expect(run.out).not.toContain('KEEP=me');
  });

  it('runs the key script in a container with no network, from the pinned image, then deletes its folder', () => {
    const run = good();
    expect(run.status, run.out).toBe(0);
    const calls = readFileSync(run.log, 'utf8')
      .split('\n')
      .filter((line) => line.startsWith('docker run'));
    expect(calls).toHaveLength(1);
    const call = calls[0] ?? '';
    for (const flag of [
      '--rm',
      '--network none',
      '--cap-drop ALL',
      '--security-opt no-new-privileges',
      '--memory 256m',
      '--pids-limit 64',
    ]) {
      expect(call).toContain(flag);
    }
    const pinned = /^(node:\S+@sha256:[0-9a-f]{64})$/m.exec(read('infra/compose/images.lock'))?.[1];
    expect(pinned).toBeDefined();
    expect(call).toContain(` ${pinned ?? ''} `);
    expect(call).toContain('add-new-auth-keys.sh --update-env');
    const mount = /-v (\S+):\/work/.exec(call)?.[1] ?? '';
    expect(mount).not.toBe('');
    expect(existsSync(mount)).toBe(false);
    expect(readdirSync(run.home).filter((name) => name.startsWith('cousj-assemble'))).toEqual([]);
  });

  it('writes nothing and deletes its folder when the container fails', () => {
    const run = assemble({ docker: '[[ "$1" == image ]] && exit 0\nexit 1' });
    expect(run.status).toBe(1);
    expect(run.out).toContain('add-new-auth-keys.sh failed');
    expect(existsSync(run.envFile)).toBe(false);
    expect(readdirSync(run.home).filter((name) => name.startsWith('cousj-assemble'))).toEqual([]);
  });

  it('refuses a name of .env.example that nothing fills, naming it and writing nothing', () => {
    const root = tree();
    const example = join(root, 'infra/compose/.env.example');
    writeFileSync(example, `${readFileSync(example, 'utf8')}\nA_NEW_NAME=\n`);
    const run = assemble({ root });
    expect(run.status).toBe(1);
    expect(run.out).toContain('A_NEW_NAME');
    expect(existsSync(run.envFile)).toBe(false);
  });

  it('refuses a plain value for a name that is generated or typed by hand, or not in .env.example', () => {
    for (const extra of [
      'POSTGRES_PASSWORD=x',
      'ACME_EMAIL=ops@example.test',
      'NOT_A_NAME_ANYWHERE=1',
    ]) {
      const root = tree();
      const plain = join(root, 'infra/compose/staging.plain.env');
      writeFileSync(plain, `${readFileSync(plain, 'utf8')}\n${extra}\n`);
      const run = assemble({ root });
      expect(run.status, extra).toBe(1);
      expect(run.out).toContain(extra.split('=')[0] ?? '');
      expect(run.out).not.toContain(extra);
      expect(existsSync(run.envFile)).toBe(false);
    }
  });
});

describe('docs/runbooks/staging-host.md step 11', () => {
  it('runs env-assemble.sh, types the blank names, then runs preflight', () => {
    const runbook = read('docs/runbooks/staging-host.md');
    expect(runbook).toContain('infra/scripts/env-assemble.sh');
    for (const name of HAND) expect(runbook).toContain(name);
    expect(runbook).toContain('preflight.sh');
  });
});
