-- B36 (design 03 §3.5, §3.8): a departure moved later while the trip was already inside the driver's late window,
-- with a seat held, keeps counting from the departure it had: a later cancel or removal by the driver is late, and
-- get_cancel_terms says so first. A move made outside the window, or a seat taken after the move, changes nothing.
-- Read from trip_changes; nothing new is stored. Fictitious rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(23);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.call(p_code text, p_sql text, p_probe text default 'select null::jsonb',
  p_setup text default null) returns jsonb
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
    raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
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
create function pg_temp.move(p_trip uuid, p_shift interval) returns text
language plpgsql as $$
declare
  v_quote uuid := gen_random_uuid();
  v_departure timestamptz;
  v_latest timestamptz;
  v_seq integer;
  v_message text;
  v_detail text;
begin
  insert into private.route_quotes (id, trip_id, route_version, mode, requested_by, inputs_hash, stops, route_line,
    distance_m, duration_s, detour_m, detour_s, campus_eta_at, provider, base_distance_m, base_duration_s, shifts,
    created_at, expires_at)
  select v_quote, t.id, t.route_version, 'edit', t.driver_id, repeat('e', 64),
    (select jsonb_agg(jsonb_build_object('seq', s.seq, 'kind', s.kind, 'stop_id', s.id,
        'point', jsonb_build_array(st_x(s.point::geometry), st_y(s.point::geometry)), 'label', s.label,
        'eta_at', s.planned_eta_at + p_shift, 'leg_distance_m', s.leg_distance_m,
        'leg_duration_s', s.leg_duration_s) order by s.seq)
      from public.trip_stops as s where s.trip_id = t.id and s.status <> 'removed'),
    t.route_line, 20300, 1320, 0, 0, t.planned_arrival_at + p_shift, 'osrm', 20300, 1320, '[]', now(),
    now() + interval '10 minutes'
  from public.trips as t where t.id = p_trip;
  select t.departure_at + p_shift, t.latest_arrival_at + p_shift, t.edit_seq into v_departure, v_latest, v_seq from public.trips as t where t.id = p_trip;
  perform tests.authenticate_as('U-DRV');
  begin
    perform public.update_trip(p_trip, v_seq, jsonb_strip_nulls(jsonb_build_object('departure_at', v_departure, 'latest_arrival_at', v_latest)), 'occurrence',
      v_quote);
    v_message := 'ok';
  exception when others then
    get stacked diagnostics v_message = message_text, v_detail = pg_exception_detail;
    if v_detail ~ '^\s*\{' then
      v_message := concat_ws(' ', v_message, v_detail::jsonb ->> 'field', v_detail::jsonb ->> 'rule');
    end if;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v_message;
end;
$$;

