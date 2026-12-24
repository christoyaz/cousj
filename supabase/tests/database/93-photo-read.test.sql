-- B58, review-log X1-9 (08 §6.4, §6.9, AZ-12): who gets a member's photo name from get_photo_path, which the Edge
-- Function get-media-url turns into a 10-minute link. Self, a ride context, or a trip of the member's the caller
-- could find in search; everyone else gets not_found. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(17);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;
create function pg_temp.path(p_code text) returns text
language sql stable as $$
  select pg_temp.uid(p_code)::text || '/0a000000-0000-4000-8000-000000000001.jpg'
$$;
-- What p_caller gets for p_member: the name, or the error's message.
create function pg_temp.ask(p_caller text, p_member text, p_trip uuid default null) returns text
language plpgsql as $$
declare
  v text;
  v_member uuid := pg_temp.uid(p_member);
begin
  perform tests.authenticate_as(p_caller);
  begin
    v := public.get_photo_path(v_member, p_trip);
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

select is(pg_temp.ask('U-DRV', 'U-DRV'), 'invalid_input', 'off: no photo is read');
update public.app_settings set value = 'true' where key = 'features.vehicles';

select is(pg_temp.ask('U-DRV', 'U-DRV'), pg_temp.path('U-DRV'), 'their own');
select is(pg_temp.ask('U-REQ', 'U-DRV'), pg_temp.path('U-DRV'), 'a pending request is a ride context');
select is(pg_temp.ask('U-DRV', 'U-ACC'), pg_temp.path('U-ACC'), 'the driver sees the rider');
select is(pg_temp.ask('U-UNR', 'U-DRV'), 'not_found', 'no ride context, no trip named');
select is(pg_temp.ask('U-UNR', 'U-DRV', :t1), pg_temp.path('U-DRV'), 'a trip they could find in search');
select is(pg_temp.ask('U-UNR', 'U-ACC', :t1), 'not_found', 'a search shows the driver only, never a rider');
select is(pg_temp.ask('U-BLK', 'U-DRV', :t1), 'not_found', 'a blocked pair');
select is(pg_temp.ask('U-UNR', 'U-CXL', :t1), 'not_found', 'another member named with that trip');
select is(pg_temp.ask('U-ACC', 'U-UNR'), 'not_found', 'no photo reads like no right');

update public.trips set seats_total = seats_booked where id = :t1;
select is(pg_temp.ask('U-UNR', 'U-DRV', :t1), 'not_found', 'a full trip is not in search');
update public.trips set seats_total = seats_booked + 1 where id = :t1;
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.ask('U-REQ', 'U-DRV'), 'not_found', 'a suspended owner');
select is(pg_temp.ask('U-UNR', 'U-DRV', :t1), 'not_found', 'nor through search');
select is(pg_temp.ask('U-DRV', 'U-ACC'), 'not_found', 'a suspended caller');
update public.profile_private set account_status = 'active', suspended_until = null
where user_id = pg_temp.uid('U-DRV');

-- AZ-12: the search limits, on their own counter.
update public.app_settings set value = '1' where key = 'limits.search_per_10min';
delete from private.rate_limit_counters;
select is(pg_temp.ask('U-ACC', 'U-DRV'), pg_temp.path('U-DRV'), 'within the limit');
select is(pg_temp.ask('U-ACC', 'U-DRV'), 'rate_limited', 'and over it');

update public.app_settings set value = '60' where key = 'limits.search_per_10min';
delete from private.rate_limit_counters;
update public.trips set status = 'cancelled', cancelled_at = now() where id = :t1;
select is(pg_temp.ask('U-UNR', 'U-DRV', :t1), 'not_found', 'a cancelled trip is not in search');

select * from finish();
rollback;
