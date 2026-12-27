-- Issue 1353 (01 §14.5): ops-health calls a job stale until it has a successful run, so every scheduled job records
-- one, also while the extra it serves is off.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(3);

update public.app_settings set value = 'false' where key like 'features.%';
-- As on a deployed host: the address the jobs wake their functions at is set (without it export-sweep rightly fails).
select vault.create_secret('http://functions.test', 'internal_functions_url', 'pgTAP only; rolled back');
select vault.create_secret('fictitious-jobs-secret-0123456789abcdef', 'internal_functions_secret',
  'pgTAP only; rolled back');

-- Runs the job's own cron command and says whether it left a finished run without an error under its name.
create function pg_temp.records(p_job text, p_command text) returns boolean language plpgsql as $$
begin
  delete from private.job_runs where job = p_job;
  execute p_command;
  return exists (select 1 from private.job_runs where job = p_job and finished_at is not null and error is null);
end;
$$;

select cmp_ok((select count(*)::int from cron.job where active), '>=', 19, 'the scheduled jobs are there');
select is(array(select j.jobname::text from cron.job as j where j.active
    and not pg_temp.records(j.jobname, j.command) order by j.jobname), array[]::text[],
  'with every extra off, each scheduled job records a successful run');
-- The guard itself: a job that runs and records nothing is caught.
select is(pg_temp.records('planted', 'select 1'), false, 'a job that records no run is caught');

select * from finish();
rollback;
