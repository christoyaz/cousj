-- B38a security fix M1 (re-review of the live code, 17 Dec 2026; design 08 §23 threat row "authorization cached for the
-- connection's life", 08 L-5, L-6, AC-09, AC-10; 03 §3.16): every end of a live session broadcasts live.ended on the
-- session's own topic, generic (the session id and the word 'ended', never a coordinate or a reason a watcher could
-- read a block from); a roster_changed end also sends the driver, on their own user: topic, live.restart with the session
-- id. Each path of 52-live-ends is run again here and the messages Realtime would deliver are counted
-- (realtime.messages, where realtime.send writes them). LS1 is T1's active session (fixture); U-DRV drives T1,
-- U-ACC (booking B1) holds a confirmed seat. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(58);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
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
-- T1 running, LS1 active again, B1 confirmed, no message left over from an earlier case.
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
  perform pg_temp.reset($q$ delete from public.blocks $q$);
  perform pg_temp.reset($q$ delete from realtime.messages where event in ('live.ended', 'live.restart') $q$);
end;
$$;
create function pg_temp.ls1() returns text
language sql stable as $$
  select coalesce(s.end_reason::text, 'active') from public.live_sessions as s where s.id = 'a3a00000-0000-4000-8000-000000000001' $$;
-- How many messages of this event Realtime holds for the topic; 'private' must be true and the extension broadcast.
create function pg_temp.msgs(p_topic text, p_event text) returns integer
language sql stable as $$
  select count(*)::int from realtime.messages as m
  where m.topic = p_topic and m.event = p_event and m.extension = 'broadcast' and m.private $$;
create function pg_temp.live_topic() returns text language sql stable as $$ select 'live:a3a00000-0000-4000-8000-000000000001' $$;
create function pg_temp.drv_topic() returns text language sql stable as $$ select 'user:' || pg_temp.uid('U-DRV')::text $$;
-- Runs a statement as the owner: 'ok' or the SQLSTATE it raised.
create function pg_temp.try(p_sql text) returns text
language plpgsql as $$
begin
  begin
    execute p_sql;
    return 'ok';
  exception when others then
    return sqlstate;
  end;
end;
$$;

-- 1. The shape: the new helper is the owner's with an empty search_path, and no client role can run it or the broadcast.
select is((select count(*)::int from pg_catalog.pg_proc as p
    where p.prosecdef and p.proconfig = array['search_path=""']
      and p.oid in (select to_regprocedure(f) from unnest(array[
        'private.notify_live_ended(uuid, uuid, public.live_end_reason)', 'private.broadcast(text, text, jsonb)',
        'private.end_live_sessions(uuid, public.live_end_reason, timestamptz)', 'private.live_ends_switch()',
        'private.job_stop_expired_live_sessions(timestamptz)']) as f)),
  5, 'all five SECURITY DEFINER with an empty search_path');
select is(coalesce(has_function_privilege(r, to_regprocedure(f), 'execute'), true), false, r || ' may not execute ' || f)
from unnest(array['anon', 'authenticated', 'service_role']) as r,
  unnest(array['private.notify_live_ended(uuid, uuid, public.live_end_reason)', 'private.broadcast(text, text, jsonb)',
    'private.job_stop_expired_live_sessions(timestamptz)']) as f;

-- 2. The broadcast's own guards: live.ended only for a session the database has ended, on a live: topic, with the
-- session's own id and the word 'ended' and nothing else; live.restart only for a roster_changed end of the topic's driver.
select pg_temp.t1_running();
select is(pg_temp.try($$ select private.broadcast(pg_temp.live_topic(), 'live.ended',
  '{"session_id": "a3a00000-0000-4000-8000-000000000001", "reason": "ended"}'::jsonb) $$), 'PT400',
  'live.ended for a session still active: refused');
select pg_temp.reset($$ update public.live_sessions set ended_at = now(), end_reason = 'cap' where id = 'a3a00000-0000-4000-8000-000000000001' $$);
select is(pg_temp.try($$ select private.broadcast(pg_temp.live_topic(), 'live.ended',
  '{"session_id": "a3a00000-0000-4000-8000-000000000001", "reason": "ended"}'::jsonb) $$), 'ok',
  'live.ended for an ended session: sent');
select is(pg_temp.try($$ select private.broadcast(pg_temp.live_topic(), 'live.ended',
  '{"session_id": "a3a00000-0000-4000-8000-000000000001", "reason": "roster_changed"}'::jsonb) $$), 'PT400',
  'a reason other than the word ended: refused (nothing a block could be read from)');
