-- B38, the pickup code (03 DL-19, §3.5 BK-5, BK-6, BK-7, BK-13, §4.7 get_pickup_code, submit_pickup_code,
-- mark_absent; §8.10 T-VER-11..13, T-PC-1..6; decisions log, 16 Dec 2026). Each booking has a 4-digit code made by
-- the server and shown only to its passenger; at the pickup the driver types it, and only a matching code boards the
-- seat "by code". Only a seat boarded by code earns its passenger the Verified mark when it completes, and only a
-- drive with such a seat earns its driver the mark. Five wrong codes close the code; the driver then has « Absent »
-- or « Picked up without code » (mark_boarded), which boards but never verifies. The passenger's own « I'm on board »
-- stays; a driver's « Absent » after it opens a contest. T1 is moved in time as the owner. Fictitious people only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(130);
set local search_path = "$user", public, extensions;

-- T1, its stops, bookings and request, moved so that T1 departs at p_dep (as the owner).
create function pg_temp.move_t1(p_dep timestamptz) returns void
language plpgsql as $$
declare
  d interval;
begin
  select p_dep - t.departure_at into d from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set departure_at = departure_at + d, latest_arrival_at = latest_arrival_at + d,
    planned_arrival_at = planned_arrival_at + d, window_end_at = window_end_at + d,
    occurrence_date = ((departure_at + d) at time zone 'Asia/Beirut')::date
  where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trip_stops set planned_eta_at = planned_eta_at + d, promised_at = promised_at + d
  where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.bookings set window_start_at = window_start_at + d, window_end_at = window_end_at + d
  where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.ride_requests set expires_at = expires_at + d where trip_id = 'a2800000-0000-4000-8000-000000000001';
end;
$$;

