-- B58, review-log X1-9: a search row has no driver id (the student's Q3 3a: none is given), so the photo of a
-- trip's driver is read in two steps: begin_trip_photo judges the member's token and answers their own id, and
-- the file's name, which carries the driver's id, goes to the server alone. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(11);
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
  v_uid uuid;
begin
  perform tests.authenticate_as(p_caller);
  begin
    v_uid := public.begin_trip_photo(p_trip);
    reset role;
    set local role service_role;
    v := coalesce(svc.get_trip_photo_path(v_uid, p_trip), 'not_found');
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
select is(pg_temp.ask('U-SUS', :t1), 'not_found', 'a suspended caller');
update public.trips set status = 'cancelled', cancelled_at = now() where id = :t1;
select is(pg_temp.ask('U-UNR', :t1), 'not_found', 'a cancelled trip gives a stranger nothing');
update public.app_settings set value = 'false' where key = 'features.photos';
select is(pg_temp.ask('U-UNR', :t1), 'invalid_input', 'off');
select ok(not has_function_privilege('anon', 'public.begin_trip_photo(uuid)', 'execute'), 'anon never');
select ok(not has_function_privilege('authenticated', 'svc.get_trip_photo_path(uuid, uuid)', 'execute'),
  'a member is never told the file''s name');
update public.app_settings set value = 'true' where key = 'features.photos';
select tests.authenticate_as('U-UNR');
select is(public.get_photo_path(null, :t1), null, 'the member''s own read names nothing by the trip alone');
select is(public.begin_trip_photo(:t1), pg_temp.uid('U-UNR'), 'the first step answers the caller''s own id only');
reset role;

select * from finish();
rollback;
