-- B43 part 7 (design 02 §10.1, §6.1.4, §6.1.10, §6.13.1, §6.13.2; 08 §20.7, T-RET): the nightly privacy-retention job
-- and its first sub-steps, the exports (`job_retention_exports`) and the counters (`job_purge_counters`). Every
-- sub-step takes the clock as p_now and is idempotent; each test names a row that is not due yet and proves it is
-- kept, then one that is due and proves it goes. Who may execute them is the generated matrix (supabase/tests/rpc/);
-- this file proves the behaviour and the `rules` rows of security/rpc-matrix.yaml. Fictitious people only (the
-- personas of 08 §7.1); everything rolls back.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(66);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- An export of U-ACC, in a state and at a time (the rows of the fixtures belong to U-DRV and U-PAST).
create function pg_temp.put(p_id text, p_status text, p_expires interval, p_requested interval default interval '1 day')
returns void language plpgsql as $$
begin
  set local session_replication_role = replica; -- no transition writes a row straight into a late state
  insert into public.data_exports (id, user_id, status, object_path, requested_at, ready_at, expires_at, next_allowed_at,
    error_code)
  select p_id::uuid, pg_temp.uid('U-ACC'), p_status::public.export_status,
    case when p_status in ('ready', 'expired') then pg_temp.uid('U-ACC')::text || '/' || p_id || '.zip' end,
    now() - p_requested,
    case when p_status in ('ready', 'expired') then now() - p_requested + interval '1 minute' end,
    case when p_status in ('ready', 'expired') then now() + p_expires end,
    now() - p_requested + interval '24 hours',
    case when p_status = 'failed' then 'build_failed' end;
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.status(p_id text) returns text
language sql stable as $$ select e.status::text from public.data_exports as e where e.id = p_id::uuid $$;

-- 1. The schedule and the wake's catalogue.
select is((select j.schedule from cron.job as j where j.jobname = 'privacy-retention'), '15 0 * * *',
  'privacy-retention runs nightly at 00:15 UTC (03 §6)');
select is((select j.command from cron.job as j where j.jobname = 'privacy-retention'),
  'select private.job_privacy_retention(now())', 'and takes the clock as now()');
select is((select j.schedule from cron.job as j where j.jobname = 'export-sweep'), '20 * * * *',
  'export-sweep is woken hourly, so a file does not outlive its 24 hours by a night (01 §11)');
select is((select j.command from cron.job as j where j.jobname = 'export-sweep'), 'select private.job_export_sweep(now())',
  'by its own job');
select is(private.call_function('export-sweep'), null::bigint,
  'export-sweep is a name the wake knows (no address in Vault, so nothing is queued)');
select throws_ok($$select private.call_function('export-sweepx')$$, 'PT400', 'invalid_input',
  'any other name is still refused');
select throws_ok($$select private.call_function('notify-dispatch ')$$, 'PT400', 'invalid_input',
  'and the match is exact');

-- 2. The exports: a ready export is due at its expires_at, not before.
select pg_temp.put('e4300000-0000-4000-8000-0000000000a1', 'ready', interval '10 minutes');
select pg_temp.put('e4300000-0000-4000-8000-0000000000a2', 'ready', interval '1 minute');
select is(private.job_retention_exports(now()), 0,
  'with nothing due the exports step changes nothing (the fixture rows are not due)');
select is(pg_temp.status('e4300000-0000-4000-8000-0000000000a1'), 'ready', 'a ready export is kept before its expiry');
select is(private.job_retention_exports(now() + interval '1 minute'), 1,
  'at the second export''s expires_at exactly it is expired, one row');
select is(pg_temp.status('e4300000-0000-4000-8000-0000000000a2'), 'expired', 'the due export is expired');
select is(pg_temp.status('e4300000-0000-4000-8000-0000000000a1'), 'ready', 'the other, not due, is still ready');
select is(private.job_retention_exports(now() + interval '1 minute'), 0, 'a second run changes nothing');
select is(private.job_retention_exports(now() + interval '10 minutes'), 1, 'ten minutes on the first one is due too');
select is(pg_temp.status('e4300000-0000-4000-8000-0000000000a1'), 'expired', 'and expired');
select is((select e.object_path from public.data_exports as e where e.id = 'e4300000-0000-4000-8000-0000000000a1'),
  pg_temp.uid('U-ACC')::text || '/e4300000-0000-4000-8000-0000000000a1.zip',
  'an expired row keeps its object path, which is what the file sweep looks for');

