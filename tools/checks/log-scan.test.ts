// `log-scan.sh` (design 08 §19.2, PT-LOG-01; 09 §5.3 `log-grep`): reads the last 24 hours of staging's logs on
// the host and prints COUNTS only, never a line of a log: the nightly's job log is public. Run with bash against a
// scratch host folder and a stub Docker. Fictitious values only.
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { read, repoRoot } from './lib/repo.ts';

vi.setConfig({ testTimeout: 60_000 });

const SCRIPT_PATH = 'infra/scripts/log-scan.sh';
const SCRIPT = join(repoRoot, SCRIPT_PATH);
// Put together at run time, so the repository itself holds no address or number the secret scan would refuse.
const j = (...parts: string[]): string => parts.join('');
const EMAIL = 'maya.khoury@students.cousj.test';
const NAME = 'Maya Khoury';
const MESSAGE = 'I will be at the Kaslik exit around eight.';

// The stub `docker`: `ps` names the containers, `logs` prints a container's file, `compose ... exec -T db psql` prints
// the needles the database would.
const DOCKER = [
  'echo "docker $*" >> "$STUB_DIR/calls.log"',
  'if [[ "$1" == ps ]]; then [[ -z "${STUB_PS_FAIL:-}" ]] || { echo "tool detail" >&2; exit 1; }; cat "$STUB_DIR/containers"; exit 0; fi',
  'if [[ "$1" == logs ]]; then [[ -z "${STUB_LOGS_FAIL:-}" ]] || { echo "leaked detail"; exit 1; }',
  '  cat "$STUB_DIR/logs-${*: -1}" 2>/dev/null; exit 0; fi',
  'if [[ "$1" == compose && " $* " == *" exec -T db psql "* ]]; then',
  '  [[ -z "${STUB_PSQL_FAIL:-}" ]] || { echo "tool detail" >&2; exit 1; }',
  '  cat > "$STUB_DIR/sql"; cat "$STUB_DIR/needles"; exit 0; fi',
  'exit 9',
].join('\n');

const now = Math.floor(Date.now() / 1000);
const access = (uri: string, ts = now - 60, extra = ''): string =>
  `{"level":"info","ts":${String(ts)}.5,"request":{"uri":"${uri}"},"duration":34.123456${extra},"status":200}`;

interface Options {
  env?: Record<string, string>;
  logs?: Record<string, string[]>;
  access?: string[] | null;
  rolled?: string[];
  needles?: string[];
}

