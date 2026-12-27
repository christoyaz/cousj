// The local database runs its own jobs on the clock (pg_cron). One that fires in the middle of a race takes the same
// locks and writes audit rows: on 27 Dec `complete-deletions` ran at 06:20:00, and a case waited on the audit chain
// instead of the trip's row. The races call every job they test themselves, so each file pauses the scheduled ones
// for its own length. A run killed before the end leaves them paused: `pnpm db:reset` puts them back.
import { afterAll, beforeAll } from 'vitest';
import { psql } from '../security/db.ts';

const setActive = (jobs: string[], active: boolean): void => {
  if (jobs.length === 0) return;
  psql(
    `select cron.alter_job(j.id, active => ${String(active)}) from unnest(array[${jobs.join(',')}]::bigint[]) as j (id);`,
  );
};

// A run that started just before the pause is let finish.
const UNTIL_IDLE = `do $$ begin
  for i in 1..200 loop
    perform pg_catalog.pg_stat_clear_snapshot();
    exit when not exists (select 1 from pg_catalog.pg_stat_activity where application_name = 'pg_cron' and state = 'active');
    perform pg_catalog.pg_sleep(0.05);
  end loop;
end $$;`;

/** Call once at the top of a race file. */
export function withoutScheduledJobs(): void {
  let paused: string[] = [];
  beforeAll(() => {
    paused = psql('select jobid from cron.job where active;').trim().split('\n').filter(Boolean);
    setActive(paused, false);
    psql(UNTIL_IDLE);
  });
  afterAll(() => {
    setActive(paused, true);
  });
}