-- 3. The rows: gone 30 days after expires_at, not a minute before. The fixture row of U-DRV expired 2 days ago.
select pg_temp.put('e4300000-0000-4000-8000-0000000000b1', 'expired', interval '-29 days -23 hours -59 minutes');
select pg_temp.put('e4300000-0000-4000-8000-0000000000b2', 'expired', interval '-30 days');
select is(private.job_retention_exports(now()), 1, 'an expired row 30 days past its expires_at goes (to the second)');
select is((select count(*) from public.data_exports as e where e.id = 'e4300000-0000-4000-8000-0000000000b2'), 0::bigint,
  'the 30-day-old row is deleted');
select is((select count(*) from public.data_exports as e where e.id = 'e4300000-0000-4000-8000-0000000000b1'), 1::bigint,
  'a row one minute short of 30 days is kept');
select is((select count(*) from public.data_exports as e where e.id = 'e4300000-0000-4000-8000-000000000001'), 1::bigint,
  'so is the fixture export that expired 2 days ago');
select is(private.job_retention_exports(now()), 0, 'a second run changes nothing');
select is(private.job_retention_exports(now() + interval '2 minutes'), 1, 'two minutes later the 29-day row is due');

-- A failed export has no expires_at: its row goes 30 days after it was asked for (the student's decision of 23 Dec 2026,
-- 02 §6.1.10); one still requested or building has no period and is not touched, however old.
select pg_temp.put('e4300000-0000-4000-8000-0000000000c1', 'failed', interval '0', interval '30 days');
select pg_temp.put('e4300000-0000-4000-8000-0000000000c4', 'failed', interval '0', interval '29 days 23 hours 59 minutes');
select pg_temp.put('e4300000-0000-4000-8000-0000000000c5', 'failed', interval '0', interval '400 days');
select pg_temp.put('e4300000-0000-4000-8000-0000000000c2', 'requested', interval '0', interval '400 days');
select pg_temp.put('e4300000-0000-4000-8000-0000000000c3', 'building', interval '0', interval '400 days');
select is(private.job_retention_exports(now()), 2, 'a failed export 30 days (to the second) and one 400 days old go, two rows');
select is((select count(*) from public.data_exports as e where e.id in
  ('e4300000-0000-4000-8000-0000000000c1', 'e4300000-0000-4000-8000-0000000000c5')), 0::bigint, 'those two are deleted');
select is((select count(*) from public.data_exports as e where e.id in
  ('e4300000-0000-4000-8000-0000000000c4', 'e4300000-0000-4000-8000-0000000000c2', 'e4300000-0000-4000-8000-0000000000c3')),
  3::bigint, 'a failed export a minute short of 30 days, a requested and a building one are kept');
select is(private.job_retention_exports(now() + interval '2 minutes'), 1, 'two minutes later the 29-day failed export is due');
select lives_ok($$select private.job_retention_exports(now() + interval '1000 days')$$, 'a thousand days on the step runs');
select is((select count(*) from public.data_exports as e where e.id::text like 'e4300000-0000-4000-8000-0000000000c_'), 2::bigint,
  'only a requested and a building export are left, however old');

-- 4. The SSO rows of ended sessions (02 §6.1.4): kept while the session lives and for the first hour of a row.
delete from private.session_sso;
insert into auth.sessions (id, user_id, created_at, updated_at)
values ('f5500000-0000-4000-8000-000000000001', pg_temp.uid('U-ACC'), now(), now());
insert into private.session_sso (session_id, user_id, sso_at) values
  ('f5500000-0000-4000-8000-000000000001', pg_temp.uid('U-ACC'), now() - interval '5 days'), -- the session lives
  ('f5500000-0000-4000-8000-000000000002', pg_temp.uid('U-ACC'), now() - interval '5 days'), -- ended
  ('f5500000-0000-4000-8000-000000000003', pg_temp.uid('U-ACC'), now() - interval '59 minutes'); -- ended or not yet visible
