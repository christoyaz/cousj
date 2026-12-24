-- B36 follow-up (design 03 §4.2 cancel_trip "Validation", §3.2 "A holiday added after materialisation"; T-CAMP-4):
-- a driver who cancels with the reason `holiday` on a date that is a holiday of the trip's campus (or of every
-- campus) is never late: no ack, no mark. Any other reason, date or campus keeps the late rule. remove_passenger
-- follows the same rule (03 §4.2 "the late rule of cancel_trip"). Fictitious rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(11);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs p_setup as the owner, then p_sql as a persona, then (as the owner) the probe query, whose single jsonb value
-- is returned with the result: {"ok": result, "probe": …} or {state, message, detail}. Always rolled back unless
-- p_keep.
create function pg_temp.call(p_code text, p_sql text, p_probe text default 'select null::jsonb',
  p_keep boolean default false, p_setup text default null) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_probe jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    if p_setup is not null then
      execute p_setup;
    end if;
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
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

-- The outcome in one word: ok, or the error's code.
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then 'ok' else p ->> 'message' end
$$;

-- U-DRV's two trips with one booked seat each, both late to cancel: CST in 90 minutes, CSM in 4 hours. Both stay
-- clear of the fixture trip T1 (tomorrow 07:30) at any hour.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_distance_m, route_duration_s, route_version,
  seats_booked)
select v.id::uuid, ((now() + v.lead) at time zone 'Asia/Beirut')::date, pg_temp.uid('U-DRV'), c.id, 'to_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', now() + v.lead, now() + v.lead + interval '25 minutes',
  now() + v.lead + interval '22 minutes', now() + v.lead + interval '55 minutes', 3, 20300, 1320, 1, 1
from (values ('a8100000-0000-4000-8000-000000000001', 'CST', interval '90 minutes'),
             ('a8100000-0000-4000-8000-000000000002', 'CSM', interval '4 hours')) as v (id, campus, lead)
join public.campuses as c on c.code = v.campus;
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
select t.id, 0, 'origin'::public.stop_kind, t.driver_id, t.home_pin, t.home_label, t.departure_at
from public.trips as t where t.id::text like 'a8100000-%'
union all
select t.id, 3, 'destination', null, c.location, c.short_name, t.planned_arrival_at
from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id::text like 'a8100000-%';
insert into public.bookings (id, trip_id, passenger_id, driver_id, pickup_label, pickup_offset_s, window_start_at,
  window_end_at, confirmed_at, edit_seq_seen, leg_duration_s, rules_snapshot)
select v.id::uuid, t.id, pg_temp.uid('U-ACC'), t.driver_id, 'Zouk Mosbeh roundabout', 660, t.departure_at,
  t.window_end_at, now() - interval '1 day', t.edit_seq, 660, private.rules_snapshot()
from (values ('a8100000-0000-4000-8000-0000000000b1', 'a8100000-0000-4000-8000-000000000001'),
             ('a8100000-0000-4000-8000-0000000000b2', 'a8100000-0000-4000-8000-000000000002')) as v (id, trip)
join public.trips as t on t.id = v.trip::uuid;
insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at,
  leg_distance_m, leg_duration_s)
select b.trip_id, 1, 'pickup', b.passenger_id, b.id, 'SRID=4326;POINT(35.6106 33.9532)', b.pickup_label,
  t.departure_at + interval '11 minutes', t.departure_at + interval '11 minutes', 7200, 660
from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id::text like 'a8100000-%';
update public.bookings as b set pickup_stop_id = s.id
from public.trip_stops as s where s.booking_id = b.id and b.id::text like 'a8100000-%';

-- The holidays of the two departure dates, replaced by p_rows: 'all' (every campus), 'cst' (CST only) or 'none'.
-- The seeded calendar is cleared first, so the run may fall on any date.
create function pg_temp.holiday(p_which text) returns text
language sql stable as $$
  select format($q$
    delete from public.holidays where local_date in
      (select (t.departure_at at time zone 'Asia/Beirut')::date from public.trips as t where t.id::text like 'a8100000-%%');
    insert into public.holidays (local_date, campus_id, name, kind)
    select distinct (t.departure_at at time zone 'Asia/Beirut')::date,
      case when %1$L = 'cst' then (select c.id from public.campuses as c where c.code = 'CST') end,
      'Fixture holiday', 'public'::public.holiday_kind
    from public.trips as t where t.id::text like 'a8100000-%%' and %1$L <> 'none'
  $q$, p_which)
$$;
create function pg_temp.cancel(p_trip int, p_reason text) returns text
language sql immutable as $$
  select format('select public.cancel_trip(%L, p_reason_code => %L)', 'a8100000-0000-4000-8000-00000000000' || p_trip,
    p_reason)
$$;
create function pg_temp.remove(p_reason text) returns text
language sql immutable as $$
  select format('select public.remove_passenger(%L, p_reason_code => %L)', 'a8100000-0000-4000-8000-0000000000b1',
    p_reason)
$$;
create function pg_temp.marks() returns text
language sql immutable as $$ select $q$
  select to_jsonb(count(*)) from public.reliability_events as e where e.trip_id::text like 'a8100000-%'
$q$ $$;

create temp table r as select pg_temp.call('U-DRV', pg_temp.cancel(1, 'holiday'), pg_temp.marks(),
  p_setup => pg_temp.holiday('all')) as v;
select is((select v -> 'ok' ->> 'late' from r), 'false', 'a holiday cancel on a holiday needs no ack and is not late');
select is((select (v ->> 'probe')::int from r), 0, 'and writes no mark');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.cancel(1, 'illness'), p_setup => pg_temp.holiday('all'))),
  'late_fee_not_acknowledged', 'another reason on a holiday is still late');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.cancel(1, 'holiday'), p_setup => pg_temp.holiday('none'))),
  'late_fee_not_acknowledged', 'the reason holiday on an ordinary date is still late');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.cancel(1, 'holiday'), p_setup => pg_temp.holiday('cst'))),
  'ok', 'a campus''s own closure exempts its trips');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.cancel(2, 'holiday'), p_setup => pg_temp.holiday('cst'))),
  'late_fee_not_acknowledged', 'and no other campus''s (T-CAMP-4)');
drop table r;
create temp table r as select pg_temp.call('U-DRV', pg_temp.remove('holiday'), pg_temp.marks(),
  p_setup => pg_temp.holiday('all')) as v;
select is((select v -> 'ok' ->> 'late' from r), 'false', 'removing a passenger for a holiday is not late either');
select is((select (v ->> 'probe')::int from r), 0, 'with no mark');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.remove('holiday'), p_setup => pg_temp.holiday('none'))),
  'late_fee_not_acknowledged', 'on an ordinary date it is');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.remove(null), p_setup => pg_temp.holiday('all'))),
  'late_fee_not_acknowledged', 'and with no reason it is, holiday or not');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.remove('holiday'), p_setup => pg_temp.holiday('all')
  || '; update public.trips set status = ''boarding'' where id = ''a8100000-0000-4000-8000-000000000001'''
  || '; update public.trips set status = ''in_progress'' where id = ''a8100000-0000-4000-8000-000000000001''')),
  'late_fee_not_acknowledged', 'a driver already on the way gets no holiday exemption');

select * from finish();
rollback;
