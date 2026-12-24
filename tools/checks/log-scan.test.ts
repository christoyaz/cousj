// `log-scan.sh` (design 08 §19.2, PT-LOG-01; 09 §5.3 `log-grep`): reads the last 24 hours of staging's logs on
// the host and prints COUNTS only, never a line of a log: the nightly's job log is public. Run with bash against a
// scratch host folder and a stub Docker. Fictitious values only.
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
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

const SCRIPT = join(repoRoot, 'infra/scripts/log-scan.sh');
// Put together at run time, so the repository itself holds no address or number the secret scan would refuse.
const j = (...parts: string[]): string => parts.join('');
const EMAIL = 'maya.khoury@students.cousj.test';
const NAME = 'Maya Khoury';
const MESSAGE = 'I will be at the Kaslik exit around eight.';

// The stub `docker`: `ps` names the containers, `logs` prints a container's file, `compose ... exec -T db psql` prints
// the needles the database would.
const DOCKER = [
  'echo "docker $*" >> "$STUB_DIR/calls.log"',
  'if [[ "$1" == ps ]]; then cat "$STUB_DIR/containers"; exit 0; fi',
  'if [[ "$1" == logs ]]; then [[ -z "${STUB_LOGS_FAIL:-}" ]] || { echo "leaked detail"; exit 1; }',
  '  cat "$STUB_DIR/logs-${*: -1}" 2>/dev/null; exit 0; fi',
  'if [[ "$1" == compose && " $* " == *" exec -T db psql "* ]]; then',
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
      'logs --since 24h cousj-auth-1',
    );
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
    const run = scan({ access: [access(`/old/${EMAIL}`, now - 90_000), access('/new')] });
    expect(run.status).toBe(0);
  });
});

describe('log-scan.sh: a scan that saw nothing does not pass', () => {
  it.each([
    ['no access log', { access: null }, /no access log line/],
    ['only old access lines', { access: [access('/old', now - 90_000)] }, /no access log line/],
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
    expect(job).toContain('secrets.STAGING_RESET_SSH_KEY');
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