-- Runs one statement as a persona and keeps its effects: 'ok', or '<SQLSTATE>:<message>' with nothing kept.
create function pg_temp.run_as(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql;
    perform pg_catalog.set_config('role', 'postgres', true);
    return 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v_state || ':' || v_message;
end;
$$;
-- The result of a persona's statement, kept.
create function pg_temp.result_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  execute p_sql into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v;
end;
$$;
-- The detail of the error a persona's statement raises (nothing kept).
create function pg_temp.detail_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql;
  exception when others then
    get stacked diagnostics v_detail = pg_exception_detail;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v_detail::jsonb;
end;
$$;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.t1() returns public.trips
language sql stable as $$ select * from public.trips where id = 'a2800000-0000-4000-8000-000000000001' $$;
create function pg_temp.b1() returns public.bookings
language sql stable as $$ select * from public.bookings where id = 'a3300000-0000-4000-8000-000000000001' $$;
create function pg_temp.verified(p_code text) returns timestamptz
language sql stable as $$ select verified_at from public.profiles where id = pg_temp.uid(p_code) $$;
create function pg_temp.tries() returns smallint
language sql stable as $$ select wrong_tries from private.pickup_codes
  where booking_id = 'a3300000-0000-4000-8000-000000000001' $$;
create function pg_temp.events(p_kind text, p_source text) returns integer
language sql stable as $$ select count(*)::int from public.arrival_events
  where booking_id = 'a3300000-0000-4000-8000-000000000001' and kind = p_kind and source = p_source $$;
create function pg_temp.notes(p_code text, p_type text) returns integer
language sql stable as $$ select count(*)::int from public.notifications as n join tests.personas as p
  on p.user_id = n.user_id where p.code = p_code and n.type = p_type $$;
-- The driver types p_code on B1 with the client_event_id p_event.
create function pg_temp.submit(p_code text, p_event text) returns jsonb
language sql as $$
  select pg_temp.result_as('U-DRV', format($q$select public.submit_pickup_code(
    'a3300000-0000-4000-8000-000000000001', %L, %L)$q$, p_code, p_event))
$$;

create temp table baseline as
select (select max(id) from public.arrival_events) as last_event,
  (select max(id) from public.reliability_events) as last_mark;
delete from public.disputes where id = 'a3800000-0000-4000-8000-0000000000d1'; -- DP1, the matrix's planted contest

-- T1 running since p_dep, B1 in p_b1 with the code 4821 and no wrong try, nothing this file wrote, nobody verified.
create function pg_temp.fresh(p_dep timestamptz, p_b1 text) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  delete from public.arrival_events where id > (select last_event from baseline);
  delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
  delete from public.reliability_events where id > (select last_mark from baseline);
  delete from public.notifications;
  update public.profiles set verified_at = null where id in (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
  update public.trip_stops set status = 'pending'
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and status in ('done', 'removed')
    and (booking_id is null or booking_id = 'a3300000-0000-4000-8000-000000000001');
  update public.bookings set status = p_b1::public.booking_status, status_before_dispute = null, completed_at = null,
    arrival_source = null, boarded_at = null, at_pickup_at = null, absent_marked_at = null,
    driver_no_show_reported_at = null, pickup_code_at = null
  where id = 'a3300000-0000-4000-8000-000000000001';
  update public.trips set status = 'in_progress', boarding_at = null, started_at = p_dep, arrived_at = null,
    completed_at = null, arrival_source = null, seats_booked = 1
  where id = 'a2800000-0000-4000-8000-000000000001';
  insert into private.pickup_codes (booking_id, code, wrong_tries, last_client_event_id)
  values ('a3300000-0000-4000-8000-000000000001', '4821', 0, null)
  on conflict (booking_id) do update set code = '4821', wrong_tries = 0, last_client_event_id = null;
  set local session_replication_role = origin;
  perform pg_temp.move_t1(p_dep);
end;
$$;

-- 1. The shape (02 §6.4.5, §6.4.6; 03 §1.1; 08 §7): the code table is the server's alone.
select has_table('private', 'pickup_codes', 'private.pickup_codes exists');
select has_column('public', 'bookings', 'pickup_code_at', 'bookings.pickup_code_at exists');
select col_type_is('public', 'bookings', 'pickup_code_at', 'timestamp with time zone', 'it is a timestamptz');
select is((select c.relrowsecurity from pg_catalog.pg_class as c where c.oid = 'private.pickup_codes'::regclass), true,
  'RLS is on for private.pickup_codes');
select is((select count(*)::int from pg_catalog.pg_policies where schemaname = 'private' and tablename = 'pickup_codes'),
  0, 'with no policy');
select is(has_table_privilege(r, 'private.pickup_codes', p), false, r || ' has no ' || p || ' on private.pickup_codes')
from unnest(array['anon', 'authenticated', 'service_role']) as r,
  unnest(array['select', 'insert', 'update', 'delete']) as p;
select has_function('public', f, f || ' exists') from unnest(array['get_pickup_code', 'submit_pickup_code']) as f;
select is((select bool_and(p.prosecdef = (n.nspname = 'public') and p.proconfig = array['search_path=""'])
    from pg_catalog.pg_proc as p join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('public', 'get_pickup_code'), ('public', 'submit_pickup_code'),
      ('private', 'pickup_code_row'), ('private', 'new_pickup_code'), ('private', 'boarded_without_code'))), true,
  'the two RPCs are security definer, the inner steps run as their caller; all with an empty search_path');
select is(has_function_privilege('anon', f, 'execute'), false, 'anon may not execute ' || f)
from unnest(array['public.get_pickup_code(uuid)', 'public.submit_pickup_code(uuid, text, uuid)']) as f;
select is(has_function_privilege('authenticated', f, 'execute'), true, 'authenticated may execute ' || f)
from unnest(array['public.get_pickup_code(uuid)', 'public.submit_pickup_code(uuid, text, uuid)']) as f;
select is(has_function_privilege(r, f, 'execute'), false, r || ' may not execute ' || f)
from unnest(array['anon', 'authenticated', 'service_role']) as r,
  unnest(array['private.pickup_code_row(uuid)', 'private.new_pickup_code()',
    'private.boarded_without_code(public.bookings)']) as f;

-- 2. get_pickup_code (T-PC-1): the booking's passenger only, while the seat is live.
select pg_temp.fresh(now() + interval '1 day', 'confirmed');
select is(pg_temp.result_as('U-ACC', $$select public.get_pickup_code('a3300000-0000-4000-8000-000000000001')$$),
  jsonb_build_object('booking_id', 'a3300000-0000-4000-8000-000000000001', 'code', '4821', 'code_state', 'open',
    'tries_left', 5), 'the passenger reads their code: {booking_id, code, code_state, tries_left}');
select matches(pg_temp.run_as('U-DRV', $$select public.get_pickup_code('a3300000-0000-4000-8000-000000000001')$$),
  '^PT404:not_found$', 'the driver never reads it');
select matches(pg_temp.run_as('U-INV', $$select public.get_pickup_code('a3300000-0000-4000-8000-000000000001')$$),
  '^PT404:not_found$', 'nor another member');
select matches(pg_temp.run_as('U-CXL', $$select public.get_pickup_code('a3300000-0000-4000-8000-000000000002')$$),
  '^PT409:invalid_state$', 'a cancelled seat has no code to show: invalid_state');
-- A seat with no code yet gets one made by the server, kept for good.
delete from private.pickup_codes where booking_id = 'a3300000-0000-4000-8000-000000000001';
select matches(pg_temp.result_as('U-ACC', $$select public.get_pickup_code('a3300000-0000-4000-8000-000000000001')$$)
  ->> 'code', '^[0-9]{4}$', 'a new code is four digits');
select is(pg_temp.result_as('U-ACC', $$select public.get_pickup_code('a3300000-0000-4000-8000-000000000001')$$)
  ->> 'code', (select code from private.pickup_codes where booking_id = 'a3300000-0000-4000-8000-000000000001'),
  'and the same code is shown again');
select cmp_ok((select count(distinct private.new_pickup_code())::int from generate_series(1, 200)), '>', 150,
  'the codes are random (200 draws, over 150 distinct)');
select is((select bool_and(c ~ '^[0-9]{4}$') from (select private.new_pickup_code() as c
    from generate_series(1, 500)) as x), true, 'every draw is four digits, leading zeros kept');

-- 3. submit_pickup_code's guards (T-PC-2): the trip's driver, from the pickup − 15 min, while the trip runs.
select pg_temp.fresh(now() + interval '1 day', 'confirmed');
select matches(pg_temp.run_as('U-ACC', $$select public.submit_pickup_code('a3300000-0000-4000-8000-000000000001',
    '4821', 'c9000000-0000-4000-8000-000000000001')$$), '^PT404:not_found$', 'the passenger cannot submit');
select matches(pg_temp.run_as('U-INV', $$select public.submit_pickup_code('a3300000-0000-4000-8000-000000000001',
    '4821', 'c9000000-0000-4000-8000-000000000001')$$), '^PT404:not_found$', 'nor another member');
select matches(pg_temp.run_as('U-DRV', $$select public.submit_pickup_code('a3300000-0000-4000-8000-000000000001',
    '4821', null)$$), '^PT400:invalid_input$', 'no client_event_id: invalid_input');
select matches(pg_temp.run_as('U-DRV', $$select public.submit_pickup_code('a3300000-0000-4000-8000-000000000001',
    '48a1', 'c9000000-0000-4000-8000-000000000001')$$), '^PT400:invalid_input$', 'not four digits: invalid_input');
select matches(pg_temp.run_as('U-DRV', $$select public.submit_pickup_code('a3300000-0000-4000-8000-000000000001',
    '482', 'c9000000-0000-4000-8000-000000000001')$$), '^PT400:invalid_input$', 'three digits: invalid_input');
select is(pg_temp.tries(), 0::smallint, 'a malformed code costs no try');
select matches(pg_temp.run_as('U-DRV', $$select public.submit_pickup_code('a3300000-0000-4000-8000-000000000001',
    '4821', 'c9000000-0000-4000-8000-000000000001')$$), '^PT409:too_early$',
  'T1 departs tomorrow: before the pickup − 15 min, too_early');
select is(pg_temp.tries(), 0::smallint, 'a refused call costs no try');

-- 4. A matching code boards the seat by code (T-PC-3, BK-5).
select pg_temp.fresh(now() - interval '10 minutes', 'confirmed');
select is(pg_temp.submit('4821', 'c9000000-0000-4000-8000-000000000002') - 'pickup_code_at' - 'boarded_at',
  jsonb_build_object('booking_id', 'a3300000-0000-4000-8000-000000000001', 'status', 'boarded', 'matched', true,
    'tries_left', 5), 'the right code: {booking_id, status, matched, tries_left, pickup_code_at, boarded_at}');
select is((pg_temp.b1()).status::text, 'boarded', 'BK-5: B1 is boarded');
select is((pg_temp.b1()).pickup_code_at, now(), 'pickup_code_at is the match');
select is((pg_temp.b1()).boarded_at, now(), 'boarded_at too');
select is(pg_temp.events('boarded', 'driver_tap'), 1, 'one boarded event, the driver''s');
select is(pg_temp.submit('4821', 'c9000000-0000-4000-8000-000000000002') ->> 'matched', 'true', 'a replay: matched');
select is(pg_temp.events('boarded', 'driver_tap'), 1, 'and no second event');
select is(pg_temp.result_as('U-ACC', $$select public.get_pickup_code('a3300000-0000-4000-8000-000000000001')$$),
  jsonb_build_object('booking_id', 'a3300000-0000-4000-8000-000000000001', 'code', null, 'code_state', 'used',
    'tries_left', 5), 'once used, the code is no longer shown');

-- 5. Five wrong codes close it (T-PC-4); a wrong code is a result, not an error, so the try is kept.
select pg_temp.fresh(now() - interval '10 minutes', 'confirmed');
select is(pg_temp.submit('1111', 'c9000000-0000-4000-8000-000000000011') - 'pickup_code_at' - 'boarded_at',
  jsonb_build_object('booking_id', 'a3300000-0000-4000-8000-000000000001', 'status', 'confirmed', 'matched', false,
    'tries_left', 4), 'a wrong code: matched false, four tries left');
select is(pg_temp.tries(), 1::smallint, 'the wrong try is kept');
select is(pg_temp.submit('1111', 'c9000000-0000-4000-8000-000000000011') ->> 'tries_left', '4',
  'a replay of the same call costs no second try');
select is(pg_temp.submit('2222', 'c9000000-0000-4000-8000-000000000012') ->> 'tries_left', '3', 'three left');
select is(pg_temp.submit('3333', 'c9000000-0000-4000-8000-000000000013') ->> 'tries_left', '2', 'two left');
select is(pg_temp.submit('4444', 'c9000000-0000-4000-8000-000000000014') ->> 'tries_left', '1', 'one left');
select is(pg_temp.submit('5555', 'c9000000-0000-4000-8000-000000000015') ->> 'tries_left', '0', 'none left');
select matches(pg_temp.run_as('U-DRV', $$select public.submit_pickup_code('a3300000-0000-4000-8000-000000000001',
    '4821', 'c9000000-0000-4000-8000-000000000016')$$), '^PT409:invalid_state$',
  'after five wrong codes even the right one is refused: invalid_state');
select is(pg_temp.detail_as('U-DRV', $$select public.submit_pickup_code('a3300000-0000-4000-8000-000000000001',
    '4821', 'c9000000-0000-4000-8000-000000000016')$$),
  jsonb_build_object('field', 'pickup_code', 'state', 'locked', 'allowed', jsonb_build_array('open')),
  'its detail names the closed code');
select is(pg_temp.tries(), 5::smallint, 'the count stops at five');
select is((pg_temp.b1()).status::text, 'confirmed', 'B1 is still only confirmed');
select is((pg_temp.b1()).pickup_code_at, null, 'never boarded by code');
select is(pg_temp.result_as('U-ACC', $$select public.get_pickup_code('a3300000-0000-4000-8000-000000000001')$$)
  ->> 'code_state', 'locked', 'the passenger sees the code closed');
select is(pg_temp.result_as('U-ACC', $$select public.get_pickup_code('a3300000-0000-4000-8000-000000000001')$$)
  ->> 'code', null, 'and no code');
-- « Picked up without code »: the driver's mark_boarded still boards (BK-5), with no code.
select is(pg_temp.run_as('U-DRV', $$select public.mark_boarded('a3300000-0000-4000-8000-000000000001',
    'c2000000-0000-4000-8000-000000000021')$$), 'ok', 'the driver picks B1 up without code');
select is((pg_temp.b1()).status::text, 'boarded', 'B1 is boarded');
select is((pg_temp.b1()).pickup_code_at, null, 'but not by code');
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000021', null, '{}', true)$$), 'ok', 'U-DRV taps « Arrived »');
select is((pg_temp.b1()).status::text, 'completed', 'B1 is completed (BK-6)');
select is(pg_temp.verified('U-ACC'), null, 'T-VER-11: a seat boarded without code never verifies its passenger');

-- 6. « Picked up without code » first: the code can no longer board it (T-PC-5).
select pg_temp.fresh(now() - interval '10 minutes', 'confirmed');
select is(pg_temp.run_as('U-DRV', $$select public.mark_boarded('a3300000-0000-4000-8000-000000000001',
    'c2000000-0000-4000-8000-000000000031')$$), 'ok', 'the driver picks B1 up without code');
select matches(pg_temp.run_as('U-DRV', $$select public.submit_pickup_code('a3300000-0000-4000-8000-000000000001',
    '4821', 'c9000000-0000-4000-8000-000000000031')$$), '^PT409:invalid_state$',
  'the code after « Picked up without code »: invalid_state (it never verifies)');
select is(pg_temp.detail_as('U-DRV', $$select public.submit_pickup_code('a3300000-0000-4000-8000-000000000001',
    '4821', 'c9000000-0000-4000-8000-000000000031')$$) ->> 'state', 'boarded_without_code', 'its detail says why');
select is(pg_temp.result_as('U-ACC', $$select public.get_pickup_code('a3300000-0000-4000-8000-000000000001')$$)
  ->> 'code_state', 'locked', 'the passenger sees the code closed');
select matches(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000031')$$), '^PT409:invalid_state$',
  'and the driver who boarded them cannot then mark them absent');

-- 7. The passenger's « I'm on board » first: the code still boards it by code (T-PC-5).
select pg_temp.fresh(now() - interval '10 minutes', 'confirmed');
select is(pg_temp.run_as('U-ACC', $$select public.mark_boarded('a3300000-0000-4000-8000-000000000001',
    'c2000000-0000-4000-8000-000000000041')$$), 'ok', 'U-ACC taps « I''m on board »');
select is(pg_temp.result_as('U-ACC', $$select public.get_pickup_code('a3300000-0000-4000-8000-000000000001')$$)
  ->> 'code_state', 'open', 'their code is still open');
select is(pg_temp.submit('4821', 'c9000000-0000-4000-8000-000000000041') ->> 'matched', 'true',
  'the driver types it: matched');
select is((pg_temp.b1()).pickup_code_at, now(), 'B1 is now boarded by code');
select is(pg_temp.events('boarded', 'driver_tap') + pg_temp.events('boarded', 'passenger_tap'), 1,
  'with the passenger''s boarded event only (no second boarding)');
select matches(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000041')$$), '^PT409:invalid_state$',
  'a seat boarded by code cannot be marked absent');
select is(pg_temp.run_as('U-ACC', $$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001',
    'c7000000-0000-4000-8000-000000000041', null)$$), 'ok', 'U-ACC confirms their arrival');
