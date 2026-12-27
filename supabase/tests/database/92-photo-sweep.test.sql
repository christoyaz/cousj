-- B58, review-log X1-10: what media-sweep deletes. A queued object at once, an object of the bucket that no profile
-- holds once it is an hour old (an upload in flight is spared), never a photo in use; and the five-minute job that
-- wakes the function only when something is due. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(13);
set local search_path = "$user", public, extensions;

create function pg_temp.path(p_n int) returns text
language sql stable as $$
  select p.user_id::text || '/0a000000-0000-4000-8000-' || lpad(p_n::text, 12, '0') || '.jpg'
  from tests.personas as p where p.code = 'U-ACC'
$$;
delete from private.storage_deletions;

-- U-ACC's photo in use (1), an old object nobody holds (2), a young one (3), and a queued one (4).
update public.profiles set avatar_path = pg_temp.path(1)
where id = (select user_id from tests.personas where code = 'U-ACC');
insert into storage.objects (bucket_id, name, created_at) values
  ('avatars', pg_temp.path(1), now() - interval '2 hours'),
  ('avatars', pg_temp.path(2), now() - interval '2 hours'),
  ('avatars', pg_temp.path(3), now() - interval '10 minutes');
insert into private.storage_deletions (bucket, path) values ('avatars', pg_temp.path(4));

select set_eq($$select unnest(svc.photo_sweep_due())$$, $$values (pg_temp.path(2)), (pg_temp.path(4))$$,
  'the queued one and the old orphan, never the photo in use or a young upload');
-- A queued name a profile holds stays queued, whatever the caller says it removed.
insert into private.storage_deletions (bucket, path) values ('avatars', pg_temp.path(1));
select is(svc.photo_sweep_done(array[pg_temp.path(4), pg_temp.path(1)]), 1, 'what was removed leaves the queue');
select is((select array_agg(d.path) from private.storage_deletions as d), array[pg_temp.path(1)],
  'the name in use is not taken off');
delete from private.storage_deletions;

select is((select j.schedule from cron.job as j where j.jobname = 'media-sweep'), '*/5 * * * *',
  'woken every five minutes, so a removed photo goes within minutes');
select is(private.call_function('media-sweep'), null::bigint, 'the wake knows the name');
-- With no address in Vault, a due object is an error on the run, never a quiet success.
-- The five-minute cron itself may already have written idle runs on this database.
delete from private.job_runs where job = 'media-sweep';
select is(private.job_media_sweep(now()), 0, 'due, but not configured');
select is((select r.error from private.job_runs as r where r.job = 'media-sweep'), 'wake: not_configured',
  'recorded on the run');
delete from private.job_runs where job = 'media-sweep';
update storage.objects set created_at = now() where bucket_id = 'avatars';
select is(private.job_media_sweep(now()), 0, 'nothing due: no wake');
-- 01 §10.1: ops-health calls a job stale without a success in three periods, so an idle run is recorded too.
select is((select array_agg(r.rows || ':' || coalesce(r.error, 'ok')) from private.job_runs as r
  where r.job = 'media-sweep'), array['0:ok'], 'an idle run is a success');
insert into private.storage_deletions (bucket, path, queued_at)
values ('avatars', pg_temp.path(5), now() - interval '2 hours');
delete from private.job_runs where job = 'media-sweep';
select private.job_media_sweep(now());
select is((select r.error from private.job_runs as r where r.job = 'media-sweep'),
  'photos_overdue; wake: not_configured', 'a photo still queued after an hour is an error');
delete from private.storage_deletions;
select is(svc.photo_sweep_due(), '{}'::text[], 'nothing is due');


select vault.create_secret('http://functions.test', 'internal_functions_url', 'B58 pgTAP only; rolled back');
select vault.create_secret('fictitious-b58-secret-0123456789abcdef', 'internal_functions_secret',
  'B58 pgTAP only; rolled back');
insert into private.storage_deletions (bucket, path) values ('avatars', pg_temp.path(6));
delete from private.job_runs where job = 'media-sweep';
select is(private.job_media_sweep(now()), 1, 'due and configured: the wake is queued (rolled back before it is sent)');
select is((select r.rows || ':' || coalesce(r.error, 'ok') from private.job_runs as r where r.job = 'media-sweep'),
  '1:ok', 'and the run is a success');

select * from finish();
rollback;
