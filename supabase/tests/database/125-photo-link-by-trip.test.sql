-- B58, review-log X1-9: a search row has no driver id, so get_photo_path also takes the trip alone and answers the
-- driver's photo by the same rules. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(8);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;
create function pg_temp.path(p_code text) returns text
language sql stable as $$
  select pg_temp.uid(p_code)::text || '/0a000000-0000-4000-8000-000000000001.jpg'
$$;
create function pg_temp.ask(p_caller text, p_trip uuid) returns text
language plpgsql as $$
declare
  v text;
begin
  perform tests.authenticate_as(p_caller);
  begin
    v := coalesce(public.get_photo_path(null, p_trip), 'not_found');
  exception when others then
    v := sqlerrm;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
\set t1 '''a2800000-0000-4000-8000-000000000001'''

update public.profiles as p set avatar_path = p.id::text || '/0a000000-0000-4000-8000-000000000001.jpg'
where p.id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
update public.app_settings set value = 'true' where key = 'features.photos';

select is(pg_temp.ask('U-UNR', :t1), pg_temp.path('U-DRV'), 'a trip they could find in search: its driver');
select is(pg_temp.ask('U-REQ', :t1), pg_temp.path('U-DRV'), 'a ride context');
select is(pg_temp.ask('U-BLK', :t1), 'not_found', 'a blocked pair');
select is(pg_temp.ask('U-UNR', 'a2800000-0000-4000-8000-0000000000ff'), 'not_found', 'no such trip');
select is(pg_temp.ask('U-UNR', null), 'not_found', 'neither a member nor a trip');
update public.trips set status = 'cancelled', cancelled_at = now() where id = :t1;
select is(pg_temp.ask('U-UNR', :t1), 'not_found', 'a cancelled trip gives a stranger nothing');
update public.app_settings set value = 'false' where key = 'features.photos';
select is(pg_temp.ask('U-UNR', :t1), 'invalid_input', 'off');
select ok(not has_function_privilege('anon', 'public.get_photo_path(uuid, uuid)', 'execute'), 'anon never');

select * from finish();
rollback;
