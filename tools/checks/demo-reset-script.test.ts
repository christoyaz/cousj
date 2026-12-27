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
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { read, repoRoot } from './lib/repo.ts';

// Every test starts bash scripts and some start node: under the CI's load (the whole tools suite runs at once) one of
// them took 5.6 s against vitest's 5 s default (run 51150103600; the same test takes about 1 s alone).
vi.setConfig({ testTimeout: 60_000 });

const SCRIPT = join(repoRoot, 'infra/scripts/demo-reset.sh');
const DOMAIN = 'cousj-staging.duckdns.org';
const ISSUER = `https://idp.${DOMAIN}/realms/usj-dev`;
// A fictitious value of the shape a secret has: it must never appear in a log, a command line or the SQL.
const SECRET = 'fictitious-test-value-0123456789abcdef';
// The host's private staff password, as fictitious: only the Keycloak step may read it, on its standard input.
const STAFF_PASSWORD = 'fictitious-staff-value-0123456789';

// The stub `docker`: logs every call; `run` plays the Node container by running the real seed generator with the
// arguments the script gave it; `compose ... exec` plays psql by saving what it reads on standard input.
const DOCKER = [
  'echo "docker $*" >> "$STUB_LOG"',
  // The second container run makes the demo's saved routes: it reads the pairs and prints SQL.
  'if [[ "$1" == run && " $* " == *" tools/seed/demo-routes.ts "* ]]; then',
  '  cat > "$STUB_ROUTES_INPUT"',
  '  [[ -z "${STUB_ROUTES_FAIL:-}" ]] || exit 1',
  '  echo "${STUB_ROUTES_SQL:--- CoUSJ saved demo routes}"',
  '  exit 0',
  'fi',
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
  'if [[ "$1" == compose && " $* " == *" exec -T storage "* ]]; then',
  '  cat > "$STUB_STORAGE_INPUT"',
  '  exit "${STUB_STORAGE_STATUS:-0}"',
  'fi',
  // The saved routes' two psql calls are marked, so they do not overwrite the reset's own input.
  'if [[ "$1" == compose && " $* " == *" cousj=demo-routes-read "* ]]; then cat >/dev/null; echo "{\\"version\\":\\"20261226\\"}"; exit 0; fi',
  'if [[ "$1" == compose && " $* " == *" cousj=demo-routes-write "* ]]; then cat > "$STUB_ROUTES_WRITTEN"; exit "${STUB_ROUTES_WRITE_STATUS:-0}"; fi',
  // First the script is written into the Keycloak container (tee), then run there with `set` or `check`.
  // STUB_KEYCLOAK_COPY_INTERRUPTED=n: the n-th copy ends the way `docker compose` does after a Ctrl-C.
  'if [[ "$1" == compose && " $* " == *" exec -T keycloak tee "* ]]; then',
  '  cat >/dev/null; echo "docker KEYCLOAK-COPY" >> "$STUB_LOG"',
  '  [[ "$(grep -c "KEYCLOAK-COPY$" "$STUB_LOG")" != "${STUB_KEYCLOAK_COPY_INTERRUPTED:-0}" ]] || exit 130',
  '  exit 0',
  'fi',
  'if [[ "$1" == compose && " $* " == *" exec -T keycloak "* ]]; then',
  '  cat > "$STUB_KEYCLOAK_INPUT"',
  '  echo "docker KEYCLOAK-DONE ${*: -1}" >> "$STUB_LOG"',
  // STUB_KEYCLOAK_<MODE>_FAILS=n: the first n runs of that mode fail, saying what the script inside would say.
  '  mode="${*: -1}"; fails="STUB_KEYCLOAK_${mode^^}_FAILS"',
  '  if (( $(grep -c "KEYCLOAK-DONE $mode\\$" "$STUB_LOG") <= ${!fails:-0} )); then',
  '    echo "staff-password: ${STUB_KEYCLOAK_SAYS:-the Keycloak admin sign-in failed}" >&2; exit 1',
  '  fi',
  '  exit "${STUB_KEYCLOAK_STATUS:-0}"',
  'fi',
  'if [[ "$1" == compose && " $* " == *" exec "* ]]; then',
  '  cat > "$STUB_PSQL_INPUT"',
  // A psql that takes a while is one process that the signal itself ends, with no shell in between. It must not be a bash
  // that waits on `sleep`: bash can drop a SIGINT that arrives as that child starts, and then waits out the sleep.
  '  [[ "${STUB_PSQL_SLEEP:-0}" == 0 ]] || exec "$STUB_NODE" "$(dirname "$0")/psql-stub.js"',
  '  exit "${STUB_PSQL_STATUS:-0}"',
  'fi',
  'if [[ "$1" == compose && " $* " == *" stop "* ]]; then [[ -z "${STUB_STDIN_LOG:-}" ]] || cat >"$STUB_STDIN_LOG"; exit "${STUB_STOP_STATUS:-0}"; fi',
  'if [[ "$1" == compose && " $* " == *" restart keycloak"* ]]; then exit "${STUB_RESTART_STATUS:-0}"; fi',
  // The wait for Keycloak after its restart has its own status: the STUB_UP_* settings are the API services'.
  'if [[ "$1" == compose && " $* " == *" up "* && "${*: -1}" == keycloak ]]; then exit "${STUB_KEYCLOAK_UP_STATUS:-0}"; fi',
  'if [[ "$1" == compose && " $* " == *" up "* ]]; then',
  // Like the real docker compose, a start of a few seconds handles INT and TERM itself and stops at once.
  '  if [[ "${STUB_UP_SLEEP:-0}" != 0 ]]; then',
  '    "$STUB_NODE" "$(dirname "$0")/up-stub.js" || exit 130',
  '  else echo "start progress" >&2; echo "docker UP-DONE" >> "$STUB_LOG"; fi',
  '  exit "${STUB_UP_STATUS:-0}"',
  'fi',
  'exit 1',
].join('\n');

