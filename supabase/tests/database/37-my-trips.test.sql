-- B36 part 2, list_my_trips (05 M12, §7.2 ['myTrips', range, role]; 07 §5.5 TripRow; S0-69, S0-71, S0-106; 02 §7.1's
-- person fields; DM-7): the caller's own trips in a range of departures, as driver and as passenger, soonest first.
-- A cancellation still ahead shows for 24 h (05 M12 Accept); a past one stays, for 30 days, as Past does. A row is a
-- TripRow's data, never a place. Who may call it is the generated matrix (supabase/tests/rpc/list_my_trips.test.sql);
-- this file proves the rules. Fictitious people and public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(45);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs p_sql as a persona after p_setup and returns {"ok": result} or {state, message}; always rolled back.
create function pg_temp.call(p_code text, p_sql text, p_setup text default null) returns jsonb
language plpgsql as $$
declare
  v jsonb;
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

create function pg_temp.list(p_code text, p_from timestamptz, p_to timestamptz, p_role text default 'all',
  p_setup text default null) returns jsonb
language sql as $$
  select pg_temp.call(p_code, format('select public.list_my_trips(%L, %L, %L)', p_from, p_to, p_role), p_setup)
$$;

-- The rows of a result, in order, as "side:trip" with the trip's last two characters.
create function pg_temp.ids(p jsonb) returns text
language sql immutable as $$
  select coalesce(string_agg((e ->> 'side') || ':' || right(e ->> 'trip_id', 2), ' ' order by o),
    coalesce(p ->> 'message', '-'))
  from jsonb_array_elements(case when jsonb_typeof(p -> 'ok') = 'array' then p -> 'ok' else '[]' end)
    with ordinality as x (e, o)
$$;

create function pg_temp.pick(p jsonb, p_trip text) returns jsonb
language sql immutable as $$
  select e from jsonb_array_elements(p -> 'ok') as e where e ->> 'trip_id' = p_trip
$$;

-- Extra trips of U-DRV to CST (T1 ends in 01, T2 in 02): a1, 3 days ago, arrived, with U-ACC's completed seat;
-- a2, departing in 6 h, cancelled 1 h ago, with U-PAST's seat cancelled with it; a3, 40 days ago, completed;
-- a4, 2 days ago, cancelled 3 days ago.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_version, status, cancelled_at,
  cancelled_by, cancel_reason_code, late_cancel)
select v.id::uuid, ((now() + v.lead) at time zone 'Asia/Beirut')::date, p.user_id, c.id, 'to_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', now() + v.lead, now() + v.lead + interval '25 minutes',
  now() + v.lead + interval '22 minutes', now() + v.lead + interval '55 minutes', 3, 1, v.status::public.trip_status,
  now() + v.cancelled, case when v.cancelled is not null then 'member'::public.actor_kind end,
  case when v.cancelled is not null then 'illness'::public.cancel_reason end,
  case when v.cancelled is not null then true end
from (values ('a3700000-0000-4000-8000-0000000000a1', interval '-3 days', 'arrived', null::interval),
             ('a3700000-0000-4000-8000-0000000000a2', interval '6 hours', 'cancelled', interval '-1 hour'),
             ('a3700000-0000-4000-8000-0000000000a3', interval '-40 days', 'completed', null),
             ('a3700000-0000-4000-8000-0000000000a4', interval '-2 days', 'cancelled', interval '-3 days'))
  as v (id, lead, status, cancelled)
join public.campuses as c on c.code = 'CST'
join tests.personas as p on p.code = 'U-DRV';
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
  window_end_at, confirmed_at, edit_seq_seen, cancelled_at, cancel_reason_code, late_cancel)
select v.id::uuid, t.id, p.user_id, t.driver_id, v.status::public.booking_status, 'Zouk Mosbeh roundabout',
  t.departure_at, t.window_end_at, t.departure_at - interval '1 day', t.edit_seq, t.cancelled_at,
  case when t.cancelled_at is not null then 'trip_cancelled'::public.cancel_reason end,
  case when t.cancelled_at is not null then true end
