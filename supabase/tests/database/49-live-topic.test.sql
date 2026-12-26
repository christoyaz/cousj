-- B38a part 2 (EB1), the live: Realtime topic and the cap (design 02 §5.3, §7.2; 03 §3.16, §6; 08 §6.8, L-1, L-3;
-- PT-LIVE-01..04, T-GEO-1): private.rls_can_send_live, private.rls_live_topic, the live: branch of realtime_select,
-- the one INSERT policy realtime_insert, and private.job_stop_expired_live_sessions inside trip-tick. The live join
-- and send over a real socket are the integration suite's (tools/realtime/user-topic.int.test.ts). LS1 is T1's
-- active session (fixture); U-DRV drives T1, U-ACC holds a confirmed seat, U-CXL a cancelled one. Fictitious people
-- only; everything rolls back.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(87);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- What a persona reads of a probe row on a topic, as Realtime's join check does (35-conversation-topic's helper).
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

-- What a persona's client send does, as Realtime's write check does: one INSERT under the persona, the setting
-- naming the channel's topic (p_setting, the row's own topic by default). 'ok', or the SQLSTATE it fails with.
create function pg_temp.sends(p_code text, p_topic text, p_setting text default null, p_ext text default 'broadcast')
returns text
language plpgsql as $$
declare
  v_state text;
begin
  begin
    perform tests.authenticate_as(p_code);
    perform pg_catalog.set_config('realtime.topic', coalesce(p_setting, p_topic), true);
    insert into realtime.messages (topic, extension, event, payload, private)
    values (p_topic, p_ext, 'pos', '{}', true);
    raise exception using errcode = 'P0U01', message = 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  return case when v_state = 'P0U01' then 'ok' else v_state end;
end;
$$;

