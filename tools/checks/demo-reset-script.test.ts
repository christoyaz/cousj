// infra/scripts/demo-reset.sh (design 09 §4.6, §5.7; B23 staging reset), run with bash against a scratch host folder and
// a stub Docker, so no database, network or real host is touched. What it guards: it works on staging only and takes
// nothing but `reset` or `check`; it stops, changing nothing, on every precondition that fails; the SQL it builds is the
// real one (the stub runs the real tools/seed/seed.ts); the wipe and the load go to psql as ONE transaction that ends in
// a commit (reset) or a rollback (check); and a failure of either step is reported, with what is and is not known about the database.
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { read, repoRoot } from './lib/repo.ts';

const SCRIPT = join(repoRoot, 'infra/scripts/demo-reset.sh');
const DOMAIN = 'cousj-staging.duckdns.org';
const ISSUER = `https://idp.${DOMAIN}/realms/usj-dev`;
// A fictitious value of the shape a secret has: it must never appear in a log, a command line or the SQL.
const SECRET = 'fictitious-test-value-0123456789abcdef';

// The stub `docker`: logs every call; `run` plays the Node container by running the real seed generator with the
// arguments the script gave it; `compose ... exec` plays psql by saving what it reads on standard input.
const DOCKER = [
  'echo "docker $*" >> "$STUB_LOG"',
  'if [[ "$1" == run ]]; then',
  '  [[ -z "${STUB_RUN_FAIL:-}" ]] || exit 3',
  '  [[ -z "${STUB_RUN_EMPTY:-}" ]] || exit 0',
  '  [[ -z "${STUB_RUN_WRONG:-}" ]] || { echo "select 1;"; exit 0; }',
  '  args=("$@")',
  '  for i in "${!args[@]}"; do',
  '    if [[ "${args[$i]}" == tools/seed/seed.ts ]]; then exec "$STUB_NODE" "$STUB_SEED" "${args[@]:$((i + 1))}"; fi',
  '  done',
  '  exit 9',
  'fi',
  'if [[ "$1" == compose && " $* " == *" exec "* ]]; then',
  '  cat > "$STUB_PSQL_INPUT"',
  '  exit "${STUB_PSQL_STATUS:-0}"',
  'fi',
  'exit 1',
].join('\n');

interface Host {
  root: string;
  release: string;
  calls: () => string;
  psqlInput: () => string;
  run: (args?: string[], env?: Record<string, string>) => { status: number | null; out: string };
}