from (values ('a3700000-0000-4000-8000-0000000000b1', 'a3700000-0000-4000-8000-0000000000a1', 'U-ACC', 'completed'),
             ('a3700000-0000-4000-8000-0000000000b2', 'a3700000-0000-4000-8000-0000000000a2', 'U-PAST', 'cancelled_by_driver'))
  as v (id, trip, code, status)
join public.trips as t on t.id = v.trip::uuid
join tests.personas as p on p.code = v.code;

-- 1. Inputs.
select is(pg_temp.list('U-DRV', null, now()) ->> 'message', 'invalid_input', 'a range needs its start');
select is(pg_temp.list('U-DRV', now(), now()) ->> 'message', 'invalid_input', 'an empty range');
select is(pg_temp.list('U-DRV', now(), now() - interval '1 day') ->> 'message', 'invalid_input', 'a reversed range');
select is(pg_temp.list('U-DRV', now(), now() + interval '31 days 1 second') ->> 'message', 'invalid_input',
  'a range over 31 days');
select is(pg_temp.list('U-DRV', now(), now() + interval '7 days', 'passenger') ->> 'message', 'invalid_input',
  'a role outside all, driving and riding');
select is(pg_temp.list('U-DRV', now(), now() + interval '7 days', null) ->> 'message', 'invalid_input',
  'a null role');

-- 2. The driver's trips.
select is(pg_temp.ids(pg_temp.list('U-DRV', now(), now() + interval '7 days')),
  'driving:a2 driving:01 driving:02', 'ahead: the live trips and the fresh cancellation, soonest first');
select is(pg_temp.ids(pg_temp.list('U-DRV', now(), now() + interval '7 days', 'all',
    $s$update public.trips set cancelled_at = now() - interval '25 hours' where id = 'a3700000-0000-4000-8000-0000000000a2'$s$)),
  'driving:01 driving:02', 'a cancellation still ahead leaves the list after 24 h (05 M12 Accept)');
select is(pg_temp.ids(pg_temp.list('U-DRV', now() - interval '31 days', now())), 'driving:a1 driving:a4',
  'past: the trips of the last 30 days, the cancelled one kept');
select is(pg_temp.ids(pg_temp.list('U-DRV', now() - interval '45 days', now() - interval '14 days')), '-',
  'a departure older than 30 days is left out, whatever the range');
select is(pg_temp.ids(pg_temp.list('U-DRV', now(), (select departure_at from public.trips
    where id = 'a2800000-0000-4000-8000-000000000001'))), 'driving:a2',
  'the range takes its start and leaves out its end');
select is(pg_temp.ids(pg_temp.list('U-DRV', now(), now() + interval '7 days', 'riding')), '-', 'U-DRV rides nothing');
select is(pg_temp.ids(pg_temp.list('U-DRV', (select departure_at from public.trips
    where id = 'a2800000-0000-4000-8000-000000000001'), now() + interval '7 days')), 'driving:01 driving:02',
  'the range takes a departure at its start');

-- 3. A driving row: T1, one passenger (B1), RQ1 pending.
select is(pg_temp.pick(pg_temp.list('U-DRV', now(), now() + interval '7 days'), 'a2800000-0000-4000-8000-000000000001')
    - 'departs_at' - 'latest_arrival_at' - 'campus',
  '{"side": "driving", "trip_id": "a2800000-0000-4000-8000-000000000001", "booking_id": null,
    "direction": "to_campus", "status": "scheduled", "trip_status": "scheduled", "passengers": 1, "seats_left": 2,
    "seats_total": 3, "pending_requests": 1, "weekly": false, "changed": false, "cancel_reason_code": null,
    "late_cancel": null, "driver": null, "pickup_eta_at": null, "promised_pickup_at": null}'::jsonb,
  'a driving row: its passengers, free seats and pending requests; no person, no place');