select is(private.job_retention_exports(now()), 1, 'the SSO row of the ended session goes, one row');
select is((select array_agg(s.session_id::text order by s.session_id) from private.session_sso as s),
  array['f5500000-0000-4000-8000-000000000001', 'f5500000-0000-4000-8000-000000000003'],
  'the row of a live session stays, and so does a row under an hour old');
select is(private.job_retention_exports(now()), 0, 'a second run changes nothing');
select is(private.job_retention_exports(now() + interval '2 minutes'), 1,
  'two minutes on, the row that is now an hour old (no live session) is due');
select is((select array_agg(s.session_id::text) from private.session_sso as s), array['f5500000-0000-4000-8000-000000000001'],
  'the live session''s row is still there, however old');

-- 5. The counters: the window's end plus 48 hours, the key's age 7 days (02 §6.13.1, §6.13.2).
delete from private.rate_limit_counters; delete from private.idempotency_keys;
insert into private.rate_limit_counters (action, subject, window_start, hits) values
  ('a.one@3600', 's1', now() - interval '49 hours', 1),                    -- ended 48 h ago to the second: due
  ('a.one@3600', 's2', now() - interval '48 hours 59 minutes 59 seconds', 1), -- ends one second short of 48 h ago: kept
  ('a.day@86400', 's3', now() - interval '3 days', 1),                    -- ended 2 days ago: due
  ('a.day@86400', 's4', now() - interval '2 days 23 hours', 1),           -- ended 1 h 0 min short of 48 h: kept
  ('a.min@60', 's5', now(), 1);
insert into private.idempotency_keys (user_id, key, rpc, args_hash, response) values
  (pg_temp.uid('U-ACC'), 'f5600000-0000-4000-8000-000000000001', 'r', repeat('0', 64), '{}'),
  (pg_temp.uid('U-ACC'), 'f5600000-0000-4000-8000-000000000002', 'r', repeat('0', 64), '{}'),
  (pg_temp.uid('U-ACC'), 'f5600000-0000-4000-8000-000000000003', 'r', repeat('0', 64), '{}');
update private.idempotency_keys set created_at = now() - interval '7 days' where key = 'f5600000-0000-4000-8000-000000000001';
update private.idempotency_keys set created_at = now() - interval '6 days 23 hours 59 minutes'
  where key = 'f5600000-0000-4000-8000-000000000002';
select is(private.job_purge_counters(now()), 3, 'the counters step removes two counters and one key');
select is((select array_agg(c.subject order by c.subject) from private.rate_limit_counters as c), array['s2', 's4', 's5'],
  'a counter is kept until its window ended 48 hours ago, and one that ended a second short of that stays');
select is((select array_agg(k.key::text order by k.key) from private.idempotency_keys as k),
  array['f5600000-0000-4000-8000-000000000002', 'f5600000-0000-4000-8000-000000000003'],
  'a key is kept until it is 7 days old');
select is(private.job_purge_counters(now()), 0, 'a second run changes nothing');
select is(private.job_purge_counters(now() + interval '1 second'), 1, 'one second on, the counter of s2 is due');
select is(private.job_purge_counters(now() + interval '4 days'), 3, 'four days on, the second key and the counters of s4 and s5 go');
select is((select count(*) from private.idempotency_keys as k), 1::bigint, 'a key made now is still there (4 days old)');
-- A window of absurd length is capped, not a failure that stops the step.
insert into private.rate_limit_counters (action, subject, window_start, hits)
values ('a.long@99999999999999999999', 's6', now() - interval '1 year', 1);
select lives_ok($$select private.job_purge_counters(now())$$, 'a counter with a window of 20 digits does not stop the step');

-- 6. The whole job: each sub-step in its own block, one job_runs row, a failure in one does not stop the rest.
delete from private.job_runs where job = 'privacy-retention';
select pg_temp.put('e4300000-0000-4000-8000-0000000000d1', 'ready', interval '-1 minute');
select is(private.job_privacy_retention(now()), 1, 'the job returns the rows its steps changed');
select is((select r.rows from private.job_runs as r where r.job = 'privacy-retention'), 1,
  'one job_runs row records them');