function host(values: Record<string, string> = {}, options: { release?: boolean } = {}): Host {
  const root = mkdtempSync(join(tmpdir(), 'cousj-demo-reset-'));
  const stubs = join(root, 'stubs');
  mkdirSync(stubs);
  writeFileSync(join(stubs, 'docker'), `#!/usr/bin/env bash\n${DOCKER}\n`);
  chmodSync(join(stubs, 'docker'), 0o755);
  const env = {
    APP_ENV: 'staging',
    PUBLIC_BASE_DOMAIN: DOMAIN,
    KEYCLOAK_ISSUER_URL: ISSUER,
    POSTGRES_PASSWORD: SECRET,
    ...values,
  };
  writeFileSync(
    join(root, '.env'),
    `${Object.entries(env)
      .map(([name, value]) => `${name}=${value}`)
      .join('\n')}\n`,
  );
  const release = join(root, 'releases', 'abcdef0123456789abcdef0123456789abcdef01');
  if (options.release !== false) {
    mkdirSync(join(release, 'tools/seed'), { recursive: true });
    mkdirSync(join(release, 'infra/compose'), { recursive: true });
    writeFileSync(
      join(release, 'tools/seed/seed.ts'),
      '// the real one runs in the stub container\n',
    );
    copyFileSync(
      join(repoRoot, 'tools/seed/demo-wipe.sql'),
      join(release, 'tools/seed/demo-wipe.sql'),
    );
    copyFileSync(
      join(repoRoot, 'infra/compose/images.lock'),
      join(release, 'infra/compose/images.lock'),
    );
    writeFileSync(join(release, 'infra/compose/docker-compose.yml'), 'services: {}\n');
    symlinkSync(release, join(root, 'current'));
  }
  const log = join(root, 'calls.log');
  const psql = join(root, 'psql-input.sql');
  return {
    root,
    release,
    calls: () => (existsSync(log) ? readFileSync(log, 'utf8') : ''),
    psqlInput: () => (existsSync(psql) ? readFileSync(psql, 'utf8') : ''),
    run: (args = [], extra = {}) => {
      const result = spawnSync('bash', [SCRIPT, ...args], {
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${stubs}:${process.env['PATH'] ?? ''}`,
          COUSJ_ROOT: root,
          STUB_LOG: log,
          STUB_PSQL_INPUT: psql,
          STUB_NODE: process.execPath,
          STUB_SEED: join(repoRoot, 'tools/seed/seed.ts'),
          ...extra,
        },
      });
      return { status: result.status, out: `${result.stdout}${result.stderr}` };
    },
  };
}

const NOTHING_CHANGED = /nothing was changed/;

describe('demo-reset.sh refuses what is not the staging host', () => {
  it('refuses production, and every other APP_ENV, before it touches Docker', () => {
    for (const env of ['production', 'local', 'ci', '']) {
      const h = host({ APP_ENV: env });
      const run = h.run();
      expect(run.status).not.toBe(0);
      expect(run.out).toMatch(/staging only/);
      expect(run.out).toMatch(NOTHING_CHANGED);
      expect(h.calls()).toBe('');
    }
  });

  it('refuses an issuer that is not the host realm, or a domain that is not a plain host name', () => {
    for (const [values, message] of [
      [
        { KEYCLOAK_ISSUER_URL: 'https://idp.example.test/realms/usj-dev' },
        /KEYCLOAK_ISSUER_URL must be/,
      ],
      [
        { KEYCLOAK_ISSUER_URL: `http://idp.${DOMAIN}/realms/usj-dev` },
        /KEYCLOAK_ISSUER_URL must be/,
      ],
      [
        { KEYCLOAK_ISSUER_URL: `https://idp.${DOMAIN}/realms/other` },
        /KEYCLOAK_ISSUER_URL must be/,
      ],
      [
        {
          PUBLIC_BASE_DOMAIN: 'UPPER.test',
          KEYCLOAK_ISSUER_URL: 'https://idp.UPPER.test/realms/usj-dev',
        },
        /not a plain host name/,
      ],
      [
        { PUBLIC_BASE_DOMAIN: 'nodot', KEYCLOAK_ISSUER_URL: 'https://idp.nodot/realms/usj-dev' },
        /not a plain host name/,
      ],
      // a second APP_ENV line: the environment file is not in the strict subset
      [{ ZZ_EXTRA: 'a\nAPP_ENV=production' }, /strict subset/],
    ] as const) {
      const h = host(values);
      const run = h.run();
      expect(run.status, JSON.stringify(values)).not.toBe(0);
      expect(run.out).toMatch(message);
      expect(run.out).toMatch(NOTHING_CHANGED);
      expect(h.calls()).toBe('');
    }
  });

  it('does not echo the value of APP_ENV when it refuses', () => {
    const h = host({ APP_ENV: 'fictitious-secret-123' });
    const run = h.run();
    expect(run.status).not.toBe(0);
    expect(run.out).not.toContain('fictitious-secret-123');
  });

  it('takes only `reset` or `check`: no other word, option or second argument', () => {
    for (const args of [
      ['logs'],
      ['--target', 'production'],
      ['reset', 'now'],
      ['check', '2027-01-01'],
      ["reset';drop"],
      ['production'],
    ]) {
      const h = host();
      const run = h.run(args);
      expect(run.status, args.join(' ')).not.toBe(0);
      expect(run.out).toMatch(/usage: demo-reset\.sh \[reset \| check\]/);
      expect(h.calls()).toBe('');
    }
  });

  it('refuses while a deploy holds the lock', async () => {
    const h = host();
    const lock = join(h.root, 'deploy.lock');
    // Another process holds the lock, as a running deploy.sh does.
    const holder = spawn('flock', ['-x', lock, 'sleep', '30'], { stdio: 'ignore' });
    try {
      for (let i = 0; i < 100 && spawnSync('flock', ['-n', lock, 'true']).status === 0; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      const run = h.run();
      expect(run.out).toMatch(/a deploy is running/);
      expect(run.status).not.toBe(0);
      expect(h.calls()).toBe('');
    } finally {
      holder.kill();
    }
  });

  it('refuses with no release, or a release that has no demo files', () => {
    const none = host({}, { release: false });
    const run = none.run();
    expect(run.status).not.toBe(0);
    expect(run.out).toMatch(/no release is deployed yet/);
    expect(none.calls()).toBe('');
    // an emptied images.lock pins no node image; an emptied or replaced wipe is not sent
    const emptied = host();
    writeFileSync(join(emptied.release, 'infra/compose/images.lock'), '');
    const lock = emptied.run();
    expect(lock.status).not.toBe(0);
    expect(lock.out).toMatch(/pins no node image/);
    const wipe = read('tools/seed/demo-wipe.sql');
    const lines = wipe.trimEnd().split('\n');
    for (const content of [
      '',
      'select 1;\n',
      '-- x\nbegin;\n',
      `${lines[0] ?? ''}\n`,
      `${lines.slice(1).join('\n')}\n`,
      `${lines.slice(0, -1).join('\n')}\n`,
      wipe.replaceAll('demo wipe refused: app.env is', 'ignored'),
    ]) {
      const h = host();
      writeFileSync(join(h.release, 'tools/seed/demo-wipe.sql'), content);
      const r = h.run();
      expect(r.status, JSON.stringify(content)).not.toBe(0);
      expect(r.out).toMatch(/is not the whole staging wipe/);
      expect(h.psqlInput()).toBe('');
    }
    // a release file that is a link is refused
    const linked = host();
    spawnSync('rm', [join(linked.release, 'tools/seed/seed.ts')]);
    symlinkSync(join(repoRoot, 'tools/seed/seed.ts'), join(linked.release, 'tools/seed/seed.ts'));
    const linkRun = linked.run();
    expect(linkRun.status).not.toBe(0);
    expect(linkRun.out).toContain('has no tools/seed/seed.ts');
    expect(linked.calls()).toBe('');
    for (const file of [
      'tools/seed/seed.ts',
      'tools/seed/demo-wipe.sql',
      'infra/compose/images.lock',
      'infra/compose/docker-compose.yml',
    ]) {
      const gone = host();
      spawnSync('rm', [join(gone.release, file)]);
      const r = gone.run();
      expect(r.status, file).not.toBe(0);
      expect(r.out).toContain(`has no ${file}`);
      expect(gone.calls()).toBe('');
    }
  });
});