select is((select (r ->> 'departs_at')::timestamptz = t.departure_at
      and (r ->> 'latest_arrival_at')::timestamptz = t.latest_arrival_at
      and r -> 'campus' = jsonb_build_object('id', c.id, 'code', 'CST', 'short_name', 'CST Mar Roukoz')
    from pg_temp.pick(pg_temp.list('U-DRV', now(), now() + interval '7 days'), 'a2800000-0000-4000-8000-000000000001') as r,
      public.trips as t join public.campuses as c on c.id = t.campus_id
    where t.id = 'a2800000-0000-4000-8000-000000000001'), true,
  'the departure, the promise and the campus by its id, code and short name');
select is(pg_temp.pick(pg_temp.list('U-DRV', now(), now() + interval '7 days',  'all', format(
    $s$insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label,
       status, expires_at) values ('request', 'a2800000-0000-4000-8000-000000000001', %L, %L, 'occurrence',
       'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'pending', now() + interval '1 hour')$s$,
    pg_temp.uid('U-BLK'), pg_temp.uid('U-DRV'))), 'a2800000-0000-4000-8000-000000000001') -> 'pending_requests',
  '1'::jsonb, 'a request across a block is not counted, as the Requests tab (DM-7)');
select is((select concat_ws(' ', r ->> 'status', r ->> 'cancel_reason_code', r ->> 'late_cancel')
    from pg_temp.pick(pg_temp.list('U-DRV', now(), now() + interval '7 days'), 'a3700000-0000-4000-8000-0000000000a2') as r),
  'cancelled illness true', 'a cancelled trip carries its reason code and lateness; never the text');

-- 4. Riding rows.
select is(pg_temp.pick(pg_temp.list('U-ACC', now(), now() + interval '7 days'), 'a2800000-0000-4000-8000-000000000001')
    - 'departs_at' - 'latest_arrival_at' - 'campus' - 'driver' - 'pickup_eta_at' - 'promised_pickup_at',
  '{"side": "riding", "trip_id": "a2800000-0000-4000-8000-000000000001",
    "booking_id": "a3300000-0000-4000-8000-000000000001", "direction": "to_campus", "status": "confirmed",
    "trip_status": "scheduled", "passengers": null, "seats_left": null, "seats_total": null, "pending_requests": null,
    "weekly": false, "changed": false, "cancel_reason_code": null, "late_cancel": null}'::jsonb,
  'a riding row: the booking''s status, no seat or request counts');
select is(pg_temp.pick(pg_temp.list('U-ACC', now(), now() + interval '7 days'), 'a2800000-0000-4000-8000-000000000001')
    -> 'driver',
  jsonb_build_object('id', pg_temp.uid('U-DRV'), 'first_name', 'Karim', 'last_name', 'Haddad', 'verified', false, 'has_photo', false),
  'the driver by full name and the verified boolean (02 §7.1)');
select is((select concat_ws(' ', (r ->> 'pickup_eta_at')::timestamptz = s.planned_eta_at,
      (r ->> 'promised_pickup_at')::timestamptz = s.promised_at)
    from pg_temp.pick(pg_temp.list('U-ACC', now(), now() + interval '7 days'), 'a2800000-0000-4000-8000-000000000001') as r,
      public.trip_stops as s where s.booking_id = 'a3300000-0000-4000-8000-000000000001'),
  't t', 'the pickup''s planned and promised times, for the range (S0-58); never its point');
select is(pg_temp.pick(pg_temp.list('U-ACC', now(), now() + interval '7 days', 'all',
    $s$update public.trips set edit_seq = edit_seq + 1 where id = 'a2800000-0000-4000-8000-000000000001'$s$),
    'a2800000-0000-4000-8000-000000000001') -> 'changed',
  'true'::jsonb, 'an edit the passenger has not seen shows as changed (05 M12 "Changed · review")');
select is(pg_temp.ids(pg_temp.list('U-ACC', now(), now() + interval '7 days', 'driving')), '-',
  'the Driving chip leaves rides out');
select is(pg_temp.ids(pg_temp.list('U-ACC', now() - interval '31 days', now(), 'riding')), 'riding:a1',
  'a completed ride is in the past');
select is(pg_temp.ids(pg_temp.list('U-PAST', now(), now() + interval '7 days')), 'riding:a2',
  'a seat cancelled with its trip shows for 24 h');
