-- B38, get_trip carries the trip-day state (design 02 §7.1; 03 §4.7, DL-1, BK-7, BK-8; 05 M36 Reads and Accept;
-- decisions log, 17 Dec 2026). The driver reads the trip's clock marks and, per seat, its status, pickup stop,
-- at_pickup_at, boarded_at and the instants « I'm here » and « Absent » open; a booked passenger reads the same
-- clock marks and, on their own seat, at_pickup_at, boarded_at and the instant « Driver didn't come » opens;
-- a requester reads none of it. The opening instants follow the settings and the pickup, never a constant of the
-- screen. Another rider's seat or times never reach a passenger. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(24);
set local search_path = "$user", public, extensions;
-- The fixtures are moved by hand below (as the owner), past the transition triggers; the read needs none of them.
set local session_replication_role = replica;

-- Runs get_trip as a persona: {"ok": result} or {state, message}. The call is rolled back.
create function pg_temp.trip(p_code text, p_trip text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute format('select public.get_trip(%s)', p_trip) into v;
    raise exception using errcode = 'P0099', message = 'rollback', detail = jsonb_build_object('ok', v)::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
      v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  return v;
end;
$$;

create function pg_temp.t1(p_code text) returns jsonb
language sql as $$
  select pg_temp.trip(p_code, '''a2800000-0000-4000-8000-000000000001''') -> 'ok'
$$;

-- B1 (U-ACC, confirmed, to campus) is picked up at its stop's promise: T1's departure + 11 min (the fixtures).
create temp table pk as
select s.promised_at as at from public.bookings as b join public.trip_stops as s on s.id = b.pickup_stop_id
where b.id = 'a3300000-0000-4000-8000-000000000001';

-- 1. The driver, before the day starts: no mark on the clock, one seat, its three openings.
create temp table d1 as select pg_temp.t1('U-DRV') as v;
select is((select (v ->> 'boarding_at') is null and (v ->> 'started_at') is null and (v ->> 'arrived_at') is null
    and v ? 'boarding_at' and v ? 'started_at' and v ? 'arrived_at' from d1), true,
  'the driver reads the trip''s three clock marks, null before the day starts');
select is((select jsonb_array_length(v -> 'seats') from d1), 1, 'one seat: B1; U-CXL''s cancelled seat is not listed');
select is((select (v #> '{seats,0}') - 'rider' - 'code_state' from d1),
  (select jsonb_build_object('booking_id', 'a3300000-0000-4000-8000-000000000001'::uuid, 'status', 'confirmed',
    'pickup_seq', 1, 'at_pickup_at', null, 'boarded_at', null,
    'here_opens_at', pk.at - interval '15 minutes', 'absent_opens_at', pk.at + interval '5 minutes') from pk),
  'the seat (its rider is 49-get-trip-seat-riders''s, its code_state 49-get-trip-seat-code-state''s): its status and pickup stop, no tap yet, « I''m here » from the pickup − 15 min, « Absent » from + 5 min (DL-1)');

-- 2. The openings follow the setting (never a constant of the screen).
update public.app_settings set value = '9' where key = 'noshow.absent_after_pickup';
select is((select (pg_temp.t1('U-DRV') #>> '{seats,0,absent_opens_at}')::timestamptz = pk.at + interval '9 minutes' from pk),
  true, 'noshow.absent_after_pickup moves « Absent » (the setting, not 5)');
update public.app_settings set value = '5' where key = 'noshow.absent_after_pickup';

-- 3. The day runs: the trip boards and starts, the seat is signalled and boarded.
update public.trips set status = 'in_progress', boarding_at = now() - interval '20 minutes',
  started_at = now() - interval '5 minutes', arrived_at = now() - interval '1 minute'
where id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set status = 'boarded', at_pickup_at = now() - interval '4 minutes',
  boarded_at = now() - interval '3 minutes'
where id = 'a3300000-0000-4000-8000-000000000001';
create temp table d2 as select pg_temp.t1('U-DRV') as v;
select is((select row(v ->> 'status', (v ->> 'boarding_at')::timestamptz <= now() - interval '19 minutes',
    (v ->> 'started_at')::timestamptz <= now() - interval '4 minutes',
    (v ->> 'arrived_at')::timestamptz <= now())::text from d2), '(in_progress,t,t,t)',
  'the clock marks once set');
select is((select row(v #>> '{seats,0,status}', (v #>> '{seats,0,at_pickup_at}')::timestamptz <= now() - interval '3 minutes',
    (v #>> '{seats,0,boarded_at}')::timestamptz <= now() - interval '2 minutes')::text from d2), '(boarded,t,t)',
  'the seat''s status and its two taps');

-- 4. Every non-cancelled status is listed, in pickup order; a seat whose stop went back has no pickup_seq.
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  edit_seq_seen)
select 'a3300000-0000-4000-8000-0000000000e1', t.id, q.id, t.driver_id, 'no_show', 'Jounieh highway exit',
  t.departure_at, t.window_end_at, t.edit_seq
from public.trips as t cross join (select p.user_id as id from tests.personas as p where p.code = 'U-PIN') as q
where t.id = 'a2800000-0000-4000-8000-000000000001';
select is((select array_agg(s ->> 'status' order by ord) from (select s, ord from jsonb_array_elements(
    pg_temp.t1('U-DRV') -> 'seats') with ordinality as x (s, ord)) as q), array['boarded', 'no_show'],
  'a no_show seat is listed too, after the seat that still has its stop');
select is((pg_temp.t1('U-DRV') #> '{seats,1,pickup_seq}'), 'null'::jsonb, 'a seat with no pickup stop has a null pickup_seq');
select is((select (pg_temp.t1('U-DRV') #>> '{seats,1,here_opens_at}') is not null from pk), true,
  'and still has its openings (the pickup falls back to the departure)');

-- 5. The passenger: the same clock marks, only their own seat and times, « Driver didn't come ».
create temp table p1 as select pg_temp.t1('U-ACC') as v;
select is((select row(v ->> 'relation', v ? 'seats', v ? 'boarding_at', v ? 'started_at', v ? 'arrived_at')::text from p1),
  '(passenger,f,t,t,t)', 'U-ACC reads the three clock marks and has no seats list');
select is((select (v -> 'my_booking') - array['id', 'status', 'pickup_label', 'planned_eta_at', 'promised_at', 'changed']
    from p1) ->> 'driver_report_opens_at', (select to_jsonb(pk.at + interval '15 minutes') #>> '{}' from pk),
  'my_booking: « Driver didn''t come » opens at the pickup + 15 min (BK-8)');
select is((select row(v #>> '{my_booking,status}', (v #>> '{my_booking,at_pickup_at}') is not null,
    (v #>> '{my_booking,boarded_at}') is not null)::text from p1), '(boarded,t,t)',
  'my_booking: its status and its own two taps');
update public.app_settings set value = '20' where key = 'noshow.driver_report_after_pickup';
select is((select (pg_temp.t1('U-ACC') #>> '{my_booking,driver_report_opens_at}')::timestamptz = pk.at + interval '20 minutes'
  from pk), true, 'noshow.driver_report_after_pickup moves it (the setting, not 15)');
update public.app_settings set value = '15' where key = 'noshow.driver_report_after_pickup';

-- 6. Another rider's seat and times never reach a passenger.
update public.bookings set status = 'boarded', at_pickup_at = now() - interval '2 minutes',
  boarded_at = now() - interval '1 minute'
where id = 'a3300000-0000-4000-8000-0000000000e1';
select is((select jsonb_path_query_array(pg_temp.t1('U-ACC'), '$.**.at_pickup_at')), (
    select jsonb_build_array(to_jsonb(b.at_pickup_at)) from public.bookings as b
    where b.id = 'a3300000-0000-4000-8000-000000000001'),
  'U-ACC''s page holds exactly one at_pickup_at: their own; the other rider''s tap is nowhere on it');
select is((select jsonb_path_query_array(pg_temp.t1('U-ACC'), '$.**.boarded_at')), (
    select jsonb_build_array(to_jsonb(b.boarded_at)) from public.bookings as b
    where b.id = 'a3300000-0000-4000-8000-000000000001'),
  'and exactly one boarded_at');
select ok((select not (pg_temp.t1('U-ACC') -> 'co_riders' @? '$[*].at_pickup_at')), 'a co-rider carries the person fields only');

-- 7. A requester reads none of it (a pending request is not a seat).
select ok((select not (pg_temp.t1('U-REQ') ?| array['boarding_at', 'started_at', 'arrived_at', 'seats'])),
  'a requester''s page carries no trip-day state');
select is((pg_temp.t1('U-REQ') ->> 'relation'), 'requester', 'U-REQ is still a requester of T1');

-- 8. Coordinates and the old guards: nothing added, the refusals unchanged.
select ok((select not (pg_temp.t1('U-DRV') #> '{seats,0}' ?| array['point', 'lat', 'lng', 'pickup'])),
  'a seat entry carries no coordinate');
select is((pg_temp.trip('U-ACC', '''a2800000-0000-4000-8000-000000000002''') #>> '{state}'), 'PT404',
  'a trip the caller has no seat on: not_found, as before');
select is((pg_temp.trip('U-CXL', '''a2800000-0000-4000-8000-000000000001''') #>> '{state}'), 'PT404',
  'a cancelled seat: not_found, as before');
select is((pg_temp.trip('U-DRV', '''a2800000-0000-4000-8000-000000000001''') ->> 'state'), null,
  'the driver''s call still succeeds');
select is((select has_function_privilege('anon', 'public.get_trip(uuid)', 'execute')), false, 'anon still cannot call get_trip');
select is((select has_function_privilege('authenticated', 'public.get_trip(uuid)', 'execute')), true,
  'authenticated still can');

select * from finish();
rollback;
