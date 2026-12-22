-- B38c part 2b-2, a staff member decides a late-arrival contest (design 03 §3.12 Resolution, §3.10; 06 §9.4 Decision;
-- DS-10). admin_resolve_dispute on a trip-level late_arrival contest: uphold confirms the mark, void voids it, no
-- booking state (p_booking_status null), the marks must list exactly the disputed mark; only the driver is told.
-- admin_get_dispute lists that mark in pending_marks with its minutes. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(28);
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

-- 1. The read: the disputed mark is the pending mark of the decision.
select pg_temp.contested();
select is(pg_temp.staff('MOD', format($q$select public.admin_get_dispute(%L)$q$, pg_temp.dispute())) #> '{pending_marks}',
  jsonb_build_array(jsonb_build_object('event_id', (pg_temp.mark()).id, 'role', 'driver')),
  'admin_get_dispute lists the disputed late mark');
select is(pg_temp.staff('MOD', format($q$select public.admin_get_dispute(%L)$q$, pg_temp.dispute())) #>> '{reliability_event,minutes_late}',
  '16', 'with its minutes late');
select is(pg_temp.staff('MOD', format($q$select public.admin_get_dispute(%L)$q$, pg_temp.dispute())) -> 'booking',
  'null'::jsonb, 'and no booking');

-- 2. Refusals.
select is(pg_temp.resolve(pg_temp.dispute(), 'uphold', 'completed', pg_temp.marks_arg('confirm'),
    'c4200000-0000-4000-8000-0000000000e1') ->> 'message', 'invalid_input',
  'a booking state on a trip-level contest: invalid_input');
select is(pg_temp.resolve(pg_temp.dispute(), 'uphold', null, '[]', 'c4200000-0000-4000-8000-0000000000e2') ->> 'message',
  'invalid_input', 'marks that do not list the disputed mark: invalid_input');
select is(pg_temp.resolve(pg_temp.dispute(), 'uphold', null, pg_temp.marks_arg('void'),
    'c4200000-0000-4000-8000-0000000000e3') ->> 'message', 'invalid_input', 'the wrong answer for the mark: invalid_input');
select is(pg_temp.resolve(pg_temp.dispute(), 'passenger_absent', null, pg_temp.marks_arg('void'),
    'c4200000-0000-4000-8000-0000000000e4') ->> 'message', 'invalid_input', 'a no-show decision: invalid_input');
select is(pg_temp.staff('U-DRV', format(
    'select public.admin_resolve_dispute(%L, ''uphold'', null, null, %L::jsonb, %L, null, gen_random_uuid())',
    pg_temp.dispute(), pg_temp.marks_arg('confirm'), 'A reason long enough to pass.')) ->> 'state', 'PT403',
  'a member who is no staff cannot decide');
select is((pg_temp.mark()).status::text, 'disputed', 'nothing changed by the refusals');

-- 3. Uphold: the mark is confirmed and the driver is told, nobody else.
select is(pg_temp.resolve(pg_temp.dispute(), 'uphold', null, pg_temp.marks_arg('confirm'),
    'c4200000-0000-4000-8000-0000000000e5') ->> 'status', 'decided', 'uphold decides the contest');
select is((pg_temp.mark()).status::text || ':' || ((pg_temp.mark()).resolved_at is not null), 'confirmed:true',
  'the mark is confirmed');
select is((select d.status::text || ':' || d.decision::text from public.disputes as d
    where d.trip_id = 'a2800000-0000-4000-8000-000000000001' and d.subject::text = 'late_arrival'), 'decided:uphold',
  'the dispute is decided');
select is((pg_temp.mark()).resolved_by, pg_temp.uid('MOD'), 'the mark records who decided it');
select is((pg_temp.b1()).status::text, 'completed', 'the seat is untouched');
select is(pg_temp.notes('U-DRV', 'contest.resolved'), 1, 'the driver is told');
select is((select n.ctx ->> 'outcome' from public.notifications as n where n.type = 'contest.resolved'
    and n.user_id = pg_temp.uid('U-DRV')), 'not_accepted', 'not accepted');
