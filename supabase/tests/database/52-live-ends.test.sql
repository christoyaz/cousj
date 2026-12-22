-- B38a part 2 (EB2), the ends of live sharing (design 03 §3.16, §4.7 TR-3, T-START-1; 08 L-5, PT-LIVE-04, AC-09, AC-10):
-- every stop rule ends the trip's active session with its reason, decided from the transaction's final state
-- (the deferred triggers of private.live_ends_trip and private.live_ends_booking); a roster change, a block and the
-- kill switch end it too; start_trip sets driver_started_at once; the flag is on as shipped (B38a switch-on). EB3 adds live.started (a new
-- session tells the passengers with a live seat) and B47's fourth check (a session past its expiry).
-- LS1 is T1's active session (fixture); U-DRV drives T1, U-ACC (booking B1) holds a confirmed seat, U-CXL (B2) a
-- cancelled one. The triggers are deferred to the commit: pg_temp.settle() fires them as the commit would, after the
-- statement under test. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(106);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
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
-- Puts rows back by hand between cases (as the owner, with the status triggers off: no transition writes this).
create function pg_temp.reset(p_sql text) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;
-- Fires the deferred triggers now, as the commit would (the rule under test has run in its own statement).
create function pg_temp.settle() returns void
language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
end;
$$;
-- T1 running: started by the driver's tap, departed 30 minutes ago, LS1 active again for two hours.
create function pg_temp.t1_running() returns void
language plpgsql as $$
begin
  perform pg_temp.reset($q$ update public.trips set status = 'in_progress', started_at = now(), driver_started_at = now(),
      seats_booked = 1, cancelled_at = null, cancelled_by = null, cancel_reason_code = null, completed_at = null,
      arrived_at = null, arrival_source = null,
      departure_at = now() - interval '30 minutes', latest_arrival_at = now() + interval '40 minutes',
      planned_arrival_at = now() + interval '35 minutes', window_end_at = now() + interval '100 minutes'
    where id = 'a2800000-0000-4000-8000-000000000001' $q$);
  perform pg_temp.reset($q$ delete from public.arrival_events where trip_id = 'a2800000-0000-4000-8000-000000000001' $q$);
  perform pg_temp.reset($q$ delete from public.live_sessions where id <> 'a3a00000-0000-4000-8000-000000000001' $q$);
  perform pg_temp.reset($q$ update public.live_sessions set ended_at = null, end_reason = null, started_at = now(),
      expires_at = now() + interval '2 hours' where id = 'a3a00000-0000-4000-8000-000000000001' $q$);
  perform pg_temp.reset($q$ update public.bookings set status = 'confirmed', cancelled_at = null, completed_at = null,
      arrival_source = null where id = 'a3300000-0000-4000-8000-000000000001' $q$);
end;
$$;
create function pg_temp.ls1() returns text
language sql stable as $$
  select coalesce(s.end_reason::text, 'active') from public.live_sessions as s where s.id = 'a3a00000-0000-4000-8000-000000000001' $$;
-- What a persona reads of a probe row on a topic, as Realtime's join check does (49-live-topic's helper).
create function pg_temp.reads(p_code text, p_topic text) returns text
language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  begin
    insert into realtime.messages (topic, extension, event, payload, private)
    values (p_topic, 'broadcast', 'probe', '{}', true);
    perform tests.authenticate_as(p_code);
    perform pg_catalog.set_config('realtime.topic', p_topic, true);
    raise exception using errcode = 'P0U01', message = (
      select count(*)::text from realtime.messages as m
      where m.topic = p_topic and m.extension = 'broadcast' and m.event = 'probe');
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  return case when v_state = 'P0U01' then v_message else v_state end;
end;
$$;