function scan(options: Options = {}, run: { args?: string[]; env?: Record<string, string> } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'cousj-log-scan-'));
  const stubs = join(root, 'stubs');
  mkdirSync(stubs);
  writeFileSync(join(stubs, 'docker'), `#!/usr/bin/env bash\n${DOCKER}\n`);
  chmodSync(join(stubs, 'docker'), 0o755);
  // A `find` that lists what it can and then fails, as one that meets an unreadable file does.
  if (run.env?.['STUB_FIND_FAIL']) {
    writeFileSync(join(stubs, 'find'), '#!/usr/bin/env bash\n/usr/bin/find "$@"\nexit 1\n');
    chmodSync(join(stubs, 'find'), 0o755);
  }
  const logs = options.logs ?? { 'cousj-db-1': ['LOG:  checkpoint complete'] };
  writeFileSync(
    join(stubs, 'containers'),
    Object.keys(logs)
      .map((n) => `${n}\n`)
      .join(''),
  );
  for (const [name, lines] of Object.entries(logs)) {
    writeFileSync(join(stubs, `logs-${name}`), `${lines.join('\n')}\n`);
  }
  writeFileSync(
    join(stubs, 'needles'),
    (options.needles ?? [EMAIL, NAME, MESSAGE]).map((n) => `${n}\n`).join(''),
  );
  const data = join(root, 'data');
  mkdirSync(join(data, 'caddy/logs'), { recursive: true });
  const lines = options.access === undefined ? [access('/healthz')] : options.access;
  if (lines !== null) writeFileSync(join(data, 'caddy/logs/access.log'), `${lines.join('\n')}\n`);
  if (options.rolled) {
    writeFileSync(
      join(data, 'caddy/logs/access-2026-12-23T10-00-00.000.log.gz'),
      gzipSync(`${options.rolled.join('\n')}\n`),
    );
  }
  const env = { APP_ENV: 'staging', COUSJ_DATA_DIR: data, ...options.env };
  writeFileSync(
    join(root, '.env'),
    `${Object.entries(env)
      .map(([n, v]) => `${n}=${v}`)
      .join('\n')}\n`,
  );
  const release = join(root, 'releases', 'a'.repeat(40));
  mkdirSync(join(release, 'infra/compose'), { recursive: true });
  writeFileSync(join(release, 'infra/compose/docker-compose.yml'), 'services: {}\n');
  symlinkSync(release, join(root, 'current'));
  const result = spawnSync('bash', [SCRIPT, ...(run.args ?? [])], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${stubs}:${process.env['PATH'] ?? ''}`,
      COUSJ_ROOT: root,
      STUB_DIR: stubs,
      ...run.env,
    },
  });
  return { status: result.status, out: `${result.stdout}${result.stderr}`, root, stubs };
}

describe('log-scan.sh: clean logs pass', () => {
  it('reads every container and the access log, and says 0 hits', () => {
    const run = scan({
      logs: {
        'cousj-db-1': ['LOG:  duration: 1033.5612 ms'],
        'cousj-auth-1': ['{"msg":"ok","time":"2026-12-24T10:00:33.123456Z"}'],
      },
    });
    expect(run.out).toMatch(/0 hits/);
    expect(run.status).toBe(0);
    expect(readFileSync(join(run.stubs, 'calls.log'), 'utf8')).toContain(
      'logs --since 26h cousj-auth-1',
    );
  });
});

describe('log-scan.sh: the forms a real log takes', () => {
  const found = (line: string, needles?: string[]) =>
    scan({ logs: { 'cousj-rest-1': [line] }, ...(needles ? { needles } : {}) });

  it.each([
    ['coordinate', '{"fn":"x","lat":33.97421,"lng":35.62011}'],
    ['coordinate', 'body lat=33.9 ok'],
    ['seeded value', 'GET /x/maya.khoury%40students.cousj.test'],
    ['test e-mail', 'GET /x/someone%40students.cousj.test'],
    ['seeded value', 'GET /x?q=Maya%20Khoury'],
    ['seeded value', 'GET /x?q=Maya+Khoury'],
    ['test e-mail', 'failed for someone@students.cousj.test. retry'],
    ['phone number', j('GET /x?p=%2B961%203', '%20000%20000')],
  ])('finds a %s (%#)', (kind, line) => {
    const run = found(line);
    expect(run.status).toBe(1);
    expect(run.out).toMatch(new RegExp(`cousj-rest-1: ${kind}: 1 line`));
  });

  it('finds a message whose quotes are escaped in JSON', () => {
    const run = found('{"b":"say \\"hello\\" at the gate now"}', ['say "hello" at the gate now']);
    expect(run.status).toBe(1);
  });

  it('finds a name whatever its case, also when the caller has no locale', () => {
    const run = scan(
      { logs: { 'cousj-rest-1': ['user ZO\u00c9 HADDAD'] }, needles: ['Zo\u00e9 Haddad'] },
      { env: { LC_ALL: 'C' } },
    );
    expect(run.status).toBe(1);
  });

  it('does not take a short line of a longer note as a value to search for', () => {
    const run = found('LOG:  token refreshed', [
      'He was late.',
      'ok',
      ' the ',
      'Thanks for reading',
    ]);
    expect(run.status).toBe(0);
  });

  it('does not take a duration for a place', () => {
    const run = found('{"responseTime":34.123456,"duration_ms":34.12345,"elapsed": 35.00012}');
    expect(run.status).toBe(0);
  });

  it('searches back further than a day, so that a late night leaves no gap', () => {
    const run = scan({ access: [access(`/late/${EMAIL}`, now - 90_000), access('/new')] });
    expect(run.status).toBe(1);
    expect(read(SCRIPT_PATH)).toContain('docker logs --since 26h');
  });
});

describe('log-scan.sh: a value as the log writes it', () => {
  const found = (line: string, needle: string) =>
    scan({ logs: { 'cousj-rest-1': [line] }, needles: [needle] });

  it.each([
    ['Zo\u00e9 Haddad', 'GET /x?q=Zo%C3%A9%20Haddad'],
    ["I'm waiting at the gate", "statement: values ('I''m waiting at the gate')"],
    ['tea+coffee at the gate', 'body tea+coffee at the gate'],
    ['Ali Aad', 'hello Ali Aad'],
  ])('finds %s (%#)', (needle, line) => {
    const run = found(line, needle);
    expect(run.status).toBe(1);
    expect(run.out).toMatch(/cousj-rest-1: seeded value: 1 line/);
  });

  it.each([
    'at T10%3A00%3A33.123456%2B00',
    '{"upstream_latency":33.123456,"total_duration": 34.00012}',
  ])('does not take a time for a place (%#)', (line) => {
    expect(found(line, 'Maya Khoury').status).toBe(0);
  });

  it('fails when the access log files could not all be listed', () => {
    const run = scan({}, { env: { STUB_FIND_FAIL: '1' } });
    expect(run.status).not.toBe(0);
    expect(run.out).not.toMatch(/0 hits/);
  });
});

describe('log-scan.sh: what it searches for', () => {
  const script = read(SCRIPT_PATH);

  it('asks for every free text a member or a moderator writes', () => {
    const dir = join(repoRoot, 'supabase/migrations');
    const sql = readdirSync(dir).map((file) => read(`supabase/migrations/${file}`));
    const written = new Set<string>();
    for (const text of sql) {
      // Settings and holidays are the administrator's configuration, not a person's words.
      const names =
        'note|notes|body|reason|reason_text|cancel_reason_text|resolution_reason|user_message';
      const column = new RegExp(`^\\s+(${names})\\s+text\\b`, 'gm');
      const added = new RegExp(
        `alter table (public\\.\\w+)\\s+add column (?:if not exists )?(${names}) text\\b`,
        'g',
      );
      const config = ['public.holidays', 'public.app_settings'];
      for (const table of text.matchAll(/create table (public\.\w+) \(([\s\S]*?)\n\);/g)) {
        for (const found of (table[2] ?? '').matchAll(column)) {
          if (!config.includes(table[1] ?? '')) written.add([table[1], found[1]].join(' '));
        }
      }
      for (const found of text.matchAll(added)) written.add([found[1], found[2]].join(' '));
    }
    expect(written.size).toBeGreaterThan(8);
    for (const entry of written) {
      const [table = '', column = ''] = entry.split(' ');
      expect(script, entry).toMatch(new RegExp(`select ${column} from ${table}\\b`));
    }
    expect(script).toContain("lower(first_name || '.' || last_name)");
  });

  it('keeps the errors of its own tools out of the job log', () => {
    for (const env of [{ STUB_PSQL_FAIL: '1' }, { STUB_PS_FAIL: '1' }]) {
      const run = scan({}, { env });
      expect(run.status).not.toBe(0);
      expect(run.out).not.toContain('tool detail');
    }
  });
});

describe('log-scan.sh: what it finds', () => {
  it.each([
    ['seeded value', `user ${EMAIL} signed in`],
    ['seeded value', `hello ${NAME.toUpperCase()}`],
    ['seeded value', `body=${MESSAGE}`],
    ['test e-mail', j('mail to someone.else@', 'usj.edu.lb')],
    ['token', 'Authorization: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmaWN0aXRpb3VzIn0.c2ln'],
    ['token', 'key sb_secret_fictitious0123'],
    ['token', 'to ExponentPushToken[fictitious]'],
    ['phone number', j('call +961 3', ' 000 000')],
    ['coordinate', 'point 33.9742,35.6201'],
    ['coordinate', 'GET /rest/v1/x?lat=1'],
  ])('counts a %s and fails, without printing the line', (kind, line) => {
    const run = scan({ logs: { 'cousj-rest-1': ['fine', line] } });
    expect(run.status).toBe(1);
    expect(run.out).toMatch(new RegExp(`cousj-rest-1: ${kind}: 1 line`));
    expect(run.out).not.toContain(line);
    for (const secret of [EMAIL, NAME, MESSAGE, 'eyJ', 'sb_secret', '961', '9742']) {
      expect(run.out).not.toContain(secret);
    }
  });

  it('scans the access log and its rolled file', () => {
    const run = scan({ access: [access('/a?x=33.9742')], rolled: [access(`/b/${EMAIL}`)] });
    expect(run.status).toBe(1);
    expect(run.out).toMatch(/access log: coordinate: 1 line/);
    expect(run.out).toMatch(/access log: seeded value: 1 line/);
  });

  it('leaves out access lines older than 24 hours', () => {
    const run = scan({ access: [access(`/old/${EMAIL}`, now - 100_000), access('/new')] });
    expect(run.status).toBe(0);
  });
});

describe('log-scan.sh: a scan that saw nothing does not pass', () => {
  it.each([
    ['no access log', { access: null }, /no access log line/],
    ['only old access lines', { access: [access('/old', now - 100_000)] }, /no access log line/],
    ['no container', { logs: {} }, /no container/],
    ['an empty database', { needles: [] }, /no seeded value/],
  ])('%s', (_what, options, message) => {
    const run = scan(options);
    expect(run.status).not.toBe(0);
    expect(run.out).toMatch(message);
    expect(run.out).not.toMatch(/0 hits/);
  });

  it('fails when a log cannot be read, without printing what came out', () => {
    const run = scan({}, { env: { STUB_LOGS_FAIL: '1' } });
    expect(run.status).not.toBe(0);
    expect(run.out).not.toContain('leaked detail');
  });

  it('takes no argument', () => {
    const run = scan({}, { args: ['reset'] });
    expect(run.status).not.toBe(0);
    expect(run.out).toMatch(/usage: log-scan\.sh/);
    expect(existsSync(join(run.stubs, 'calls.log'))).toBe(false);
  });

  it('runs on staging only', () => {
    const run = scan({ env: { APP_ENV: 'production' } });
    expect(run.status).not.toBe(0);
    expect(run.out).toMatch(/staging only/);
  });
});

describe('the nightly job log-grep (09 §5.3)', () => {
  const nightly = read('.github/workflows/nightly.yml');
  const job = nightly.slice(nightly.indexOf('\n  log-grep:'), nightly.indexOf('\n  gate:'));

  it('runs only when the repository says the host is ready, from main, with its own environment', () => {
    expect(job).toContain("if: vars.STAGING_LOG_SCAN == 'on' && github.ref == 'refs/heads/main'");
    expect(job).toContain('environment: staging-e2e');
    expect(job).toContain('secrets.STAGING_LOG_SCAN_SSH_KEY');
    expect(job).toContain('StrictHostKeyChecking=yes');
  });

  it('checks out nothing and asks only for the scan', () => {
    expect(job).not.toContain('uses:');
    expect(job).not.toContain('STAGING_SSH_KEY }}');
    expect(job).toMatch(/"deploy@\$STAGING_HOST" log-scan\n/);
  });

  it('is a script the deploy installs on the host', () => {
    expect(read('infra/scripts/lib/host-install.sh')).toMatch(
      /^HOST_SCRIPTS=\(.* log-scan\.sh\)$/m,
    );
  });
});
