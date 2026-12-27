-- B35 part 1a, the chat tables and who reads them (design 02 §4 message_kind, §5.1, §5.3 branch (2), §5.4, §6.5.1,
-- §6.5.2, §12.1, §12.2; 03 §3.15; 08 §6.3, §6.6 T-BLK, §7.2): public.conversations and public.messages with their
-- CHECKs and keys, the membership helpers (private.conversation_member, private.rls_conversation_member), the booking
-- triggers that open a thread at confirmation and close it at a cancellation (read-only at cancel + 2 h), and branch
-- (2) of the ride context. Who reads which row is the generated matrix (supabase/tests/rls/public.conversations,
-- public.messages and public.profiles); this file proves the rules. The topic, send_message and the reads come with
-- parts 1b and 2. Fictitious people and public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
-- B92: the fixtures' group (G1) is 104-group-chat's; this file counts 1:1 threads.
delete from public.conversations where kind = 'trip_group';
select plan(79);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement in a subtransaction that is always rolled back: 'ok', or the SQLSTATE.
create function pg_temp.state(p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
begin
  begin
    execute p_sql;
    raise exception using errcode = 'P0U01', message = 'undo';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  return case when v_state = 'P0U01' then 'ok' else v_state end;
end;
$$;

-- One read as a persona, its single value as text (or the SQLSTATE when refused); rolled back.
create function pg_temp.read_as(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v text;
  v_state text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    raise exception using errcode = 'P0099', message = coalesce(v, '<null>');
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v = message_text;
    when others then
      get stacked diagnostics v_state = returned_sqlstate;
      v := v_state;
  end;
  return v;
end;
$$;

-- Whether the persona is a member of the conversation, through the RLS helper as that persona.
create function pg_temp.member(p_code text, p_conv uuid) returns text
language sql as $$
  select pg_temp.read_as(p_code, format('select private.rls_conversation_member(%L)::text', p_conv))
$$;

-- How many conversation and message rows of the conversation the persona reads, as 'conversations messages'.
create function pg_temp.reads(p_code text, p_conv uuid) returns text
language sql as $$
  select pg_temp.read_as(p_code, format('select count(*)::text from public.conversations where id = %L', p_conv))
    || ' ' || pg_temp.read_as(p_code, format('select count(*)::text from public.messages where conversation_id = %L', p_conv))
$$;

-- Runs accept_ride_request as a persona, then (as the owner) the probe query: {"ok": result, "probe": …} or
-- {state, message}. Rolled back unless p_keep (28-accept.test.sql's wrapper, without its idempotency key).
create function pg_temp.accept(p_code text, p_request uuid, p_quote uuid, p_probe text default 'select null::jsonb',
  p_keep boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_probe jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    v := public.accept_ride_request(p_request, p_quote, false, null);
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    execute p_probe into v_probe;
    v := jsonb_build_object('ok', v, 'probe', v_probe);
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
    end if;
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

-- The outcome in one word: the returned outcome, or the error's message.
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then p #>> '{ok,outcome}' else p ->> 'message' end
$$;

-- 1. The tables (02 §6.5.1, §6.5.2): RLS, one select policy each, a select grant and no client write (DM-1).
select has_table('public', 'conversations', 'public.conversations exists');
select has_table('public', 'messages', 'public.messages exists');
select enum_has_labels('public', 'message_kind', array['text', 'quick_reply', 'system'], 'message_kind (02 §4)');
select columns_are('public', 'conversations', array['id', 'trip_id', 'booking_id', 'driver_id', 'passenger_id', 'opened_at',
  'read_only_at', 'purge_after', 'closed_reason', 'legal_hold', 'last_message_at', 'driver_read_at', 'passenger_read_at',
  'created_at', 'updated_at', 'kind', 'topic_key'], 'the conversation columns of 02 §6.5.1, with updated_at');
select columns_are('public', 'messages', array['id', 'conversation_id', 'sender_id', 'kind', 'body', 'quick_reply_code',
  'client_msg_id', 'hidden_at', 'created_at'], 'the message columns of 02 §6.5.2');
select ok((select bool_and(c.relrowsecurity) from pg_class as c
  where c.oid in ('public.conversations'::regclass, 'public.messages'::regclass)), 'RLS is on for both');
select policies_are('public', 'conversations', array['conversations_select'], 'conversations: one select policy');
select policies_are('public', 'messages', array['messages_select'], 'messages: one select policy');
select is((select string_agg(a.attname, ',' order by a.attnum) from pg_attribute as a
  where a.attrelid = 'public.conversations'::regclass and a.attnum > 0 and not a.attisdropped
    and has_column_privilege('authenticated', 'public.conversations', a.attname, 'select')),
  'id,trip_id,booking_id,driver_id,passenger_id,opened_at,read_only_at,purge_after,last_message_at,driver_read_at,passenger_read_at,created_at,updated_at,kind,topic_key',
  'authenticated may select every conversations column but closed_reason and legal_hold (02 :1103; 08 AZ-9, :587)');
select ok(not has_table_privilege('authenticated', 'public.conversations', 'select')
  and has_table_privilege('authenticated', 'public.messages', 'select'), 'a column grant there, the table grant on messages (02 :1128)');
select ok(tests.no_write_privilege('public.conversations') and tests.no_write_privilege('public.messages')
  and not has_table_privilege('anon', 'public.conversations', 'select')
  and not has_table_privilege('anon', 'public.messages', 'select'), 'no client write, and anon gets nothing (DM-1, DM-2)');

-- S0-126 (the student, Fri 16 Oct 2026; 03 §3.15 :687): a chat stays writable for a week after the trip, not 24 h.
-- Each duration the booking triggers read has a ceiling, so a staff edit cannot overflow inside an accept or a cancel.
select is((select value #>> '{}' from public.app_settings where key = 'chat.read_only_after_trip'), '168',
  'chat.read_only_after_trip is 168 hours, a week (S0-126)');
select is((select string_agg(key || '=' || coalesce(value_schema ->> 'maximum', 'none'), ',' order by key)
  from public.app_settings where key in ('chat.read_only_after_trip', 'chat.read_only_after_cancel', 'chat.purge_after_trip')),
  'chat.purge_after_trip=365,chat.read_only_after_cancel=168,chat.read_only_after_trip=720',
  'the three chat durations have a maximum');

-- 2. The fixtures (02 §12.1): B1's insert opened C1 through the trigger, with B1's window.
select is((select row(c.trip_id = b.trip_id, c.driver_id = b.driver_id, c.passenger_id = b.passenger_id,
    c.read_only_at = b.window_end_at + interval '7 days', c.purge_after = b.window_end_at + interval '30 days',
    c.closed_reason, c.legal_hold)::text
  from public.conversations as c join public.bookings as b on b.id = c.booking_id
  where c.id = 'a3500000-0000-4000-8000-000000000001'), '(t,t,t,t,t,,f)',
  'C1: B1''s trip, driver and passenger, read-only at the window''s end + 7 days, purged 30 days after it');
select is((select count(*)::int from public.conversations), 3, 'three threads: C1, Ccx and Cblk (no C0 until T0, B38)');

-- 3. Acceptance opens the thread (03 §3.15 "opened at acceptance"): accepting RQ1 with Q1 makes one conversation
-- with the new booking's trip, members and window; C1 is left as it was.
create temp table c1_before as select c::text as row from public.conversations as c
where c.id = 'a3500000-0000-4000-8000-000000000001';
create temp table acc1 as select pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-000000000001',
  'a1500000-0000-4000-8000-000000000002', $p$
  select jsonb_build_object(
    'n', (select count(*) from public.conversations as c join public.bookings as b on b.id = c.booking_id
      where b.ride_request_id = 'a3100000-0000-4000-8000-000000000001'),
    'row', (select row(c.trip_id = b.trip_id, c.driver_id = pg_temp.uid('U-DRV'), c.passenger_id = pg_temp.uid('U-REQ'),
        c.read_only_at = b.window_end_at + interval '7 days', c.purge_after = b.window_end_at + interval '30 days',
        c.closed_reason is null, not c.legal_hold, c.last_message_at is null)::text
      from public.conversations as c join public.bookings as b on b.id = c.booking_id
      where b.ride_request_id = 'a3100000-0000-4000-8000-000000000001'),
    'c1', (select c::text from public.conversations as c where c.id = 'a3500000-0000-4000-8000-000000000001')
      = (select row from c1_before))
  $p$) as v;
select is((select pg_temp.out(v) from acc1), 'accepted', 'U-DRV accepts RQ1');
select is((select (v #>> '{probe,n}')::int from acc1), 1, 'the accept opens exactly one conversation');
select is((select v #>> '{probe,row}' from acc1), '(t,t,t,t,t,t,t,t)',
  'with the booking''s trip, U-DRV and U-REQ, read-only at the window''s end + 7 days and purged 30 days after it');
select is((select v #>> '{probe,c1}' from acc1), 'true', 'and C1, the trip''s other thread, is unchanged');

-- A booking inserted cancelled opens none; one inserted confirmed opens its own (the trigger's condition).
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  edit_seq_seen, cancelled_at)
select 'a3300000-0000-4000-8000-0000000000e1', t.id, pg_temp.uid('U-PIN'), t.driver_id, 'cancelled_by_system', 'Kaslik',
  t.departure_at, t.window_end_at, 1, now() from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
select is((select count(*)::int from public.conversations where booking_id = 'a3300000-0000-4000-8000-0000000000e1'), 0,
  'a booking inserted cancelled opens no conversation');
delete from public.bookings where id = 'a3300000-0000-4000-8000-0000000000e1';
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  edit_seq_seen)
select 'a3300000-0000-4000-8000-0000000000e2', t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed', 'Kaslik',
  t.departure_at, t.window_end_at, 1 from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
select is((select count(*)::int from public.conversations where booking_id = 'a3300000-0000-4000-8000-0000000000e2'
  and passenger_id = pg_temp.uid('U-PIN')), 1, 'a booking inserted confirmed opens its own');
select is(pg_temp.state($s$insert into public.conversations (trip_id, booking_id, read_only_at, purge_after)
  select trip_id, id, now(), now() from public.bookings where id = 'a3300000-0000-4000-8000-0000000000e2'$s$), '23505',
  'one conversation per booking (conversations_booking_key)');
delete from public.bookings where id = 'a3300000-0000-4000-8000-0000000000e2';

-- A booking_conflict accept (DL-18) leaves no conversation: U-REQ already holds a seat the same day and direction.
savepoint conflict;
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, window_end_at, seats_total)
select 'a2800000-0000-4000-8000-0000000000c1', t.occurrence_date, pg_temp.uid('U-PIN'), c.id, 'to_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', t.departure_at + interval '6 hours', t.departure_at + interval '6 hours 40 minutes',
  t.departure_at + interval '7 hours 10 minutes', 3
from public.trips as t, public.campuses as c where t.id = 'a2800000-0000-4000-8000-000000000001' and c.code = 'CSM';
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at, edit_seq_seen)
select t.id, pg_temp.uid('U-REQ'), t.driver_id, 'confirmed', 'Kaslik', t.departure_at, t.window_end_at, 1
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000c1';
create temp table acc2 as select pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-000000000001',
  'a1500000-0000-4000-8000-000000000002', p_keep => true) as v;
select is((select pg_temp.out(v) from acc2), 'booking_conflict', 'a seat the same day and direction: booking_conflict');
select is((select count(*)::int from public.conversations where trip_id = 'a2800000-0000-4000-8000-000000000001'
  and passenger_id = pg_temp.uid('U-REQ')), 0, 'and no conversation on T1 for U-REQ');
rollback to savepoint conflict;

-- 4. A cancellation closes the thread (03 §3.15: read-only at cancel + chat.read_only_after_cancel; 03 §3.13): the
-- earlier of its time and the one it had, closed_reason booking_cancelled unless another reason came first.
savepoint cancel;
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() - interval '30 minutes'
where id = 'a3300000-0000-4000-8000-000000000001';
select is((select row(c.read_only_at = now() + interval '90 minutes', c.closed_reason)::text from public.conversations as c
  where c.id = 'a3500000-0000-4000-8000-000000000001'), '(t,booking_cancelled)',
  'B1 cancelled 30 minutes ago: C1 read-only at cancel + 2 h, closed_reason booking_cancelled');
select is((select row(c.driver_id is not null, c.passenger_id is not null, c.purge_after = b.window_end_at + interval '30 days')::text
  from public.conversations as c join public.bookings as b on b.id = c.booking_id
  where c.id = 'a3500000-0000-4000-8000-000000000001'), '(t,t,t)', 'its members and purge time stay');
rollback to savepoint cancel;
savepoint cancel;
update public.conversations set read_only_at = now() - interval '1 hour', closed_reason = 'blocked'
where id = 'a3500000-0000-4000-8000-000000000001';
update public.bookings set status = 'cancelled_by_driver', cancelled_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
select is((select row(c.read_only_at = now() - interval '1 hour', c.closed_reason)::text from public.conversations as c
  where c.id = 'a3500000-0000-4000-8000-000000000001'), '(t,blocked)',
  'a cancellation never extends an earlier read-only time, and keeps an earlier reason (a block)');
rollback to savepoint cancel;
savepoint cancel;
update public.bookings set status = 'boarded' where id = 'a3300000-0000-4000-8000-000000000001';
select is((select c::text from public.conversations as c where c.id = 'a3500000-0000-4000-8000-000000000001'),
  (select row from c1_before), 'a status change that is not a cancellation leaves the thread as it was');
rollback to savepoint cancel;
-- Review round 1 (R1-2): the trigger reads chat.read_only_after_cancel (an editable setting), not a constant.
savepoint cancel;
update public.app_settings set value = '3' where key = 'chat.read_only_after_cancel';
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() - interval '30 minutes'
where id = 'a3300000-0000-4000-8000-000000000001';
select is((select c.read_only_at - (now() - interval '30 minutes') from public.conversations as c
  where c.id = 'a3500000-0000-4000-8000-000000000001'), interval '3 hours',
  'with chat.read_only_after_cancel = 3, read-only at cancel + 3 h');
rollback to savepoint cancel;
select is((select row(c.read_only_at > now(), c.read_only_at = b.cancelled_at + interval '2 hours', c.closed_reason)::text
  from public.conversations as c join public.bookings as b on b.id = c.booking_id
  where c.id = 'a3500000-0000-4000-8000-000000000002'), '(t,t,booking_cancelled)',
  'Ccx, cancelled 1 h ago, is writable one more hour (a fixture check: it is inserted with the trigger''s rule)');

-- 5. Membership (02 :397, :1098; DM-8; 08 §6.6 T-BLK): the two members of a live pair, nobody else, no staff branch.
select is(pg_temp.member('U-DRV', 'a3500000-0000-4000-8000-000000000001') || ' '
  || pg_temp.member('U-ACC', 'a3500000-0000-4000-8000-000000000001'), 'true true', 'U-DRV and U-ACC are C1''s members');
select is(pg_temp.member('U-UNR', 'a3500000-0000-4000-8000-000000000001') || ' '
  || pg_temp.member('U-REQ', 'a3500000-0000-4000-8000-000000000001') || ' '
  || pg_temp.member('MOD', 'a3500000-0000-4000-8000-000000000001') || ' '
  || pg_temp.member('ADM', 'a3500000-0000-4000-8000-000000000001'), 'false false false false',
  'U-UNR, U-REQ, MOD and ADM are not (no staff branch, DM-9)');
select is(pg_temp.reads('U-DRV', 'a3500000-0000-4000-8000-000000000001') || ' | '
  || pg_temp.reads('U-ACC', 'a3500000-0000-4000-8000-000000000001'), '1 3 | 1 3', 'both read C1 and its three messages');
select is(pg_temp.reads('U-UNR', 'a3500000-0000-4000-8000-000000000001'), '0 0', 'U-UNR reads neither');
select is(pg_temp.member('U-CXL', 'a3500000-0000-4000-8000-000000000002') || ' '
  || pg_temp.member('U-DRV', 'a3500000-0000-4000-8000-000000000002'), 'true true',
  'a cancelled booking''s thread stays with its two members (02 :1098 has no time term)');
select is(pg_temp.reads('U-DRV', 'a3500000-0000-4000-8000-000000000003') || ' | '
  || pg_temp.reads('U-BLK', 'a3500000-0000-4000-8000-000000000003'), '0 0 | 0 0',
  'Cblk: U-DRV blocked U-BLK, so neither reads the thread nor its messages (02 :1098)');
savepoint blk;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select is(pg_temp.member('U-DRV', 'a3500000-0000-4000-8000-000000000001') || ' '
  || pg_temp.member('U-ACC', 'a3500000-0000-4000-8000-000000000001'), 'false false',
  'once U-ACC blocks U-DRV, C1 is hidden from both (T-BLK)');
select is(pg_temp.reads('U-DRV', 'a3500000-0000-4000-8000-000000000001') || ' | '
  || pg_temp.reads('U-ACC', 'a3500000-0000-4000-8000-000000000001'), '0 0 | 0 0', 'with its messages');
rollback to savepoint blk;
savepoint blk;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is(pg_temp.reads('U-DRV', 'a3500000-0000-4000-8000-000000000001') || ' | '
  || pg_temp.reads('U-ACC', 'a3500000-0000-4000-8000-000000000001'), '0 0 | 0 0', 'and the same the other way');
rollback to savepoint blk;
savepoint blk;
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-ACC');
-- B35 part 2a: back to the design (03 §3.15, §4.8; D-Q1 dropped, decisions log Tue 15 Dec 2026): a suspended
-- member stays a member and reads the thread; send_message keeps them from writing (36-send-message).
select ok(private.conversation_member(pg_temp.uid('U-ACC'), 'a3500000-0000-4000-8000-000000000001'),
  'a suspended member is still a member: they read, and send_message refuses them (03 §3.15)');
-- Part 2a review round 1 (M): only suspension keeps the thread; a banned or deleting member has nothing social
-- (02 DM-8; 08 §6.7), so neither reads it nor joins its topic.
update public.profile_private set account_status = 'banned', suspended_until = null where user_id = pg_temp.uid('U-ACC');
select ok(not private.conversation_member(pg_temp.uid('U-ACC'), 'a3500000-0000-4000-8000-000000000001'),
  'a banned member is no member');
update public.profile_private set account_status = 'deleting' where user_id = pg_temp.uid('U-ACC');
select ok(not private.conversation_member(pg_temp.uid('U-ACC'), 'a3500000-0000-4000-8000-000000000001'),
  'nor is a member whose account is being deleted');
select ok(private.conversation_member(pg_temp.uid('U-DRV'), 'a3500000-0000-4000-8000-000000000001'),
  'while the other member keeps the thread');
rollback to savepoint blk;
savepoint blk;
update public.conversations set passenger_id = null where id = 'a3500000-0000-4000-8000-000000000001';
select is(pg_temp.member('U-DRV', 'a3500000-0000-4000-8000-000000000001'), 'true',
  'a deleted counterpart (null) blocks nobody: the remaining member keeps the thread (02 :397)');
rollback to savepoint blk;
select ok(not private.conversation_member(null, 'a3500000-0000-4000-8000-000000000001')
  and not private.conversation_member(pg_temp.uid('U-DRV'), null)
  and not private.conversation_member(pg_temp.uid('U-DRV'), 'a3500000-0000-4000-8000-0000000000ff'),
  'a null viewer, a null or an unknown conversation: false, never null');

-- 6. Branch (2) of the ride context (02 §5.3): a conversation links its two members both ways.
select ok(private.in_ride_context(pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'))
  and private.in_ride_context(pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV')), 'C1 links U-DRV and U-ACC both ways');
select ok(private.in_ride_context(pg_temp.uid('U-DRV'), pg_temp.uid('U-CXL'))
  and private.in_ride_context(pg_temp.uid('U-CXL'), pg_temp.uid('U-DRV')),
  'Ccx links U-DRV and U-CXL: a conversation that is not purged (08 :605)');
select ok(not private.in_ride_context(pg_temp.uid('U-DRV'), pg_temp.uid('U-BLK'))
  and not private.in_ride_context(pg_temp.uid('U-BLK'), pg_temp.uid('U-DRV')), 'Cblk does not: the block wins');
select ok(private.in_ride_context(pg_temp.uid('U-DRV'), pg_temp.uid('U-REQ'))
  and private.in_ride_context(pg_temp.uid('U-REQ'), pg_temp.uid('U-DRV')), 'branch (1), RQ1, still links U-DRV and U-REQ');
select ok(private.in_ride_context(pg_temp.uid('U-ACC'), pg_temp.uid('U-CXL'))
  and private.in_ride_context(pg_temp.uid('U-CXL'), pg_temp.uid('U-ACC')),
  'two passengers of one trip with live seats are linked by branch (3) (B33; 68-in-ride-context-bookings)');
select is(pg_temp.read_as('U-ACC', format('select first_name from public.profiles where id = %L', pg_temp.uid('U-DRV'))), 'Karim',
  'U-ACC reads U-DRV''s profile');
select is(pg_temp.read_as('U-DRV', format('select public.get_person_card(%L) ->> ''first_name''', pg_temp.uid('U-ACC'))), 'Maya',
  'and U-DRV gets U-ACC''s card');
savepoint ctx;
delete from public.conversations where id = 'a3500000-0000-4000-8000-000000000001';
select ok(private.in_ride_context(pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC')),
  'once C1 is purged (deleted), U-ACC''s live seat on U-DRV''s trip still links them (branch (3), B33)');
select is((select count(*)::int from public.messages where conversation_id = 'a3500000-0000-4000-8000-000000000001'), 0,
  'and its messages go with it (on delete cascade)');
rollback to savepoint ctx;
savepoint ctx;
update public.profile_private set account_status = 'banned' where user_id = pg_temp.uid('U-ACC');
select ok(not private.in_ride_context(pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC')), 'a banned subject is outside it');
rollback to savepoint ctx;
savepoint ctx;
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-ACC');
select ok(not private.in_ride_context(pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV')), 'an inactive viewer has none');
rollback to savepoint ctx;
savepoint ctx;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select ok(not private.in_ride_context(pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC')), 'a block ends it');
rollback to savepoint ctx;

-- 7. The CHECKs (02 §6.5.1, §6.5.2): each refused with 23514; the good rows pass.
select is(pg_temp.state($s$insert into public.messages (conversation_id, sender_id, kind, body)
  values ('a3500000-0000-4000-8000-000000000001', '5b000000-0000-4000-8000-000000000001', 'text', E'Line one\nline two')$s$), 'ok',
  'a text with a line break');
select is(pg_temp.state($s$insert into public.messages (conversation_id, sender_id, kind, body, quick_reply_code)
  values ('a3500000-0000-4000-8000-000000000001', '5b000000-0000-4000-8000-000000000001', 'quick_reply', 'at_pickup', 'at_pickup')$s$),
  'ok', 'a quick reply with its code (02 :1118)');
select is(pg_temp.state($s$insert into public.messages (conversation_id, kind, body)
  values ('a3500000-0000-4000-8000-000000000001', 'system', 'The trip was updated.')$s$), 'ok', 'a system line with no sender');
select is(pg_temp.state($s$insert into public.messages (conversation_id, sender_id, kind, body)
  values ('a3500000-0000-4000-8000-000000000001', '5b000000-0000-4000-8000-000000000001', 'quick_reply', 'on_my_way')$s$),
  '23514', 'a quick reply without a code');
select is(pg_temp.state($s$insert into public.messages (conversation_id, sender_id, kind, body, quick_reply_code)
  values ('a3500000-0000-4000-8000-000000000001', '5b000000-0000-4000-8000-000000000001', 'text', 'Hi', 'on_my_way')$s$),
  '23514', 'a text with a code');
select is(pg_temp.state($s$insert into public.messages (conversation_id, sender_id, kind, body, quick_reply_code)
  values ('a3500000-0000-4000-8000-000000000001', '5b000000-0000-4000-8000-000000000001', 'quick_reply', 'arrived', 'arrived')$s$),
  '23514', 'a code outside the list: arrived');
select is(pg_temp.state($s$insert into public.messages (conversation_id, sender_id, kind, body)
  values ('a3500000-0000-4000-8000-000000000001', '5b000000-0000-4000-8000-000000000001', 'text', repeat('a', 1001))$s$),
  '23514', '1001 characters');
select is(pg_temp.state($s$insert into public.messages (conversation_id, sender_id, kind, body)
  values ('a3500000-0000-4000-8000-000000000001', '5b000000-0000-4000-8000-000000000001', 'text', repeat('a', 1000))$s$),
  'ok', '1000 characters');
select is(pg_temp.state($s$insert into public.messages (conversation_id, sender_id, kind, body)
  values ('a3500000-0000-4000-8000-000000000001', '5b000000-0000-4000-8000-000000000001', 'text', E'a\x07b')$s$),
  '23514', 'a control character (BEL)');
select is(pg_temp.state($s$insert into public.messages (conversation_id, sender_id, kind, body)
  values ('a3500000-0000-4000-8000-000000000001', '5b000000-0000-4000-8000-000000000001', 'text', '')$s$),
  '23514', 'an empty body');
select is(pg_temp.state($s$insert into public.messages (conversation_id, sender_id, kind, body)
  values ('a3500000-0000-4000-8000-000000000001', '5b000000-0000-4000-8000-000000000001', 'system', 'The trip was updated.')$s$),
  '23514', 'a system line with a sender');
select is(pg_temp.state($s$insert into public.messages (conversation_id, sender_id, kind, body)
  values ('a3500000-0000-4000-8000-000000000001', null, 'text', 'Hi')$s$), '23514', 'a text with no sender');
select is(pg_temp.state($s$insert into public.messages (conversation_id, sender_id, kind, body, client_msg_id)
  select 'a3500000-0000-4000-8000-000000000001', '5b000000-0000-4000-8000-000000000001', 'text', 'Hi', 'c1000000-0000-4000-8000-000000000001'
  from generate_series(1, 2)$s$), '23505', 'one client_msg_id per sender and conversation');
select is(pg_temp.state($s$insert into public.messages (conversation_id, sender_id, kind, body, client_msg_id)
  values ('a3500000-0000-4000-8000-000000000001', '5b000000-0000-4000-8000-000000000001', 'text', 'Hi', 'c1000000-0000-4000-8000-000000000001'),
         ('a3500000-0000-4000-8000-000000000001', '5b000000-0000-4000-8000-000000000002', 'text', 'Hi', 'c1000000-0000-4000-8000-000000000001')$s$),
  'ok', 'the same key from the other member is another message');
select is(pg_temp.state($s$update public.conversations set read_only_at = purge_after + interval '1 second'
  where id = 'a3500000-0000-4000-8000-000000000001'$s$), '23514', 'read-only after the purge time');
select is(pg_temp.state($s$update public.conversations set closed_reason = 'expired'
  where id = 'a3500000-0000-4000-8000-000000000001'$s$), '23514', 'a closed_reason outside the list');
select is(pg_temp.state($s$update public.conversations set closed_reason = 'moderation'
  where id = 'a3500000-0000-4000-8000-000000000001'$s$), 'ok', 'moderation is one');
select has_trigger('public', 'conversations', 'conversations_touch', 'updated_at follows each change (touch_updated_at)');

-- 8. The helpers' rights (T-FN-2, 02 :2132): the policy helper for authenticated, everything else the owner's; the
-- triggers run as the owner (they write tables a member cannot).
select ok(has_function_privilege('authenticated', 'private.rls_conversation_member(uuid)', 'execute')
  and not has_function_privilege('anon', 'private.rls_conversation_member(uuid)', 'execute')
  and not has_function_privilege('service_role', 'private.rls_conversation_member(uuid)', 'execute'),
  'rls_conversation_member: authenticated only');
select ok(not has_function_privilege('authenticated', 'private.conversation_member(uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.open_conversation()', 'execute')
  and not has_function_privilege('authenticated', 'private.close_conversation_on_cancel()', 'execute')
  and not has_function_privilege('anon', 'private.conversation_member(uuid, uuid)', 'execute')
  and not has_function_privilege('service_role', 'private.conversation_member(uuid, uuid)', 'execute'),
  'conversation_member and the two triggers: the owner only');
select is((select string_agg(p.proname || ':' || p.prosecdef || ':' || coalesce(array_to_string(p.proconfig, ','), ''), ' '
    order by p.proname)
  from pg_proc as p where p.pronamespace = 'private'::regnamespace
    and p.proname in ('conversation_member', 'rls_conversation_member', 'open_conversation', 'close_conversation_on_cancel')),
  'close_conversation_on_cancel:true:search_path="" conversation_member:true:search_path="" '
  || 'open_conversation:true:search_path="" rls_conversation_member:true:search_path=""',
  'all four are SECURITY DEFINER with an empty search_path');
select is(pg_temp.read_as('U-DRV', 'select private.conversation_member(''5b000000-0000-4000-8000-000000000001'', '
  || '''a3500000-0000-4000-8000-000000000001'')::text'), '42501', 'a member cannot call conversation_member');

select * from finish();
rollback;
