-- B38c part 2b-1, the driver contests a late arrival (design 03 §3.10 Contest, §3.12, §4.7 open_contest; 02 §6.8.2;
-- DS-10). open_contest('late_arrival') on the trip's pending mark: the trip's driver only, inside the 24 h window, the
-- reasons accident_or_emergency, road_closure, police_check and other; one trip-level dispute (no booking), the mark
-- 'disputed', the bookings untouched, no conversation held, staff told, passengers not. A second contest is refused,
-- also after a withdrawal; a withdrawal returns the mark; the 24 h job leaves a disputed mark alone; the wrap-up's
-- `late` carries the mark's status. The mark comes from the driver's real « Arrived » tap. Fictitious people only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(40);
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
delete from public.disputes where id = 'a3800000-0000-4000-8000-0000000000d1'; -- DP1, the matrix's planted contest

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

-- 1. The shape.
select ok(exists (select 1 from pg_catalog.pg_enum as e where e.enumtypid = 'public.dispute_subject'::regtype
    and e.enumlabel = 'late_arrival'), 'dispute_subject has late_arrival');
select is((select bool_and(p.proconfig = array['search_path=""']) from pg_catalog.pg_proc as p
    where p.pronamespace = 'private'::regnamespace and p.proname = 'open_late_contest'), true,
  'private.open_late_contest has an empty search_path');
select is(has_function_privilege(r, 'private.open_late_contest(uuid, timestamptz, uuid, uuid, text, text)', 'execute'),
  false, r || ' may not execute private.open_late_contest')
from unnest(array['anon', 'authenticated', 'service_role']) as r;

-- 2. A trip 16 minutes late: the driver's tap leaves a pending mark (part 1); B1 is completed.
select pg_temp.fresh(901);
do $$ begin perform pg_temp.tap(); end $$;
select is((pg_temp.mark()).status::text, 'pending', 'the tap left a pending mark');
select is(pg_temp.contest('U-ACC', 'other', null, 'c6000000-0000-4000-8000-0000000000f1'),
  'PT403:forbidden', 'the passenger does not contest a late arrival: forbidden');
select is(pg_temp.contest('U-REQ', 'other', null, 'c6000000-0000-4000-8000-0000000000f2'),
  'PT404:not_found', 'someone with no part in the trip: not_found');
select is(pg_temp.contest('U-DRV', 'i_was_there', null, 'c6000000-0000-4000-8000-0000000000f3'),
  'PT400:invalid_input', 'a no-show reason is not a late-arrival reason: invalid_input');
select is(pg_temp.contest('U-DRV', 'accident_or_emergency', repeat('a', 501), 'c6000000-0000-4000-8000-0000000000f4'),
  'PT400:invalid_input', 'a note over 500 characters: invalid_input');
select is(pg_temp.disputes('open') + pg_temp.disputes('withdrawn'), 0, 'nothing was opened by the refusals');

-- 3. The driver contests.
select is(pg_temp.contest('U-DRV', 'accident_or_emergency', 'A crash on the coastal road.',
    'c6000000-0000-4000-8000-0000000000a1'), 'ok', 'the driver contests the late arrival');
select is((select d.booking_id::text || d.opened_role::text || d.against_user_id::text
    from public.disputes as d where d.trip_id = 'a2800000-0000-4000-8000-000000000001' and d.subject::text = 'late_arrival'),
  null, 'a trip-level dispute: no booking, no other party (the concatenation is null)');
select is((select d.opened_by || ':' || d.opened_role || ':' || d.reason_code || ':' || d.note || ':' || d.status
    from public.disputes as d where d.subject::text = 'late_arrival'),
  pg_temp.uid('U-DRV') || ':driver:accident_or_emergency:A crash on the coastal road.:open', 'opened by the driver');
select is((select d.reliability_event_id from public.disputes as d where d.subject::text = 'late_arrival'),
  (pg_temp.mark()).id, 'it names the mark');
select is((select d.window_ends_at from public.disputes as d where d.subject::text = 'late_arrival'),
  (pg_temp.mark()).contest_until, 'its window is the mark''s');
select is((pg_temp.mark()).status::text, 'disputed', 'the mark is disputed');
select is((pg_temp.b1()).status::text, 'completed', 'the seat stays completed');
select is((select c.legal_hold from public.conversations as c where c.id = 'a3500000-0000-4000-8000-000000000001'),
  false, 'no conversation is held');
select is((select count(*)::int from public.arrival_events as e where e.trip_id = 'a2800000-0000-4000-8000-000000000001'
    and e.kind = 'contest_opened' and e.booking_id is null and e.source = 'driver_tap'), 1,
  'a trip-level contest_opened event');