-- What a persona's client send does, as Realtime's write check does (49-live-topic's helper): 'ok' or the SQLSTATE.
create function pg_temp.sends(p_code text, p_topic text) returns text
language plpgsql as $$
declare
  v_state text;
begin
  begin
    perform tests.authenticate_as(p_code);
    perform pg_catalog.set_config('realtime.topic', p_topic, true);
    insert into realtime.messages (topic, extension, event, payload, private)
    values (p_topic, 'broadcast', 'pos', '{}', true);
    raise exception using errcode = 'P0U01', message = 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  return case when v_state = 'P0U01' then 'ok' else v_state end;
end;
$$;

-- 1. The shape: the helper and the trigger functions are the owner's; the four triggers exist, the two on trips and
-- bookings deferred to the commit (so the reason is read from the final state).
select is((select bool_and(p.prosecdef and p.proconfig = array['search_path=""']) from pg_catalog.pg_proc as p
    where p.oid in ('private.end_live_sessions(uuid, public.live_end_reason, timestamptz)'::regprocedure,
      'private.live_stop_reason(uuid)'::regprocedure, 'private.live_ends_trip()'::regprocedure, 'private.live_ends_booking()'::regprocedure,
      'private.live_ends_block()'::regprocedure, 'private.live_ends_switch()'::regprocedure)), true,
  'all SECURITY DEFINER with an empty search_path');
select is(has_function_privilege(r, f, 'execute'), false, r || ' may not execute ' || f)
from unnest(array['anon', 'authenticated', 'service_role']) as r,
  unnest(array['private.end_live_sessions(uuid, public.live_end_reason, timestamptz)', 'private.live_stop_reason(uuid)',
    'private.live_ends_trip()',
    'private.live_ends_booking()', 'private.live_ends_block()', 'private.live_ends_switch()']) as f;
select is((select array_agg(t.tgname::text order by t.tgname) from pg_catalog.pg_trigger as t
    where not t.tgisinternal and t.tgname like 'live\_ends\_%'),
  array['live_ends_block', 'live_ends_booking', 'live_ends_switch', 'live_ends_trip'], 'the four triggers exist');
select is((select array_agg(t.tgname::text order by t.tgname) from pg_catalog.pg_trigger as t
    where not t.tgisinternal and t.tgname like 'live\_ends\_%' and t.tgdeferrable and t.tginitdeferred),
  array['live_ends_booking', 'live_ends_trip'], 'trips and bookings are deferred to the commit');

-- 2. The flag is on as shipped (74-live-switch-on); the kill-switch case below turns it off and on as the owner.
select is(private.feature('live_location'), true, 'features.live_location is on as shipped');

-- 3. private.end_live_sessions: ends the trip's active session only, once, with the reason; a trip with none: 0.
select pg_temp.t1_running();
select is(private.end_live_sessions('a2800000-0000-4000-8000-000000000002', 'cap', now()), 0, 'a trip with no session: 0');
select is(private.end_live_sessions('a2800000-0000-4000-8000-000000000001', 'cap', now()), 1, 'T1: its one active session ends');
select is(pg_temp.ls1(), 'cap', 'with the reason given');
select is(private.end_live_sessions('a2800000-0000-4000-8000-000000000001', 'trip_completed', now()), 0, 'a second call: 0');
select is(pg_temp.ls1(), 'cap', 'and the first reason stands');

-- 4. The trip-level « Arrived » ends it with campus_reached (03 §3.16), decided at the commit; the seat before that
-- (deferred) is no roster change.
select pg_temp.t1_running();
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null, 'driver_tap',
  'a1000000-0000-4000-8000-0000000000a1', now(), '{}', true)$$), 'ok', 'U-DRV taps Arrived');
select is(pg_temp.ls1(), 'active', 'until the commit the session is still active (deferred)');
select pg_temp.settle();
select is(pg_temp.ls1(), 'campus_reached', 'at the commit: campus_reached, not roster_changed');
select is((select status::text from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), 'arrived', 'the trip arrived');
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '0', 'PT-LIVE-01: after the end, the join is refused');

-- 4b. On a from_campus trip the trip-level tap is the last drop-off (08 L-5: it ends when the last passenger is
-- dropped off), not an arrival at the campus.
select pg_temp.t1_running();
select pg_temp.reset($$ update public.trips set direction = 'from_campus', latest_arrival_at = null where id = 'a2800000-0000-4000-8000-000000000001' $$);
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null, 'driver_tap',
  'a1000000-0000-4000-8000-0000000000b1', now(), '{}', true)$$), 'ok', 'U-DRV taps Arrived on a from_campus trip');
select pg_temp.settle();
select is(pg_temp.ls1(), 'last_dropoff', 'from_campus: last_dropoff, not campus_reached');
select pg_temp.reset($$ update public.trips set direction = 'to_campus', latest_arrival_at = now() + interval '40 minutes' where id = 'a2800000-0000-4000-8000-000000000001' $$);

