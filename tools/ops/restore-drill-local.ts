// pnpm drill:restore -- --replace-local-database (design 01 §13.2-§13.3; B17): the restore drill on the local
// stack. It runs the host's own backup.sh, restore-drill.sh and restore.sh --live from infra/scripts against the
// local database and a restic repository in a temporary folder (tools/ops/docker-shim.ts stands in for docker),
// then checks the replaced database: the migrations and scheduled jobs are all there, pg_net and Realtime stay
// closed, the audit chain holds, and data that had expired comes back with the restore until the retention job
// removes it. It REPLACES the local database. Fictitious data only; it never touches another machine.
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DB_CONTAINER } from '../checks/lib/containers.ts';
import { read, repoRoot } from '../checks/lib/repo.ts';
import { containers } from './docker-shim.ts';

const FLAG = '--replace-local-database';
const PROJECT = 'cousj';
const DB = DB_CONTAINER;
const PLANTED = "private.rate_limit_counters where subject = 'restore-drill'";

export interface Machine {
  /** One statement on the live local database as supabase_admin; the unaligned answer. */
  sql: (statement: string) => string;
  /** One script of infra/scripts; its exit status. */
  script: (name: string, args: string[]) => number;
  /** Starts the containers a live restore stopped. */
  restart: () => void;
}

export interface Caller {
  argv: string[];
  env: NodeJS.ProcessEnv;
  platform: string;
  uid: number;
  /** The Docker endpoint in force, as `docker context inspect` gives it. */
  endpoint: string;
}

export function refusal({ argv, env, platform, uid, endpoint }: Caller): string | null {
  if (!argv.includes(FLAG)) return `drill:restore replaces the local database: pass ${FLAG}`;
  if (platform !== 'linux') return 'drill:restore runs the host scripts: Linux only';
  if (uid !== 0)
    return 'drill:restore needs root, as the host scripts do (restic runs with no capability)';
  if (env['DOCKER_HOST'] !== undefined)
    return 'drill:restore: DOCKER_HOST is set; only this machine’s Docker';
  if (!endpoint.startsWith('unix://')) {
    return `drill:restore runs only on a local Docker socket, not ${endpoint}`;
  }
  return null;
}