select is((pg_temp.b1()).status::text, 'completed', 'B1 is completed (BK-6)');
select is(pg_temp.verified('U-ACC'), now(), 'T-VER-11: a seat boarded by code verifies its passenger at arrival');

-- 8. The gap closed (T-VER-12): a seat never boarded by code completes but earns nothing, by every path.
-- « I'm on board » alone, then « I've arrived safely ».
select pg_temp.fresh(now() - interval '10 minutes', 'confirmed');
select is(pg_temp.run_as('U-ACC', $$select public.mark_boarded('a3300000-0000-4000-8000-000000000001',
    'c2000000-0000-4000-8000-000000000051')$$), 'ok', 'U-ACC taps « I''m on board »');
-- On a started trip (a trip never started refuses a seat without its code: 88-arrived-needs-code).
set local session_replication_role = replica;
update public.trips set driver_started_at = departure_at where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select is(pg_temp.run_as('U-ACC', $$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001',
    'c7000000-0000-4000-8000-000000000051', null)$$), 'ok', 'and « I''ve arrived safely »');
select is((pg_temp.b1()).status::text, 'completed', 'B1 is completed');
select is(pg_temp.verified('U-ACC'), null, 'T-VER-12: the passenger''s own taps never verify');
-- A confirmed seat that nobody boarded, completed by the trip-level « Arrived ».
select pg_temp.fresh(now() - interval '10 minutes', 'confirmed');
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000052', null, '{}', true)$$), 'ok', 'U-DRV taps « Arrived »');
select is((pg_temp.b1()).status::text, 'completed', 'the confirmed seat is completed');
select is(pg_temp.verified('U-ACC'), null, 'T-VER-12: report_arrival never verifies a seat not boarded by code');
-- The same seat closed by the auto-close.
select pg_temp.fresh(now() - interval '10 minutes', 'confirmed');
select is(private.job_auto_close((pg_temp.t1()).planned_arrival_at + interval '121 minutes'), 1, 'the auto-close');
select is((pg_temp.b1()).status::text, 'completed', 'completes the confirmed seat');
select is(pg_temp.verified('U-ACC'), null, 'T-VER-12: job_auto_close never verifies a seat not boarded by code');
-- 24 h later the trip completes, and its driver earns nothing: nobody rode by code (T-VER-13).
select is(private.job_complete_trips((pg_temp.t1()).planned_arrival_at + interval '121 minutes' + interval '1 day'), 1,
  'the trip completes');