select is((select r.error from private.job_runs as r where r.job = 'privacy-retention'), null, 'and no error');
create function pg_temp.refuse() returns trigger language plpgsql as $$
begin raise exception 'refused' using errcode = 'P0001'; end;
$$;
create trigger t_refuse before delete on private.idempotency_keys for each statement execute function pg_temp.refuse();
select pg_temp.put('e4300000-0000-4000-8000-0000000000d2', 'ready', interval '-1 minute');
delete from private.job_runs where job = 'privacy-retention';
select is(private.job_privacy_retention(now()), 1, 'with the counters step failing, the exports step still ran');
select ok((select r.error from private.job_runs as r where r.job = 'privacy-retention') = 'purge_counters: P0001',
  'and the run names the step that failed, with its state only');
select is(pg_temp.status('e4300000-0000-4000-8000-0000000000d2'), 'expired', 'the export of the other step is expired');
drop trigger t_refuse on private.idempotency_keys;

-- The clock the steps get is the wrapper's p_now, not now(); and a step that fails does not stop the next one.
select pg_temp.put('e4300000-0000-4000-8000-0000000000d3', 'ready', interval '10 days');
delete from private.job_runs where job = 'privacy-retention';
select is(private.job_privacy_retention(now() + interval '11 days') >= 1, true, 'the wrapper passes its own p_now to the steps');
select is(pg_temp.status('e4300000-0000-4000-8000-0000000000d3'), 'expired', 'an export due at that p_now, not at now(), is expired');
create function pg_temp.refuse_exports() returns trigger language plpgsql as $$
begin raise exception 'refused' using errcode = 'P0001'; end;
$$;
create trigger t_refuse_exports before update on public.data_exports for each statement execute function pg_temp.refuse_exports();
select pg_temp.put('e4300000-0000-4000-8000-0000000000d4', 'ready', interval '-1 minute');
insert into private.idempotency_keys (user_id, key, rpc, args_hash, response)
values (pg_temp.uid('U-ACC'), 'f5600000-0000-4000-8000-0000000000a4', 'r', repeat('0', 64), '{}');
update private.idempotency_keys set created_at = now() - interval '8 days' where key = 'f5600000-0000-4000-8000-0000000000a4';
delete from private.job_runs where job = 'privacy-retention';
select is(private.job_privacy_retention(now()), 1, 'with the exports step failing, the counters step still ran');
select is((select r.error from private.job_runs as r where r.job = 'privacy-retention'), 'retention_exports: P0001',
  'and the run names the exports step');
drop trigger t_refuse_exports on public.data_exports;
-- The counters step gets the wrapper's p_now too: a key made now is due only 7 days on, so the run at p_now 8 days on removes it and a run at now() would not.
insert into private.idempotency_keys (user_id, key, rpc, args_hash, response)
values (pg_temp.uid('U-ACC'), 'f5600000-0000-4000-8000-0000000000a5', 'r', repeat('0', 64), '{}');
select private.job_privacy_retention(now() + interval '8 days');
select is((select count(*) from private.idempotency_keys as k where k.key = 'f5600000-0000-4000-8000-0000000000a5'), 0::bigint,
  'the counters step is given the wrapper''s p_now (a key made now is 8 days old then)');


-- 7. What the file sweep keeps: the paths of exports that are ready and not yet due (service role only; the matrix
-- proves who may execute it).
select pg_temp.put('e4300000-0000-4000-8000-0000000000e1', 'ready', interval '1 hour');
select pg_temp.put('e4300000-0000-4000-8000-0000000000e2', 'ready', interval '-1 second');
select pg_temp.put('e4300000-0000-4000-8000-0000000000e3', 'expired', interval '-1 day');
select pg_temp.put('e4300000-0000-4000-8000-0000000000e4', 'building', interval '0');
select is(svc.export_sweep_keep(), array[pg_temp.uid('U-ACC')::text || '/e4300000-0000-4000-8000-0000000000e1.zip'],
  'the keep list is the path of the one ready export that is not due');

-- 8. The hourly wake: a wake that cannot be queued is an error in job_runs, never a quiet success.
delete from private.job_runs where job = 'export-sweep';
select is(private.job_export_sweep(now()), 0, 'with no address or secret in Vault the wake queues nothing');
select is((select r.error from private.job_runs as r where r.job = 'export-sweep'), 'wake: not_configured',
  'and the run says so');
