-- B37 part 8d-1 (design 03 §3.6 SB-1, §1.8; 02 §6.4.4): the standing seat an accepted weekly request makes. accept_ride_request
-- writes the standing booking (weekday, pickup, offset from the quote) and links the seat to it, under the series lock; a series
-- that is no longer active, a trip that left it, a day it does not run or an occurrence moved to another day is refused and the
-- request stays pending. A weekly request cannot be asked for before part 8d-2, so the tests turn a request into one directly.
-- Who may call the RPCs is the generated matrix; this file proves the rules.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(23);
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


-- T1 (U-DRV to CST, tomorrow 07:30) becomes an occurrence of S1, which runs every day so that any weekday fits.
update public.trip_series set weekdays = '{1,2,3,4,5,6,7}' where id = 'a2900000-0000-4000-8000-000000000001';
update public.trips set series_id = 'a2900000-0000-4000-8000-000000000001' where id = 'a2800000-0000-4000-8000-000000000001';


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
select is((select pg_temp.acc() ->> 'message' || ' ' || coalesce(pg_temp.acc() #>> '{detail,field}', '')), 'invalid_state series', 'a weekly request on an ended series cannot be accepted (field series)');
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
select is((select pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-000000000001', 'a1500000-0000-4000-8000-000000000002', false, null,
  'select null::jsonb', true) ->> 'message'), 'invalid_state', 'a weekly request whose occurrence is on another day than asked cannot be accepted');
select is((select r.status::text from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001'), 'pending',
  'and the refused request stays pending');
rollback to savepoint moved_day;
-- The weekday is the Beirut date's, not UTC's and not the 0-based day: a Sunday at 00:30 in Beirut is still Saturday in UTC.
savepoint sunday_night;
update public.trips set latest_arrival_at = latest_arrival_at + (timestamptz '2027-01-02 22:30:00+00' - departure_at),
  planned_arrival_at = planned_arrival_at + (timestamptz '2027-01-02 22:30:00+00' - departure_at),
  window_end_at = window_end_at + (timestamptz '2027-01-02 22:30:00+00' - departure_at),
  departure_at = timestamptz '2027-01-02 22:30:00+00'
where id = 'a2800000-0000-4000-8000-000000000001';
update public.ride_requests set weekly_weekday = 7 where id = 'a3100000-0000-4000-8000-000000000001';
select is((select pg_temp.acc($p$select to_jsonb((select min(sb.weekday) from public.series_bookings as sb
  where sb.passenger_id = pg_temp.uid('U-REQ')))$p$) #>> '{probe}'), '7', 'a Sunday 00:30 in Beirut makes a seat on weekday 7');
rollback to savepoint sunday_night;
-- The column's own check: a weekday only on a weekly request, and only 1 to 7.
savepoint weekday_check;
select throws_ok($q$update public.ride_requests set scope = 'occurrence', weekly_weekday = 3 where id = 'a3100000-0000-4000-8000-000000000001'$q$,
  '23514', null, 'a weekday on an occurrence request is refused by the check');
rollback to savepoint weekday_check;
savepoint weekday_check_8;
select throws_ok($q$update public.ride_requests set weekly_weekday = 8 where id = 'a3100000-0000-4000-8000-000000000001'$q$,
  '23514', null, 'a weekday of 8 is refused by the check');
rollback to savepoint weekday_check_8;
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

-- A weekly request with no weekday on it (the column's check allows it): the accept refuses, it never makes a seat on a day nobody recorded.
savepoint no_weekday;
update public.ride_requests set weekly_weekday = null where id = 'a3100000-0000-4000-8000-000000000001';
select is((select pg_temp.acc() ->> 'message'), 'invalid_state', 'a weekly request with no stored weekday cannot be accepted');
select is((select count(*) from public.series_bookings where passenger_id = pg_temp.uid('U-REQ')), 0::bigint, 'and no standing seat is made');
rollback to savepoint no_weekday;

-- 03 §1.8: the accept takes the series before the trip (a driver's pause, end or deletion takes the series first, so the other order deadlocks).
select ok(position('for no key update' in (select p.prosrc from pg_proc as p where p.oid = 'public.accept_ride_request(uuid, uuid, boolean, uuid)'::regprocedure))
    < position('where t.id = v.trip_id for update' in (select p.prosrc from pg_proc as p where p.oid = 'public.accept_ride_request(uuid, uuid, boolean, uuid)'::regprocedure))
  and position('where t.id = v.trip_id for update' in (select p.prosrc from pg_proc as p where p.oid = 'public.accept_ride_request(uuid, uuid, boolean, uuid)'::regprocedure)) > 0,
  'the accept locks the series FOR NO KEY UPDATE before it locks the trip');

-- The weekday is read like the scope: by the passenger and the driver of the request only.
select ok(has_column_privilege('authenticated', 'public.ride_requests', 'weekly_weekday', 'select'), 'a signed-in member can select the weekday (row policy: the two members)');
select ok(not has_column_privilege('anon', 'public.ride_requests', 'weekly_weekday', 'select'), 'the anonymous role cannot');

select * from finish();
rollback;