-- T1 (U-DRV to CST, U-ACC's seat B1) moved to leave p_in from now, its stops with it.
create function pg_temp.soon(p_in interval) returns void
language sql as $$
  update public.trips set departure_at = departure_at - d, latest_arrival_at = latest_arrival_at - d,
    planned_arrival_at = planned_arrival_at - d, window_end_at = window_end_at - d
  from (select departure_at - (now() + p_in) as d from public.trips
    where id = 'a2800000-0000-4000-8000-000000000001') as x
  where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trip_stops as s set planned_eta_at = t.departure_at
    + case s.kind when 'destination' then interval '20 minutes' when 'pickup' then interval '5 minutes'
      else interval '0' end
  from public.trips as t where t.id = s.trip_id and s.trip_id = 'a2800000-0000-4000-8000-000000000001';
$$;
-- A departure_at change of T1 written as update_trip writes it: from and to are offsets from the departure it has.
create function pg_temp.changed(p_from interval, p_to interval, p_seq integer, p_ago interval,
  p_actor public.actor_kind default 'member') returns void
language sql as $$
  insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields, created_at)
  select t.id, p_seq, t.driver_id, p_actor,
    jsonb_build_object('departure_at', jsonb_build_array(t.departure_at + p_from, t.departure_at + p_to)),
    case when p_from = interval '-3 days' then t.departure_at + p_from - interval '1 hour' else now() - p_ago end
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
$$;
-- The setup of a case: T1 leaves p_in from now and its driver then moves it to noon four days ahead, a time every
-- rule allows at any hour of the run.
create function pg_temp.moved(p_in text) returns text
language sql immutable as $$
  select format($s$select pg_temp.soon(%L::interval);
    do $d$ begin
      if pg_temp.move('a2800000-0000-4000-8000-000000000001',
          ((((now() at time zone 'Asia/Beirut')::date + 4) + time '12:00') at time zone 'Asia/Beirut')
          - (select t.departure_at from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'))
          <> 'ok' then
        raise exception 'the move was refused';
      end if;
    end $d$;$s$, p_in)
$$;
-- The outcome as the refusal's code, or the answer's field.
create function pg_temp.run(p_sql text, p_setup text, p_field text) returns text
language sql as $$
  select case when r ? 'ok' then coalesce(r -> 'ok' ->> p_field, 'null') else r ->> 'message' end
  from pg_temp.call('U-DRV', p_sql, 'select null::jsonb', p_setup) as r
$$;
create function pg_temp.marks(p_sql text, p_setup text) returns text
language sql as $$
  select coalesce(r ->> 'probe', r ->> 'message') from pg_temp.call('U-DRV', p_sql,
    $q$select to_jsonb(count(*)) from public.reliability_events where role = 'driver' and kind = 'late_cancel'
      and trip_id = 'a2800000-0000-4000-8000-000000000001'$q$, p_setup) as r
$$;
create function pg_temp.trip_terms() returns text
language sql immutable as $$
  select $s$select public.get_cancel_terms(p_trip_id => 'a2800000-0000-4000-8000-000000000001')$s$
$$;
create function pg_temp.seat_terms() returns text
language sql immutable as $$
  select $s$select public.get_cancel_terms(p_booking_id => 'a3300000-0000-4000-8000-000000000001')$s$
$$;
create function pg_temp.cancel(p_ack boolean, p_reason text default 'car_problem') returns text
language sql immutable as $$
  select format($s$select public.cancel_trip('a2800000-0000-4000-8000-000000000001', 'occurrence', %L,
    'Fixture reason', %L, gen_random_uuid())$s$, p_reason, p_ack)
$$;
create function pg_temp.remove(p_ack boolean) returns text
language sql immutable as $$
  select format($s$select public.remove_passenger('a3300000-0000-4000-8000-000000000001', 'occurrence',
    'car_problem', 'Fixture reason', %L, gen_random_uuid())$s$, p_ack)
$$;

-- A move made inside the window.
select is(pg_temp.run(pg_temp.trip_terms(), pg_temp.moved('3 hours'), 'reason'), 'late',
  'the trip''s terms warn the driver first');
select is(pg_temp.run(pg_temp.cancel(false), pg_temp.moved('3 hours'), 'late'), 'late_fee_not_acknowledged',
  'the cancel needs the acknowledgement');
select is(pg_temp.run(pg_temp.cancel(true), pg_temp.moved('3 hours'), 'late'), 'true', 'and is late');
select is(pg_temp.marks(pg_temp.cancel(true), pg_temp.moved('3 hours')), '1', 'with its one mark');
select is(pg_temp.run(pg_temp.seat_terms(), pg_temp.moved('3 hours'), 'reason'), 'late',
  'a seat''s terms warn the driver too');
select is(pg_temp.run(pg_temp.remove(false), pg_temp.moved('3 hours'), 'late'), 'late_fee_not_acknowledged',
  'removing that passenger needs the acknowledgement');
select is(pg_temp.run(pg_temp.remove(true), pg_temp.moved('3 hours'), 'late'), 'true', 'and is late');
select is(pg_temp.run(pg_temp.cancel(false, 'holiday'), pg_temp.moved('3 hours') || $s$
    delete from public.holidays;
    insert into public.holidays (local_date, campus_id, name, kind)
    select (t.departure_at at time zone 'Asia/Beirut')::date, t.campus_id, 'Fixture holiday', 'public'
    from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
    ;$s$, 'late'), 'late_fee_not_acknowledged',
  'a holiday on the new date does not excuse the old one');

select is(pg_temp.call('U-DRV', pg_temp.cancel(true), $q$select to_jsonb(lead_s > 0) from public.reliability_events
    where role = 'driver' and trip_id = 'a2800000-0000-4000-8000-000000000001'$q$, pg_temp.moved('3 hours'))
  ->> 'probe', 'true', 'the mark''s lead is still counted to the departure the trip has');
-- Moved here from a holiday: the new date is no holiday, so that reason excuses nothing.
select is(pg_temp.run(pg_temp.cancel(false, 'holiday'), $s$select pg_temp.soon(interval '3 hours');
    select pg_temp.changed(interval '-3 days', interval '0', 2, interval '4 days');
    update public.bookings set created_at = now() - interval '10 days';
    delete from public.holidays;
    insert into public.holidays (local_date, campus_id, name, kind)
    select ((t.departure_at - interval '3 days') at time zone 'Asia/Beirut')::date, t.campus_id, 'Fixture holiday',
      'public' from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';$s$, 'late'),
  'late_fee_not_acknowledged', 'a holiday on the old date does not excuse the new one');

-- Honest changes.
select is(pg_temp.run(pg_temp.trip_terms(), pg_temp.moved('14 hours'), 'reason'), 'window',
  'a move made outside the window: the terms are free');
select is(pg_temp.run(pg_temp.cancel(false), pg_temp.moved('14 hours'), 'late'), 'false', 'and the cancel is not late');
select is(pg_temp.marks(pg_temp.cancel(false), pg_temp.moved('14 hours')), '0', 'with no mark');
select is(pg_temp.run(pg_temp.cancel(false), pg_temp.moved('3 hours') || $s$
    update public.bookings set created_at = clock_timestamp()
    where id = 'a3300000-0000-4000-8000-000000000001';$s$, 'late'), 'false',
  'a seat taken after the move accepted the new time');
select is(pg_temp.run(pg_temp.remove(false), pg_temp.moved('3 hours') || $s$
    update public.bookings set created_at = clock_timestamp()
    where id = 'a3300000-0000-4000-8000-000000000001';$s$, 'late'), 'false', 'and can be removed without a mark');
select is(pg_temp.run(pg_temp.trip_terms(), 'select pg_temp.soon(interval ''14 hours'');', 'reason'), 'window',
  'no move: as before');
-- Moved 3 hours earlier by mistake and put back: the seat was never held for the earlier time only.
select is(pg_temp.run(pg_temp.trip_terms(), $s$select pg_temp.soon(interval '14 hours');
    select pg_temp.changed(interval '0', interval '-3 hours', 2, interval '2 minutes');
    select pg_temp.changed(interval '-3 hours', interval '0', 3, interval '1 minute');
    update public.bookings set created_at = now() - interval '1 day';$s$, 'reason'), 'window',
  'a move put back to the time the seat was taken for counts for nothing');
-- A move made before the window stays honest after the old window has opened; one made inside it does not.
create function pg_temp.old_move(p_from interval, p_actor text default 'member') returns text
language sql immutable as $$
  select format($s$select pg_temp.soon(interval '96 hours');
    update public.bookings set created_at = now() - interval '10 days';
    select pg_temp.changed(%L::interval, interval '0', 2, interval '3 hours', %L::public.actor_kind);$s$, p_from, p_actor)
$$;
select is(pg_temp.run(pg_temp.trip_terms(), pg_temp.old_move('-85 hours'), 'reason'), 'window',
  'moved while the old departure was more than 12 hours off');
select is(pg_temp.run(pg_temp.trip_terms(), pg_temp.old_move('-89 hours'), 'reason'), 'late',
  'moved while it was less than 12 hours off');
-- A move the system made (a clock change, actor system) is not the driver's: it counts for nothing.
select is(pg_temp.run(pg_temp.trip_terms(), pg_temp.old_move('-89 hours', 'system'), 'reason'), 'window',
  'a move made by the system is not counted against the driver');
-- A second seat, taken after the move: only the seat held at the move warns.
select is(pg_temp.run($q$select public.get_cancel_terms(p_booking_id => 'a3300000-0000-4000-8000-0000000000f1')$q$,
    pg_temp.moved('3 hours') || $s$
    insert into public.bookings (id, trip_id, passenger_id, driver_id, pickup_label, pickup_offset_s, window_start_at,
      window_end_at, confirmed_at, edit_seq_seen, leg_duration_s, rules_snapshot, created_at)
    select 'a3300000-0000-4000-8000-0000000000f1', t.id, pg_temp.uid('U-REQ'), t.driver_id, 'Kaslik', 300,
      t.departure_at, t.window_end_at, now(), t.edit_seq, 660, private.rules_snapshot(), clock_timestamp()
    from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';$s$, 'reason'), 'window',
  'the seat taken after the move is not late to remove');

-- B29's pause and end cancel through the same rule: T1 as a date of S1, 14 hours away and moved there from 3.
create function pg_temp.series(p_call text, p_field text) returns text
language sql as $$
  select pg_temp.run(format($q$select public.%s('a2900000-0000-4000-8000-000000000001', p_cancel_materialised => true,
      p_reason_code => 'car_problem')$q$, p_call), $s$select pg_temp.soon(interval '14 hours');
    update public.trips set series_id = 'a2900000-0000-4000-8000-000000000001',
      occurrence_date = (departure_at at time zone 'Asia/Beirut')::date
    where id = 'a2800000-0000-4000-8000-000000000001';
    update public.bookings set created_at = now() - interval '1 day';
    select pg_temp.changed(interval '-11 hours', interval '0', 2, interval '1 minute');$s$, p_field)
$$;
select is(pg_temp.series('pause_trip_series', 'late'), 'late_fee_not_acknowledged',
  'pausing a series counts the moved date as late');
select is(pg_temp.series('end_trip_series', 'late'), 'late_fee_not_acknowledged', 'and so does ending it');
select * from finish();
rollback;