select is(pg_temp.notes('MOD', 'staff.contest_new') + pg_temp.notes('ADM', 'staff.contest_new'), 2,
  'both staff members are told staff.contest_new');
select is(pg_temp.notes('U-ACC', 'contest.opened') + pg_temp.notes('U-DRV', 'contest.opened'), 0,
  'the passenger and the driver are not sent contest.opened');
select is(pg_temp.contest('U-DRV', 'accident_or_emergency', 'A crash on the coastal road.',
    'c6000000-0000-4000-8000-0000000000a1'), 'ok', 'a replay of the same request answers again');
select is(pg_temp.disputes('open'), 1, 'and opens nothing more');
select is(pg_temp.contest('U-DRV', 'other', null, 'c6000000-0000-4000-8000-0000000000a1'),
  'PT422:idempotency_key_reused', 'the same request id with other arguments: idempotency_key_reused');
select is(pg_temp.contest('U-DRV', 'other', null, 'c6000000-0000-4000-8000-0000000000a2'),
  'PT409:invalid_state', 'a second contest on the same mark: invalid_state');

-- 4. The wrap-up, and the 24 h job.
select is(pg_temp.result_as('U-DRV', $$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$$)
    #>> '{bookings,0,late,mark_status}', 'disputed', 'the wrap-up shows the mark as disputed');
select is(private.job_close_contest_windows((pg_temp.mark()).contest_until + interval '1 hour'), 0,
  'the 24 h job leaves a disputed mark alone');
select is((pg_temp.mark()).status::text, 'disputed', 'still disputed');

-- 5. A withdrawal returns the mark, and the contest cannot be opened again.
select is(pg_temp.run_as('U-DRV', format($$select public.withdraw_contest(%L)$$,
    (select d.id from public.disputes as d where d.subject::text = 'late_arrival' and d.status = 'open'))), 'ok',
  'the driver withdraws it');
select is((pg_temp.mark()).status::text || ':' || ((pg_temp.mark()).resolved_at is null), 'pending:true',
  'the mark waits again');
select is(pg_temp.disputes('withdrawn'), 1, 'the dispute is withdrawn');
select is(pg_temp.contest('U-DRV', 'other', null, 'c6000000-0000-4000-8000-0000000000a3'),
  'PT409:invalid_state', 'no second contest after a withdrawal: invalid_state');

-- 5b. limits.contests_per_week (08 §14.2; B47) covers the late-arrival contest too.
select pg_temp.fresh(901);
do $$ begin perform pg_temp.tap(); end $$;
do $$ begin perform private.rl_hit('open_contest', pg_temp.uid('U-DRV')::text, 100, interval '7 days'); end $$;
update public.app_settings set value = '1' where key = 'limits.contests_per_week';
select is(pg_temp.contest('U-DRV', 'other', null, 'c6000000-0000-4000-8000-0000000000f1'), 'PT429:rate_limited',
  'a late-arrival contest past limits.contests_per_week: rate_limited');
select is(pg_temp.disputes('open'), 0, 'and no contest is opened');
update public.app_settings set value = '5' where key = 'limits.contests_per_week';

-- 6. The window: past it, the mark is too late; an on-time trip has no mark.
select pg_temp.fresh(901);
do $$ begin perform pg_temp.tap(); end $$;
update public.reliability_events set contest_until = now() - interval '1 minute'
where kind::text = 'late_arrival' and trip_id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.contest('U-DRV', 'road_closure', null, 'c6000000-0000-4000-8000-0000000000b1'),
  'PT409:too_late', 'past contest_until (the job not run yet): too_late');
select is((pg_temp.detail_as('U-DRV', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'late_arrival', 'road_closure', null, 'c6000000-0000-4000-8000-0000000000b2')$$) ->> 'closed_at')::timestamptz,
  now() - interval '1 minute', 'its detail.closed_at is the window''s end');
update public.reliability_events set status = 'confirmed', resolved_at = now()
where kind::text = 'late_arrival' and trip_id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.contest('U-DRV', 'police_check', null, 'c6000000-0000-4000-8000-0000000000b3'),
  'PT409:too_late', 'a confirmed mark: too_late');
select pg_temp.fresh(300);
do $$ begin perform pg_temp.tap(); end $$;
select is(pg_temp.contest('U-DRV', 'police_check', null, 'c6000000-0000-4000-8000-0000000000b4'),
  'PT409:invalid_state', 'a trip that arrived on time has no mark: invalid_state');
select is(pg_temp.disputes('open'), 0, 'and no contest is open');

select * from finish();
rollback;
