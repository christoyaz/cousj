// pnpm db:test: pgTAP runs while the local database's pg_cron launches nothing (27 Dec: a truncate in
// 83-price-tables deadlocked, 40P01, most likely with a scheduled job). The jobs stay as they are in cron.job.
import { describe, expect, it, vi } from 'vitest';
import { dbTest, PAUSE_SQL, RESTORE_SQL, type Run } from './db-test.ts';

function recorder(result: Run | Error, pause?: Error) {
  const calls: string[] = [];
  const psql = (sql: string): void => {
    calls.push(sql);
    if (pause && sql === PAUSE_SQL) throw pause;
  };
  const run = (args: string[]): Run => {
    calls.push(['supabase', ...args].join(' '));
    if (result instanceof Error) throw result;
    return result;
  };
  return { calls, psql, run };
}

describe('db-test', () => {
  it('pauses the launcher, runs the suite with its arguments, then restores it', () => {
    const r = recorder({ status: 0 });
    expect(dbTest(['supabase/tests/x.test.sql'], r.psql, r.run)).toBe(0);
    expect(r.calls).toEqual([PAUSE_SQL, 'supabase test db supabase/tests/x.test.sql', RESTORE_SQL]);
  });

  it('keeps the suite’s failure and still restores the launcher', () => {
    const r = recorder({ status: 1 });
    expect(dbTest([], r.psql, r.run)).toBe(1);
    expect(r.calls.at(-1)).toBe(RESTORE_SQL);
  });

  it('fails a run that did not end by itself, and restores', () => {
    for (const result of [{ status: null }, { status: 0, error: new Error('spawn failed') }]) {
      const r = recorder(result);
      expect(dbTest([], r.psql, r.run)).toBe(1);
      expect(r.calls.at(-1)).toBe(RESTORE_SQL);
    }
  });

  it('says why when the Supabase CLI could not start', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const r = recorder({ status: null, error: new Error('spawn supabase ENOENT') });
    expect(dbTest([], r.psql, r.run)).toBe(1);
    expect(said).toHaveBeenCalledWith(expect.stringContaining('spawn supabase ENOENT'));
    said.mockRestore();
  });

  it('restores when the pause or the run throws, and runs nothing after a failed pause', () => {
    const failedPause = recorder({ status: 0 }, new Error('no container'));
    expect(() => dbTest([], failedPause.psql, failedPause.run)).toThrow('no container');
    expect(failedPause.calls).toEqual([PAUSE_SQL, RESTORE_SQL]);
    const thrown = recorder(new Error('boom'));
    expect(() => dbTest([], thrown.psql, thrown.run)).toThrow('boom');
    expect(thrown.calls.at(-1)).toBe(RESTORE_SQL);
  });

  it('stops launching without touching cron.job, so the schedule checks read what the migrations made', () => {
    expect(PAUSE_SQL).toContain('alter system set cron.launch_active_jobs = off');
    expect(RESTORE_SQL).toContain('alter system reset cron.launch_active_jobs');
    expect(`${PAUSE_SQL}${RESTORE_SQL}`).not.toMatch(/cron\.(job|alter_job|unschedule)\b/);
    // Without the reload the setting changes nothing; then a job already under way is waited for.
    for (const sql of [PAUSE_SQL, RESTORE_SQL]) expect(sql).toContain('pg_reload_conf()');
    expect(PAUSE_SQL).toMatch(
      /pg_reload_conf\(\);[\s\S]*application_name = 'pg_cron' and state = 'active'/,
    );
    expect(PAUSE_SQL).toContain('raise warning');
  });
});
