-- B92 part 2 (docs/design/review-log.md X7-3; 03 §3.15; 08 §9.4): sending, listing and reading in a trip group. Every
-- chat rule of the 1:1 thread holds; a member reads from their newest join; a blocked pair never reads or is told of
-- each other's lines, either way; everything is off with features.group_chat. Fictitious people only; rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(45);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- A statement run as a persona, its effects kept: the value, or the message and rule of the refusal.
create function pg_temp.run(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v = message_text, v_detail = pg_exception_detail;
    if v_detail ~ '^\{' then
      v := concat_ws(' ', v, coalesce(v_detail::jsonb ->> 'rule', v_detail::jsonb ->> 'reason'));
    end if;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- An answer as JSON; an error message reads as no key at all.
create function pg_temp.j(p text) returns jsonb
language sql immutable as $$ select case when p like '{%' then p::jsonb else '{}'::jsonb end $$;

create function pg_temp.grp() returns uuid
language sql stable as $$
  select c.id from public.conversations as c
  where c.trip_id = 'a2800000-0000-4000-8000-000000000001' and c.kind = 'trip_group'
$$;
create function pg_temp.say(p_code text, p_body text, p_cmid uuid default null) returns text
language sql as $$
  select pg_temp.run(p_code, format('select public.send_message_to_group(%L, %L, null, %L)::text',
    pg_temp.grp(), p_body, p_cmid))
$$;
-- The bodies a persona reads, oldest first: through the RPC, and through the table (RLS).
create function pg_temp.reads(p_code text) returns text
language sql as $$
  select pg_temp.run(p_code, format($q$select coalesce(string_agg(x ->> 'body', ',' order by (x ->> 'id')::bigint), '')
    from jsonb_array_elements(public.list_group_messages(%L) -> 'messages') as x$q$, pg_temp.grp()))
$$;
create function pg_temp.table_reads(p_code text) returns text
language sql as $$
  select pg_temp.run(p_code, format(
    $q$select coalesce(string_agg(m.body, ',' order by m.id), '') from public.messages as m where m.conversation_id = %L$q$,
    pg_temp.grp()))
$$;
-- One field of the persona's group row in list_group_conversations.
create function pg_temp.row_of(p_code text, p_path text) returns text
language sql as $$
  select pg_temp.run(p_code, format(
    $q$select x #>> %L from jsonb_array_elements(public.list_group_conversations()) as x where x ->> 'id' = %L$q$,
    p_path, pg_temp.grp()))
$$;
-- Who has a message.new for this group, by persona code.
create function pg_temp.told() returns text
language sql stable as $$
  select coalesce(string_agg(p.code, ',' order by p.code), '') from public.notifications as n
  join tests.personas as p on p.user_id = n.user_id
  where n.type = 'message.new' and n.ctx = jsonb_build_object('group_id', pg_temp.grp())
$$;
create function pg_temp.sent_on(p_topic text, p_event text) returns integer
language sql stable as $$
  select count(*)::int from realtime.messages as m where m.topic = p_topic and m.event = p_event
$$;

update public.app_settings set value = 'true' where key = 'features.group_chat';
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select t.id, pg_temp.uid(c.code), t.driver_id, 'confirmed', 'Fixture corner', t.departure_at, t.window_end_at, now(),
  t.edit_seq
from public.trips as t cross join (values ('U-REQ'), ('U-PIN')) as c (code)
where t.id = 'a2800000-0000-4000-8000-000000000001';

-- 1. Send: the line is stored from the caller and broadcast on the key's topic; the others are told, not the sender.
select is(pg_temp.j(pg_temp.say('U-ACC', '  Hello all  ', 'c9200000-0000-4000-8000-000000000001')) ? 'message_id', true,
  'a passenger sends');
select is((select row(m.body, m.kind, m.sender_id = pg_temp.uid('U-ACC'))::text from public.messages as m
  where m.conversation_id = pg_temp.grp()), '("Hello all",text,t)', 'stored trimmed');
select is(pg_temp.sent_on('conversation:' || (select topic_key from public.conversations where id = pg_temp.grp()),
  'message.created'), 1, 'message.created goes to the topic key');
select is(pg_temp.sent_on('conversation:' || pg_temp.grp(), 'message.created'), 0, 'never to the row id''s topic');
select is(pg_temp.told(), 'U-DRV,U-PIN,U-REQ', 'every other current member is told');
select ok(exists (select 1 from jsonb_array_elements(private.export_data(pg_temp.uid('U-DRV')) -> 'notifications') as n
  where n -> 'ctx' ->> 'group_id' = pg_temp.grp()::text), 'the export keeps a group notice''s group_id');
select is((select c.last_message_at from public.conversations as c where c.id = pg_temp.grp()), null,
  'the group row carries no activity time: a blocked member could read it');
select is(pg_temp.j(pg_temp.say('U-ACC', 'Hello all', 'c9200000-0000-4000-8000-000000000001')) ->> 'message_id',
  (select id::text from public.messages where conversation_id = pg_temp.grp()), 'a resend returns the first line');

-- 2. The chat rules.
select is(pg_temp.say('U-UNR', 'Hi'), 'not_found', 'not a member');
select is(pg_temp.say('U-ACC', '   '), 'invalid_input required', 'clean text');
select ok(pg_temp.j(pg_temp.run('U-ACC', format('select public.send_message_to_group(%L, null, ''boarded'')::text',
  pg_temp.grp()))) ? 'message_id', 'a passenger''s quick reply');
select is(pg_temp.run('U-DRV', format('select public.send_message_to_group(%L, null, ''boarded'')::text', pg_temp.grp())),
  'invalid_input role', 'a quick reply of the other side');
update public.app_settings set value = '["fixtureword"]' where key = 'moderation.denylist';
select is(pg_temp.j(pg_temp.say('U-REQ', 'a fixtureword line')) ->> 'message', 'invalid_input',
  'the community rules answer a refusal');
select is((select count(*)::int from public.messages where conversation_id = pg_temp.grp()
  and body like '%fixtureword%'), 0, 'a refused line is stored nowhere');
select is((select count(*)::int from private.rate_limit_counters where action = 'filter_hit@60'
  and subject = pg_temp.uid('U-REQ')::text), 1, 'and counted');

-- 3. Blocks: per pair, both ways, in the RPCs, in RLS and in what is pushed.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-PIN'), pg_temp.uid('U-REQ'));
delete from public.notifications where type = 'message.new';
select pg_temp.say('U-PIN', 'From Pin');
select is(pg_temp.told(), 'U-ACC,U-DRV', 'the blocked member is not told');
delete from public.notifications where type = 'message.new';
select pg_temp.say('U-REQ', 'From Req');
select is(pg_temp.told(), 'U-ACC,U-DRV', 'nor the blocker, the other way');
select is(pg_temp.reads('U-ACC'), 'Hello all,boarded,From Pin,From Req', 'a third member reads all');
select is(pg_temp.reads('U-PIN'), 'Hello all,boarded,From Pin', 'the blocker reads none of the blocked');
select is(pg_temp.reads('U-REQ'), 'Hello all,boarded,From Req', 'nor the blocked of the blocker');
select is(pg_temp.table_reads('U-PIN') || ' / ' || pg_temp.table_reads('U-REQ'),
  'Hello all,boarded,From Pin / Hello all,boarded,From Req', 'RLS holds the same rule');
select is(pg_temp.row_of('U-PIN', '{last_message,excerpt}'), 'From Pin', 'the list''s last line is filtered too');
select is(pg_temp.row_of('U-PIN', '{unread_count}'), '2', 'and the unread count');
select is(pg_temp.row_of('U-DRV', '{unread_count}'), '4', 'a third member''s count');
-- Times are taken under the group's row lock, not at the transaction's start: they follow the order of the lines.
select pg_temp.run('U-DRV', format('select public.mark_group_read(%L, %L)::text', pg_temp.grp(),
  (select min(id) from public.messages where conversation_id = pg_temp.grp())));
select is(pg_temp.row_of('U-DRV', '{unread_count}'), '3', 'reading the first line leaves the later ones unread');
select is(pg_temp.run('U-PIN', format($q$select count(*)::text from jsonb_array_elements(
  public.list_group_conversations()) as x, jsonb_array_elements(x -> 'members') as p
  where x ->> 'id' = %L and p ->> 'id' = %L$q$, pg_temp.grp(), pg_temp.uid('U-REQ'))), '0', 'the blocked is not listed');
select is(pg_temp.run('U-PIN', format('select public.mark_group_read(%L, %L)::text', pg_temp.grp(),
  (select id from public.messages where conversation_id = pg_temp.grp() and body = 'From Req'))),
  'not_found', 'a hidden line cannot be marked');
select ok(pg_temp.j(pg_temp.run('U-PIN', format('select public.mark_group_read(%L, %L)::text', pg_temp.grp(),
  (select id from public.messages where conversation_id = pg_temp.grp() and body = 'From Pin')))) ? 'read_at',
  'marks a read line');
select is(pg_temp.row_of('U-PIN', '{unread_count}'), '0', 'nothing unread after');

-- 4. Who left and who comes back.
create temp table k on commit drop as select topic_key from public.conversations where id = pg_temp.grp();
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-REQ');
select is((select string_agg(p.code, ',' order by p.code) from realtime.messages as m
  join tests.personas as p on m.topic = 'user:' || p.user_id where m.event = 'roster_changed'
  and m.payload ->> 'conversation_id' = pg_temp.grp()::text), 'U-ACC,U-DRV,U-PIN', 'roster_changed to who remains');
select is(pg_temp.reads('U-REQ') || '|' || pg_temp.table_reads('U-REQ'), 'not_found|', 'who left reads nothing');
select is(pg_temp.say('U-REQ', 'Still here?'), 'not_found', 'nor sends');
-- The lines so far are an hour old, and those who stayed joined before them.
update public.conversation_members set joined_at = now() - interval '2 hours' where conversation_id = pg_temp.grp();
update public.messages set created_at = now() - interval '1 hour' where conversation_id = pg_temp.grp();
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select t.id, pg_temp.uid('U-REQ'), t.driver_id, 'confirmed', 'Fixture corner', t.departure_at, t.window_end_at, now(),
  t.edit_seq from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.reads('U-REQ') || '|' || pg_temp.table_reads('U-REQ'), '|', 'back: nothing from before the new join');
