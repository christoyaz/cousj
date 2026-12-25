-- B37 part 8d-2 (design 03 §4.5 step 5, 02 §6.4.4): asking for a weekly seat. create_ride_request takes scope weekly on an
-- occurrence of an active series only (not detached, on a day the series runs), stores the weekday, refuses a day the caller
-- already holds a standing seat on, and the export names the weekday. The accept is part 8d-1 (84-weekly-accept).
-- Who may call the RPCs is the generated matrix; this file proves the rules.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(22);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs accept_ride_request as a persona, then (as the owner) the probe query, whose single jsonb value is returned
-- with the result: {"ok": result, "probe": …} or {state, message, detail}. Always rolled back unless p_keep.
create function pg_temp.accept(p_code text, p_request uuid, p_quote uuid, p_ack boolean default false,
  p_key uuid default null, p_probe text default 'select null::jsonb', p_keep boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_probe jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    v := public.accept_ride_request(p_request, p_quote, p_ack, p_key);
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    execute p_probe into v_probe;
    v := jsonb_build_object('ok', v, 'probe', v_probe);
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
    end if;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;


create function pg_temp.state_of(p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
begin
  begin
    execute p_sql;
    raise exception using errcode = 'P0099', message = 'rollback';
  exception
    when sqlstate 'P0099' then return 'ok';
    when others then get stacked diagnostics v_state = returned_sqlstate; return v_state;
  end;
end;
$$;

-- Runs a statement as a persona: {"ok": result} or {state, message, detail}; rolled back.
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
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.callk(p_code text, p_sql text) returns void
language plpgsql as $$
begin
  perform tests.authenticate_as(p_code);
  execute p_sql;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
end;
$$;
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then coalesce(p #>> '{ok,outcome}', 'ok') else concat_ws(' ', p ->> 'message', p #>> '{detail,rule}') end
$$;

-- T1 (U-DRV to CST, tomorrow 07:30) becomes an occurrence of S1, which runs every day so that any weekday fits.
update public.trip_series set weekdays = '{1,2,3,4,5,6,7}' where id = 'a2900000-0000-4000-8000-000000000001';
update public.trips set series_id = 'a2900000-0000-4000-8000-000000000001' where id = 'a2800000-0000-4000-8000-000000000001';

create function pg_temp.weekly(p_code text, p_scope text default 'weekly') returns jsonb
language sql as $$
  select pg_temp.call(p_code, format($f$select public.create_ride_request(p_trip_id => 'a2800000-0000-4000-8000-000000000001',
    p_pickup_lat => 33.9708, p_pickup_lng => 35.6176, p_pickup_label => 'Jounieh highway exit', p_scope => %L)$f$, p_scope))
$$;

-- 1. create_ride_request, weekly (03 §4.5 step 5).
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'ok', 'weekly on an occurrence of an active series is taken');
select is(pg_temp.out(pg_temp.weekly('U-PIN', 'occurrence')), 'ok', 'occurrence on a series occurrence is as before');
select is(pg_temp.out(pg_temp.call('U-PIN', $$select public.create_ride_request(p_trip_id => 'a2800000-0000-4000-8000-000000000002',
    p_pickup_lat => 33.9708, p_pickup_lng => 35.6176, p_pickup_label => 'Jounieh highway exit', p_scope => 'weekly')$$)),
  'invalid_input not_available', 'weekly on a trip that is no series occurrence is refused');
savepoint detached;
update public.trips set detached = true where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'invalid_input not_available', 'weekly on a detached occurrence is refused');
rollback to savepoint detached;
savepoint ended_series;
update public.trip_series set status = 'ended', ended_at = now() where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'invalid_input not_available', 'weekly on an ended series is refused');
rollback to savepoint ended_series;
savepoint paused_series;
update public.trip_series set status = 'paused' where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'invalid_input not_available', 'and on a paused one');
rollback to savepoint paused_series;
savepoint moved_day_create;
-- A driver moved this occurrence to a day the series does not run (it stays undetached): a weekly ask for it is refused.
update public.trip_series set weekdays = array[(extract(isodow from (select departure_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001')
  at time zone 'Asia/Beirut')::int % 7 + 1)::smallint] where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'invalid_input not_available', 'weekly on an occurrence on a day the series does not run is refused');