select is((pg_temp.t1()).status::text, 'completed', 'T1 is completed (TR-8)');
select is(pg_temp.verified('U-DRV'), null, 'T-VER-13: a drive with no seat boarded by code never verifies its driver');

-- 9. With the code, the same two paths verify (T-VER-11, T-VER-13).
select pg_temp.fresh(now() - interval '10 minutes', 'confirmed');
select is(pg_temp.submit('4821', 'c9000000-0000-4000-8000-000000000061') ->> 'matched', 'true', 'boarded by code');
select is(private.job_auto_close((pg_temp.t1()).planned_arrival_at + interval '121 minutes'), 1, 'the auto-close');
select is(pg_temp.verified('U-ACC'), (pg_temp.t1()).planned_arrival_at + interval '121 minutes',
  'T-VER-11: the auto-close verifies a seat boarded by code');
select is(private.job_complete_trips((pg_temp.t1()).planned_arrival_at + interval '121 minutes' + interval '1 day'), 1,
  'the trip completes');
select is(pg_temp.verified('U-DRV'), (pg_temp.t1()).planned_arrival_at + interval '121 minutes' + interval '1 day',
  'T-VER-13: a drive with a seat boarded by code verifies its driver at completed_at');

-- 10. « Absent » after the passenger's « I'm on board » opens a contest (T-PC-6, BK-13).
select pg_temp.fresh(now() - interval '20 minutes', 'confirmed');
select is(pg_temp.run_as('U-ACC', $$select public.mark_boarded('a3300000-0000-4000-8000-000000000001',
    'c2000000-0000-4000-8000-000000000071')$$), 'ok', 'U-ACC taps « I''m on board »');