-- 5. The last drop-off (a list): last_dropoff.
select pg_temp.t1_running();
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
  array['a3300000-0000-4000-8000-000000000001']::uuid[], 'driver_tap', 'a1000000-0000-4000-8000-0000000000a2', now(), '{}',
  true)$$), 'ok', 'U-DRV drops off the only seat');
select pg_temp.settle();
select is(pg_temp.ls1(), 'last_dropoff', 'last_dropoff');
select is((select status::text from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), 'arrived', 'the trip arrived');

-- 6. The passenger's « I've arrived safely » on the last seat: last_dropoff too.
select pg_temp.t1_running();
select is(pg_temp.run_as('U-ACC', $$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001',
  'a1000000-0000-4000-8000-0000000000a3', now())$$), 'ok', 'U-ACC confirms the arrival');
select pg_temp.settle();
select is(pg_temp.ls1(), 'last_dropoff', 'last_dropoff');

-- 7. An interrupt (TR-7) ends it with trip_cancelled, for the seat's cancelled reason and for a dispute alike.
select pg_temp.t1_running();
select is(pg_temp.run_as('U-DRV', $$select public.interrupt_trip('a2800000-0000-4000-8000-000000000001', 'other', null,
  'a1000000-0000-4000-8000-0000000000a4')$$), 'ok', 'U-DRV interrupts (other)');
select pg_temp.settle();
select is(pg_temp.ls1(), 'trip_cancelled', 'trip_cancelled');
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '0', 'the cancelled passenger reads nothing');

-- 8. Any other cancel of a running trip (a system path writes the status itself) and a completion end it as well.
select pg_temp.t1_running();
update public.trips set status = 'cancelled', cancelled_at = now(), cancelled_by = 'system'
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.ls1(), 'active', 'a direct cancel: deferred too');
select pg_temp.settle();
select is(pg_temp.ls1(), 'trip_cancelled', 'a trip cancelled by the system: trip_cancelled');
select pg_temp.t1_running();
select pg_temp.reset($$ update public.trips set status = 'arrived', arrived_at = now(), arrival_source = 'cron'
  where id = 'a2800000-0000-4000-8000-000000000001' $$);
update public.trips set status = 'completed', completed_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
select pg_temp.settle();
select is(pg_temp.ls1(), 'trip_completed', 'a completed trip with a session left: trip_completed');
select pg_temp.t1_running();
select pg_temp.settle();
select is(pg_temp.ls1(), 'active', 'a settle with no change of state ends nothing');

-- 9. A roster change (PT-LIVE-04, AC-10): a seat that leaves the live set ends the session with roster_changed.
select pg_temp.t1_running();
update public.bookings set status = 'cancelled_by_driver', cancelled_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
select pg_temp.settle();
select is(pg_temp.ls1(), 'roster_changed', 'PT-LIVE-04: a cancelled seat ends the session with roster_changed');
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '0', 'and the old topic refuses U-ACC');
-- The driver's app starts a new session on a new topic; the cancelled passenger is refused there.
select pg_temp.reset($$ update public.app_settings set value = 'true'::jsonb where key = 'features.live_location' $$);
select is(pg_temp.run_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$), 'ok',
  'U-DRV starts a new session');
select is((select count(*)::int from public.live_sessions where trip_id = 'a2800000-0000-4000-8000-000000000001' and ended_at is null),
  1, 'one active session');
select is(pg_temp.reads('U-ACC', 'live:' || (select s.id::text from public.live_sessions as s
    where s.trip_id = 'a2800000-0000-4000-8000-000000000001' and s.ended_at is null)), '0',
  'PT-LIVE-04: the new topic refuses the cancelled passenger');
select is(pg_temp.reads('U-DRV', 'live:' || (select s.id::text from public.live_sessions as s
    where s.trip_id = 'a2800000-0000-4000-8000-000000000001' and s.ended_at is null)), '1', 'and the driver joins it');
select pg_temp.reset($$ update public.app_settings set value = 'false'::jsonb where key = 'features.live_location' $$);

-- A seat dropped off while another is still on board: the dropped passenger is revoked, the trip runs on.
select pg_temp.t1_running();
select pg_temp.reset($$ update public.bookings set status = 'confirmed', cancelled_at = null
  where id = 'a3300000-0000-4000-8000-000000000002' $$);
