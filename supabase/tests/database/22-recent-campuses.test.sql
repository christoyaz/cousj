-- B30 part 1a, get_my_recent_campuses (design 02 §7.1, §12.1; 05 M22, `['recentCampuses']`): up to 3 active
-- campuses the caller chose, newest first, derived from the caller's own rows, no stored list. B30's branch
-- reads the caller's trips as driver, in any status, and B31 part 1c its requests; B29 (series), B32 (pins) and
-- B37 (series bookings) re-create it with theirs (BUILD-STEPS §0). Who may call it is the generated matrix
-- (supabase/tests/rpc/get_my_recent_campuses.test.sql); this file proves the rules. Fictitious people only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(19);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- What a persona's get_my_recent_campuses returns (the call rolled back), or the error's code.
create function pg_temp.recent(p_code text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    v := public.get_my_recent_campuses();
    raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_message = pg_exception_detail;
      v := v_message::jsonb;
    when others then
      get stacked diagnostics v_message = message_text;
      v := to_jsonb(v_message);
  end;
  return v;
end;
$$;

-- The campus codes of a result, in order.
create function pg_temp.codes(p_code text) returns text
language sql as $$
  select coalesce(string_agg(c.code, ',' order by r.ord), '')
  from jsonb_array_elements(pg_temp.recent(p_code)) with ordinality as r (x, ord)
  join public.campuses as c on c.id = (r.x ->> 'campus_id')::uuid
$$;

-- A trip of a driver to a campus, created p_after seconds after the fixtures' trips; day p_day from today.
create function pg_temp.mk(p_driver text, p_campus text, p_day int, p_after int, p_status text default 'scheduled')
returns void
language sql as $$
  insert into public.trips (occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
    latest_arrival_at, window_end_at, seats_total, status, created_at, cancelled_at)
  select (now() at time zone 'Asia/Beirut')::date + p_day, pg_temp.uid(p_driver), c.id, 'to_campus',
    'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', now() + make_interval(days => p_day),
    now() + make_interval(days => p_day, mins => 30), now() + make_interval(days => p_day, mins => 60), 3,
    p_status::public.trip_status, now() + make_interval(secs => p_after),
    case when p_status = 'cancelled' then now() end
  from public.campuses as c where c.code = p_campus
$$;

-- 1. The function (03 §1.1).
select function_returns('public', 'get_my_recent_campuses', array[]::text[], 'jsonb', 'get_my_recent_campuses() returns jsonb');
select is((select p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""'] from pg_catalog.pg_proc as p
    where p.oid = 'public.get_my_recent_campuses'::regproc), true, 'SECURITY DEFINER, STABLE, with an empty search_path');

-- 2. The fixtures (02 §12.1): U-DRV drove T1 (CST) and T2 (CSM), created in one statement, so the tie falls to
-- campuses.sort (CSM 1, CST 3). U-UNR has chosen nothing; U-ACC's CST comes with its booking (B33).
select is(pg_temp.codes('U-DRV'), 'CSM,CST', 'U-DRV: CSM and CST, the tie broken by the campus order');
select is((select array_agg(k order by k) from jsonb_array_elements(pg_temp.recent('U-DRV')) as r (x), jsonb_object_keys(r.x) as k
    where r.x ->> 'campus_id' = (select c.id::text from public.campuses as c where c.code = 'CST')),
  array['campus_id', 'last_chosen_at'], 'each row is the campus id and the date it was last chosen, nothing else');
select is((select (r.x ->> 'last_chosen_at')::timestamptz from jsonb_array_elements(pg_temp.recent('U-DRV')) as r (x)
    where r.x ->> 'campus_id' = (select c.id::text from public.campuses as c where c.code = 'CST')),
  (select t.created_at from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
  'the date last chosen is the trip''s creation');
select is(pg_temp.recent('U-UNR'), '[]'::jsonb, 'U-UNR has chosen no campus: an empty list');
select is(pg_temp.recent('U-ACC'), '[]'::jsonb, 'U-ACC neither, until its booking comes with B33');

-- 2b. B31 part 1c (02 §7.1; BUILD-STEPS §0): the caller's own requests count, a request's campus being its trip's,
-- in any status; an invite is the driver's choice, not the invitee's (B31 1a review round 2: no part had the
-- branch).
select is(pg_temp.codes('U-REQ'), 'CST', 'U-REQ: CST, the trip of its pending request RQ1');
select is((select (r.x ->> 'last_chosen_at')::timestamptz from jsonb_array_elements(pg_temp.recent('U-REQ')) as r (x)),
  (select rr.created_at from public.ride_requests as rr where rr.id = 'a3100000-0000-4000-8000-000000000001'),
  'the date last chosen is the request''s creation');
insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, passenger_request_id, pickup_label, expires_at,
  created_at)
select 'invite', t.id, pg_temp.uid('U-UNR'), t.driver_id, 'a3200000-0000-4000-8000-000000000001', 'Jounieh highway exit',
  now() + interval '1 hour', now() + interval '5 seconds'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
select is(pg_temp.codes('U-UNR'), '', 'an invite U-UNR received is not a campus it chose');
insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, pickup_label, expires_at, created_at)
select 'request', t.id, pg_temp.uid('U-REQ'), t.driver_id, 'Jounieh highway exit', now() + interval '1 hour',
  now() + interval '6 seconds'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
update public.ride_requests set status = 'withdrawn' where id = 'a3100000-0000-4000-8000-000000000001';
select is(pg_temp.codes('U-REQ'), 'CSM,CST', 'a newer request comes first, and a withdrawn one still counts');
select pg_temp.mk('U-REQ', 'CST', 9, 7);
select is(pg_temp.codes('U-REQ'), 'CST,CSM', 'a campus counts once, at its latest choice, trip or request');

-- 3. Newest first, active campuses only, at most 3 (02 §7.1).
update public.trips set created_at = now() + interval '1 second' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.codes('U-DRV'), 'CST,CSM', 'a newer choice of CST comes first');
select pg_temp.mk('U-DRV', 'FXTC', 10, 2);
select is(pg_temp.codes('U-DRV'), 'CST,CSM', 'a trip to a closed campus (FXTC) is left out');
select pg_temp.mk('U-DRV', 'CSH', 11, 3);
select pg_temp.mk('U-DRV', 'CFDSS', 12, 4);
select is(pg_temp.codes('U-DRV'), 'CFDSS,CSH,CST', 'at most three, the newest');
select pg_temp.mk('U-DRV', 'CLN', 13, 5, 'cancelled');
select is(pg_temp.codes('U-DRV'), 'CLN,CFDSS,CSH', 'a trip in any status counts, a cancelled one too');
select pg_temp.mk('U-DRV', 'CST', 14, 6);
select is(pg_temp.codes('U-DRV'), 'CST,CLN,CFDSS', 'a campus counts once, at its latest choice');
select is(pg_temp.codes('U-UNR'), '', 'another member''s trips are never the caller''s choices');
update public.campuses set active = false where code = 'CST';
select is(pg_temp.codes('U-DRV'), 'CLN,CFDSS,CSH', 'a campus closed since is left out');

select * from finish();
rollback;