describe('demo-reset.sh builds the SQL in a locked-down container and sends it as one transaction', () => {
  it('reset: the generator runs without network, read-only, as a plain user, on the pinned image', () => {
    const h = host();
    const run = h.run();
    expect(run.status, run.out).toBe(0);
    const [generate] = h.calls().split('\n');
    expect(generate).toMatch(/^docker run /);
    expect(generate).toContain('--network=none');
    expect(generate).toContain('--read-only');
    expect(generate).toContain('--user 1000:1000');
    expect(generate).toContain('--cap-drop=ALL');
    expect(generate).toContain('no-new-privileges');
    expect(generate).toContain('--pids-limit=256');
    expect(generate).toContain('--rm');
    expect(generate).toContain('--memory-swap=512m');
    expect(generate).toContain('--memory=512m');
    expect(generate).toContain(`-v ${h.release}:/work:ro`);
    const pinned = /^(node:\S+@sha256:[0-9a-f]{64})$/m.exec(read('infra/compose/images.lock'))?.[1];
    expect(pinned).toBeDefined();
    expect(generate).toContain(` ${String(pinned)} node tools/seed/seed.ts `);
    expect(generate).toContain(`--issuer ${ISSUER}`);
    expect(generate).toContain('--no-transaction');
    expect(generate).toMatch(/--now \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z /);
  });

  it('reset: psql reads begin, the wipe, the seed and a commit, as supabase_admin, with ON_ERROR_STOP', () => {
    const h = host();
    const run = h.run(['reset']);
    expect(run.status, run.out).toBe(0);
    const input = h.psqlInput();
    expect(input.startsWith('begin;\n')).toBe(true);
    expect(input.trimEnd().endsWith('commit;')).toBe(true);
    expect(input).not.toContain('rollback;');
    expect(input).not.toContain('set constraints');
    const wipe = read('tools/seed/demo-wipe.sql');
    expect(input).toContain(wipe);
    expect(input.indexOf(wipe)).toBeLessThan(input.indexOf('-- The CoUSJ demo seed'));
    // the real seed, with the staging realm on its identities and no begin or commit of its own
    expect(input).toContain(`'${ISSUER}'`);
    expect(input).not.toContain('idp.127.0.0.1.sslip.io');
    expect(input.match(/^begin;$/gm)).toHaveLength(1);
    expect(input.match(/^commit;$/gm)).toHaveLength(1);
    const exec = h
      .calls()
      .split('\n')
      .find((line) => line.includes(' exec '));
    expect(exec).toContain(
      'exec -T db psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres',
    );
    expect(run.out).toMatch(/the demo data is loaded/);
  });

  it('check: the same SQL ends in a rollback and says nothing changed', () => {
    const h = host();
    const run = h.run(['check']);
    expect(run.status, run.out).toBe(0);
    const input = h.psqlInput();
    expect(input.trimEnd().endsWith('set constraints all immediate;\nrollback;')).toBe(true);
    expect(input).not.toMatch(/^commit;$/m);
    expect(run.out).toMatch(/rolled back; nothing changed/);
  });

  it('never prints or passes a secret of the environment file', () => {
    const h = host();
    const run = h.run();
    expect(run.status, run.out).toBe(0);
    expect(run.out).not.toContain(SECRET);
    expect(h.calls()).not.toContain(SECRET);
    expect(h.psqlInput()).not.toContain(SECRET);
  });

  it('a generator that fails, prints nothing, or prints something else changes nothing and never reaches psql', () => {
    for (const [env, message] of [
      [{ STUB_RUN_FAIL: '1' }, /could not be built/],
      [{ STUB_RUN_EMPTY: '1' }, /unexpected size/],
      [{ STUB_RUN_WRONG: '1' }, /does not start like the demo seed/],
    ] as const) {
      const h = host();
      const run = h.run([], env);
      expect(run.status).not.toBe(0);
      expect(run.out).toMatch(message);
      expect(run.out).toMatch(NOTHING_CHANGED);
      expect(h.psqlInput()).toBe('');
    }
  });

  it('a psql that fails is reported as leaving the database as it was', () => {
    const h = host();
    const run = h.run([], { STUB_PSQL_STATUS: '3' });
    expect(run.status).not.toBe(0);
    expect(run.out).toMatch(/An error of SQL leaves the database as it was/);
    expect(run.out).toMatch(/outcome of a reset is unknown/);
    expect(run.out).not.toMatch(/the demo data is loaded/);
  });

  it('leaves no work folder behind, success or failure', () => {
    for (const env of [{}, { STUB_PSQL_STATUS: '3' }, { STUB_RUN_FAIL: '1' }]) {
      const h = host();
      h.run([], env);
      expect(readdirSync(h.root).filter((name) => name.startsWith('demo-reset.'))).toEqual([]);
    }
  });
});