select is(pg_temp.result_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000071')$$) - 'dispute_id',
  jsonb_build_object('booking_id', 'a3300000-0000-4000-8000-000000000001', 'status', 'disputed',
    'outcome', 'disputed'), 'the driver marks them absent: {outcome: disputed}');
select is((pg_temp.b1()).status::text, 'disputed', 'B1 is disputed');
select is((pg_temp.b1()).status_before_dispute::text, 'boarded', 'from boarded');
select is((pg_temp.b1()).absent_marked_at, now(), 'the claim''s time is kept');
select is(pg_temp.events('absent_marked', 'driver_tap'), 1, 'with its timeline event');
select is((select status::text || ':' || role::text from public.reliability_events
    where booking_id = 'a3300000-0000-4000-8000-000000000001' and kind = 'no_show'), 'disputed:passenger',
  'a passenger no-show mark, frozen for staff');
select is((select subject::text || ':' || opened_role::text from public.disputes
    where booking_id = 'a3300000-0000-4000-8000-000000000001' and status = 'open'), 'conflicting_no_show:system',
  'a system dispute on the conflicting claims');
select is(pg_temp.notes('U-ACC', 'contest.opened'), 1, 'the passenger is told');
select is((pg_temp.t1()).seats_booked, 0::smallint, 'the seat leaves the counter (as for every disputed seat)');
select is(pg_temp.result_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000071')$$) ->> 'status', 'disputed', 'a replay is returned as it is');
select is((select count(*)::int from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'), 1,
  'and opens nothing more');
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000071', null, '{}', true)$$), 'ok', 'U-DRV taps « Arrived »');
select is((pg_temp.b1()).status::text, 'disputed', 'the disputed seat waits for staff');
select is(pg_temp.verified('U-ACC'), null, 'and earns nothing');
-- Absent before the pickup + 5 min stays too_early, on a boarded seat too.
select pg_temp.fresh(now() - interval '10 minutes', 'confirmed');
select is(pg_temp.run_as('U-ACC', $$select public.mark_boarded('a3300000-0000-4000-8000-000000000001',
    'c2000000-0000-4000-8000-000000000081')$$), 'ok', 'U-ACC taps « I''m on board »');
select matches(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000081')$$), '^PT409:too_early$', 'Absent before the pickup + 5 min: too_early');

-- 11. A locked code takes nothing from the driver (student, 16 Dec 2026): after five wrong tries a confirmed seat
-- can still be marked absent, as before the pickup code.
select pg_temp.fresh(now() - interval '20 minutes', 'confirmed');
select pg_temp.submit(c, 'c9000000-0000-4000-8000-0000000000' || (90 + n)::text)
from unnest(array['1111', '2222', '3333', '4444', '5555']) with ordinality as w(c, n);
select is(pg_temp.result_as('U-ACC', $$select public.get_pickup_code('a3300000-0000-4000-8000-000000000001')$$)
  ->> 'code_state', 'locked', 'five wrong codes lock B1''s code');
select is(pg_temp.result_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000091')$$),
  jsonb_build_object('booking_id', 'a3300000-0000-4000-8000-000000000001', 'status', 'no_show',
    'outcome', 'no_show'), 'the driver still marks the confirmed seat absent: {outcome: no_show}');
select is((pg_temp.b1()).status::text, 'no_show', 'B1 is a no-show');
select is((select status::text || ':' || role::text from public.reliability_events
    where booking_id = 'a3300000-0000-4000-8000-000000000001' and kind = 'no_show'), 'pending:passenger',
  'with a passenger no-show mark open to contest');
select * from finish();
rollback;
