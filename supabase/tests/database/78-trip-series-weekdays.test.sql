-- B29/B33 follow-up (design 02 §7.1, 05 M35, demo script DS-03): the person card says "Drives this trip every Monday",
-- so a trip page and a search row carry `series_weekdays`: the weekdays (ISO, 1 = Monday) of the trip's OWN series, and
-- only while that series is active and the trip is not detached from it. Null for a one-off trip, a detached one and a
-- series that is paused or ended. It is the only series fact sent: no series id, no other trip of the driver, no time,
-- no pin. get_trip gives it to the booked passenger and the pending requester; the driver's own page is unchanged;
-- search_trips gives it on each row. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(31);
set local search_path = "$user", public, extensions;
set local session_replication_role = replica;

-- B33's fixtures give T1 U-ACC's seat with a pickup stop at route version 2, which the search skips; as 21's
-- test does, the pickup and the version go back to B30's two-end line. The seat itself stays (U-ACC is booked).
update public.bookings set pickup_stop_id = null where trip_id = 'a2800000-0000-4000-8000-000000000001';
delete from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001' and booking_id is not null;
update public.trip_stops set seq = 1 where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'destination';
update public.trips set route_version = 1 where id = 'a2800000-0000-4000-8000-000000000001';

create function pg_temp.call(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    raise exception using errcode = 'P0099', message = 'rollback', detail = jsonb_build_object('ok', v)::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
      v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create function pg_temp.trip(p_code text) returns jsonb
language sql as $$
  select pg_temp.call(p_code, 'select public.get_trip(''a2800000-0000-4000-8000-000000000001'')') -> 'ok'
$$;

-- U-UNR's search to CST tomorrow by 08:00 from the Kaslik corner: T1's row, or null.
create function pg_temp.row() returns jsonb
language sql as $$
  select r.x
  from jsonb_array_elements(coalesce(pg_temp.call('U-UNR', format(
    'select public.search_trips(''to_campus'', %L::uuid, 33.92353, 35.59512, %L::date, time ''08:00'')',
    (select c.id from public.campuses as c where c.code = 'CST'),
    (now() at time zone 'Asia/Beirut')::date + 1)) -> 'ok', '[]')) as r (x)
  where r.x ->> 'trip_id' = 'a2800000-0000-4000-8000-000000000001'
$$;

select isnt(pg_temp.row(), null::jsonb, 'T1 is in U-UNR''s search, so the row checks below mean something');

-- 1. A one-off trip (T1 has no series in the fixtures): the key is there and null, on all three reads.
select is(pg_temp.trip('U-ACC') -> 'series_weekdays', 'null'::jsonb, 'booked passenger, one-off trip: null');
select is(pg_temp.trip('U-REQ') -> 'series_weekdays', 'null'::jsonb, 'requester, one-off trip: null');
select ok(pg_temp.row() ? 'series_weekdays' and pg_temp.row() -> 'series_weekdays' = 'null'::jsonb,
  'search row, one-off trip: the key is there and null');

-- 2. T1 as an occurrence of S1 (active, Monday to Friday): the weekdays show, in order, to all three.
update public.trips set series_id = 'a2900000-0000-4000-8000-000000000001', detached = false
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip('U-ACC') -> 'series_weekdays', '[1,2,3,4,5]'::jsonb, 'booked passenger: the weekdays of the series');
select is(pg_temp.trip('U-REQ') -> 'series_weekdays', '[1,2,3,4,5]'::jsonb, 'requester: the weekdays of the series');
select is(pg_temp.row() -> 'series_weekdays', '[1,2,3,4,5]'::jsonb, 'search row: the weekdays of the series');

-- 3. Only that fact leaves: no series id, time, pin or status anywhere on the three answers.
select ok((select bool_and(v !~* '(series_id|a2900000|local_departure|home_pin|paused|starts_on)')
  from (select pg_temp.trip('U-ACC')::text as v union all select pg_temp.trip('U-REQ')::text
        union all select pg_temp.row()::text) as q),
  'no series id, time, pin or status on the passenger page, the requester page or the search row');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.trip('U-REQ')) as k where k like 'series%'),
  array['series_weekdays'], 'the requester page has exactly one series key');

-- 4. The weekdays are the series' own and follow it: another set shows as it is, in ascending order.
update public.trip_series set weekdays = '{7,1}' where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.trip('U-ACC') -> 'series_weekdays', '[1,7]'::jsonb, 'Monday and Sunday, sorted');
update public.trip_series set weekdays = '{1}' where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.row() -> 'series_weekdays', '[1]'::jsonb, 'a single weekday');