select is(pg_temp.out(pg_temp.weekly('U-PIN', 'occurrence')), 'ok', 'while a one-day request for it is still taken');
rollback to savepoint moved_day_create;
savepoint has_seat;
insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
select 'a2900000-0000-4000-8000-000000000001', pg_temp.uid('U-PIN'), pg_temp.uid('U-DRV'),
  extract(isodow from t.departure_at at time zone 'Asia/Beirut')::smallint, 'Elsewhere', 60
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'booking_conflict', 'a live standing seat on that weekday refuses a second weekly request');
select is(pg_temp.out(pg_temp.weekly('U-PIN', 'occurrence')), 'ok', 'an occurrence request is not stopped by it');
update public.series_bookings set status = 'paused' where passenger_id = pg_temp.uid('U-PIN');
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'booking_conflict', 'a paused standing seat holds the weekday too');
select private.end_standing_seat(sb.id, 'ended_by_passenger', now(), false) from public.series_bookings as sb where sb.passenger_id = pg_temp.uid('U-PIN');
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'ok', 'a seat that has ended no longer holds the weekday: the member may ask again');
rollback to savepoint has_seat;
savepoint others_seat;
insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
select 'a2900000-0000-4000-8000-000000000001', pg_temp.uid('U-CXL'), pg_temp.uid('U-DRV'),
  extract(isodow from t.departure_at at time zone 'Asia/Beirut')::smallint, 'Elsewhere', 60
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'ok', 'another member''s standing seat on the weekday does not stop this request');
rollback to savepoint others_seat;
savepoint other_day_seat;
insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
select 'a2900000-0000-4000-8000-000000000001', pg_temp.uid('U-PIN'), pg_temp.uid('U-DRV'),
  (extract(isodow from t.departure_at at time zone 'Asia/Beirut')::int % 7 + 1)::smallint, 'Elsewhere', 60
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'ok', 'a standing seat of the caller on another weekday does not stop this request');
rollback to savepoint other_day_seat;
savepoint other_series_seat;
insert into public.trip_series select (jsonb_populate_record(null::public.trip_series,
  to_jsonb(s) || '{"id": "a2900000-0000-4000-8000-0000000000f1"}'::jsonb)).* from public.trip_series as s
  where s.id = 'a2900000-0000-4000-8000-000000000001';
insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
select 'a2900000-0000-4000-8000-0000000000f1', pg_temp.uid('U-PIN'), pg_temp.uid('U-DRV'),
  extract(isodow from t.departure_at at time zone 'Asia/Beirut')::smallint, 'Elsewhere', 60
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'ok', 'a standing seat of the caller on another series does not stop this request');
rollback to savepoint other_series_seat;

-- The weekly request's own row keeps its scope (the call is kept in a savepoint, then rolled back).
savepoint keep_weekly;
select pg_temp.callk('U-PIN', $$select public.create_ride_request(p_trip_id => 'a2800000-0000-4000-8000-000000000001',
    p_pickup_lat => 33.9708, p_pickup_lng => 35.6176, p_pickup_label => 'Jounieh highway exit', p_scope => 'weekly')$$);
select is((select r.scope::text || ' ' || r.status::text from public.ride_requests as r
  where r.passenger_id = pg_temp.uid('U-PIN') and r.trip_id = 'a2800000-0000-4000-8000-000000000001'), 'weekly pending',
  'the request row keeps scope weekly');