select is((select concat_ws(' ', r ->> 'status', r ->> 'pickup_eta_at', r ->> 'promised_pickup_at')
    from pg_temp.pick(pg_temp.list('U-CXL', now(), now() + interval '7 days'), 'a2800000-0000-4000-8000-000000000001') as r),
  'cancelled_by_passenger', 'the passenger''s own cancellation shows for 24 h, with no pickup times');
select is(pg_temp.ids(pg_temp.list('U-CXL', now(), now() + interval '7 days', 'all',
    $s$update public.bookings set cancelled_at = now() - interval '25 hours' where id = 'a3300000-0000-4000-8000-000000000002'$s$)),
  '-', 'and leaves the list after 24 h');
select is(pg_temp.pick(pg_temp.list('U-CXL', now(), now() + interval '7 days', 'all', format(
    $s$insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
       window_end_at, confirmed_at, edit_seq_seen, created_at)
     select t.id, %L, t.driver_id, 'confirmed', 'Jounieh highway exit', t.departure_at, t.window_end_at,
       now() - interval '2 days', t.edit_seq, now() - interval '2 days'
     from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'$s$, pg_temp.uid('U-CXL'))),
    'a2800000-0000-4000-8000-000000000001') ->> 'status',
  'confirmed', 'one row a trip: the live seat wins over a newer cancelled one');
select is(pg_temp.pick(pg_temp.list('U-PAST', now(), now() + interval '7 days', 'all',
    $s$update public.bookings set cancel_reason_code = 'moderation' where id = 'a3700000-0000-4000-8000-0000000000b2'$s$),
    'a3700000-0000-4000-8000-0000000000a2') ->> 'cancel_reason_code',
  'other', 'a seat cancelled by another member''s sanction or a block reads other (02 §7.1)');

-- 5. Blocks and strangers.
select is(pg_temp.ids(pg_temp.list('U-BLK', now(), now() + interval '7 days')), '-',
  'across a block a seat is left out, as bookings_select (DM-7)');
select is(pg_temp.ids(pg_temp.list('U-UNR', now() - interval '31 days', now())), '-', 'a stranger sees none of it');

-- S0-106: the driver's row of a weekly trip says so, while its series is active and the trip is still part of it
-- (private.series_weekdays). A one-day seat on it is not a weekly seat, so that passenger's row says no.
create function pg_temp.weekly(p_status text default 'active', p_detached boolean default false) returns text
language sql as $$
  select format($x$insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label,
      weekdays, local_departure_time, local_latest_arrival_time, seats_total, starts_on, route_distance_m,
      route_duration_s, status)
    select 'a3700000-0000-4000-8000-000000000051', t.driver_id, t.campus_id, t.direction, t.home_pin, t.home_label,
      '{1,2,3,4,5}', '08:00', '08:40', 3, current_date - 7, 20300, 1320, %L
    from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
    update public.trips set series_id = 'a3700000-0000-4000-8000-000000000051', detached = %L
    where id = 'a2800000-0000-4000-8000-000000000001';$x$, p_status, p_detached)
$$;
create function pg_temp.says(p_code text, p_setup text) returns text
language sql as $$
  select pg_temp.pick(pg_temp.list(p_code, now(), now() + interval '7 days', 'all', p_setup),
    'a2800000-0000-4000-8000-000000000001') ->> 'weekly'
$$;
select is(pg_temp.says('U-DRV', pg_temp.weekly()), 'true', 'the driver''s weekly trip');
select is(pg_temp.says('U-DRV', pg_temp.weekly('paused')), 'false', 'not once the series is paused');
select is(pg_temp.says('U-DRV', pg_temp.weekly('active', true)), 'false', 'nor a day edited on its own');
select is(pg_temp.says('U-ACC', pg_temp.weekly()), 'false', 'a one-day seat on it is not a weekly seat');

-- B37: the same line for the passenger whose seat on that day comes from a standing weekly seat that is still active.
create function pg_temp.standing(p_status text default 'active', p_series text default 'active',
  p_detached boolean default false) returns text