select vault.create_secret('http://functions.test', 'internal_functions_url', 'B43 pgTAP only; rolled back');
select vault.create_secret('fictitious-b43-secret-0123456789abcdef', 'internal_functions_secret', 'B43 pgTAP only; rolled back');
delete from private.job_runs where job = 'export-sweep';
select is(private.job_export_sweep(now()), 1, 'with both set the wake is queued (pg_net sends it after a commit; this rolls back)');
select is((select r.error from private.job_runs as r where r.job = 'export-sweep'), null, 'and there is no error');

-- Files that outlive their export: over 26 hours old and no ready export names them. A younger file, and the file of a
-- ready export, are not overdue.
delete from private.job_runs where job = 'export-sweep';
insert into storage.objects (bucket_id, name, created_at) values
  ('exports', pg_temp.uid('U-ACC')::text || '/f5700000-0000-4000-8000-000000000001.zip', now() - interval '25 hours'),
  ('exports', pg_temp.uid('U-ACC')::text || '/e4300000-0000-4000-8000-0000000000e1.zip', now() - interval '30 hours');
select pg_temp.put('e4300000-0000-4000-8000-0000000000f1', 'ready', interval '1 hour');
select is(private.job_export_sweep(now()), 1, 'the wake is queued whatever the files');
select is((select r.error from private.job_runs as r where r.job = 'export-sweep'), null,
  'a 25-hour-old file and the file of a ready export (e1) are not overdue');
insert into storage.objects (bucket_id, name, created_at)
values ('exports', pg_temp.uid('U-ACC')::text || '/f5700000-0000-4000-8000-000000000002.zip', now() - interval '26 hours');
delete from private.job_runs where job = 'export-sweep';
select is(private.job_export_sweep(now()), 1, 'with a file 26 hours old that no ready export names the wake is still queued');
select is((select r.error from private.job_runs as r where r.job = 'export-sweep'), 'files_overdue',
  'and the run says files are overdue, with no name');
select is(private.job_export_sweep(now() - interval '1 minute'), 1, 'a minute earlier the clock is p_now');
select is((select count(*) from private.job_runs as r where r.job = 'export-sweep' and r.error is null), 1::bigint,
  'and at that clock the same file is 1 minute short of overdue (26 h boundary honours p_now)');
-- Not overdue, whatever their age: a file of another bucket, of an export that is ready and due only later, and of
-- a ready export. Overdue: the file of an expired export, and that of a ready export that is due at p_now.
update storage.objects set created_at = now() where bucket_id = 'exports' and name like '%/f5700000-%'; -- storage refuses a DELETE
select pg_temp.put('e4300000-0000-4000-8000-0000000000f2', 'expired', interval '-1 day');
select pg_temp.put('e4300000-0000-4000-8000-0000000000f3', 'ready', interval '5 hours');
insert into storage.buckets (id, name) values ('b43-other', 'b43-other');
insert into storage.objects (bucket_id, name, created_at) values
  ('b43-other', pg_temp.uid('U-ACC')::text || '/old.jpg', now() - interval '100 hours'),
  ('exports', pg_temp.uid('U-ACC')::text || '/e4300000-0000-4000-8000-0000000000f3.zip', now() - interval '100 hours');
delete from private.job_runs where job = 'export-sweep';
select private.job_export_sweep(now());
select is((select r.error from private.job_runs as r where r.job = 'export-sweep'), null,
  'a file of another bucket, and the file of a ready export that is not due, are not overdue');
insert into storage.objects (bucket_id, name, created_at)
values ('exports', pg_temp.uid('U-ACC')::text || '/e4300000-0000-4000-8000-0000000000f2.zip', now() - interval '27 hours');
delete from private.job_runs where job = 'export-sweep';
select private.job_export_sweep(now());
select is((select r.error from private.job_runs as r where r.job = 'export-sweep'), 'files_overdue',
  'the file of an expired export is overdue');
update storage.objects set created_at = now() where name like '%f2.zip';
delete from private.job_runs where job = 'export-sweep';
select private.job_export_sweep(now() + interval '6 hours');
select is((select r.error from private.job_runs as r where r.job = 'export-sweep'), 'files_overdue',
  'and so is the file of a ready export once it is due at p_now');


select * from finish();
rollback;