select is((select private.export_data(pg_temp.uid('U-PIN')) -> 'requests' -> 0 -> 'weekly_weekday')::int,
  extract(isodow from (select t.departure_at at time zone 'Asia/Beirut' from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'))::int,
  'the member''s export names the weekday a weekly request asked for');
rollback to savepoint keep_weekly;

-- The weekday is the Beirut date's, not UTC's: a departure at 00:30 Beirut is still the evening before in UTC.
savepoint after_midnight;
do $m$
declare d interval;
begin
  select ((date_trunc('day', departure_at at time zone 'Asia/Beirut') + interval '30 minutes') at time zone 'Asia/Beirut') - departure_at into d
  from public.trips where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set departure_at = departure_at + d, latest_arrival_at = latest_arrival_at + d,
    planned_arrival_at = planned_arrival_at + d, window_end_at = window_end_at + d where id = 'a2800000-0000-4000-8000-000000000001';
end;
$m$;
select pg_temp.callk('U-PIN', $$select public.create_ride_request(p_trip_id => 'a2800000-0000-4000-8000-000000000001',
    p_pickup_lat => 33.9708, p_pickup_lng => 35.6176, p_pickup_label => 'Jounieh highway exit', p_scope => 'weekly')$$);
select is((select r.weekly_weekday::int from public.ride_requests as r
    where r.passenger_id = pg_temp.uid('U-PIN') and r.trip_id = 'a2800000-0000-4000-8000-000000000001' and r.status = 'pending'),
  extract(isodow from (select t.departure_at at time zone 'Asia/Beirut' from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'))::int,
  'it keeps the Beirut weekday, not the UTC one');
rollback to savepoint after_midnight;

-- The two guards read the Beirut weekday too: at 00:30 Beirut a series that runs only on that Beirut weekday is asked for
-- fine, and a standing seat on that weekday refuses the request (a UTC weekday would be the evening before in both).
savepoint after_midnight_guards;
do $m$
declare d interval;
begin
  select ((date_trunc('day', departure_at at time zone 'Asia/Beirut') + interval '30 minutes') at time zone 'Asia/Beirut') - departure_at into d
  from public.trips where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set departure_at = departure_at + d, latest_arrival_at = latest_arrival_at + d,
    planned_arrival_at = planned_arrival_at + d, window_end_at = window_end_at + d where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trip_series set weekdays = array[(select extract(isodow from t.departure_at at time zone 'Asia/Beirut')::smallint
    from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001')]
  where id = 'a2900000-0000-4000-8000-000000000001';
end;
$m$;
savepoint after_midnight_seat;
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'ok', 'a series that runs only on the Beirut weekday is asked for at 00:30 Beirut');
rollback to savepoint after_midnight_seat;
insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
select 'a2900000-0000-4000-8000-000000000001', pg_temp.uid('U-PIN'), pg_temp.uid('U-DRV'),
  extract(isodow from t.departure_at at time zone 'Asia/Beirut')::smallint, 'Elsewhere', 60
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'booking_conflict', 'a seat on the Beirut weekday refuses the request at 00:30 Beirut');
rollback to savepoint after_midnight_guards;


-- 5. The two parts together: the request the RPC wrote is the request the accept turns into a standing seat (the weekday the RPC
-- stored is the seat's weekday). U-PIN asks weekly through the RPC (kept), the fixture's quote is copied for that request.
create function pg_temp.ask_keep(p_code text) returns uuid
language plpgsql as $$
declare v uuid;
begin
  perform tests.authenticate_as(p_code);
  v := (public.create_ride_request(p_trip_id => 'a2800000-0000-4000-8000-000000000001',
    p_pickup_lat => 33.9708, p_pickup_lng => 35.6176, p_pickup_label => 'Jounieh highway exit', p_scope => 'weekly') ->> 'request_id')::uuid;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
savepoint end_to_end;
create temp table e2e as select pg_temp.ask_keep('U-PIN') as req;
insert into private.route_quotes select (jsonb_populate_record(null::private.route_quotes, to_jsonb(q) || jsonb_build_object(
  'id', 'a1500000-0000-4000-8000-0000000000e1', 'subject_request_id', (select e.req from e2e as e), 'inputs_hash', repeat('2', 64)))).*
from private.route_quotes as q where q.id = 'a1500000-0000-4000-8000-000000000002';
create temp table e2e_acc as select pg_temp.accept('U-DRV', (select e.req from e2e as e), 'a1500000-0000-4000-8000-0000000000e1', false, null,
  $p$select jsonb_build_object('seat', (select jsonb_build_object('n', count(*), 'status', min(sb.status::text),
      'weekday_matches', bool_and(sb.weekday = r.weekly_weekday), 'from_request', bool_and(sb.created_from_request_id = r.id))
    from public.series_bookings as sb join public.ride_requests as r on r.id = sb.created_from_request_id
    where sb.passenger_id = pg_temp.uid('U-PIN')))$p$) as v;
select is((select v #>> '{ok,outcome}' from e2e_acc), 'accepted', 'the driver accepts the request the RPC wrote');
select is((select v #> '{probe,seat}' from e2e_acc), jsonb_build_object('n', 1, 'status', 'active', 'weekday_matches', true, 'from_request', true),
  'and the standing seat is on the weekday the RPC stored, made from that request');
rollback to savepoint end_to_end;

select * from finish();
rollback;