language sql as $$
  select pg_temp.weekly(p_series, p_detached) || format($x$
    insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_label,
      pickup_offset_s, status, ended_at)
    select 'a3700000-0000-4000-8000-000000000052', 'a3700000-0000-4000-8000-000000000051', b.passenger_id,
      b.driver_id,
      (select extract(isodow from t.departure_at at time zone 'Asia/Beirut') from public.trips as t where t.id = b.trip_id),
      'Zouk Mosbeh roundabout', 600, %1$L::public.series_booking_status,
      case when %1$L = 'ended' then now() end
    from public.bookings as b, tests.personas as p
    where b.trip_id = 'a2800000-0000-4000-8000-000000000001' and p.code = 'U-ACC' and b.passenger_id = p.user_id
      and b.status = 'confirmed';
    update public.bookings set series_booking_id = 'a3700000-0000-4000-8000-000000000052'
    where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'confirmed'
      and passenger_id = (select user_id from tests.personas where code = 'U-ACC');$x$, p_status)
$$;
select is(pg_temp.says('U-ACC', pg_temp.standing()), 'true', 'the passenger''s weekly seat');
select is(pg_temp.says('U-ACC', pg_temp.standing('paused')), 'false', 'not once the weekly seat is paused');
select is(pg_temp.says('U-ACC', pg_temp.standing('ended')), 'false', 'nor once it has ended');
select is(pg_temp.says('U-ACC', pg_temp.standing('active', 'paused')), 'false', 'nor once the driver''s series is paused');
select is(pg_temp.says('U-ACC', pg_temp.standing('active', 'active', true)), 'false',
  'nor on a trip detached from the series');
select is(pg_temp.says('U-ACC', pg_temp.standing() || $x$
    update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
    where series_booking_id = 'a3700000-0000-4000-8000-000000000052';$x$), 'false', 'nor on a day that was cancelled');
select is(pg_temp.says('U-ACC', pg_temp.standing() || $x$
    update public.bookings set series_booking_id = null
    where series_booking_id = 'a3700000-0000-4000-8000-000000000052';$x$), 'false',
  'nor a one-day seat held beside an active weekly seat on the same series');

-- 05 M12: a drive says who rode, not the seats still taken: seats_booked falls back to 0 as each passenger is
-- dropped off. The finished trip a1 holds one completed seat and no taken seat.
create function pg_temp.carried(p_setup text default null) returns text
language sql as $$
  select pg_temp.pick(pg_temp.list('U-DRV', now() - interval '7 days', now(), 'driving', p_setup),
    'a3700000-0000-4000-8000-0000000000a1') ->> 'passengers'
$$;
select is(pg_temp.carried(), '1', 'a finished drive counts the passenger who was dropped off');
select is(pg_temp.carried($x$insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label,
      window_start_at, window_end_at, confirmed_at, edit_seq_seen)
    select 'a3700000-0000-4000-8000-0000000000b9', t.id, p.user_id, t.driver_id, 'no_show', 'Zouk Mosbeh roundabout',
      t.departure_at, t.window_end_at, t.departure_at - interval '1 day', t.edit_seq
    from public.trips as t, tests.personas as p
    where t.id = 'a3700000-0000-4000-8000-0000000000a1' and p.code = 'U-PAST'$x$), '1',
  'not one who did not come');
select is(pg_temp.carried($x$update public.bookings set status = 'disputed', status_before_dispute = 'completed'
    where id = 'a3700000-0000-4000-8000-0000000000b1'$x$), '1', 'a disputed completed seat still counts');

-- A driver cancels the whole trip: the seat says trip_cancelled, and the passenger's row says why (M31).
select is(pg_temp.pick(pg_temp.list('U-ACC', now(), now() + interval '7 days', 'all',
    $x$select tests.authenticate_as('U-DRV');
      select public.cancel_trip('a2800000-0000-4000-8000-000000000001', 'occurrence', 'car_problem', null, true);
      select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true)$x$),
    'a2800000-0000-4000-8000-000000000001') ->> 'cancel_reason_code', 'car_problem',
  'a passenger is told the driver''s reason for cancelling the trip');

select * from finish();
rollback;