select pg_temp.say('U-ACC', 'Welcome back');
select is(pg_temp.reads('U-REQ') || '|' || pg_temp.table_reads('U-REQ'), 'Welcome back|Welcome back',
  'and what comes after');
-- A join in the same transaction as the line before it, as a send that began first and took the lock first.
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-REQ') and status = 'confirmed';
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select t.id, pg_temp.uid('U-REQ'), t.driver_id, 'confirmed', 'Fixture corner', t.departure_at, t.window_end_at, now(),
  t.edit_seq from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.reads('U-REQ') || '|' || pg_temp.table_reads('U-REQ'), '|', 'a line just before a join is not read');

-- 5. A group line is reported by who reads it (106-group-reports): refused to anyone else.
select is(pg_temp.run('U-UNR', format($q$select public.create_report('message', %L, 'inappropriate_message', 'chat',
  p_client_request_id => 'c9200000-0000-4000-8000-0000000000aa')::text$q$,
  (select max(id)::text from public.messages where conversation_id = pg_temp.grp()))), 'not_found',
  'create_report refuses a group line to a non-member');

-- 6. The rate limit, the suspended member, the flag.
update public.app_settings set value = '1' where key = 'chat.max_per_minute';
select is(pg_temp.say('U-ACC', 'one more'), 'rate_limited', 'per group per sender');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day',
  status_changed_at = now() where user_id = pg_temp.uid('U-PIN');