update public.bookings set status = 'completed', completed_at = now(), arrival_source = 'driver_tap'
where id = 'a3300000-0000-4000-8000-000000000001';
select pg_temp.settle();
select is(pg_temp.ls1(), 'roster_changed', 'a seat dropped off, another still live: roster_changed');
select is((select status::text from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), 'in_progress', 'the trip runs on');
-- A seat that was never live ends nothing (the cancelled seat B2 moves to another non-live status).
select pg_temp.t1_running();
select pg_temp.reset($$ update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
  where id = 'a3300000-0000-4000-8000-000000000002' $$);
update public.bookings set status = 'cancelled_by_passenger' where id = 'a3300000-0000-4000-8000-000000000002';
select pg_temp.settle();
select is(pg_temp.ls1(), 'active', 'a seat that was not live changes nothing');

-- 10. A block between the driver and a live passenger, either way, ends it (the pair must not see each other).
select pg_temp.t1_running();
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-REQ'), pg_temp.uid('U-UNR'));
select is(pg_temp.ls1(), 'active', 'a block between two strangers to the trip: nothing');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select is(pg_temp.ls1(), 'roster_changed', 'the passenger blocks the driver: roster_changed');
select pg_temp.t1_running();
delete from public.blocks where blocker_id = pg_temp.uid('U-ACC');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is(pg_temp.ls1(), 'roster_changed', 'the driver blocks the passenger: roster_changed');
select pg_temp.t1_running();
delete from public.blocks where blocker_id = pg_temp.uid('U-DRV');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-CXL'));
select is(pg_temp.ls1(), 'active', 'the driver blocks someone with no live seat: nothing');

-- 11. The kill switch (06 §9.10): turning the flag off ends every active session at once with switched_off.
select pg_temp.t1_running();
update public.app_settings set value = 'true'::jsonb where key = 'features.live_location';
select is(pg_temp.ls1(), 'active', 'the flag turned on ends nothing');
update public.app_settings set value = 'false'::jsonb where key = 'features.live_location';
select is(pg_temp.ls1(), 'switched_off', 'the flag turned off: switched_off');
select is((select count(*)::int from public.live_sessions where ended_at is null), 0, 'and no session is left active');

-- 12. start_trip (TR-3, T-START-1): the driver's tap sets driver_started_at once and sends trip.started once; the
-- clock's start sends nothing and a later tap on that running trip sets both with no change of state.
create temp table marks0 as select count(*)::int as c from public.reliability_events
where trip_id = 'a2800000-0000-4000-8000-000000000001';
select pg_temp.reset($$ update public.trips set status = 'scheduled', started_at = null, driver_started_at = null
  where id = 'a2800000-0000-4000-8000-000000000001' $$);
select pg_temp.reset($$ update public.trips set departure_at = now() + interval '5 minutes' where id = 'a2800000-0000-4000-8000-000000000001' $$);
select pg_temp.reset($$ delete from public.notifications where type = 'trip.started' $$);
select is(pg_temp.run_as('U-DRV', $$select public.start_trip('a2800000-0000-4000-8000-000000000001')$$), 'ok', 'the first tap');
select isnt((select driver_started_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), null,
  'sets driver_started_at');
select is((select count(*)::int from public.notifications where type = 'trip.started'), 1, 'and sends trip.started once');
select pg_temp.reset($$ update public.trips set driver_started_at = now() - interval '1 minute'
  where id = 'a2800000-0000-4000-8000-000000000001' $$);
