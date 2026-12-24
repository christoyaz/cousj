-- B37 part 2 (design 03 §3.6 SB-1, SB-4, §3.18, §4.5 step 5, §1.8; 02 §6.4.4): a weekly seat request, the standing seat
-- its accept makes, and the deletion that ends standing seats. create_ride_request takes scope weekly on an occurrence of
-- an active series only; accept_ride_request writes the standing booking (weekday, pickup, offset from the quote) and links
-- the seat to it; deletion_effects ends the standing seats of a deleted passenger and of a deleted driver's series. The
-- other occurrences and the renewal are part 3. Who may call the RPCs is the generated matrix; this file proves the rules.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(39);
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
savepoint has_seat;
insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
select 'a2900000-0000-4000-8000-000000000001', pg_temp.uid('U-PIN'), pg_temp.uid('U-DRV'),
  extract(isodow from t.departure_at at time zone 'Asia/Beirut')::smallint, 'Elsewhere', 60
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'booking_conflict', 'a live standing seat on that weekday refuses a second weekly request');
select is(pg_temp.out(pg_temp.weekly('U-PIN', 'occurrence')), 'ok', 'an occurrence request is not stopped by it');
update public.series_bookings set status = 'paused' where passenger_id = pg_temp.uid('U-PIN');
select is(pg_temp.out(pg_temp.weekly('U-PIN')), 'booking_conflict', 'a paused standing seat holds the weekday too');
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