/** The statements the deploy runs to close pg_net to members, as deploy.sh holds them. */
export function hostNetSql(deploy: string): string {
  const after = deploy.split(/^# pg_net closed to members/m)[1];
  const sql = after?.split(/<<'SQL'\n/)[1]?.split(/^SQL$/m)[0];
  if (sql === undefined)
    throw new Error('deploy.sh no longer holds its pg_net statements where the drill reads them');
  return sql;
}

/** The runbook's statements after a live restore: the drill runs what the person would run. */
export function settleSql(runbook: string): string {
  const after = runbook.split('**Old data comes back with a restore.**')[1];
  const sql = after?.split(/<<'SQL'\n/)[1]?.split(/^\s*SQL$/m)[0];
  if (sql === undefined)
    throw new Error('the runbook no longer holds the statements to run after a live restore');
  return sql;
}

/** A fictitious member with one push still to send; a second run makes it pending again. */
const PUSH = `insert into auth.users (id, email)
  values ('d7000000-0000-4000-8000-000000000001', 'restore-drill@usj.test') on conflict do nothing;
  insert into public.profiles (id, first_name, last_name)
  values ('d7000000-0000-4000-8000-000000000001', 'Drill', 'Persona') on conflict do nothing;
  insert into public.notifications (user_id, type, deep_link, dedupe_key)
  values ('d7000000-0000-4000-8000-000000000001', 'drill.probe', 'cousj-dev://home', 'restore-drill')
  on conflict do nothing;
  insert into private.notification_outbox
    (notification_id, recipient_id, event_type, generic_key, dedupe_key, next_attempt_at)
  select id, user_id, type, 'push.drill', 'restore-drill', now() + interval '1 day'
  from public.notifications where dedupe_key = 'restore-drill'
  on conflict (dedupe_key) do update set status = 'pending', next_attempt_at = excluded.next_attempt_at`;
const UNSENT =
  "select count(*) from private.notification_outbox where status in ('pending', 'sending', 'failed')";

export function drill(machine: Machine): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = true;
  const check = (passed: boolean, what: string): void => {
    ok &&= passed;
    lines.push(`${passed ? 'PASS' : 'FAIL'} ${what}`);
  };
  const state = (): { migrations: string; jobs: string } => ({
    migrations: machine.sql('select count(*) from supabase_migrations.schema_migrations'),
    jobs: machine.sql('select count(*) from cron.job where active'),
  });
  const planted = (): string => machine.sql(`select count(*) from ${PLANTED}`);
  // A script stopped by a signal ends with 128 or more: nothing further may run after that.
  const run = (name: string, args: string[], what: string): boolean => {
    const status = machine.script(name, args);
    check(status === 0, what);
    if (status >= 128) lines.push(`FAIL ${name} was interrupted: the drill stops here`);
    return status === 0 || (name === 'restore-drill.sh' && status < 128);
  };
  try {
    // What the deploy does to the live database of the host, so the drill restores a database like it.
    machine.sql(hostNetSql(read('infra/scripts/deploy.sh')));
    machine.sql(
      "update _realtime.tenants set private_only = true where external_id = 'realtime-dev'",
    );
    machine.sql(`delete from ${PLANTED};
      insert into private.rate_limit_counters (action, subject, window_start, hits)
      values ('drill.probe@60', 'restore-drill', now() - interval '10 days', 1)`);
    // Two rows of the trail, so that "the chain holds" is said of rows that went through the dump.
    machine.sql(`select private.audit(null, 'report.view', 'report', 'restore-drill');
      select private.audit(null, 'report.view', 'report', 'restore-drill')`);
    machine.sql(PUSH);
    const unsent = machine.sql(UNSENT);
    const trail = (): string => machine.sql('select count(*) from private.audit_log');
    const before = state();
    const rows = trail();
    if (!run('backup.sh', [], 'backup.sh made a snapshot')) return { ok, lines };
    machine.sql(`delete from ${PLANTED}`); // as that night's job would, after the backup
    machine.sql(
      "update private.notification_outbox set status = 'sent' where dedupe_key = 'restore-drill'",
    ); // since
    if (!run('restore-drill.sh', [], 'restore-drill.sh restored it into a scratch database'))
      return { ok, lines };
    if (!run('restore.sh', ['latest', '--live'], 'restore.sh --live replaced the local database')) {
      lines.push(
        'FAIL the local database may be incomplete, and the copy restore.sh saved goes with the temporary folder: run pnpm db:reset',
      );
      return { ok, lines };
    }
    const after = state();
    check(
      after.migrations === before.migrations,
      `all ${before.migrations} migrations are applied`,
    );
    check(
      after.jobs === before.jobs,
      `all ${before.jobs} scheduled jobs are there and active (${after.jobs})`,
    );
    check(
      machine.sql(
        "select has_schema_privilege('anon', 'net', 'usage') or has_schema_privilege('authenticated', 'net', 'usage')",
      ) === 'f',
      'pg_net is closed to members',
    );
    check(
      machine.sql(
        "select private_only from _realtime.tenants where external_id = 'realtime-dev'",
      ) === 't',
      'Realtime accepts private channels only',
    );
    check(
      Number(rows) >= 2 &&
        trail() === rows &&
        machine.sql('select count(*) from private.verify_audit_chain()') === '0',
      `the audit chain holds over its ${rows} rows`,
    );
    check(
      Number(unsent) >= 1 && machine.sql(UNSENT) === unsent,
      'the unsent push came back with the restore, as it was in the backup',
    );
    check(planted() === '1', 'expired data came back with the restore, as it was in the backup');
    machine.sql(settleSql(read('docs/runbooks/backups.md')));
    machine.sql('select private.job_trip_tick(now())'); // the next minute's
    check(
      machine.sql(UNSENT) === '0',
      'the runbook’s statements left no push to send again, also after the next tick',
    );
    check(planted() === '0', 'the retention job removed it again');
    const error = machine.sql(
      "select coalesce(error, 'none') from private.job_runs where job = 'privacy-retention' order by id desc limit 1",
    );
    check(error === 'none', `every step of the retention job ran (${error})`);
    return { ok, lines };
  } finally {
    machine.restart();
  }
}