select is(pg_temp.run_as('U-DRV', $$select public.start_trip('a2800000-0000-4000-8000-000000000001')$$), 'ok', 'a repeat tap');
select is((select driver_started_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001'),
  (select driver_started_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001' and driver_started_at < now()),
  'changes driver_started_at not');
select is((select count(*)::int from public.notifications where type = 'trip.started'), 1, 'and tells nobody again');
-- The clock started the trip at the departure: no driver_started_at, no push.
select pg_temp.reset($$ update public.trips set status = 'in_progress', started_at = now(), driver_started_at = null,
  departure_at = now() - interval '2 minutes' where id = 'a2800000-0000-4000-8000-000000000001' $$);
select pg_temp.reset($$ delete from public.notifications where type = 'trip.started' $$);
select is((select count(*)::int from public.notifications where type = 'trip.started'), 0, 'the clock sent nothing');
select is(pg_temp.run_as('U-DRV', $$select public.start_trip('a2800000-0000-4000-8000-000000000001')$$), 'ok',
  'a late tap on the clock-started trip');
select isnt((select driver_started_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), null,
  'sets driver_started_at');
select is((select count(*)::int from public.notifications where type = 'trip.started'), 1, 'sends trip.started once');
select is((select status::text from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), 'in_progress',
  'with no change of state');
select is((select count(*)::int from public.reliability_events where trip_id = 'a2800000-0000-4000-8000-000000000001'),
  (select c from pg_temp.marks0), 'and no mark');
select is(pg_temp.run_as('U-DRV', $$select public.start_trip('a2800000-0000-4000-8000-000000000001')$$), 'ok', 'a repeat');
select is((select count(*)::int from public.notifications where type = 'trip.started'), 1, 'tells nobody again');

-- 13. Defence in depth for new joins and sends (security audit F1): the topic helpers also ask that the kill switch is
-- on and the session's trip is in progress, so a session the triggers somehow missed still fails closed.
select pg_temp.t1_running();
select pg_temp.reset($$ update public.app_settings set value = 'false'::jsonb where key = 'features.live_location' $$);
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '0', 'flag off: the passenger joins nothing');
select is(pg_temp.reads('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), '0', 'flag off: the driver joins nothing');
select is(pg_temp.sends('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), '42501', 'flag off: the driver sends nothing');
select pg_temp.reset($$ update public.app_settings set value = 'true'::jsonb where key = 'features.live_location' $$);
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '1', 'flag on, trip running: the passenger joins');
select is(pg_temp.reads('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), '1', 'and the driver joins');
select is(pg_temp.sends('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), 'ok', 'and the driver sends');
select is(pg_temp.sends('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '42501', 'a passenger never sends (PT-LIVE-03)');
select pg_temp.reset($$ update public.trips set status = 'arrived', arrived_at = now(), arrival_source = 'driver_tap'
  where id = 'a2800000-0000-4000-8000-000000000001' $$);
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '0',
  'the trip arrived and the session row is (as if the trigger missed it) still active: the passenger joins nothing');
select is(pg_temp.reads('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), '0', 'the driver joins nothing');
select is(pg_temp.sends('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), '42501', 'and sends nothing');
select pg_temp.reset($$ update public.trips set status = 'cancelled', cancelled_at = now()
  where id = 'a2800000-0000-4000-8000-000000000001' $$);
select is(pg_temp.sends('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), '42501', 'a cancelled trip: the driver sends nothing');
select pg_temp.reset($$ update public.app_settings set value = 'false'::jsonb where key = 'features.live_location' $$);

-- 14. Nothing here stores a position (T-GEO-1): no coordinate-like column was added to live_sessions.
select is((select count(*)::int from information_schema.columns as c
    where c.table_schema = 'public' and c.table_name = 'live_sessions'
      and (c.udt_name in ('geography', 'geometry') or c.column_name ~ '^(lat|lng|lon|coord)')), 0,
  'T-GEO-1: still no coordinate column');

-- 15. live.started (03 §3.20): the passengers with a live seat are told in-app when a session starts; a repeat start
-- returns the session and tells nobody again.
select pg_temp.t1_running();
select pg_temp.reset($$ update public.app_settings set value = 'true'::jsonb where key = 'features.live_location' $$);
select pg_temp.reset($$ delete from public.live_sessions $$);
select pg_temp.reset($$ delete from public.notifications where type = 'live.started' $$);
select is(pg_temp.run_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$), 'ok', 'U-DRV starts');
select is((select count(*)::int from public.notifications where type = 'live.started' and user_id = pg_temp.uid('U-ACC')), 1,
  'U-ACC (a live seat) is told live.started');
select is((select count(*)::int from public.notifications where type = 'live.started' and user_id <> pg_temp.uid('U-ACC')), 0,
  'nobody else is');
select is((select n.ctx from public.notifications as n where n.type = 'live.started' and n.user_id = pg_temp.uid('U-ACC')),
  jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001', 'campus_id',
    (select t.campus_id from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), 'direction',
    (select t.direction from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001')),
  'the payload names the trip, campus and direction: no session id, no topic, no position');
select is(pg_temp.run_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$), 'ok', 'a repeat start');
select is((select count(*)::int from public.notifications where type = 'live.started'), 1, 'tells nobody again');
-- A stale session (past its expiry, still open) is ended with cap by the next start, and the new session is told again. The seat is boarded by now: a boarded seat is a live seat too.
select pg_temp.reset($$ update public.bookings set status = 'boarded' where id = 'a3300000-0000-4000-8000-000000000001' $$);
select pg_temp.reset($$ update public.live_sessions set started_at = now() - interval '3 hours', expires_at = now() - interval '1 hour'
  where ended_at is null $$);
select is(pg_temp.run_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$), 'ok', 'a start after a stale one');
select is((select count(*)::int from public.notifications where type = 'live.started' and user_id = pg_temp.uid('U-ACC')), 2,
  'a new session tells again: one live.started per session, never per call');
select is((select count(distinct n.dedupe_key)::int from public.notifications as n where n.type = 'live.started'), 2,
  'each session has its own dedupe key');
select is((select count(*)::int from public.notifications as n where n.type = 'live.started'
  and n.ctx::text ~* '(session|topic|lat|lng|coord)'), 0, 'no session id, topic or coordinate in any payload');

-- 16. B47's invariant (03 §6, T-INV-1): an active session past its expiry is one kind of drift, one alert to each
-- active admin with the check and the count only.
select pg_temp.reset($$ delete from public.notifications where type = 'staff.core_invariants_red' $$);
select pg_temp.reset($$ update public.live_sessions set started_at = now() - interval '3 hours', expires_at = now() - interval '1 hour'
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and ended_at is null $$);
select private.job_core_invariants(now());
select is((select n.ctx from public.notifications as n where n.type = 'staff.core_invariants_red'
  and n.user_id = pg_temp.uid('ADM') and n.ctx ->> 'check' = 'live_session_past_expiry'),
  '{"check": "live_session_past_expiry", "rows": 1}'::jsonb, 'a session past its expiry is named, with the row count only');
select pg_temp.reset($$ update public.live_sessions set ended_at = now(), end_reason = 'cap' where ended_at is null $$);
select private.job_core_invariants(now() + interval '1 day');
select is((select count(*)::int from public.notifications as n where n.type = 'staff.core_invariants_red'
  and n.ctx ->> 'check' = 'live_session_past_expiry'), 1, 'an ended session is no drift: no second alert');
-- The slack is five minutes: four minutes past is nothing, six is drift.
select pg_temp.reset($$ delete from public.live_sessions where id <> (select s.id from public.live_sessions as s order by s.started_at desc limit 1) $$);
select pg_temp.reset($$ update public.live_sessions set ended_at = null, end_reason = null, started_at = now() - interval '2 hours',
  expires_at = now() - interval '4 minutes' where trip_id = 'a2800000-0000-4000-8000-000000000001' $$);
select pg_temp.reset($$ delete from public.notifications where type = 'staff.core_invariants_red' $$);
select private.job_core_invariants(now());
select is((select count(*)::int from public.notifications as n where n.type = 'staff.core_invariants_red'
  and n.ctx ->> 'check' = 'live_session_past_expiry'), 0, 'four minutes past its expiry is inside the slack');
select private.job_core_invariants(now() + interval '2 minutes');
select is((select count(*)::int from public.notifications as n where n.type = 'staff.core_invariants_red'
  and n.ctx ->> 'check' = 'live_session_past_expiry'), 1, 'six minutes past is drift');

-- 17. A block, either way, keeps a restart from telling the passenger (the block ends the session, not the seat).
select pg_temp.t1_running();
select pg_temp.reset($$ update public.app_settings set value = 'true'::jsonb where key = 'features.live_location' $$);
select pg_temp.reset($$ delete from public.live_sessions $$);
select pg_temp.reset($$ delete from public.notifications where type = 'live.started' $$);
select pg_temp.reset($$ delete from public.blocks $$);
select pg_temp.reset($$ insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC')) $$);
select is(pg_temp.run_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$), 'ok', 'a start after the driver blocked U-ACC');
select is((select count(*)::int from public.notifications where type = 'live.started'), 0, 'the blocked passenger is not told');
select pg_temp.reset($$ delete from public.live_sessions $$);
select pg_temp.reset($$ delete from public.notifications where type = 'live.started' $$);
select pg_temp.reset($$ delete from public.blocks $$);
select pg_temp.reset($$ insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV')) $$);
select is(pg_temp.run_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$), 'ok', 'a start after U-ACC blocked the driver');
select is((select count(*)::int from public.notifications where type = 'live.started'), 0, 'the passenger who blocked is not told either');

select * from finish();
rollback;
