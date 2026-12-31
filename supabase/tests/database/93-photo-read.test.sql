-- B58, review-log X1-9 (08 §6.4, §6.9, AZ-12): who gets a member's photo name from get_photo_path, which the Edge
-- Function get-media-url turns into a 10-minute link. Self, a ride context, or a trip of the member's the caller
-- could find in search; everyone else gets not_found. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(30);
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
    v := coalesce(public.get_photo_path(v_member, p_trip), 'not_found');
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
where p.id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'), pg_temp.uid('U-CXL'));

select is(pg_temp.ask('U-DRV', 'U-DRV'), 'invalid_input', 'off: no photo is read');
update public.app_settings set value = 'true' where key = 'features.vehicles';
select is(pg_temp.ask('U-DRV', 'U-DRV'), 'invalid_input', 'cars on does not open photo links');
update public.app_settings set value = 'true' where key = 'features.photos';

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

-- What search never returns, the trip branch never opens (review, 24 Dec).
insert into public.ride_requests
select (jsonb_populate_record(r, jsonb_build_object('id', gen_random_uuid(), 'passenger_id', pg_temp.uid('U-UNR'),
  'status', 'pending', 'expires_at', now() + interval '1 hour'))).*
from public.ride_requests as r where r.trip_id = :t1 and r.passenger_id = pg_temp.uid('U-REQ');
select is(private.trip_open_to(:t1, pg_temp.uid('U-UNR')), false, 'a trip the caller has already asked for');
delete from public.ride_requests where passenger_id = pg_temp.uid('U-UNR');
-- A line wholly inside a stop's circle is cut to nothing, so search leaves the trip out.
select is(private.trip_open_to(:t1, pg_temp.uid('U-UNR')), true, 'open again');
update public.trips as t set route_line = (
  select extensions.st_makeline(s.point::extensions.geometry,
    extensions.st_project(s.point, 20, 0)::extensions.geometry)::extensions.geography
  from public.trip_stops as s
  where s.trip_id = t.id and s.kind in ('pickup', 'dropoff') and s.status <> 'removed' limit 1)
where t.id = :t1;
select is(private.trip_open_to(:t1, pg_temp.uid('U-UNR')), false, 'its whole line is inside the circles');

-- Each of search's other conditions closes the trip branch on its own.
create function pg_temp.shut(p_change text) returns boolean
language plpgsql as $$
declare
  v boolean;
begin
  begin
    execute p_change;
    v := not private.trip_open_to('a2800000-0000-4000-8000-000000000001', pg_temp.uid('U-UNR'));
    raise exception 'undo';
  exception when others then
    if sqlerrm <> 'undo' then raise; end if;
  end;
  return v;
end;
$$;
update public.trips as t set route_line = (
  select extensions.st_makeline(t.home_pin::extensions.geometry, c.location::extensions.geometry)::extensions.geography
  from public.campuses as c where c.id = t.campus_id)
where t.id = :t1;
select is(private.trip_open_to(:t1, pg_temp.uid('U-UNR')), true, 'open with a long line');
select ok(pg_temp.shut($q$update public.campuses set active = false
  where id = (select campus_id from public.trips where id = 'a2800000-0000-4000-8000-000000000001')$q$),
  'a closed campus');
select ok(pg_temp.shut($q$update public.app_settings set value = '100000'
  where key = 'request.expiry_before_departure'$q$), 'too close to departure');
select ok(pg_temp.shut($q$update public.trips set departure_at = departure_at + interval '364 days',
  latest_arrival_at = latest_arrival_at + interval '364 days', window_end_at = window_end_at + interval '364 days'
  where id = 'a2800000-0000-4000-8000-000000000001'$q$), 'past the publish horizon');
select ok(pg_temp.shut($q$update public.trip_stops set point = null
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind in ('pickup', 'dropoff')$q$),
  'a stop without a point');
-- A stale route is read as the straight line between the two ends, whatever the stored line says.
update public.trips as t set route_status = 'stale', route_line = (
  select extensions.st_makeline(s.point::extensions.geometry,
    extensions.st_project(s.point, 20, 0)::extensions.geometry)::extensions.geography
  from public.trip_stops as s
  where s.trip_id = t.id and s.kind in ('pickup', 'dropoff') and s.status <> 'removed' limit 1)
where t.id = :t1;
select is(private.trip_open_to(:t1, pg_temp.uid('U-UNR')), true, 'a stale route is not judged by its old line');

-- AZ-12: the search limits, on their own counter.
update public.app_settings set value = '1' where key = 'limits.search_per_10min';
delete from private.rate_limit_counters;
select is(pg_temp.ask('U-ACC', 'U-DRV'), pg_temp.path('U-DRV'), 'within the limit');
select is(pg_temp.ask('U-ACC', 'U-DRV'), 'rate_limited', 'and over it');
delete from private.rate_limit_counters;
select is(pg_temp.ask('U-UNR', 'U-DRV'), 'not_found', 'a refused look-up');
select is(pg_temp.ask('U-UNR', 'U-DRV'), 'rate_limited', 'counts too');

update public.app_settings set value = '60' where key = 'limits.search_per_10min';
update public.app_settings set value = '1' where key = 'limits.search_per_day';
delete from private.rate_limit_counters;
select pg_temp.ask('U-ACC', 'U-DRV');
select is(pg_temp.ask('U-ACC', 'U-DRV'), 'rate_limited', 'the daily limit too');
update public.app_settings set value = '200' where key = 'limits.search_per_day';
delete from private.rate_limit_counters;
update public.trips set status = 'cancelled', cancelled_at = now() where id = :t1;
select is(pg_temp.ask('U-UNR', 'U-DRV', :t1), 'not_found', 'a cancelled trip is not in search');

select * from finish();
rollback;