select is(pg_temp.notes('U-ACC', 'contest.resolved'), 0, 'the passenger is not told');
select is((select count(*)::int from private.audit_log as a where a.action = 'dispute.resolve'
    and a.entity_id = (select d.id::text from public.disputes as d where d.subject::text = 'late_arrival')), 1,
  'one dispute.resolve audit row');
select is(pg_temp.resolve((select d.id from public.disputes as d where d.subject::text = 'late_arrival'), 'void', null,
    '[]', 'c4200000-0000-4000-8000-0000000000e6') ->> 'message', 'invalid_state', 'a decided contest is final');
select is(pg_temp.resolve((select d.id from public.disputes as d where d.subject::text = 'late_arrival'), 'uphold', null,
    pg_temp.marks_arg('confirm'), 'c4200000-0000-4000-8000-0000000000e5') ->> 'status', 'decided',
  'the same request replays its answer');

-- 4. Void: the mark is voided and the driver is told it was accepted; the wrap-up no longer shows a mark.
select pg_temp.contested();
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('MOD'));
select is(pg_temp.resolve(pg_temp.dispute(), 'void', null, pg_temp.marks_arg('void'),
    'c4200000-0000-4000-8000-0000000000e7') ->> 'status', 'decided', 'void decides the contest');
select is((pg_temp.mark()).status::text, 'voided', 'the mark is voided');
select is((select n.ctx ->> 'outcome' from public.notifications as n where n.type = 'contest.resolved'
    and n.user_id = pg_temp.uid('U-DRV') order by n.created_at desc limit 1), 'accepted',
  'accepted, and the driver still gets it although the driver blocked the moderator');
delete from public.blocks where blocker_id = pg_temp.uid('U-DRV') and blocked_id = pg_temp.uid('MOD');
select is(pg_temp.result_as('U-DRV', $$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$$)
    #>> '{bookings,0,late,mark}', 'false', 'the wrap-up shows no mark any more');

-- 5. The opener's account is gone (opened_by null): staff can still decide it.
select pg_temp.contested();
update public.disputes set opened_by = null where subject::text = 'late_arrival' and status = 'open';
select is(pg_temp.resolve(pg_temp.dispute(), 'void', null, pg_temp.marks_arg('void'),
    'c4200000-0000-4000-8000-0000000000e8') ->> 'status', 'decided', 'a contest whose opener is deleted can be decided');

-- 6. The old paths keep their rules: a real open no-show contest (DP1) still needs its booking state, and a staff
-- member who is a party to a late contest cannot decide it.
insert into public.disputes select * from dp1;
select is(pg_temp.staff('MOD', format(
    'select public.admin_resolve_dispute(%L, ''uphold'', null, null, ''[]''::jsonb, %L, null, gen_random_uuid())',
    'a3800000-0000-4000-8000-0000000000d1', 'A reason long enough to pass.')) ->> 'message', 'invalid_input',
  'a booking state is still required for a no-show contest');
select is(pg_temp.staff('MOD', format(
    'select public.admin_resolve_dispute(%L, ''uphold'', null, null, ''[]''::jsonb, %L, null, gen_random_uuid())',
    gen_random_uuid(), 'A reason long enough to pass.')) ->> 'message', 'invalid_input',
  'and for an unknown dispute (before it is even read)');
select pg_temp.contested();
update public.trips set driver_id = pg_temp.uid('MOD') where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.resolve(pg_temp.dispute(), 'void', null, pg_temp.marks_arg('void'),
    'c4200000-0000-4000-8000-0000000000e9') ->> 'message', 'self_action_forbidden',
  'a moderator who is the trip''s driver may not decide a late contest');

select * from finish();
rollback;