-- 2. accept_ride_request, a weekly request (SB-1): RQ1 (U-REQ on T1) made weekly, accepted with Q1.
update public.ride_requests set scope = 'weekly', weekly_weekday = extract(isodow from (select t.departure_at at time zone 'Asia/Beirut' from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'))::smallint
  where id = 'a3100000-0000-4000-8000-000000000001';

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

-- 2. accept_ride_request, a weekly request (SB-1): RQ1 (U-REQ on T1) made weekly, accepted with Q1.
update public.ride_requests set scope = 'weekly', weekly_weekday = extract(isodow from (select t.departure_at at time zone 'Asia/Beirut' from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'))::smallint
  where id = 'a3100000-0000-4000-8000-000000000001';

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
-- 2. accept_ride_request, a weekly request (SB-1): RQ1 (U-REQ on T1) made weekly, accepted with Q1 by U-DRV.
update public.ride_requests set scope = 'weekly', weekly_weekday = extract(isodow from (select t.departure_at at time zone 'Asia/Beirut' from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'))::smallint
  where id = 'a3100000-0000-4000-8000-000000000001';
create function pg_temp.acc(p_probe text default 'select null::jsonb') returns jsonb
language sql as $$
  select pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-000000000001', 'a1500000-0000-4000-8000-000000000002', false, null, p_probe)
$$;
create temp table acc1 as select pg_temp.acc($p$
  select jsonb_build_object(
    'sb', (select jsonb_build_object('n', count(*), 'status', min(sb.status::text), 'driver', bool_and(sb.driver_id = pg_temp.uid('U-DRV')),
        'series', bool_and(sb.series_id = 'a2900000-0000-4000-8000-000000000001'),
        'weekday', bool_and(sb.weekday = extract(isodow from t.departure_at at time zone 'Asia/Beirut')),
        'label', min(sb.pickup_label), 'offset', min(sb.pickup_offset_s), 'point', bool_and(sb.pickup_point::extensions.geometry operator(extensions.~=) (select r.pickup_point::extensions.geometry from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001')),
        'from_request', bool_and(sb.created_from_request_id = 'a3100000-0000-4000-8000-000000000001'),
        'unfunded', min(sb.consecutive_unfunded))
      from public.series_bookings as sb, public.trips as t
      where sb.passenger_id = pg_temp.uid('U-REQ') and t.id = 'a2800000-0000-4000-8000-000000000001'),
    'linked', (select b.series_booking_id = sb.id from public.bookings as b join public.series_bookings as sb on sb.passenger_id = b.passenger_id
      where b.ride_request_id = 'a3100000-0000-4000-8000-000000000001'),
    'booking_offset', (select b.pickup_offset_s from public.bookings as b where b.ride_request_id = 'a3100000-0000-4000-8000-000000000001'),
    'sb1', (select sb.status::text from public.series_bookings as sb where sb.id = 'a3700000-0000-4000-8000-000000000001'))
$p$) as v;
select is((select v #>> '{ok,outcome}' from acc1), 'accepted', 'U-DRV accepts the weekly request');
select is(((select v #> '{probe,sb}' from acc1) - 'offset'::text), jsonb_build_object('n', 1, 'status', 'active', 'driver', true, 'series', true,
    'weekday', true, 'label', 'Jounieh highway exit', 'point', true, 'from_request', true, 'unfunded', 0),
  'one active standing seat: the series, the weekday of the date, the pickup of the request, made from it');
select is((select v #>> '{probe,sb,offset}' from acc1), (select v #>> '{probe,booking_offset}' from acc1),
  'its pickup offset is the booking''s (from the accepted quote)');
select is((select v #> '{probe,linked}' from acc1), 'true'::jsonb, 'the seat is linked to the standing booking');
select is((select v #>> '{probe,sb1}' from acc1), 'active', 'another passenger''s standing seat is untouched');

-- The set-up differs where the mutant would copy the wrong pin from: the request's pickup is not the trip's home pin.
select isnt((select r.pickup_point::extensions.geometry from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001'),
  (select t.home_pin::extensions.geometry from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
  'set-up: the request''s pickup is not the trip''s home pin');
-- An occurrence request makes none.
update public.ride_requests set scope = 'occurrence', weekly_weekday = null where id = 'a3100000-0000-4000-8000-000000000001';
select is((select pg_temp.acc($p$select jsonb_build_object('n', (select count(*) from public.series_bookings where passenger_id = pg_temp.uid('U-REQ')),
  'linked', (select b.series_booking_id from public.bookings as b where b.ride_request_id = 'a3100000-0000-4000-8000-000000000001'))$p$) #> '{probe}'),
  '{"n": 0, "linked": null}'::jsonb, 'an occurrence request makes no standing seat and links none');
update public.ride_requests set scope = 'weekly', weekly_weekday = extract(isodow from (select t.departure_at at time zone 'Asia/Beirut' from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'))::smallint
  where id = 'a3100000-0000-4000-8000-000000000001';

-- A standing seat of the passenger on that weekday already: refused as a conflict, nothing written.
savepoint twice;
insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
select 'a2900000-0000-4000-8000-000000000001', pg_temp.uid('U-REQ'), pg_temp.uid('U-DRV'),
  extract(isodow from t.departure_at at time zone 'Asia/Beirut')::smallint, 'Elsewhere', 60
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is((select pg_temp.acc() ->> 'message'), 'booking_conflict', 'a second standing seat on the weekday is a conflict');
rollback to savepoint twice;
-- The series ended or the trip left it since the request: refused, never an occurrence-only seat.
savepoint series_gone;
update public.trip_series set status = 'ended', ended_at = now() where id = 'a2900000-0000-4000-8000-000000000001';
select is((select pg_temp.acc() ->> 'message'), 'invalid_state', 'a weekly request on an ended series cannot be accepted');
rollback to savepoint series_gone;
savepoint paused_at_accept;
update public.trip_series set status = 'paused' where id = 'a2900000-0000-4000-8000-000000000001';
select is((select pg_temp.acc() ->> 'message'), 'invalid_state', 'nor on a paused series');
rollback to savepoint paused_at_accept;
savepoint other_weekday;
update public.trip_series set weekdays = array[(extract(isodow from (select departure_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001')
  at time zone 'Asia/Beirut')::int % 7 + 1)::smallint] where id = 'a2900000-0000-4000-8000-000000000001';
select is((select pg_temp.acc() ->> 'message'), 'invalid_state', 'nor when the series does not run on that weekday');
rollback to savepoint other_weekday;
savepoint trip_detached;
update public.trips set detached = true where id = 'a2800000-0000-4000-8000-000000000001';
select is((select pg_temp.acc() ->> 'message'), 'invalid_state', 'nor on a trip detached since');
rollback to savepoint trip_detached;

-- The occurrence moved to another day since the request: refused, never a seat on a day nobody asked for (round 2).
savepoint moved_day;
update public.ride_requests set weekly_weekday = (weekly_weekday % 7 + 1)::smallint where id = 'a3100000-0000-4000-8000-000000000001';
select is((select pg_temp.acc() ->> 'message'), 'invalid_state', 'a weekly request whose occurrence is on another day than asked cannot be accepted');
rollback to savepoint moved_day;
select is((select r.weekly_weekday from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001')::int,
  extract(isodow from (select t.departure_at at time zone 'Asia/Beirut' from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'))::int,
  'the request keeps the weekday it asked for');
-- The accept holds the series row FOR NO KEY UPDATE (not FOR UPDATE) when the standing seat is written (03 §1.8).
savepoint lock_mode;
create extension pgrowlocks with schema extensions;
-- A copy of the series that this transaction has never updated, so that only the accept can have locked its row.
insert into public.trip_series select (jsonb_populate_record(null::public.trip_series,
  to_jsonb(s) || '{"id": "a2900000-0000-4000-8000-0000000000f2"}'::jsonb)).* from public.trip_series as s
  where s.id = 'a2900000-0000-4000-8000-000000000001';
update public.trips set series_id = 'a2900000-0000-4000-8000-0000000000f2' where id = 'a2800000-0000-4000-8000-000000000001';
create temp table sb_lock_modes (modes text[]);
grant all on sb_lock_modes to public;
create function pg_temp.log_sb_lock() returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  insert into pg_temp.sb_lock_modes
  select l.modes from extensions.pgrowlocks('public.trip_series') as l
    join public.trip_series as s on s.ctid = l.locked_row where s.id = 'a2900000-0000-4000-8000-0000000000f2';
  return new;
end;
$f$;
create trigger log_sb_lock before insert on public.series_bookings for each row execute function pg_temp.log_sb_lock();
select pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-000000000001', 'a1500000-0000-4000-8000-000000000002', false, null, 'select null::jsonb', true);
select ok((select modes @> array['For No Key Update'] and not modes && array['For Update'] from sb_lock_modes limit 1),
  'the accept holds the series row FOR NO KEY UPDATE, not FOR UPDATE, when it writes the standing seat');
rollback to savepoint lock_mode;

-- 3. deletion_effects (03 §3.18, SB-4): standing seats end with the member.
create function pg_temp.sbs(p_where text) returns text
language plpgsql as $$
declare v text;
begin
  execute format($f$select string_agg(sb.status::text || ':' || coalesce(sb.ended_reason, '-') || ':' || (sb.ended_at is not null)::text,
    ' ' order by sb.id) from public.series_bookings as sb where %s$f$, p_where) into v;
  return v;
end;
$$;
savepoint del_passenger;
insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
select 'a2900000-0000-4000-8000-000000000001', pg_temp.uid('U-CXL'), pg_temp.uid('U-DRV'), 2, 'Other', 60;
select private.deletion_effects(pg_temp.uid('U-ACC'), now());
select is(pg_temp.sbs($w$sb.id = 'a3700000-0000-4000-8000-000000000001'$w$), 'ended:member_deleted:true', 'and ended (member_deleted)');
select is(pg_temp.sbs($w$sb.passenger_id = pg_temp.uid('U-CXL')$w$), 'active:-:false', 'another passenger''s stays');
select is(pg_temp.state_of($$delete from public.profiles where id = (select user_id from tests.personas where code = 'U-ACC')$$), 'ok',
  'the profile can then be deleted (a live standing seat would break its passenger check)');
rollback to savepoint del_passenger;
savepoint del_paused;
update public.series_bookings set status = 'paused' where id = 'a3700000-0000-4000-8000-000000000001';
select private.deletion_effects(pg_temp.uid('U-ACC'), now());
select is(pg_temp.sbs($w$sb.id = 'a3700000-0000-4000-8000-000000000001'$w$), 'ended:member_deleted:true', 'a paused standing seat ends too');
rollback to savepoint del_paused;
savepoint del_driver;
select private.deletion_effects(pg_temp.uid('U-DRV'), now());
select is(pg_temp.sbs($w$sb.id = 'a3700000-0000-4000-8000-000000000001'$w$), 'ended:series_ended:true', 'with the reason series_ended');
rollback to savepoint del_driver;
savepoint del_other;
select private.deletion_effects(pg_temp.uid('U-REQ'), now());
select is(pg_temp.sbs($w$sb.id = 'a3700000-0000-4000-8000-000000000001'$w$), 'active:-:false', 'and SB1 is untouched');
rollback to savepoint del_other;
savepoint del_notice;
select private.deletion_effects(pg_temp.uid('U-ACC'), now());
select is((select count(*) from public.notifications as n where n.user_id = pg_temp.uid('U-DRV') and n.type = 'series_booking.ended'), 1::bigint,
  'the driver is told that the repeating seat ended');
rollback to savepoint del_notice;

-- The deletion locks the member's pending requests (§1.8 level 5) before it updates a standing seat (level 6): a driver's
-- deletion takes a passenger's request and then its standing seat, so the other order deadlocks with it (review round 1).
savepoint del_lock_order;
select pg_temp.callk('U-PIN', $$select public.create_ride_request(p_trip_id => 'a2800000-0000-4000-8000-000000000001',
    p_pickup_lat => 33.9708, p_pickup_lng => 35.6176, p_pickup_label => 'Jounieh highway exit')$$);
insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
values ('a2900000-0000-4000-8000-000000000001', pg_temp.uid('U-PIN'), pg_temp.uid('U-DRV'), 3, 'Elsewhere', 60);
create extension pgrowlocks with schema extensions;
create temp table req_locks (n bigint);
grant all on req_locks to public;
create function pg_temp.log_req_locks() returns trigger language plpgsql as $f$
begin
  insert into pg_temp.req_locks select count(*) from extensions.pgrowlocks('public.ride_requests') as l
    join public.ride_requests as q on q.ctid = l.locked_row where q.passenger_id = (select p.user_id from tests.personas as p where p.code = 'U-PIN');
  return new;
end;
$f$;
create trigger log_req_locks before update on public.series_bookings for each row execute function pg_temp.log_req_locks();
select private.deletion_effects(pg_temp.uid('U-PIN'), now());
select cmp_ok((select max(n) from req_locks), '>=', 1::bigint, 'the member''s pending request is locked when the first standing seat is updated');
rollback to savepoint del_lock_order;

-- A deleted driver's passengers on the series are told too.
savepoint del_driver_notice;
select private.deletion_effects(pg_temp.uid('U-DRV'), now());
select is((select count(*) from public.notifications as n where n.user_id = pg_temp.uid('U-ACC') and n.type = 'series_booking.ended'), 1::bigint,
  'a deleted driver''s passenger is told that the repeating seat ended');
rollback to savepoint del_driver_notice;

select * from finish();
rollback;