select is(pg_temp.try($$ select private.broadcast(pg_temp.live_topic(), 'live.ended',
  '{"session_id": "a3a00000-0000-4000-8000-000000000001", "reason": "ended", "lat": 33.9}'::jsonb) $$), 'PT400',
  'a coordinate in it: refused');
select is(pg_temp.try($$ select private.broadcast(pg_temp.live_topic(), 'live.ended',
  '{"session_id": "a3a00000-0000-4000-8000-000000000002", "reason": "ended"}'::jsonb) $$), 'PT400',
  'a session id that is not the topic''s: refused');
select is(pg_temp.try($$ select private.broadcast(pg_temp.live_topic(), 'pos', '{}'::jsonb) $$), 'PT400',
  'any other event on live: refused (the driver''s client sends pos, never the database)');
select is(pg_temp.try($$ select private.broadcast('trip:a2800000-0000-4000-8000-000000000001', 'live.ended',
  '{"session_id": "a2800000-0000-4000-8000-000000000001", "reason": "ended"}'::jsonb) $$), 'PT400',
  'live.ended on a trip: topic: refused');
select is(pg_temp.try($$ select private.broadcast(pg_temp.drv_topic(), 'live.restart',
  '{"session_id": "a3a00000-0000-4000-8000-000000000001"}'::jsonb) $$), 'PT400',
  'live.restart for a session ended by the cap, not a roster change: refused');
select pg_temp.reset($$ update public.live_sessions set end_reason = 'roster_changed' where id = 'a3a00000-0000-4000-8000-000000000001' $$);
select is(pg_temp.try($$ select private.broadcast(pg_temp.drv_topic(), 'live.restart',
  '{"session_id": "a3a00000-0000-4000-8000-000000000001"}'::jsonb) $$), 'ok', 'live.restart for a roster_changed end: sent');
select is(pg_temp.try($$ select private.broadcast('user:' || pg_temp.uid('U-ACC')::text, 'live.restart',
  '{"session_id": "a3a00000-0000-4000-8000-000000000001"}'::jsonb) $$), 'PT400',
  'live.restart to anyone but the session''s driver: refused');
select is(pg_temp.try($$ select private.broadcast(pg_temp.drv_topic(), 'live.restart',
  '{"session_id": "a3a00000-0000-4000-8000-000000000001", "reason": "ended"}'::jsonb) $$), 'PT400',
  'live.restart carries the session id and nothing else');

-- 3. A passenger blocks the driver mid-session: the open channel is told (generic), the driver is told to restart.
select pg_temp.t1_running();
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 0, 'before the end: nothing sent');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select is(pg_temp.ls1(), 'roster_changed', 'the block ends the session (roster_changed)');
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 1, 'M1: one live.ended on live:<id>');
-- (realtime.send adds the message's own id to the payload.)
select is((select m.payload - 'id' from realtime.messages as m where m.topic = pg_temp.live_topic() and m.event = 'live.ended'),
  '{"session_id": "a3a00000-0000-4000-8000-000000000001", "reason": "ended"}'::jsonb,
  'carrying the session id and the word ended, nothing else');
select is(pg_temp.msgs(pg_temp.drv_topic(), 'live.restart'), 1, 'the driver gets live.restart on their own user: topic');
select is((select m.payload - 'id' from realtime.messages as m where m.topic = pg_temp.drv_topic() and m.event = 'live.restart'),
  '{"session_id": "a3a00000-0000-4000-8000-000000000001"}'::jsonb, 'with the session id only');
select is((select count(*)::int from realtime.messages as m where m.event in ('live.ended', 'live.restart')
    and m.topic not in (pg_temp.live_topic(), pg_temp.drv_topic())), 0, 'and nothing goes to the blocker or any other topic');
-- The driver blocks the passenger: the same.
select pg_temp.t1_running();
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 1, 'the driver blocks the passenger: live.ended');
select is(pg_temp.msgs(pg_temp.drv_topic(), 'live.restart'), 1, 'and live.restart');
-- A block with no live seat ends nothing and tells nobody.
select pg_temp.t1_running();
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-REQ'), pg_temp.uid('U-UNR'));
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended') + pg_temp.msgs(pg_temp.drv_topic(), 'live.restart'), 0,
  'a block between strangers to the trip: nothing sent');

-- 4. A seat that leaves the live set (roster_changed): live.ended and live.restart, after the commit.
select pg_temp.t1_running();
update public.bookings set status = 'cancelled_by_driver', cancelled_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 0, 'deferred: nothing before the commit');
select pg_temp.settle();
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 1, 'a cancelled seat: live.ended');
select is(pg_temp.msgs(pg_temp.drv_topic(), 'live.restart'), 1, 'and live.restart');