describe('demo-reset.sh in the repository', () => {
  it('is a host script the deploy installs, and is a plain executable file', () => {
    expect(read('infra/scripts/lib/host-install.sh')).toMatch(
      /HOST_SCRIPTS=\([^)]*\bdemo-reset\.sh\b/,
    );
    // the mode git records, not the one a checkout's umask gave
    const recorded = spawnSync('git', ['ls-files', '-s', 'infra/scripts/demo-reset.sh'], {
      cwd: repoRoot,
      encoding: 'utf8',
    }).stdout;
    expect(recorded).toMatch(/^100755 /);
  });

  it('is shellcheck clean', () => {
    const probe = spawnSync('shellcheck', ['--version'], { encoding: 'utf8' });
    // CI's runners ship shellcheck and a missing one fails there; a developer machine without it warns.
    if (probe.status !== 0) {
      if (process.env['CI']) throw new Error('shellcheck is not installed on this CI runner');
      console.warn('shellcheck is not installed: demo-reset.sh was not checked here');
      return;
    }
    const result = spawnSync('shellcheck', ['-x', '-P', 'SCRIPTDIR', SCRIPT], { encoding: 'utf8' });
    expect(result.stdout + result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('keeps off the command line: it reads no secret and passes the SQL on standard input', () => {
    const code = read('infra/scripts/demo-reset.sh')
      .split('\n')
      .filter((line) => !/^\s*#/.test(line));
    expect(code.filter((line) => /\bset -x\b|xtrace|\bsource\b/.test(line))).toEqual([]);
    expect(code.join('\n')).not.toMatch(/-c ["']/);
  });
});