/* v8 ignore next -- @preserve */
function main(): void {
  const docker = spawnSync('which', ['docker'], { encoding: 'utf8' }).stdout.trim();
  const endpoint = spawnSync(
    docker,
    ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'],
    {
      encoding: 'utf8',
    },
  ).stdout.trim();
  const no = refusal({
    argv: process.argv.slice(2),
    env: process.env,
    platform: process.platform,
    uid: process.getuid?.() ?? -1,
    endpoint,
  });
  if (no !== null) throw new Error(no);
  // Every child talks to that socket, whatever context is chosen meanwhile.
  delete process.env['DOCKER_CONTEXT'];
  process.env['DOCKER_HOST'] = endpoint;
  // Ctrl-C reaches the running script, which ends itself; this process stays to start the services and tidy up.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => {});
  const running = containers(docker, PROJECT);
  if (!running.includes(DB)) throw new Error(`drill:restore: ${DB} is not running (pnpm dev:up)`);
  // Realtime writes its own tenant row while it starts, over the one the drill sets: let it finish.
  const starting = (): boolean =>
    spawnSync(docker, ['inspect', '--format', '{{.State.Health.Status}}', ...running], {
      encoding: 'utf8',
    }).stdout.includes('starting');
  for (let waited = 0; starting() && waited < 60; waited += 1) spawnSync('sleep', ['1']);
  const root = mkdtempSync(join(tmpdir(), 'cousj-drill-'));
  for (const dir of ['bin', 'data/storage', 'repo'])
    mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(join(root, 'data/storage/fictitious.txt'), 'a fictitious storage file\n');
  // Fictitious values in the shape the scripts accept; the shim swaps the Azure repository for a folder.
  writeFileSync(
    join(root, 'drill.conf'),
    [
      'APP_ENV=staging',
      `COUSJ_DATA_DIR=${join(root, 'data')}`,
      'RESTIC_REPOSITORY=azure:cousj-backups:/drill',
      'RESTIC_PASSWORD=fictitious-restic-password-for-the-local-drill',
      'AZURE_ACCOUNT_NAME=cousjdrillbackups',
      `AZURE_ACCOUNT_SAS=sv=2022-11-02&sr=c&sp=racwdl&sig=${'s'.repeat(43)}`,
    ].join('\n'),
  );
  const shim = join(root, 'bin/docker');
  writeFileSync(
    shim,
    `#!/bin/sh\nexec "${process.execPath}" "${join(repoRoot, 'tools/ops/docker-shim.ts')}" "$@"\n`,
  );
  chmodSync(shim, 0o755);
  const env = {
    ...process.env,
    PATH: `${join(root, 'bin')}:${process.env['PATH'] ?? ''}`,
    COUSJ_ROOT: root,
    COUSJ_ENV_FILE: join(root, 'drill.conf'),
    DRILL_DOCKER: docker,
    DRILL_DB: DB,
    DRILL_PROJECT: PROJECT,
    DRILL_REPO: join(root, 'repo'),
  };
  const machine: Machine = {
    sql: (statement) => {
      const run = spawnSync(
        docker,
        [
          'exec',
          '-i',
          DB,
          'psql',
          '-U',
          'supabase_admin',
          '-d',
          'postgres',
          '-X',
          '-qAt',
          '-v',
          'ON_ERROR_STOP=1',
        ],
        { encoding: 'utf8', input: statement },
      );
      if (run.status !== 0) throw new Error(run.stderr);
      return run.stdout.trim();
    },
    script: (name, args) => {
      const run = spawnSync('bash', [join(repoRoot, 'infra/scripts', name), ...args], {
        env,
        input: args.includes('--live') ? 'restore live latest\n' : '',
        stdio: ['pipe', 'inherit', 'inherit'],
      });
      return run.signal === null ? (run.status ?? 1) : 130;
    },
    restart: () => {
      // A stop that was interrupted goes on in the daemon: ask again, which waits for it, before starting.
      spawnSync(docker, ['stop', ...running.filter((name) => name !== DB)], { stdio: 'ignore' });
      spawnSync(docker, ['start', ...running], { stdio: 'ignore' });
    },
  };
  try {
    const { ok, lines } = drill(machine);
    console.log(lines.join('\n'));
    console.log(ok ? 'drill:restore: OK' : 'drill:restore: FAILED');
    process.exitCode = ok ? 0 : 1;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
