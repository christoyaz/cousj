-- Live location review, 23 Dec 2026 (design 08 L-5): on a trip from a campus, once no seat is live nobody is left to
-- share with: no restart is asked of the driver's app and no new session opens (the rest of the drive is usually home).
-- A passenger who cannot watch (blocked either way, suspended) does not count. A trip to a campus still shares. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(19);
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
  perform pg_temp.reset($q$ update public.trips set direction = 'to_campus', status = 'in_progress', started_at = now(), driver_started_at = now(),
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
create function pg_temp.live_count() returns int
language sql stable as $$
  select count(*)::int from public.live_sessions as s
  where s.trip_id = 'a2800000-0000-4000-8000-000000000001' and s.ended_at is null $$;
create function pg_temp.restarts() returns int
language sql stable as $$ select count(*)::int from realtime.messages as m where m.event = 'live.restart' $$;
create function pg_temp.running(p_direction text) returns void
language plpgsql as $$
begin
  perform pg_temp.t1_running();
  perform pg_temp.reset($q$ delete from public.reliability_events where booking_id = 'a3300000-0000-4000-8000-000000000001' $q$);
  perform pg_temp.reset(format($q$ update public.trips set direction = %L,
      latest_arrival_at = case when %L = 'from_campus' then null else latest_arrival_at end where id = 'a2800000-0000-4000-8000-000000000001' $q$,
    p_direction, p_direction));
  delete from realtime.messages where event in ('live.ended', 'live.restart');
end;
$$;
create function pg_temp.start() returns text
language sql as $$
  select pg_temp.run_as('U-DRV', $q$ select public.start_live_session('a2800000-0000-4000-8000-000000000001') $q$) $$;

-- The rule in a refused start's detail; null when the start is not refused.
create function pg_temp.rule() returns text
language plpgsql as $$
declare
  v_detail text;
begin
  begin
    perform tests.authenticate_as('U-DRV');
    perform public.start_live_session('a2800000-0000-4000-8000-000000000001');
    raise exception 'not refused';
  exception when others then
    get stacked diagnostics v_detail = pg_exception_detail;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  return case when v_detail like '{%' then v_detail::json ->> 'rule' end;
end;
$$;

select pg_temp.running('to_campus');
select is(pg_temp.run_as('U-ACC', $$ select public.cancel_booking('a3300000-0000-4000-8000-000000000001', 'occurrence', true) $$), 'ok',
  'to a campus: the only seat leaves the running trip');
select pg_temp.settle();
select is(pg_temp.restarts(), 1, 'the restart is still asked for (sharing ends at the campus)');
select is(pg_temp.start(), 'ok', 'and the session opens');
select is(pg_temp.live_count(), 1, 'one active session');

select pg_temp.running('from_campus');
select is(pg_temp.run_as('U-ACC', $$ select public.cancel_booking('a3300000-0000-4000-8000-000000000001', 'occurrence', true) $$), 'ok',
  'from a campus: the only seat leaves the running trip');
select pg_temp.settle();
select is(pg_temp.ls1(), 'roster_changed', 'the session ends');
select is(pg_temp.restarts(), 0, 'no live.restart: nobody is left to share with');
select is(pg_temp.start(), 'PT409:invalid_state', 'and no new session opens');
select is(pg_temp.live_count(), 0, 'so nothing is shared for the rest of the drive');
-- The rule does not say why nobody is left: a driver reading the API must not learn that a passenger blocked them.
select is(pg_temp.rule(), 'nothing_to_share', 'the refusal names a neutral rule');

-- A block on a running trip keeps the seat (DL-9 cancels only trips not yet departed), but the passenger cannot watch.
select pg_temp.running('from_campus');
select is(pg_temp.run_as('U-ACC', format($$ select public.block_user(%L) $$, pg_temp.uid('U-DRV'))), 'ok',
  'the only passenger blocks the driver');
select pg_temp.settle();
select is(pg_temp.restarts(), 0, 'no live.restart for a passenger who cannot watch');
select is(pg_temp.start(), 'PT409:invalid_state', 'and no new session opens');

-- The control: with a second passenger who can watch, the roster change restarts as before.
select pg_temp.running('from_campus');
select pg_temp.reset($q$ update public.bookings set status = 'confirmed', cancelled_at = null
  where id = 'a3300000-0000-4000-8000-000000000002' $q$);
select is((select b.status::text from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000002'),
  'confirmed', 'a second seat is live');
select pg_temp.reset($q$ delete from public.blocks $q$);
select is(pg_temp.run_as('U-ACC', format($$ select public.block_user(%L) $$, pg_temp.uid('U-DRV'))), 'ok',
  'one of two passengers blocks the driver');
select pg_temp.settle();
select is(pg_temp.restarts(), 1, 'live.restart: someone is left');
select is(pg_temp.start(), 'ok', 'and the session opens');

-- A suspension keeps the seat of a running trip. It ends the session before it marks the account, so the driver's app
-- may still be asked to restart; the start is refused, so nothing is shared.
select pg_temp.reset($q$ delete from public.blocks $q$);
select pg_temp.running('from_campus');
select pg_temp.reset($q$ update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
  where id = 'a3300000-0000-4000-8000-000000000002' $q$);
insert into public.moderation_actions (target_user_id, moderator_id, action, reason, suspend_days, ends_at)
values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'), 'suspend', 'Fictitious reason for this test.', 7,
  now() + interval '7 days');
select private.suspend_effects(pg_temp.uid('U-ACC'), now() + interval '7 days', now());
select pg_temp.settle();
select is(pg_temp.ls1(), 'roster_changed', 'the suspension ends the session');
select is(pg_temp.start(), 'PT409:invalid_state', 'and no new session opens');
select * from finish();
rollback;
