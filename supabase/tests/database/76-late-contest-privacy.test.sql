-- B38c part 4 (02 §6.8.2, 08 §23; the student's decision of Tue 22 Dec 2026): the driver's reason and note of a
-- late-arrival contest are read by the driver and by staff, not by the trip's passengers. Passengers still see that
-- the mark is contested and its result (the wrap-up's mark_status); the member's export holds the contest only for the
-- driver; a trip-level contest that is not a late arrival stays readable by the trip's participants. Fictitious
-- people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(14);
set local search_path = "$user", public, extensions;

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
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.t1() returns public.trips
language sql stable as $$ select * from public.trips where id = 'a2800000-0000-4000-8000-000000000001' $$;
create function pg_temp.b1() returns public.bookings
language sql stable as $$ select * from public.bookings where id = 'a3300000-0000-4000-8000-000000000001' $$;

create temp table baseline as
select (select max(id) from public.arrival_events) as last_event,
  (select max(id) from public.reliability_events) as last_mark;
create temp table dp1 as select * from public.disputes where id = 'a3800000-0000-4000-8000-0000000000d1';
delete from public.disputes where id = 'a3800000-0000-4000-8000-0000000000d1'; -- DP1, the matrix's planted no-show contest (back in section 6)

-- T1 in progress since 20 minutes (so a tap now is plain, 03 §3.9), B1 confirmed and its pickup code typed (the
-- passenger's Verified milestone, DL-19), the promise p_late_s seconds before now(); nothing the file wrote.
create function pg_temp.fresh(p_late_s integer) returns void
language plpgsql as $$
declare
  d interval;
begin
  set local session_replication_role = replica;
  delete from public.arrival_events where id > (select last_event from baseline) or (booking_id is null
    and kind = 'arrived' and trip_id = 'a2800000-0000-4000-8000-000000000001'); -- and AE1, the planted tap
  delete from public.reliability_events where id > (select last_mark from baseline);
  delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
  delete from public.notifications;
  update public.profiles set verified_at = null where id in (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
  update public.trip_stops set status = 'pending'
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'done';
  update public.bookings set status = 'confirmed', status_before_dispute = null, completed_at = null,
    arrival_source = null, late_by_s = null, boarded_at = null, at_pickup_at = null, pickup_code_at = now()
  where id = 'a3300000-0000-4000-8000-000000000001';
  select now() - interval '20 minutes' - t.departure_at into d from public.trips as t
  where t.id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set status = 'in_progress', started_at = now() - interval '20 minutes', boarding_at = null,
    arrived_at = null, completed_at = null, arrival_source = null, late_status = null, late_by_s = null,
    seats_booked = 1, departure_at = departure_at + d, planned_arrival_at = planned_arrival_at + d,
    window_end_at = window_end_at + d, occurrence_date = ((departure_at + d) at time zone 'Asia/Beirut')::date,
    latest_arrival_at = now() - pg_catalog.make_interval(secs => p_late_s)
  where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trip_stops set planned_eta_at = planned_eta_at + d, promised_at = promised_at + d
  where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.bookings set window_start_at = window_start_at + d, window_end_at = window_end_at + d
  where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.ride_requests set expires_at = expires_at + d where trip_id = 'a2800000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end;
$$;
-- The driver's « Arrived » tap, now.
create function pg_temp.tap() returns text
language sql as $$ select pg_temp.run_as('U-DRV', $q$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
  null, 'driver_tap', 'c6000000-0000-4000-8000-0000000000e1', null)$q$) $$;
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
create function pg_temp.contest(p_code text, p_reason text, p_note text, p_key text) returns text
language sql as $$ select pg_temp.run_as(p_code, format($q$select public.open_contest('a3300000-0000-4000-8000-000000000001',
  'late_arrival', %L, %L, %L)$q$, p_reason, p_note, p_key)) $$;
create function pg_temp.mark() returns public.reliability_events
language sql stable as $$ select * from public.reliability_events
  where kind::text = 'late_arrival' and trip_id = 'a2800000-0000-4000-8000-000000000001' $$;
create function pg_temp.notes(p_code text, p_type text) returns integer
language sql stable as $$ select count(*)::int from public.notifications as n join tests.personas as p
  on p.user_id = n.user_id where p.code = p_code and n.type = p_type $$;
create function pg_temp.disputes(p_status text) returns integer
language sql stable as $$ select count(*)::int from public.disputes
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and subject::text = 'late_arrival' and status::text = p_status $$;


-- A staff call (aal2 by default): its jsonb answer, or {state, message} when it raises; effects kept.
create function pg_temp.staff(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.dispute() returns uuid
language sql stable as $$ select id from public.disputes
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and subject::text = 'late_arrival' and status = 'open' $$;
create function pg_temp.resolve(p_dispute uuid, p_decision text, p_status text, p_marks text, p_key text) returns jsonb
language sql as $$ select pg_temp.staff('MOD', format(
  'select public.admin_resolve_dispute(%L, %L, %L, null, %L::jsonb, %L, %L, %L)', p_dispute, p_decision, p_status,
  p_marks, 'The driver''s crash report matches the road closure.', null, p_key)) $$;
-- A late trip whose driver has contested it (16 minutes late).
create function pg_temp.contested() returns void
language plpgsql as $$
begin
  perform pg_temp.fresh(901);
  perform pg_temp.tap();
  perform pg_temp.run_as('U-DRV', $q$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'late_arrival', 'road_closure', 'The coastal road was shut.', gen_random_uuid())$q$);
end;
$$;
create function pg_temp.marks_arg(p_decision text) returns text
language sql stable as $$ select jsonb_build_array(jsonb_build_object('event_id', (pg_temp.mark()).id,
  'decision', p_decision))::text $$;

create function pg_temp.late_rows(p_code text, p_where text) returns bigint
language sql as $$ select (pg_temp.result_as(p_code, format(
  $q$select to_jsonb(count(*)) from public.disputes where subject::text = 'late_arrival' and %s$q$, p_where)))::bigint $$;
create function pg_temp.wrap(p_code text) returns jsonb
language sql as $f$ select pg_temp.result_as(p_code,
  $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$) $f$;
create function pg_temp.export(p_code text) returns jsonb
language sql as $$ select private.export_data(pg_temp.uid(p_code)) -> 'disputes' $$;

-- 1. A driver contests a late arrival; the seated passenger reads neither the row nor the text.
select pg_temp.contested();
select is(pg_temp.late_rows('U-ACC', 'true'), 0::bigint, 'the seated passenger reads no late-arrival contest');
select is(pg_temp.late_rows('U-ACC', 'note is not null or reason_code is not null'), 0::bigint,
  'so neither its note nor its reason');
select is(pg_temp.late_rows('U-CXL', 'true'), 0::bigint, 'nor does the passenger who cancelled');
select is(pg_temp.result_as('U-DRV', $q$select to_jsonb(d.note) from public.disputes as d
    where d.subject::text = 'late_arrival'$q$) #>> '{}', 'The coastal road was shut.',
  'the driver still reads their own note');
select is(pg_temp.result_as('U-DRV', $q$select to_jsonb(d.reason_code) from public.disputes as d
    where d.subject::text = 'late_arrival'$q$) #>> '{}', 'road_closure', 'and their reason');
select is(pg_temp.staff('MOD', format($q$select public.admin_get_dispute(%L)$q$, pg_temp.dispute())) ->> 'note',
  'The coastal road was shut.', 'staff read it through the console read');

-- 2. The passenger still sees that the mark is contested, and its result.
select is(pg_temp.wrap('U-ACC') #>> '{bookings,0,late,mark_status}', 'disputed', 'the passenger sees the mark is contested');
select is(pg_temp.resolve(pg_temp.dispute(), 'uphold', null, pg_temp.marks_arg('confirm'),
    'c4200000-0000-4000-8000-0000000000f1') ->> 'status', 'decided', 'staff uphold it');
select is(pg_temp.wrap('U-ACC') #>> '{bookings,0,late,mark_status}', 'confirmed', 'the passenger sees the result');

-- 3. The member's export: the contest is the driver's, with their text, and not the passenger's.
select is(jsonb_array_length(pg_temp.export('U-ACC')), 0, 'the passenger''s export holds no late-arrival contest');
select is(pg_temp.export('U-DRV') -> 0 ->> 'note', 'The coastal road was shut.', 'the driver''s export holds it with the note');
select is(pg_temp.export('U-DRV') -> 0 ->> 'as', 'opener', 'as the opener');

-- 4. A trip-level contest that is not a late arrival stays readable by the trip's participants, and not by others.
insert into public.disputes (subject, trip_id, booking_id, opened_by, opened_role, against_user_id, reason_code,
  note, window_ends_at)
values ('interrupted_trip', 'a2800000-0000-4000-8000-000000000001', null, null, 'driver', null, 'other', null,
  now() + interval '1 day');
select is((pg_temp.result_as('U-ACC', $q$select to_jsonb(count(*)) from public.disputes where subject::text = 'interrupted_trip'$q$))::bigint,
  1::bigint, 'a system-opened trip-level contest is still read by the seated passenger');
select is((pg_temp.result_as('U-CXL', $q$select to_jsonb(count(*)) from public.disputes where subject::text = 'interrupted_trip'$q$))::bigint,
  0::bigint, 'and not by one who left the trip');

select * from finish();