-- A persona's answer to a boolean RLS helper (null when the helper is null).
create function pg_temp.asks(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v text;
begin
  perform tests.authenticate_as(p_code);
  execute p_sql into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  return coalesce(v, 'null');
end;
$$;

-- 1. The helpers (02 §5.1, T-FN-2): RLS helpers, authenticated only; topic_uuid stays the owner's; the job is the
-- owner's.
select ok(has_function_privilege('authenticated', f, 'execute')
  and not has_function_privilege('anon', f, 'execute') and not has_function_privilege('service_role', f, 'execute'),
  f || ': authenticated only')
from unnest(array['private.rls_can_send_live(uuid)', 'private.rls_live_topic(text)', 'private.rls_live_send_topic(text)']) as f;
select is((select bool_and(p.prosecdef and p.proconfig = array['search_path=""']) from pg_catalog.pg_proc as p
    where p.oid in ('private.rls_can_send_live(uuid)'::regprocedure, 'private.rls_live_topic(text)'::regprocedure,
      'private.rls_live_send_topic(text)'::regprocedure, 'private.job_stop_expired_live_sessions(timestamptz)'::regprocedure)), true,
  'all SECURITY DEFINER with an empty search_path');
select is(has_function_privilege(r, 'private.job_stop_expired_live_sessions(timestamptz)', 'execute'), false,
  r || ' may not execute the job')
from unnest(array['anon', 'authenticated', 'service_role']) as r;
select is(has_function_privilege('authenticated', 'private.topic_uuid(text)', 'execute'), false,
  'topic_uuid stays the owner''s');

-- 2. The policies, exactly: B35's select with the live: branch, and the one INSERT policy (02 §7.2).
select is((select string_agg(concat_ws(' ', p.policyname, p.cmd, p.roles::text, p.permissive), ', ' order by p.policyname)
    from pg_catalog.pg_policies as p where p.schemaname = 'realtime' and p.tablename = 'messages'),
  'realtime_insert INSERT {authenticated} PERMISSIVE, realtime_select SELECT {authenticated} PERMISSIVE',
  'realtime.messages has two policies: the SELECT and the one INSERT, to authenticated only');
select ok((select p.qual from pg_catalog.pg_policies as p where p.schemaname = 'realtime' and p.tablename = 'messages'
    and p.policyname = 'realtime_select') ~ 'user:.*trip:.*conversation:.*live:',
  'realtime_select keeps the user:, trip: and conversation: branches and adds live:');
select ok((select p.with_check from pg_catalog.pg_policies as p where p.schemaname = 'realtime' and p.tablename = 'messages'
    and p.policyname = 'realtime_insert') ~ 'live:%.*rls_live_send_topic',
  'realtime_insert sends on live: only, through rls_live_send_topic');

-- 3. rls_can_send_live (02 §5.3): the session's driver while it is active, nobody else.
select is(pg_temp.asks('U-DRV', $$ select private.rls_can_send_live('a3a00000-0000-4000-8000-000000000001')::text $$), 'true',
  'the driver may send on LS1');
select is(pg_temp.asks(c, $$ select private.rls_can_send_live('a3a00000-0000-4000-8000-000000000001')::text $$), 'false',
  c || ' may not send on LS1 (PT-LIVE-03)')
from unnest(array['U-ACC', 'U-CXL', 'U-REQ', 'U-UNR', 'U-BLK', 'MOD', 'ADM']) as c;
select is(pg_temp.asks('U-DRV', $$ select private.rls_can_send_live(null)::text $$), 'false', 'a null session: false, never null');
select is(pg_temp.asks('U-DRV', $$ select private.rls_can_send_live(gen_random_uuid())::text $$), 'false', 'an unknown session: false');
select is(pg_temp.asks('U-DRV', $$ select private.rls_live_topic('live:not-a-uuid')::text $$), 'false',
  'a malformed topic: false, no error');
select is(pg_temp.asks('U-DRV', $$ select private.rls_live_topic(null)::text $$), 'false', 'a null topic: false');

-- The join and send checks also need the kill switch on and the trip running (B38a EB2's defence in depth, 52-live-ends):
-- the fixtures have the flag off and T1 scheduled, so this file turns them on without the stop triggers (replica role).
set local session_replication_role = replica;
update public.app_settings set value = 'true'::jsonb where key = 'features.live_location';
update public.trips set status = 'in_progress', started_at = now(), driver_started_at = now()
where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;

-- 4. The live: branch of realtime_select (PT-LIVE-01, PT-LIVE-02): the session's driver and its confirmed or boarded
-- passengers while it is active; no one else, no staff branch (DM-9, 04 PV-5).
select is(pg_temp.reads('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), '1', 'the driver joins live:<LS1>');
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '1', 'the confirmed passenger joins live:<LS1>');
select is(pg_temp.reads(c, 'live:a3a00000-0000-4000-8000-000000000001'), '0', c || ' reads nothing on live:<LS1>')
from unnest(array['U-CXL', 'U-REQ', 'U-UNR', 'U-BLK', 'MOD', 'ADM', 'anon']) as c;
select is(pg_temp.reads('U-ACC', 'live:not-a-uuid'), '0', 'a malformed topic reads nothing and does not error');
select is(pg_temp.reads('U-ACC', 'live:a2800000-0000-4000-8000-000000000001'), '0', 'a trip id is no session');
select is(pg_temp.reads('U-ACC', 'trip:a3a00000-0000-4000-8000-000000000001'), '0', 'LS1''s id under trip: is refused: the branch checks its own prefix');
select is(pg_temp.reads('U-ACC', 'conversation:a3a00000-0000-4000-8000-000000000001'), '0', 'and under conversation:');
select is(pg_temp.reads('U-DRV', 'user:' || pg_temp.uid('U-DRV')), '1', 'the user: branch still holds');
select is(pg_temp.reads('U-DRV', 'trip:a2800000-0000-4000-8000-000000000001'), '1', 'and the trip: branch');
select is(pg_temp.reads('U-DRV', 'conversation:a3500000-0000-4000-8000-000000000001'), '1', 'and the conversation: branch');

-- 5. A boarded seat watches, and a seat that stops being live stops watching at once (PT-LIVE-04, AC-10).
savepoint seat_changes;
update public.bookings set status = 'boarded' where trip_id = 'a2800000-0000-4000-8000-000000000001'
  and passenger_id = pg_temp.uid('U-ACC');
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '1', 'a boarded seat watches');
rollback to savepoint seat_changes;
update public.bookings set status = 'cancelled_by_driver', cancelled_at = now()
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-ACC');
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '0', 'a cancelled seat reads nothing at once');
select is(pg_temp.reads('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), '1', 'the driver is unaffected');
rollback to savepoint seat_changes;
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '1', 'the roll back restores the seat');

-- 6. A block cuts a new join at once (PT-RT-03): the boarded seat is not ended by a block (DL-9), so the topic checks it.
-- Since EB2 a block also ends the session (live_ends_block, 52-live-ends); the rows are planted with the triggers off
-- here so that the join check is proven on its own, as the guard behind the trigger.
savepoint blocked_now;
set local session_replication_role = replica;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
set local session_replication_role = origin;
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '0', 'T-BLK-06: after U-ACC blocks U-DRV, U-ACC reads nothing');
select is(pg_temp.reads('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), '1', 'and the driver still joins to send');
rollback to savepoint blocked_now;
savepoint blocked_other_way;
set local session_replication_role = replica;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
set local session_replication_role = origin;
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '0', 'T-BLK-06: after U-DRV blocks U-ACC, U-ACC reads nothing');
rollback to savepoint blocked_other_way;

-- 6b. An account that is not active joins and sends nothing new (the conversation: branch's rule); the session's end
-- on a sanction is the moderation step's (03 §3.17), since an open channel keeps its authorisation until a new topic.
savepoint suspended_driver;
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '7 days'
where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.reads('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), '0', 'a suspended driver joins nothing');
select is(pg_temp.sends('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), '42501', 'and sends nothing');
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '1', 'the passenger is unaffected');
rollback to savepoint suspended_driver;
savepoint banned_passenger;
update public.profile_private set account_status = 'banned' where user_id = pg_temp.uid('U-ACC');
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '0', 'a banned passenger joins nothing');
rollback to savepoint banned_passenger;

-- 7. A session that ended or passed its expiry is joined by no one, the driver included (PT-LIVE-01).
savepoint ended_session;
update public.live_sessions set ended_at = now(), end_reason = 'last_dropoff' where id = 'a3a00000-0000-4000-8000-000000000001';
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '0', 'after ended_at the passenger''s join is refused');
select is(pg_temp.reads('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), '0', 'and the driver''s');
select is(pg_temp.sends('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), '42501', 'and the driver''s send');
rollback to savepoint ended_session;
savepoint expired_session;
update public.live_sessions set started_at = now() - interval '3 hours', expires_at = now() - interval '1 minute'
where id = 'a3a00000-0000-4000-8000-000000000001';
select is(pg_temp.reads('U-ACC', 'live:a3a00000-0000-4000-8000-000000000001'), '0', 'past expires_at the passenger''s join is refused, before the job runs');
select is(pg_temp.sends('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), '42501', 'and the driver''s send');
rollback to savepoint expired_session;

-- 8. The one client send (08 L-3, PT-LIVE-03): the driver on the active session's own topic, no one else, nowhere else.
select is(pg_temp.sends('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001'), 'ok', 'the driver sends on live:<LS1>');
select is(pg_temp.sends(c, 'live:a3a00000-0000-4000-8000-000000000001'), '42501', c || ' sends nothing on live:<LS1>')
from unnest(array['U-ACC', 'U-CXL', 'U-REQ', 'U-UNR', 'U-BLK', 'MOD', 'ADM', 'anon']) as c;
select is(pg_temp.sends('U-DRV', 'live:a3a00000-0000-4000-8000-000000000009'), '42501', 'the driver sends on no session that is not theirs');
select is(pg_temp.sends('U-DRV', 'live:not-a-uuid'), '42501', 'nor on a malformed topic');
select is(pg_temp.sends('U-DRV', 'trip:a2800000-0000-4000-8000-000000000001'), '42501', 'nor on trip: (only the database sends there)');
select is(pg_temp.sends('U-DRV', 'user:' || pg_temp.uid('U-DRV')), '42501', 'nor on their own user: topic');
select is(pg_temp.sends('U-DRV', 'conversation:a3500000-0000-4000-8000-000000000001'), '42501', 'nor on conversation:');
select is(pg_temp.sends('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001', p_ext => 'presence'), '42501',
  'presence is denied: the extension must be broadcast');
select is(pg_temp.sends('U-DRV', 'user:' || pg_temp.uid('U-ACC'), 'live:a3a00000-0000-4000-8000-000000000001'), '42501',
  'a row under another topic than the one the setting names is refused (B12 defence in depth)');
select is(pg_temp.sends('U-DRV', 'live:a3a00000-0000-4000-8000-000000000001', 'user:' || pg_temp.uid('U-DRV')), '42501',
  'and the other way round');
select is((select count(*)::int from pg_catalog.pg_policies as p where p.schemaname = 'realtime' and p.tablename = 'messages'
    and p.cmd in ('UPDATE', 'DELETE', 'ALL')), 0, 'no UPDATE, DELETE or ALL policy on realtime.messages');

-- 9. job_stop_expired_live_sessions (03 §3.16, §6): a session at or past its expires_at ends with the cap; a live one
-- and one already ended are left alone; a second run does nothing.
savepoint job_cases;
insert into public.live_sessions (id, trip_id, driver_id, consent_version, started_at, expires_at, ended_at, end_reason)
select 'a3a00000-0000-4000-8000-000000000002', t.id, t.driver_id, 'live_location@v2', now() - interval '5 hours',
  now() - interval '3 hours', now() - interval '4 hours', 'last_dropoff'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
insert into public.live_sessions (id, trip_id, driver_id, consent_version, started_at, expires_at)
select 'a3a00000-0000-4000-8000-000000000003', t.id, t.driver_id, 'live_location@v2', now() - interval '1 hour',
  now() + interval '150 minutes'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
select is(private.job_stop_expired_live_sessions(now() + interval '119 minutes'), 0, 'one minute before LS1 expires: nothing ends');
select is(private.job_stop_expired_live_sessions(now() + interval '2 hours'), 1,
  'at LS1''s expires_at exactly it ends: only LS1 (S2 is live for 30 minutes more, S1 ended already)');
select is((select concat_ws(' ', s.end_reason, s.ended_at = now() + interval '2 hours') from public.live_sessions as s
    where s.id = 'a3a00000-0000-4000-8000-000000000001'), 'cap t', 'with the cap, at the caller''s clock');
select is((select s.end_reason::text from public.live_sessions as s where s.id = 'a3a00000-0000-4000-8000-000000000002'),
  'last_dropoff', 'the session already ended keeps its reason');
select is((select s.ended_at is null from public.live_sessions as s where s.id = 'a3a00000-0000-4000-8000-000000000003'), true,
  'the live one stays active');
select is(private.job_stop_expired_live_sessions(now() + interval '2 hours'), 0, 'a second run does nothing');
select is(private.job_stop_expired_live_sessions(now() + interval '150 minutes'), 1, 'and at S2''s expires_at it ends too');
rollback to savepoint job_cases;

-- 10. trip-tick runs it, after the completion, in its own block (03 §6), and one failing sub-step never stops it.
select ok(pg_catalog.pg_get_functiondef('private.job_trip_tick(timestamptz)'::regprocedure)
  ~ 'job_advance_trips.*job_expire_requests.*job_enqueue_reminders.*job_close_contest_windows.*job_complete_trips.*job_stop_expired_live_sessions',
  'the tick runs advance, expire, reminders, contest windows, completion and the live cap, in that order');
savepoint tick_cap;
update public.live_sessions set started_at = now() - interval '3 hours', expires_at = now() - interval '1 minute'
where id = 'a3a00000-0000-4000-8000-000000000001';
select is(private.job_trip_tick(now()) >= 1, true, 'the tick counts the session it ended');
select is((select s.end_reason::text from public.live_sessions as s where s.id = 'a3a00000-0000-4000-8000-000000000001'), 'cap',
  'the tick ended the expired session with the cap');
select is((select r.error from private.job_runs as r where r.job = 'trip-tick' order by r.id desc limit 1), null,
  'and recorded no error');
rollback to savepoint tick_cap;
savepoint tick_failure;
create or replace function private.job_stop_expired_live_sessions(p_now timestamptz) returns integer
language plpgsql as $$
begin
  raise exception using errcode = 'XX001', message = 'planted failure';
end;
$$;
select lives_ok($$ select private.job_trip_tick(now()) $$, 'a failing live-cap step does not stop the tick');
select is((select r.error from private.job_runs as r where r.job = 'trip-tick' order by r.id desc limit 1),
  'stop_expired_live_sessions: XX001', 'its error names the sub-step and the SQLSTATE only');
rollback to savepoint tick_failure;

-- 11. No position is ever stored (T-GEO-1, DM-10, L-3): the table has no coordinate column. That a real send leaves
-- no row in realtime.messages is the integration suite's (user-topic.int.test.ts, storedOn).
select is((select count(*)::int from information_schema.columns as c
    where c.table_schema = 'public' and c.table_name = 'live_sessions'
      and (c.udt_name in ('geography', 'geometry') or c.column_name ~ '^(lat|lng|lon|coord)')), 0,
  'live_sessions still has no coordinate column');

select * from finish();
rollback;
