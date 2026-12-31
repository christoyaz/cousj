-- B58, review-log X1-11: wherever a ride read names another member, it says whether they have a photo, never its
-- name, and only while features.photos is on. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(8);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

update public.profiles as p set avatar_path = p.id::text || '/0a000000-0000-4000-8000-000000000001.jpg'
where p.id = pg_temp.uid('U-ACC');

select is(private.person(pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC')) -> 'has_photo', 'false'::jsonb,
  'off: no member has a photo');
update public.app_settings set value = 'true' where key = 'features.photos';
select is(private.person(pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC')) -> 'has_photo', 'true'::jsonb,
  'on: a rider with one');
select is(private.person(pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV')) -> 'has_photo', 'false'::jsonb,
  'a driver without one');
select ok(not private.person(pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC')) ? 'avatar_path', 'the object is never named');
update public.profiles as p set avatar_path = p.id::text || '/0a000000-0000-4000-8000-000000000001.jpg'
where p.id = pg_temp.uid('U-DRV');
-- U-UNR has no ride context with U-DRV (a declined or ended request leaves a name in the lists for a week).
select is(private.person(pg_temp.uid('U-UNR'), pg_temp.uid('U-DRV')) -> 'has_photo', 'false'::jsonb,
  'no ride context: no photo to ask for, though the name still shows');
select is(private.person(pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV')) -> 'has_photo', 'true'::jsonb,
  'the same driver, to their rider');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is(private.person(pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC')), null, 'across a block: nobody, photo or not');
select is(private.person(pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV')), null, 'either way');

select * from finish();
rollback;
