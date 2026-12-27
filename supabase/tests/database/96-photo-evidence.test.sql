-- B59 (06 §9.3 "the photo (X1)", review-log X1-9): a report keeps the reported member's photo. The snapshot names it
-- and the sweep leaves that object while a report does. Fictitious rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(10);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.photo(p_n int) returns text
language sql stable as $$ select pg_temp.uid('U-DRV') || '/b5900000-0000-4000-8000-00000000000' || p_n || '.jpg' $$;
create function pg_temp.wear(p_path text) returns void
language sql as $$ update public.profiles set avatar_path = p_path where id = pg_temp.uid('U-DRV') $$;
create function pg_temp.due(p_path text) returns boolean
language sql stable as $$ select p_path in (select private.photos_due(now())) $$;
create function pg_temp.report(p_as text) returns uuid
language plpgsql as $$
declare
  v uuid;
  v_target constant text := pg_temp.uid('U-DRV')::text;
begin
  perform tests.authenticate_as(p_as);
  v := public.create_report('member', v_target, 'fake_identity', 'profile') ->> 'report_id';
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.kept(p_id uuid) returns text
language sql stable as $$ select r.evidence ->> 'photo_path' from public.reports as r where r.id = p_id $$;

delete from private.storage_deletions;  -- what the seed may have queued
select pg_temp.wear(pg_temp.photo(1)) \gset
select pg_temp.report('U-ACC') as first \gset
select is(pg_temp.kept(:'first'), pg_temp.photo(1), 'the snapshot names the photo worn when the report was filed');
select pg_temp.wear(null) \gset
select ok(not pg_temp.due(pg_temp.photo(1)), 'a removed photo a report keeps is not swept');
select is(pg_temp.kept(pg_temp.report('U-REQ')), null, 'no photo, none kept');

select pg_temp.wear(pg_temp.photo(2)) \gset
select pg_temp.report('U-ACC') as second \gset
select isnt(:'second'::uuid, :'first'::uuid, 'a repeat against a new photo is a new report');
select is(pg_temp.kept(:'second'), pg_temp.photo(2), 'and keeps the new one');
select is(pg_temp.report('U-ACC'), :'second'::uuid, 'the same photo again is the same report');

select pg_temp.wear(null) \gset
update private.storage_deletions set queued_at = now() - interval '2 hours';
-- One name nobody keeps, just queued: the job has work, and nothing late.
insert into private.storage_deletions (bucket, path) values ('avatars', pg_temp.photo(3));
delete from private.job_runs where job = 'media-sweep';
select private.job_media_sweep(now()) \gset
select is((select error from private.job_runs where job = 'media-sweep'), 'wake: not_configured',
  'a kept photo, queued two hours ago, is not overdue');

delete from public.reports where target_user_id = pg_temp.uid('U-DRV') and id = :'first';
select ok(pg_temp.due(pg_temp.photo(1)), 'its report gone, the photo goes');
select ok(not pg_temp.due(pg_temp.photo(2)), 'the other report still keeps its own');
delete from private.storage_deletions where path = pg_temp.photo(3);
delete from private.job_runs where job = 'media-sweep';
select private.job_media_sweep(now()) \gset
select is((select error from private.job_runs where job = 'media-sweep'), 'wake: not_configured',
  'a photo its report just freed is not overdue');

select * from finish();
rollback;