-- 4b. A session whose driver is gone (null driver_id, forced by hand: no path writes it on a running trip) still tells
-- its watchers and never raises, so a seat change commits.
select pg_temp.t1_running();
select pg_temp.reset($$ update public.live_sessions set driver_id = null where id = 'a3a00000-0000-4000-8000-000000000001' $$);
update public.bookings set status = 'cancelled_by_driver', cancelled_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.try('select pg_temp.settle()'), 'ok', 'a roster change on a session with no driver commits');
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 1, 'and the watchers are told');
select pg_temp.reset($$ update public.live_sessions set driver_id = (select driver_id from public.trips where id = 'a2800000-0000-4000-8000-000000000001')
  where id = 'a3a00000-0000-4000-8000-000000000001' $$);

-- 5. The trip's own ends: live.ended, and NO live.restart (there is nothing to restart).
select pg_temp.t1_running();
select pg_temp.reset($$ update public.trips set status = 'arrived', arrived_at = now(), arrival_source = 'cron'
  where id = 'a2800000-0000-4000-8000-000000000001' $$);
update public.trips set status = 'completed', completed_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
select pg_temp.settle();
select is(pg_temp.ls1(), 'trip_completed', 'a completed trip ends the session');
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 1, 'trip_completed: live.ended');
select is(pg_temp.msgs(pg_temp.drv_topic(), 'live.restart'), 0, 'no live.restart');
select pg_temp.t1_running();
update public.trips set status = 'cancelled', cancelled_at = now(), cancelled_by = 'system'
where id = 'a2800000-0000-4000-8000-000000000001';
select pg_temp.settle();
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 1, 'trip_cancelled: live.ended');
select is(pg_temp.msgs(pg_temp.drv_topic(), 'live.restart'), 0, 'no live.restart');
select pg_temp.t1_running();
select pg_temp.reset($$ insert into public.arrival_events (trip_id, kind, source)
  values ('a2800000-0000-4000-8000-000000000001', 'arrived', 'driver_tap') $$);
update public.trips set status = 'arrived', arrived_at = now(), arrival_source = 'driver_tap'
where id = 'a2800000-0000-4000-8000-000000000001';
select pg_temp.settle();
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 1, 'campus_reached: live.ended');
select is(pg_temp.msgs(pg_temp.drv_topic(), 'live.restart'), 0, 'no live.restart');
select pg_temp.t1_running();
select pg_temp.settle();
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 0, 'a settle with no change of state sends nothing');

-- 6. The kill switch (06 §9.10): every active session tells its channel, once each, nothing to restart.
select pg_temp.t1_running();
update public.app_settings set value = 'true'::jsonb where key = 'features.live_location';
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 0, 'the flag turned on tells nobody');
update public.app_settings set value = 'false'::jsonb where key = 'features.live_location';
select is(pg_temp.ls1(), 'switched_off', 'the flag turned off ends the session');
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 1, 'the kill switch: live.ended on the open channel');
select is(pg_temp.msgs(pg_temp.drv_topic(), 'live.restart'), 0, 'and no live.restart (the driver''s app stops)');
update public.app_settings set value = 'false'::jsonb where key = 'features.live_location';
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 1, 'an off-to-off write tells nobody again');

-- 7. The cap job (trip-tick's sub-step): a session past expires_at is ended and tells its channel; one still inside
-- its window is left alone; a second run tells nobody again.
select pg_temp.t1_running();
select pg_temp.reset($$ update public.live_sessions set started_at = now() - interval '3 hours', expires_at = now() - interval '1 minute'
  where id = 'a3a00000-0000-4000-8000-000000000001' $$);
select is(private.job_stop_expired_live_sessions(now() - interval '2 minutes'), 0, 'a run before the expiry ends nothing');
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 0, 'and tells nobody');
select is(private.job_stop_expired_live_sessions(now()), 1, 'a run after the expiry ends the one session');
select is(pg_temp.ls1(), 'cap', 'with the cap');
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 1, 'the cap: live.ended on the open channel');
select is(pg_temp.msgs(pg_temp.drv_topic(), 'live.restart'), 0, 'and no live.restart');
select is(private.job_stop_expired_live_sessions(now()), 0, 'a second run ends nothing');
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 1, 'and tells nobody again');
-- The whole tick runs it too (the sub-step is wired in).
select pg_temp.t1_running();
select pg_temp.reset($$ update public.live_sessions set started_at = now() - interval '3 hours', expires_at = now() - interval '1 minute'
  where id = 'a3a00000-0000-4000-8000-000000000001' $$);
select private.job_trip_tick(now());
select is(pg_temp.msgs(pg_temp.live_topic(), 'live.ended'), 1, 'trip-tick: the capped session told its channel');

select * from finish();
rollback;