select is(pg_temp.say('U-PIN', 'x'), 'account_inactive suspended', 'a suspended member sends nothing');
select ok(pg_temp.reads('U-PIN') like 'Hello all%', 'and reads');
update public.app_settings set value = 'false' where key = 'features.group_chat';
select is(concat_ws(' | ', pg_temp.say('U-DRV', 'x'), pg_temp.reads('U-DRV'),
  pg_temp.run('U-DRV', format('select public.mark_group_read(%L, 1)::text', pg_temp.grp())),
  pg_temp.run('U-DRV', 'select public.list_group_conversations()::text'), pg_temp.table_reads('U-DRV')),
  'invalid_input not_available | invalid_input not_available | invalid_input not_available | [] | ',
  'flag off: nothing sends, lists or reads');
update public.app_settings set value = 'true' where key = 'features.group_chat';

-- 7. Read-only: after the window, and at once when the trip is cancelled.
select is(pg_temp.row_of('U-DRV', '{state}'), 'open', 'open');
create temp table ro on commit drop as select read_only_at from public.conversations where id = pg_temp.grp();
update public.conversations set read_only_at = now() where id = pg_temp.grp();
select is(pg_temp.say('U-DRV', 'x') || ' ' || pg_temp.row_of('U-DRV', '{state}'), 'invalid_state read_only read_only',
  'past read_only_at');
update public.conversations set read_only_at = (select read_only_at from ro) where id = pg_temp.grp();
update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.say('U-DRV', 'x') || ' ' || pg_temp.row_of('U-DRV', '{state}'), 'invalid_state read_only read_only',
  'a cancelled trip');

-- 8. An open contest of a booking on the trip holds the group from the purge.
delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001'; -- the fixtures' own contest
insert into public.disputes (subject, trip_id, booking_id, opened_by, opened_role, reason_code, window_ends_at)
select 'interrupted_trip', b.trip_id, b.id, b.passenger_id, 'passenger', 'late_not_measured', now() + interval '1 day'
from public.bookings as b
where b.trip_id = 'a2800000-0000-4000-8000-000000000001' and b.passenger_id = pg_temp.uid('U-PIN');
create temp table g on commit drop as select pg_temp.grp() as id;
select private.job_retention_chat(now() + interval '90 days');
select is((select count(*)::int from public.conversations where id = (select id from g)), 1, 'held by the contest');
delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
select private.job_retention_chat(now() + interval '90 days');
select is((select count(*)::int from public.conversations where id = (select id from g)), 0, 'then purged');

select * from finish();
rollback;