// The stand-in for a slow `docker compose up`: it handles INT and TERM itself (as the real one does) and exits 130.
const UP_STUB = `process.stderr.write('start progress\\n');
process.on('SIGINT', () => process.exit(130));
process.on('SIGTERM', () => process.exit(130));
setTimeout(() => {
  require('node:fs').appendFileSync(process.env.STUB_LOG, 'docker UP-DONE\\n');
}, Number(process.env.STUB_UP_SLEEP) * 1000);
`;

// The slow psql: it says that it runs only once it does, so a test that waits for that line signals a process that
// is there to get the signal.
const PSQL_STUB = `require('node:fs').appendFileSync(process.env.STUB_LOG, 'docker PSQL-RUNNING\\n');
setTimeout(() => process.exit(Number(process.env.STUB_PSQL_STATUS || 0)), Number(process.env.STUB_PSQL_SLEEP) * 1000);
`;

interface Host {
  root: string;
  release: string;
  calls: () => string;
  psqlInput: () => string;
  storageInput: () => string;
  keycloakInput: () => string;
  run: (args?: string[], env?: Record<string, string>) => { status: number | null; out: string };
}

function host(values: Record<string, string> = {}, options: { release?: boolean } = {}): Host {
  const root = mkdtempSync(join(tmpdir(), 'cousj-demo-reset-'));
  const stubs = join(root, 'stubs');
  mkdirSync(stubs);
  writeFileSync(join(stubs, 'docker'), `#!/usr/bin/env bash\n${DOCKER}\n`);
  chmodSync(join(stubs, 'docker'), 0o755);
  writeFileSync(join(stubs, 'up-stub.js'), UP_STUB);
  writeFileSync(join(stubs, 'psql-stub.js'), PSQL_STUB);
  const env = {
    APP_ENV: 'staging',
    PUBLIC_BASE_DOMAIN: DOMAIN,
    KEYCLOAK_ISSUER_URL: ISSUER,
    POSTGRES_PASSWORD: SECRET,
    COMPOSE_PROFILES: 'core,edge,idp-dev',
    STAFF_PERSONA_PASSWORD: STAFF_PASSWORD,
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
    // The rule for the staff password is the release's own preflight.sh, and the step inside Keycloak its own file.
    mkdirSync(join(release, 'infra/scripts/lib'), { recursive: true });
    mkdirSync(join(release, 'infra/keycloak'), { recursive: true });
    for (const file of [
      'infra/scripts/preflight.sh',
      'infra/scripts/lib/common.sh',
      'infra/keycloak/set-staff-password.sh',
      'tools/seed/demo-routes.ts',
      'tools/seed/demo-routes.sql',
    ]) {
      copyFileSync(join(repoRoot, file), join(release, file));
      chmodSync(join(release, file), 0o755);
    }
    symlinkSync(release, join(root, 'current'));
  }
  const log = join(root, 'calls.log');
  const psql = join(root, 'psql-input.sql');
  const storage = join(root, 'storage-input.js');
  const keycloak = join(root, 'keycloak-input.txt');
  return {
    root,
    release,
    calls: () => (existsSync(log) ? readFileSync(log, 'utf8') : ''),
    psqlInput: () => (existsSync(psql) ? readFileSync(psql, 'utf8') : ''),
    storageInput: () => (existsSync(storage) ? readFileSync(storage, 'utf8') : ''),
    keycloakInput: () => (existsSync(keycloak) ? readFileSync(keycloak, 'utf8') : ''),
    run: (args = [], extra = {}) => {
      const result = spawnSync('bash', [SCRIPT, ...args], {
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${stubs}:${process.env['PATH'] ?? ''}`,
          COUSJ_ROOT: root,
          STUB_LOG: log,
          STUB_PSQL_INPUT: psql,
          STUB_STORAGE_INPUT: storage,
          STUB_KEYCLOAK_INPUT: keycloak,
          COUSJ_DEMO_KEYCLOAK_RETRY_SECONDS: '0',
          STUB_ROUTES_INPUT: join(root, 'routes-input.json'),
          STUB_ROUTES_WRITTEN: join(root, 'routes-written.sql'),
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

  it('takes only `reset`, `check`, `staff-password` or `allow-key`: no other word, option or second argument', () => {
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
      expect(run.out).toMatch(
        /usage: demo-reset\.sh \[reset \| check \| staff-password \| allow-key\]/,
      );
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
      'infra/scripts/preflight.sh',
      'infra/keycloak/set-staff-password.sh',
      'tools/seed/demo-routes.ts',
      'tools/seed/demo-routes.sql',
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
      .find((line) => line.includes(' exec -T db '));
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

// The calls of the log that name a compose action, in order, as one word each.
function steps(h: Host): string[] {
  const words: string[] = [];
  for (const line of h.calls().split('\n')) {
    if (line.startsWith('docker run ')) words.push('generate');
    else if (line.includes(' exec -T db psql')) words.push('psql');
    else if (line.includes(' exec -T storage node -')) words.push('exports');
    else if (/ stop auth rest functions$/.test(line)) words.push('stop');
    else if (/ up -d --wait --no-recreate auth rest functions$/.test(line)) words.push('start');
  }
  return words;
}

describe('demo-reset.sh stops the API and sign-in during a reset, and empties the exports bucket', () => {
  it('reset: stops auth, rest and functions, runs the transaction, empties the bucket, starts them again', () => {
    const h = host();
    const run = h.run();
    expect(run.status, run.out).toBe(0);
    expect(steps(h)).toEqual(['generate', 'stop', 'psql', 'exports', 'start']);
  });

  it('check: stops nothing and empties nothing (the rolled-back transaction needs neither)', () => {
    const h = host();
    const run = h.run(['check']);
    expect(run.status, run.out).toBe(0);
    expect(steps(h)).toEqual(['generate', 'psql']);
    expect(h.storageInput()).toBe('');
  });

  it('a failing psql still starts the services again, and the exports are left alone', () => {
    const h = host();
    const run = h.run([], { STUB_PSQL_STATUS: '3' });
    expect(run.status).not.toBe(0);
    expect(run.out).toMatch(/An error of SQL leaves the database as it was/);
    expect(steps(h)).toEqual(['generate', 'stop', 'psql', 'start']);
  });

  it('a generator that fails stops nothing', () => {
    const h = host();
    h.run([], { STUB_RUN_FAIL: '1' });
    expect(steps(h)).toEqual(['generate']);
  });

  it('a stop that fails still tries to start every service, and changes nothing else', () => {
    const h = host();
    const run = h.run([], { STUB_STOP_STATUS: '1' });
    expect(run.status).not.toBe(0);
    expect(run.out).toMatch(/could not be stopped/);
    expect(run.out).toMatch(NOTHING_CHANGED);
    expect(steps(h)).toEqual(['generate', 'stop', 'start']);
    expect(h.psqlInput()).toBe('');
  });

  it('services that do not come back make the run fail loudly, even after a good reset', () => {
    const h = host();
    const run = h.run([], { STUB_UP_STATUS: '1' });
    expect(run.status).not.toBe(0);
    expect(run.out).toMatch(/did not come back/);
    expect(run.out).toMatch(/the demo data is loaded/);
  });

  it('an exports bucket that cannot be emptied fails after the commit and says what is left', () => {
    const h = host();
    const run = h.run([], { STUB_STORAGE_STATUS: '1' });
    expect(run.status).not.toBe(0);
    expect(run.out).toMatch(/exports bucket could not be emptied/);
    expect(run.out).toMatch(/the demo data is loaded/);
    expect(steps(h)).toEqual(['generate', 'stop', 'psql', 'exports', 'start']);
  });

  // The script as a child in its own process group, signalled as a whole as a terminal's Ctrl-C does (bash runs its
  // trap once the command it waits for has ended, so that command must get the signal too).
  function launch(h: Host, extra: Record<string, string>, args: string[] = []) {
    const child = spawn('bash', [SCRIPT, ...args], {
      env: {
        ...process.env,
        PATH: `${join(h.root, 'stubs')}:${process.env['PATH'] ?? ''}`,
        COUSJ_ROOT: h.root,
        STUB_LOG: join(h.root, 'calls.log'),
        STUB_PSQL_INPUT: join(h.root, 'psql-input.sql'),
        STUB_STORAGE_INPUT: join(h.root, 'storage-input.js'),
        STUB_NODE: process.execPath,
        STUB_SEED: join(repoRoot, 'tools/seed/seed.ts'),
        ...extra,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    let out = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (chunk: Buffer) => {
        out += chunk.toString();
      });
    }
    const exited = new Promise<number | null>((resolve) => {
      child.once('exit', (code) => {
        resolve(code);
      });
    });
    return { child, exited, output: () => out };
  }

  async function until(done: () => boolean): Promise<void> {
    for (let i = 0; i < 1200 && !done(); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(done()).toBe(true);
  }

  const psqlRuns = (h: Host) => () => h.calls().includes('docker PSQL-RUNNING');

  // The stubs sleep (120 s) for longer than any test limit (60 s), so a signal that does not end the stub cannot
  // pass by waiting for the sleep. A script that ignores the signals fails on the exit code.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    for (const phase of ['in the transaction', 'while the services start'] as const) {
      it(`${signal} ${phase}: services started, no work folder`, async () => {
        const h = host();
        const during = phase === 'in the transaction';
        const run = launch(h, {
          STUB_PSQL_SLEEP: during ? '120' : '0',
          STUB_UP_SLEEP: during ? '0' : '3',
        });
        await until(during ? psqlRuns(h) : () => steps(h).includes('start'));
        process.kill(-(run.child.pid ?? 0), signal);
        const code = await run.exited;
        // A signal in the transaction ends the run (143) after the services start again; one during the final start
        // does not reach the start (its own process group), so the services come up and the run ends as a good one.
        expect(code).toBe(during ? 143 : 0);
        expect(run.output()).toContain(during ? 'interrupted' : 'emptying the exports bucket');
        expect(h.calls()).toContain('docker UP-DONE');
        expect(steps(h).at(-1)).toBe('start');
        expect(readdirSync(h.root).filter((name) => name.startsWith('demo-reset.'))).toEqual([]);
      }, 60_000);
    }
  }

  it('a reader that went away (closed pipe) does not stop the services from starting', async () => {
    const h = host();
    const run = launch(h, { STUB_PSQL_SLEEP: '2', STUB_UP_SLEEP: '1' });
    await until(psqlRuns(h));
    run.child.stdout.destroy();
    run.child.stderr.destroy();
    await run.exited;
    expect(h.calls()).toContain('docker UP-DONE');
    expect(steps(h).at(-1)).toBe('start');
  }, 60_000);

  it('a hang-up with the output closed still starts the services (bash must not die of SIGPIPE first)', async () => {
    const h = host();
    const run = launch(h, { STUB_PSQL_SLEEP: '120', STUB_UP_SLEEP: '1' });
    await until(psqlRuns(h));
    run.child.stdout.destroy();
    run.child.stderr.destroy();
    process.kill(-(run.child.pid ?? 0), 'SIGHUP');
    const code = await run.exited;
    expect(code).toBe(143);
    expect(h.calls()).toContain('docker UP-DONE');
    expect(steps(h).at(-1)).toBe('start');
    expect(readdirSync(h.root).filter((name) => name.startsWith('demo-reset.'))).toEqual([]);
  }, 60_000);

  it('two signals in a row still end in the start of the services', async () => {
    const h = host();
    const run = launch(h, { STUB_PSQL_SLEEP: '120', STUB_UP_SLEEP: '1' });
    await until(psqlRuns(h));
    process.kill(-(run.child.pid ?? 0), 'SIGHUP');
    process.kill(-(run.child.pid ?? 0), 'SIGTERM');
    process.kill(-(run.child.pid ?? 0), 'SIGINT');
    const code = await run.exited;
    expect(code).toBe(143);
    expect(h.calls()).toContain('docker UP-DONE');
    expect(readdirSync(h.root).filter((name) => name.startsWith('demo-reset.'))).toEqual([]);
  }, 60_000);

  it('a check that is interrupted does not claim an unknown outcome (nothing was stopped or committed)', async () => {
    const h = host();
    const run = launch(h, { STUB_PSQL_SLEEP: '120' }, ['check']);
    await until(psqlRuns(h));
    process.kill(-(run.child.pid ?? 0), 'SIGTERM');
    const code = await run.exited;
    expect(code).toBe(143);
    expect(run.output()).not.toContain('interrupted');
    expect(steps(h)).toEqual(['generate', 'psql']);
  }, 60_000);

  // A signal that lands right at the start of the clean-up, when the script ends by itself: injected on the first
  // command of `cleanup` through BASH_ENV (a DEBUG trap with `set -T`), so the window is hit every time.
  for (const [what, extra] of [
    ['a good reset', {}],
    ['a failing psql', { STUB_PSQL_STATUS: '3' }],
  ] as const) {
    it(`a signal at the very start of the clean-up after ${what} still starts the services`, async () => {
      const h = host();
      const hook = join(h.root, 'inject.sh');
      writeFileSync(
        hook,
        [
          'if [[ $0 == */demo-reset.sh ]]; then',
          '  set -T',
          "  trap 'if [[ ${FUNCNAME[0]:-} == cleanup && -z ${__x:-} ]]; then __x=1; kill -TERM $$; fi' DEBUG",
          'fi',
          '',
        ].join('\n'),
      );
      const run = launch(h, { ...extra, BASH_ENV: hook });
      const code = await run.exited;
      expect(code).toBe(143);
      expect(steps(h).at(-1)).toBe('start');
      expect(h.calls()).toContain('docker UP-DONE');
      expect(readdirSync(h.root).filter((name) => name.startsWith('demo-reset.'))).toEqual([]);
    }, 60_000);
  }

  it('a start that never finishes is ended by its time limit, loudly, and the run ends non-zero', async () => {
    const h = host();
    const run = launch(h, { STUB_UP_SLEEP: '120', COUSJ_DEMO_START_SECONDS: '1' });
    const code = await run.exited;
    expect(code).not.toBe(0);
    expect(run.output()).toMatch(/did not come back/);
    expect(h.calls()).not.toContain('docker UP-DONE');
  }, 60_000);
});

describe('the script that empties the exports bucket (runs inside the storage container)', () => {
  // A stand-in for the Storage API: a bucket with folders per member, listing by prefix, bulk delete by path.
  async function withStorage(
    files: string[],
    options: { listStatus?: number; deleteStatus?: number; deleteKeeps?: boolean } = {},
  ): Promise<{
    run: (key?: string) => Promise<{ status: number | null; out: string }>;
    left: () => string[];
    seen: string[];
    stop: () => Promise<void>;
  }> {
    const { createServer } = await import('node:http');
    const left = new Set(files);
    const seen: string[] = [];
    const server = createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
      req.on('end', () => {
        seen.push(`${req.method ?? ''} ${req.url ?? ''} auth=${req.headers.authorization ?? ''}`);
        const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        if (req.method === 'POST' && req.url === '/object/list/exports') {
          if (options.listStatus !== undefined) {
            res.statusCode = options.listStatus;
            res.end('{"error":"stand-in failure"}');
            return;
          }
          const prefix = typeof body['prefix'] === 'string' ? body['prefix'] : '';
          const seenNames = new Set<string>();
          const rows: { name: string; id: string | null }[] = [];
          for (const path of left) {
            if (prefix !== '' && !path.startsWith(`${prefix}/`)) continue;
            const rest = prefix === '' ? path : path.slice(prefix.length + 1);
            const [head, ...tail] = rest.split('/');
            if (head === undefined || seenNames.has(head)) continue;
            seenNames.add(head);
            rows.push({ name: head, id: tail.length === 0 ? `id-${head}` : null });
          }
          // The real API pages: limit and offset, in name order.
          rows.sort((x, y) => x.name.localeCompare(y.name));
          const limit = typeof body['limit'] === 'number' ? body['limit'] : 100;
          const offset = typeof body['offset'] === 'number' ? body['offset'] : 0;
          res.end(JSON.stringify(rows.slice(offset, offset + limit)));
          return;
        }
        if (req.method === 'DELETE' && req.url === '/object/exports') {
          if (options.deleteStatus !== undefined) {
            res.statusCode = options.deleteStatus;
            res.end('{"error":"stand-in failure"}');
            return;
          }
          if (options.deleteKeeps !== true)
            for (const path of body['prefixes'] as string[]) left.delete(path);
          res.end('[]');
          return;
        }
        res.statusCode = 400;
        res.end('{}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    const h = host();
    h.run();
    const script = h.storageInput();
    expect(script).not.toBe('');
    const file = join(h.root, 'exports.js');
    writeFileSync(
      file,
      script.replace(/http:\/\/127\.0\.0\.1:5000/g, `http://127.0.0.1:${String(port)}`),
    );
    return {
      // Asynchronous: the stand-in API lives in this process, so a blocking spawn would never be answered.
      run: (key = 'the-container-key') =>
        new Promise((resolve) => {
          const child = spawn(process.execPath, [file], {
            env: { PATH: process.env['PATH'] ?? '', SERVICE_KEY: key },
          });
          let out = '';
          child.stdout.on('data', (chunk: Buffer) => {
            out += chunk.toString();
          });
          child.stderr.on('data', (chunk: Buffer) => {
            out += chunk.toString();
          });
          child.on('close', (status) => {
            resolve({ status, out });
          });
        }),
      left: () => [...left],
      seen,
      stop: () =>
        new Promise<void>((resolve) => {
          server.close(() => {
            resolve();
          });
        }),
    };
  }

  it('deletes every file of every member folder, with the container key, and nothing else', async () => {
    const api = await withStorage(['u1/a.zip', 'u1/b.zip', 'u2/c.zip', 'root.zip']);
    try {
      const result = await api.run();
      expect(result.status, result.out).toBe(0);
      expect(api.left()).toEqual([]);
      expect(api.seen.every((line) => line.endsWith('auth=Bearer the-container-key'))).toBe(true);
      expect(api.seen.some((line) => line.startsWith('DELETE /object/exports'))).toBe(true);
    } finally {
      await api.stop();
    }
  });

  it('an empty bucket is fine, and a missing key is not', async () => {
    const empty = await withStorage([]);
    try {
      const done = await empty.run();
      expect(done.status).toBe(0);
      expect(done.out).toMatch(/emptied \(0 files\)/);
      expect((await empty.run('')).status).not.toBe(0);
    } finally {
      await empty.stop();
    }
  });

  it('pages: more than 100 member folders, and more than 100 files in one folder', async () => {
    const many = [
      ...Array.from({ length: 230 }, (_, i) => `member-${String(i)}/export.zip`),
      ...Array.from({ length: 250 }, (_, i) => `busy/file-${String(i)}.zip`),
    ];
    const api = await withStorage(many);
    try {
      const result = await api.run();
      expect(result.status, result.out).toBe(0);
      expect(result.out).toMatch(/emptied \(480 files\)/);
      expect(api.left()).toEqual([]);
    } finally {
      await api.stop();
    }
  });

  it('fails, and says so, when a listing fails, a delete fails, or a delete removes nothing', async () => {
    for (const options of [
      { listStatus: 500 },
      { listStatus: 404 },
      { listStatus: 400 },
      { deleteStatus: 500 },
      { deleteKeeps: true },
    ]) {
      const api = await withStorage(['u1/a.zip', 'u1/b.zip'], options);
      try {
        const result = await api.run();
        expect(result.status, JSON.stringify(options)).not.toBe(0);
        expect(result.out).not.toMatch(/emptied/);
        if (options.deleteStatus !== undefined) expect(result.out).toMatch(/delete failed/);
        if (options.listStatus !== undefined) expect(result.out).toMatch(/listing failed/);
      } finally {
        await api.stop();
      }
    }
  });

  it('is sent on standard input and never carries a key on a command line', () => {
    const h = host();
    h.run();
    expect(h.calls()).not.toMatch(/SERVICE_KEY|Bearer/);
    expect(h.storageInput()).toContain('process.env.SERVICE_KEY');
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

// 08 §5.1, the B16 card: staging's console staff personas never keep the personas' public password.
describe('demo-reset.sh gives no staff role while the staff password is public', () => {
  it('refuses a missing, public or weak value in every mode, before Docker, and never prints it', () => {
    for (const value of ['', 'cousj-demo', 'cousj-demo-but-much-longer', 'too-short-value']) {
      for (const args of [[], ['check'], ['staff-password']]) {
        const h = host({ STAFF_PERSONA_PASSWORD: value });
        const run = h.run(args);
        expect(run.status, `${value} ${args.join(' ')}`).not.toBe(0);
        expect(run.out).toContain('STAFF_PERSONA_PASSWORD');
        expect(run.out).toMatch(NOTHING_CHANGED);
        if (value !== '' && value !== 'cousj-demo') expect(run.out).not.toContain(value);
        expect(h.calls()).toBe('');
      }
    }
  });

  // A password-change form opened with the public password survives a new password: only a restart of Keycloak
  // ends it, and the accounts are closed first so that nobody opens another one meanwhile.
  const prepared = (calls: string[]): number[] =>
    [
      / KEYCLOAK-DONE disable$/,
      / restart keycloak$/,
      / up -d --wait --wait-timeout \d+ --no-recreate keycloak$/,
      / KEYCLOAK-DONE set$/,
    ].map((step) => calls.findIndex((line) => step.test(line)));

  it('reset: closes the accounts, restarts Keycloak and sets the password before anything is stopped or wiped', () => {
    const h = host();
    const run = h.run();
    expect(run.status, run.out).toBe(0);
    const calls = h.calls().split('\n');
    const steps = prepared(calls);
    expect(steps.every((at) => at >= 0)).toBe(true);
    expect(steps).toEqual([...steps].sort((x, y) => x - y));
    expect(steps[3]).toBeLessThan(
      calls.findIndex((line) => / stop auth rest functions/.test(line)),
    );
    expect(h.keycloakInput()).toBe(`${STAFF_PASSWORD}\n`);
    expect(h.calls()).not.toContain(STAFF_PASSWORD);
    expect(h.psqlInput()).not.toContain(STAFF_PASSWORD);
    expect(run.out).not.toContain(STAFF_PASSWORD);
  });

  it('a Keycloak that does not restart, or does not come back, leaves the database alone', () => {
    for (const env of [{ STUB_RESTART_STATUS: '1' }, { STUB_KEYCLOAK_UP_STATUS: '1' }]) {
      const h = host();
      const run = h.run([], env);
      expect(run.status, JSON.stringify(env)).not.toBe(0);
      expect(run.out).toMatch(/the database was not changed/);
      expect(h.calls()).not.toMatch(/KEYCLOAK-DONE set| stop auth/);
      expect(h.psqlInput()).toBe('');
    }
  });

  // A healthy Keycloak is not yet one whose admin answers: the first nightly reset stopped at this step (27 Dec).
  it('waits for the admin to answer after the restart, then sets the password', () => {
    const h = host();
    const run = h.run([], { STUB_KEYCLOAK_CHECK_FAILS: '2' });
    expect(run.status, run.out).toBe(0);
    expect(h.calls().match(/KEYCLOAK-DONE \w+/g)).toEqual(
      ['disable', 'check', 'check', 'check', 'set'].map((mode) => `KEYCLOAK-DONE ${mode}`),
    );
    expect(h.keycloakInput()).toBe(`${STAFF_PASSWORD}\n`);
  });

  it('tries a failed `set` once more before it gives up', () => {
    const h = host();
    const run = h.run([], { STUB_KEYCLOAK_SET_FAILS: '1' });
    expect(run.status, run.out).toBe(0);
    expect(h.calls().match(/KEYCLOAK-DONE set/g)).toHaveLength(2);
  });

  /** The lines the nightly's public log keeps: the script's own, which start with the time. */
  const published = (out: string): string =>
    out
      .split('\n')
      .filter((line) => /^\d{4}-\d{2}-\d{2}T[\d:]{8}Z /.test(line))
      .join('\n');

  it('says in its own lines which step failed and why, with no account name', () => {
    for (const [env, said] of [
      [
        { STUB_KEYCLOAK_DISABLE_FAILS: '1' },
        /could not be closed: the Keycloak admin sign-in failed/,
      ],
      [{ STUB_RESTART_STATUS: '1' }, /Keycloak did not restart/],
      [{ STUB_KEYCLOAK_UP_STATUS: '1' }, /Keycloak was not healthy after its restart/],
      [
        { STUB_KEYCLOAK_CHECK_FAILS: '999', COUSJ_DEMO_KEYCLOAK_SECONDS: '1' },
        /its admin did not answer after \d+ s: the Keycloak admin sign-in failed/,
      ],
      [
        {
          STUB_KEYCLOAK_SET_FAILS: '9',
          STUB_KEYCLOAK_SAYS: 'the password of lina.fares could not be set',
        },
        /the passwords could not be set: the password of a staff account could not be set/,
      ],
    ] as const) {
      const h = host();
      const run = h.run([], env);
      expect(run.status, JSON.stringify(env)).not.toBe(0);
      expect(published(run.out), run.out).toMatch(said);
      expect(published(run.out)).toMatch(/the database was not changed/);
      expect(published(run.out)).not.toMatch(/lina|joseph/);
      expect(run.out).not.toContain(STAFF_PASSWORD);
      expect(h.psqlInput()).toBe('');
    }
  });

  // Bash goes on after a Ctrl-C that its child handled itself: a retry would then run on to the wipe.
  it('an interrupted copy of the script stops the run, and is not tried again', () => {
    for (const nth of ['2', '3']) {
      const h = host();
      const run = h.run([], { STUB_KEYCLOAK_COPY_INTERRUPTED: nth });
      expect(run.status, run.out).not.toBe(0);
      expect(run.out).toMatch(/interrupted/);
      expect(h.calls().match(/KEYCLOAK-COPY/g)).toHaveLength(Number(nth));
      expect(h.psqlInput()).toBe('');
    }
  });

  it('check: asks Keycloak to look only, and sends it no password', () => {
    const h = host();
    const run = h.run(['check']);
    expect(run.status, run.out).toBe(0);
    expect(h.calls()).toContain('docker KEYCLOAK-DONE check');
    expect(h.calls()).not.toMatch(/KEYCLOAK-DONE (disable|set)| restart /);
    expect(h.keycloakInput()).toBe('');
  });

  it('a Keycloak step that fails stops the run: no service is stopped and nothing is wiped', () => {
    for (const args of [[], ['check']]) {
      const h = host();
      const run = h.run(args, { STUB_KEYCLOAK_STATUS: '1' });
      expect(run.status).not.toBe(0);
      expect(run.out).toMatch(/the database was not changed/);
      expect(run.out).not.toContain(STAFF_PASSWORD);
      expect(h.calls()).not.toMatch(/ stop auth/);
      expect(h.psqlInput()).toBe('');
    }
  });

  it('staff-password: applies it and touches no data', () => {
    const h = host();
    const run = h.run(['staff-password']);
    expect(run.status, run.out).toBe(0);
    expect(prepared(h.calls().split('\n')).every((at) => at >= 0)).toBe(true);
    expect(h.keycloakInput()).toBe(`${STAFF_PASSWORD}\n`);
    expect(h.calls()).not.toMatch(/^docker run | stop | exec -T db | exec -T storage /m);
    expect(h.psqlInput()).toBe('');
  });

  it('refuses a host that does not run the demo identity provider', () => {
    const h = host({ COMPOSE_PROFILES: 'core,edge' });
    const run = h.run();
    expect(run.status).not.toBe(0);
    expect(run.out).toMatch(/idp-dev/);
    expect(h.calls()).toBe('');
  });

  it('names every persona the demo data gives a staff role, and no other', () => {
    const demo = JSON.parse(read('supabase/seed/demo.json')) as { roles: Record<string, string[]> };
    const { personas } = JSON.parse(read('packages/test-fixtures/personas.json')) as {
      personas: { username: string; code?: string }[];
    };
    const staff = personas
      .filter((p) => p.code !== undefined && (demo.roles[p.code] ?? []).length > 0)
      .map((p) => p.username)
      .sort();
    const listed = /^STAFF=\(([^)]*)\)$/m
      .exec(read('infra/keycloak/set-staff-password.sh'))?.[1]
      ?.split(' ')
      .sort();
    expect(listed).toEqual(staff);
  });
});

// The nightly's own key (design 09 §5.7): a second key on the deploy account that can run `demo-reset.sh reset` and
// nothing else. `allow-key` is how an administrator puts its public half on the host.
describe('demo-reset.sh allow-key', () => {
  const key = (body: string): string => `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5${body.repeat(48)}`;
  const DEPLOY_KEY = key('D');
  const RESET_KEY = key('R');
  const DEPLOY_LINE = `command="sudo -n /x/deploy.sh \\"$SSH_ORIGINAL_COMMAND\\"",no-pty ${DEPLOY_KEY}\n`;

  interface KeyHost {
    h: Host;
    authorized: string;
    sudoers: string;
    keys: () => string;
    allow: (input: string, env?: Record<string, string>) => { status: number | null; out: string };
    line: (publicKey: string) => string;
  }

  function keyHost(values: Record<string, string> = {}, visudo = 'exit 0'): KeyHost {
    const h = host(values, { release: false });
    const prefix = join(h.root, 'sys');
    mkdirSync(join(prefix, 'etc/sudoers.d'), { recursive: true });
    mkdirSync(join(prefix, 'home/deploy/.ssh'), { recursive: true });
    const authorized = join(prefix, 'home/deploy/.ssh/authorized_keys');
    writeFileSync(authorized, DEPLOY_LINE, { mode: 0o600 });
    const stubs: Record<string, string> = {
      id: 'echo "${FAKE_UID:-0}"',
      chown: 'echo "chown $*" >> "$STUB_LOG"',
      visudo: `echo "visudo $*" >> "$STUB_LOG"; ${visudo}`,
    };
    for (const [name, body] of Object.entries(stubs)) {
      writeFileSync(join(h.root, 'stubs', name), `#!/usr/bin/env bash\n${body}\n`);
      chmodSync(join(h.root, 'stubs', name), 0o755);
    }
    return {
      h,
      authorized,
      sudoers: join(prefix, 'etc/sudoers.d/cousj-reset'),
      keys: () => readFileSync(authorized, 'utf8'),
      allow: (input, env = {}) => {
        const result = spawnSync('bash', [SCRIPT, 'allow-key'], {
          encoding: 'utf8',
          input,
          env: {
            ...process.env,
            PATH: `${join(h.root, 'stubs')}:${process.env['PATH'] ?? ''}`,
            COUSJ_ROOT: h.root,
            COUSJ_HOST_PREFIX: prefix,
            STUB_LOG: join(h.root, 'calls.log'),
            ...env,
          },
        });
        return { status: result.status, out: `${result.stdout}${result.stderr}` };
      },
      line: (publicKey) =>
        `command="sudo -n ${h.root}/bin/demo-reset.sh reset",restrict ${publicKey}\n`,
    };
  }

  it('adds the key with one forced command and one sudo rule, and keeps the deploy key', () => {
    const k = keyHost();
    const run = k.allow(`${RESET_KEY} cousj-reset\r\n`);
    expect(run.status, run.out).toBe(0);
    expect(k.keys()).toBe(DEPLOY_LINE + k.line(RESET_KEY));
    expect(statSync(k.authorized).mode & 0o777).toBe(0o600);
    expect(readFileSync(k.sudoers, 'utf8')).toBe(
      `deploy ALL=(root) NOPASSWD: ${k.h.root}/bin/demo-reset.sh reset\n`,
    );
    expect(statSync(k.sudoers).mode & 0o777).toBe(0o440);
    // sshd reads the file as deploy: without this owner the deploy key stops working too. sudo wants root's rule.
    expect(k.h.calls()).toContain(`chown deploy:deploy ${k.authorized}.new\n`);
    expect(k.h.calls()).toContain(`chown root:root ${k.sudoers}.tmp\n`);
    expect(k.h.calls()).toContain(`visudo -cf ${k.sudoers}.tmp\n`);
    expect(k.h.calls()).not.toContain('docker');
  });

  it('replaces the earlier reset key, so that only one is ever allowed', () => {
    const k = keyHost();
    expect(k.allow(`${RESET_KEY}\n`).status).toBe(0);
    // Also lines that were edited by hand: sshd would still take each of these, and they would outlive the new key.
    const reset = `sudo -n ${k.h.root}/bin/demo-reset.sh reset`;
    const edited = [
      `  \t${k.line(RESET_KEY).trimEnd()}`,
      `command="${reset}" ${key('A')}`,
      `restrict,command="${reset}" ${key('B')}`,
      `Command="${reset}",restrict ${key('C')}`,
    ];
    writeFileSync(k.authorized, `${DEPLOY_LINE}${edited.join('\n')}\n`);
    expect(k.allow(`${key('S')}\n`).status).toBe(0);
    expect(k.keys()).toBe(DEPLOY_LINE + k.line(key('S')));
  });

  it('refuses anything but one Ed25519 public key that no other line holds, changing nothing', () => {
    const k = keyHost();
    const bad: Record<string, string> = {
      nothing: '',
      'two keys': `${RESET_KEY}\n${key('S')}\n`,
      'an option before the key': `command="id" ${RESET_KEY}\n`,
      'an RSA key': 'ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQDpITL968SWkdZ4XK48cD8Q\n',
      'a private key': '-----BEGIN OPENSSH PRIVATE KEY-----\n',
      'the deploy key': `${DEPLOY_KEY}\n`,
    };
    for (const [what, input] of Object.entries(bad)) {
      const run = k.allow(input);
      expect(run.status, what).not.toBe(0);
      expect(run.out, what).toMatch(NOTHING_CHANGED);
    }
    expect(k.keys()).toBe(DEPLOY_LINE);
    expect(existsSync(k.sudoers)).toBe(false);
  });

  it('refuses a key the admin account holds: that key would also sign in with full sudo', () => {
    const k = keyHost();
    const admin = join(k.h.root, 'sys/home/admin/.ssh');
    mkdirSync(admin, { recursive: true });
    writeFileSync(join(admin, 'authorized_keys'), `${RESET_KEY}\n`);
    const run = k.allow(`${RESET_KEY} mistake\n`);
    expect(run.status).not.toBe(0);
    expect(run.out).toMatch(NOTHING_CHANGED);
    expect(k.keys()).toBe(DEPLOY_LINE);
    expect(existsSync(k.sudoers)).toBe(false);
  });

  it('refuses a caller that is not root, a host that is not staging and a host with no deploy account', () => {
    const notRoot = keyHost();
    expect(notRoot.allow(`${RESET_KEY}\n`, { FAKE_UID: '1000' }).out).toMatch(/root/);
    const production = keyHost({ APP_ENV: 'production' });
    expect(production.allow(`${RESET_KEY}\n`).out).toMatch(/staging only/);
    for (const k of [notRoot, production]) {
      expect(k.keys()).toBe(DEPLOY_LINE);
      expect(existsSync(k.sudoers)).toBe(false);
    }
    const bare = keyHost();
    rmSync(bare.authorized);
    const run = bare.allow(`${RESET_KEY}\n`);
    expect(run.status).not.toBe(0);
    expect(run.out).toMatch(/bootstrap-host\.sh/);
    expect(existsSync(bare.authorized)).toBe(false);
  });

  it('writes nothing through a symbolic link, and nothing when visudo refuses the rule', () => {
    for (const path of [
      'home/deploy',
      'home/deploy/.ssh',
      'home/deploy/.ssh/authorized_keys',
      'home/deploy/.ssh/authorized_keys.new',
    ]) {
      const k = keyHost();
      const planted = join(k.h.root, 'sys', path);
      const target = join(k.h.root, 'elsewhere');
      if (existsSync(planted)) renameSync(planted, target);
      else writeFileSync(target, 'untouched\n');
      symlinkSync(target, planted);
      const before = path.endsWith('.new') ? 'untouched\n' : DEPLOY_LINE;
      const run = k.allow(`${RESET_KEY}\n`);
      expect(run.status, path).not.toBe(0);
      expect(run.out, path).toMatch(/symbolic link/);
      expect(readFileSync(path.endsWith('.new') ? target : k.authorized, 'utf8'), path).toBe(
        before,
      );
      expect(existsSync(k.sudoers), path).toBe(false);
    }

    const refused = keyHost({}, 'exit 1');
    expect(refused.allow(`${RESET_KEY}\n`).status).not.toBe(0);
    expect(refused.keys()).toBe(DEPLOY_LINE);
    expect(readdirSync(dirname(refused.sudoers))).toEqual([]);
  });
});

describe('demo-reset.sh reset from the nightly key', () => {
  it('passes nothing the caller sends on its standard input to what it starts', () => {
    const h = host();
    const seen = join(h.root, 'stop-stdin.txt');
    const result = spawnSync('bash', [SCRIPT, 'reset'], {
      encoding: 'utf8',
      input: 'text from the client\n',
      env: {
        ...process.env,
        PATH: `${join(h.root, 'stubs')}:${process.env['PATH'] ?? ''}`,
        COUSJ_ROOT: h.root,
        STUB_LOG: join(h.root, 'calls.log'),
        STUB_PSQL_INPUT: join(h.root, 'psql-input.sql'),
        STUB_STORAGE_INPUT: join(h.root, 'storage-input.js'),
        STUB_KEYCLOAK_INPUT: join(h.root, 'keycloak-input.txt'),
        STUB_NODE: process.execPath,
        STUB_SEED: join(repoRoot, 'tools/seed/seed.ts'),
        STUB_STDIN_LOG: seen,
      },
    });
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(seen, 'utf8')).toBe('');
  });
});

describe('demo-reset.sh fills the demo saved routes from the route server (04 §3.3.5; B15)', () => {
  // A host with a routing graph: lib/common.sh turns routing on for it.
  const routed = (): Host => {
    const h = host({ COUSJ_DATA_DIR: mkdtempSync(join(tmpdir(), 'cousj-demo-data-')) });
    const data =
      /^COUSJ_DATA_DIR=(.+)$/m.exec(readFileSync(join(h.root, '.env'), 'utf8'))?.[1] ?? '';
    mkdirSync(join(data, 'osrm/current'), { recursive: true });
    writeFileSync(join(data, 'osrm/current/dataset.txt'), '20261226\n');
    return h;
  };
  const written = (h: Host): string =>
    existsSync(join(h.root, 'routes-written.sql'))
      ? readFileSync(join(h.root, 'routes-written.sql'), 'utf8')
      : '';

  it('after the reset: asks the database for the pairs, the route server for the routes, and saves them', () => {
    const h = routed();
    const run = h.run();
    expect(run.status, run.out).toBe(0);
    expect(readFileSync(join(h.root, 'routes-input.json'), 'utf8')).toContain('20261226');
    expect(written(h)).toContain('-- CoUSJ saved demo routes');
    expect(run.out).toMatch(/the demo's saved routes are in place/);
    const calls = h.calls().split('\n');
    const generate = calls.find((c) => c.includes('tools/seed/demo-routes.ts')) ?? '';
    expect(generate).toContain('--network=cousj_default');
    for (const flag of [
      '--rm',
      '--read-only',
      '--user 1000:1000',
      '--cap-drop=ALL',
      'no-new-privileges',
      '--memory=512m',
    ])
      expect(generate).toContain(flag);
    expect(generate).toContain(`-v ${h.release}:/work:ro`);
    expect(generate).toContain('node tools/seed/demo-routes.ts http://osrm:5000');
    expect(calls.findIndex((c) => c.includes('demo-routes-read'))).toBeGreaterThan(
      calls.findIndex((c) => c.includes('exec -T storage node -')),
    );
    expect(run.out).not.toContain(SECRET);
  });

  it('starts the API and sign-in again before it saves them: nobody waits for the routes', () => {
    const h = routed();
    expect(h.run().status).toBe(0);
    const calls = h.calls().split('\n');
    const start = calls.findIndex((c) =>
      c.includes(' up -d --wait --no-recreate auth rest functions'),
    );
    expect(start).toBeGreaterThan(-1);
    expect(calls.findIndex((c) => c.includes('demo-routes-read'))).toBeGreaterThan(start);
    // and they are not started a second time on the way out
    expect(calls.filter((c) => c.includes(' up -d --wait --no-recreate auth'))).toHaveLength(1);
  });

  it('a check asks for nothing and saves nothing', () => {
    const h = routed();
    expect(h.run(['check']).status).toBe(0);
    expect(h.calls()).not.toContain('demo-routes');
  });

  it('a host with no routing graph says so and goes on', () => {
    const h = host();
    const run = h.run();
    expect(run.status, run.out).toBe(0);
    expect(h.calls()).not.toContain('demo-routes');
    expect(run.out).toMatch(/no routing graph on this host: no saved routes/);
  });

  it('says that none were saved when the database records no routing dataset', () => {
    const h = routed();
    const run = h.run([], {
      STUB_ROUTES_SQL: '-- CoUSJ saved demo routes: none, no routing dataset is recorded',
    });
    expect(run.status, run.out).toBe(0);
    expect(run.out).toMatch(/no routing dataset is recorded: no saved routes/);
    expect(run.out).not.toMatch(/saved routes are in place/);
  });

  it('a failure says the demo data is loaded and the routes are not, and starts the services again', () => {
    for (const env of [
      { STUB_ROUTES_FAIL: '1' },
      { STUB_ROUTES_SQL: 'select 1;' },
      { STUB_ROUTES_WRITE_STATUS: '1' },
    ]) {
      const h = routed();
      const run = h.run([], env);
      expect(run.status, JSON.stringify(env)).not.toBe(0);
      expect(run.out).toMatch(/the demo data is loaded, but its saved routes could not be made/);
      expect(h.calls()).toContain(' up -d --wait --no-recreate auth rest functions');
      if (!('STUB_ROUTES_WRITE_STATUS' in env)) expect(written(h)).toBe('');
    }
  });
});