-- 5. Detached from the series (edited on its own): no weekly line.
update public.trips set detached = true where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip('U-ACC') -> 'series_weekdays', 'null'::jsonb, 'detached: null for the passenger');
select is(pg_temp.trip('U-REQ') -> 'series_weekdays', 'null'::jsonb, 'detached: null for the requester');
select is(pg_temp.row() -> 'series_weekdays', 'null'::jsonb, 'detached: null on the search row');
update public.trips set detached = false where id = 'a2800000-0000-4000-8000-000000000001';

-- 6. A series that is not active says nothing: paused, then ended.
update public.trip_series set status = 'paused' where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.trip('U-ACC') -> 'series_weekdays', 'null'::jsonb, 'paused series: null');
select is(pg_temp.row() -> 'series_weekdays', 'null'::jsonb, 'paused series: null on the search row');
update public.trip_series set status = 'ended', ended_at = now() where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.trip('U-REQ') -> 'series_weekdays', 'null'::jsonb, 'ended series: null');
update public.trip_series set status = 'active', ended_at = null where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.trip('U-ACC') -> 'series_weekdays', '[1]'::jsonb, 'active again: shown again');

-- 6b. Only the trip's own series: a second active series of the same driver, other weekdays, never shows.
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
  local_departure_time, local_latest_arrival_time, seats_total, starts_on, route_line, route_distance_m, route_duration_s)
select 'a2900000-0000-4000-8000-000000000000', s.driver_id, s.campus_id, 'to_campus', s.home_pin, s.home_label,
  '{6,7}', '07:30', '07:55', 3, '2026-11-30', s.route_line, s.route_distance_m, s.route_duration_s
from public.trip_series as s where s.id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.trip('U-ACC') -> 'series_weekdays', '[1]'::jsonb, 'the driver''s other active series does not mix in: passenger');
select is(pg_temp.trip('U-REQ') -> 'series_weekdays', '[1]'::jsonb, 'the driver''s other active series does not mix in: requester');
select is(pg_temp.row() -> 'series_weekdays', '[1]'::jsonb, 'the driver''s other active series does not mix in: search row');
select ok((select bool_and(v !~ '(6|7)') from (select (pg_temp.trip('U-ACC') -> 'series_weekdays')::text as v) as q),
  'neither 6 nor 7 appears');

-- 6c. A trip that is over says nothing (completed and lapsed alike; cancelled needs its own columns and is the same condition).
update public.trips set status = 'completed' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip('U-ACC') -> 'series_weekdays', 'null'::jsonb, 'a completed trip: null, so a past rider keeps no live view');
update public.trips set status = 'lapsed' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip('U-REQ') -> 'series_weekdays', 'null'::jsonb, 'a lapsed trip: null for the requester');
update public.trips set status = 'scheduled' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip('U-ACC') -> 'series_weekdays', '[1]'::jsonb, 'scheduled again: shown');

-- 7. Who can see it is who could already read the page or the row: a stranger has no page, a blocked member no row.
select is(pg_temp.call('U-UNR', 'select public.get_trip(''a2800000-0000-4000-8000-000000000001'')') ->> 'message',
  'not_found', 'a member with no link to the trip still gets not_found, whatever the series');
insert into public.blocks (blocker_id, blocked_id)
select u.user_id, d.user_id from tests.personas as u, tests.personas as d where u.code = 'U-UNR' and d.code = 'U-DRV';
select is(pg_temp.row(), null::jsonb, 'a member who blocked the driver gets no row, so no weekdays');
delete from public.blocks;

-- 8. The driver's own page is unchanged: no series key.
select ok(not (pg_temp.trip('U-DRV') ? 'series_weekdays'), 'the driver''s page has no series key');

-- 9. The helper is not callable by clients, and the reads keep their grants.
select is((select has_function_privilege('authenticated', 'private.series_weekdays(uuid)', 'execute')), false,
  'authenticated cannot call the private helper');
select is((select has_function_privilege('anon', 'public.get_trip(uuid)', 'execute')), false, 'anon still cannot call get_trip');
select is((select has_function_privilege('anon', 'public.search_trips(text, uuid, double precision, double precision, date, time, integer)', 'execute')),
  false, 'anon still cannot call search_trips');
select * from finish();
rollback;
