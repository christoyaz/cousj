// `pnpm db:test`: `supabase test db` while the local database's pg_cron launches no job. A job that starts in the
// middle of a pgTAP file takes locks of its own: on 27 Dec the truncate in 83-price-tables deadlocked (40P01), most
// likely with one. The jobs stay scheduled and active in cron.job, so the files that check the schedules still do.
// Only pg_cron's launcher setting is changed, on the local database container, and reset when the run ends; a run
// killed before that is put right by the next one.
import { execFileSync, spawnSync } from 'node:child_process';
import { DB_CONTAINER } from '../checks/lib/containers.ts';

export interface Run {
  status: number | null;
  error?: Error | undefined;
}

// A reload is asynchronous and a job may be under way: the launcher is given time to read it, then the run is let end.
export const PAUSE_SQL = `alter system set cron.launch_active_jobs = off;
select pg_catalog.pg_reload_conf();
select pg_catalog.pg_sleep(1.5);
do $$ begin
  for i in 1..200 loop
    perform pg_catalog.pg_stat_clear_snapshot();
    if not exists (select 1 from pg_catalog.pg_stat_activity where application_name = 'pg_cron' and state = 'active') then
      return;
    end if;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
  raise warning 'db-test: a scheduled job is still running after 10 s';
end $$;
`;

export const RESTORE_SQL = `alter system reset cron.launch_active_jobs;
select pg_catalog.pg_reload_conf();
`;

export function dbTest(
  args: string[],
  psql: (sql: string) => void,
  run: (args: string[]) => Run,
): number {
  try {
    psql(PAUSE_SQL);
    const result = run(['test', 'db', ...args]);
    if (result.error === undefined) return result.status ?? 1;
    console.error(`db-test: the Supabase CLI did not run: ${result.error.message}`);
    return 1;
  } finally {
    psql(RESTORE_SQL);
  }
}

/* v8 ignore next -- @preserve */
function main(): number {
  // The signal reaches the child too; ignoring it here lets the run end and the setting be reset.
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => undefined);
  return dbTest(
    process.argv.slice(2),
    // ALTER SYSTEM needs the superuser of the local stack.
    (sql) => {
      execFileSync(
        'docker',
        [
          'exec',
          '-i',
          DB_CONTAINER,
          'psql',
          '-U',
          'supabase_admin',
          '-d',
          'postgres',
          '-qAt',
        ].concat(['-v', 'ON_ERROR_STOP=1']),
        { input: sql, stdio: ['pipe', 'ignore', 'inherit'], timeout: 60_000 },
      );
    },
    // Through the shell on Windows, where the CLI is a .cmd file.
    (args) =>
      spawnSync('supabase', args, { stdio: 'inherit', shell: process.platform === 'win32' }),
  );
}

/* v8 ignore next -- @preserve */
if (import.meta.main) process.exitCode = main();
