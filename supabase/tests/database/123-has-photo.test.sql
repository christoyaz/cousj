-- B58, review-log X1-9: a profile read says only that a member has a photo, never its name, and only while
-- features.photos is on. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(8);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;
-- What p_caller reads about p_member: their own profile, or the person card.
create function pg_temp.read(p_caller text, p_member text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_member uuid := pg_temp.uid(p_member);
begin
  perform tests.authenticate_as(p_caller);
  v := case when p_caller = p_member then public.get_my_profile() else public.get_person_card(v_member) end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

update public.profiles as p set avatar_path = p.id::text || '/0a000000-0000-4000-8000-000000000001.jpg'
where p.id = pg_temp.uid('U-DRV');

select is(pg_temp.read('U-DRV', 'U-DRV') -> 'has_photo', 'false'::jsonb, 'off: the own profile says no photo');
select is(pg_temp.read('U-REQ', 'U-DRV') -> 'has_photo', 'false'::jsonb, 'off: so does the person card');
update public.app_settings set value = 'true' where key = 'features.photos';
select is(pg_temp.read('U-DRV', 'U-DRV') -> 'has_photo', 'true'::jsonb, 'on: the own profile');
select is(pg_temp.read('U-REQ', 'U-DRV') -> 'has_photo', 'true'::jsonb, 'on: the person card in a ride context');
select is(pg_temp.read('U-ACC', 'U-ACC') -> 'has_photo', 'false'::jsonb, 'a member without one');
select is(pg_temp.read('U-DRV', 'U-ACC') -> 'has_photo', 'false'::jsonb, 'and their card');
select ok(not pg_temp.read('U-REQ', 'U-DRV') ? 'avatar_path', 'the card never names the object');
select ok(not pg_temp.read('U-DRV', 'U-DRV') ? 'avatar_path', 'nor does the own profile');

select * from finish();
rollback;
