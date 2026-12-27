-- B92 part 2b (docs/design/review-log.md X7-3; 03 §3.15, §3.17; 08 §9.4): reporting a line of a trip group. A line can
-- be reported by someone who could read it when it was sent, whatever a later block or a lost seat says; the snapshot holds it and, with the reporter's yes, at most 10 lines
-- before and 10 after that the reporter reads; staff reach the snapshot and nothing else of the group. Fictitious
-- people only; rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(40);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- One statement as a persona (aal2 for staff), keeping its effects: its value, or the refusal's message.
create function pg_temp.run(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v = message_text;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.j(p text) returns jsonb
language sql immutable as $$ select case when p like '{%' then p::jsonb else '{}'::jsonb end $$;

create function pg_temp.grp() returns uuid
language sql stable as $$
  select c.id from public.conversations as c
  where c.trip_id = 'a2800000-0000-4000-8000-000000000001' and c.kind = 'trip_group'
$$;
create function pg_temp.line(p_code text, p_body text, p_at timestamptz default clock_timestamp()) returns bigint
language sql as $$
  insert into public.messages (conversation_id, sender_id, kind, body, created_at)
  values (pg_temp.grp(), pg_temp.uid(p_code), 'text', p_body, p_at) returning id
$$;
create function pg_temp.id_of(p_body text) returns bigint
language sql stable as $$
  select m.id from public.messages as m where m.conversation_id = pg_temp.grp() and m.body = p_body
$$;
-- The answer of a report on a line: the report's id, or the refusal.
create function pg_temp.file(p_code text, p_body text, p_yes boolean, p_category text default 'harassment') returns text
language sql as $$
  select coalesce(pg_temp.j(x.v) ->> 'report_id', x.v)
  from (select pg_temp.run(p_code, format('select public.create_report(''message'', %L, %L, ''chat'', null, %L)::text',
    pg_temp.id_of(p_body), p_category, p_yes)) as v) as x
$$;
-- The bodies of a report's snapshot, in order.
create function pg_temp.snap(p_report text) returns text
language sql stable as $$
  select string_agg(e ->> 'body', ',' order by o)
  from public.reports as r, jsonb_array_elements(r.evidence -> 'messages') with ordinality as t (e, o)
  where r.id::text = p_report
$$;
create function pg_temp.detail(p_report text) returns jsonb
language sql as $$
  select pg_temp.j(pg_temp.run('MOD', format('select public.admin_get_report(%L)::text', p_report)))
$$;
create function pg_temp.thread(p_report text) returns text
language sql as $$
  select pg_temp.run('MOD', format('select public.admin_get_report_conversation(%L, %L)::text', p_report,
    'Checking the reported exchange.'))
$$;
create function pg_temp.remove(p_report text, p_body text) returns text
language sql as $$
  select coalesce(pg_temp.j(x.v) ->> 'message_id', x.v)
  from (select pg_temp.run('MOD', format('select public.admin_remove_message(%L, %s, %L)::text', p_report,
    pg_temp.id_of(p_body), 'This message breaks the rules.')) as v) as x
$$;
create function pg_temp.take(p_report text) returns text
language sql as $$
  select pg_temp.run('MOD', format('select public.admin_assign_report(%L, %L)::text', p_report, pg_temp.uid('MOD')))
$$;

update public.app_settings set value = 'true' where key = 'features.group_chat';
update public.app_settings set value = '50' where key = 'limits.reports_per_day';
-- U-ACC holds a seat on this trip already; two more join, and the driver is the fourth.
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select t.id, pg_temp.uid(c.code), t.driver_id, 'confirmed', 'Fixture corner', t.departure_at, t.window_end_at, now(),
  t.edit_seq
from public.trips as t cross join (values ('U-REQ'), ('U-PIN')) as c (code)
where t.id = 'a2800000-0000-4000-8000-000000000001';
-- Their seats counted, as an accept counts them: the cancels below give them back.
update public.trips set seats_booked = seats_booked + 2 where id = 'a2800000-0000-4000-8000-000000000001';
-- U-ACC, the reporter, blocks U-PIN.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-PIN'));

\o /dev/null
-- Oldest first: one line before U-ACC's join, 12 readable ones (with a blocked and a removed one among the newest),
-- the reported line, and as many after it.
select pg_temp.line('U-DRV', 'before the join', now() - interval '3 days');
select pg_temp.line(case when n % 2 = 0 then 'U-DRV' else 'U-ACC' end, 'b' || n) from generate_series(1, 12) as n;
select pg_temp.line('U-PIN', 'blocked b');
select pg_temp.line('U-DRV', 'removed b');
select pg_temp.line('U-REQ', 'the reported line');
select pg_temp.line('U-PIN', 'blocked a');
select pg_temp.line('U-DRV', 'removed a');
select pg_temp.line(case when n % 2 = 0 then 'U-DRV' else 'U-ACC' end, 'a' || n) from generate_series(1, 12) as n;
update public.messages set hidden_at = now() where conversation_id = pg_temp.grp() and body like 'removed %';
\o

-- 1. Who may report a line: whoever could read it when it was sent. Every refusal reads as a line that does not exist.
select is(pg_temp.file('U-UNR', 'the reported line', true), 'not_found', 'not a member');
select is(pg_temp.file('U-REQ', 'the reported line', true), 'not_found', 'not one''s own line');
select is(pg_temp.file('U-ACC', 'before the join', true), 'not_found', 'not a line from before the join');
select is(pg_temp.file('U-ACC', 'blocked b', true), 'not_found', 'not across a block');
select is(pg_temp.file('U-ACC', 'removed b', true), 'not_found', 'not a removed line');
update public.app_settings set value = 'false' where key = 'features.group_chat';
select is(pg_temp.file('U-ACC', 'the reported line', true), 'not_found', 'nothing with the flag off');
update public.app_settings set value = 'true' where key = 'features.group_chat';
update public.profile_private set account_status = 'banned' where user_id = pg_temp.uid('U-REQ');
select is(pg_temp.file('U-ACC', 'the reported line', true), 'not_found', 'a banned sender, as in a 1:1 thread');
update public.profile_private set account_status = 'active' where user_id = pg_temp.uid('U-REQ');

-- 2. The snapshot and the hold.
select pg_temp.file('U-ACC', 'the reported line', false) as alone \gset
select is(pg_temp.snap(:'alone'), 'the reported line', 'without the yes: the reported line only');
select is((select row(r.target_user_id = pg_temp.uid('U-REQ'), r.trip_id = 'a2800000-0000-4000-8000-000000000001',
    r.booking_id is null, r.conversation_id = pg_temp.grp(), r.message_id = pg_temp.id_of('the reported line'))::text
  from public.reports as r where r.id::text = :'alone'), '(t,t,t,t,t)', 'the sender, the trip and the group');
select is((select c.legal_hold from public.conversations as c where c.id = pg_temp.grp()), true, 'the group is held');
select pg_temp.file('U-ACC', 'the reported line', true) as shared \gset
select is(pg_temp.snap(:'shared'),
  'b3,b4,b5,b6,b7,b8,b9,b10,b11,b12,the reported line,a1,a2,a3,a4,a5,a6,a7,a8,a9,a10',
  'with the yes: 10 before and 10 after that the reporter reads');
select is((select string_agg(distinct e ->> 'sender', ',' order by e ->> 'sender')
  from public.reports as r, jsonb_array_elements(r.evidence -> 'messages') as e where r.id::text = :'shared'),
  'other,reporter,target', 'a third member is neither the reporter nor the reported');
select is(pg_temp.file('U-ACC', 'the reported line', true), :'shared', 'the same report again is the same one');

-- 3. Staff reach the snapshot, never the group.
select pg_temp.take(:'alone') \g /dev/null
select pg_temp.take(:'shared') \g /dev/null
select is(pg_temp.detail(:'alone') ->> 'has_conversation', 'false', 'without the yes: no conversation is offered');
select is(pg_temp.detail(:'shared') ->> 'has_conversation', 'false', 'nor with it: it is a group');
select is(pg_temp.thread(:'alone'), 'conversation_not_attached', 'without the yes: the group is not read');
select is(pg_temp.thread(:'shared'), 'conversation_not_attached', 'with the yes: nor then');
select is(pg_temp.remove(:'alone', 'b12'), 'not_found', 'without the yes: no other line is reached');
select is(pg_temp.remove(:'shared', 'b2'), 'not_found', 'with the yes: not an 11th line before');
select is(pg_temp.remove(:'shared', 'a11'), 'not_found', 'nor an 11th after');
select is(pg_temp.remove(:'shared', 'blocked a'), 'not_found', 'nor a line the reporter does not read');
select is(pg_temp.remove(:'shared', 'b12'), pg_temp.id_of('b12')::text, 'a line of the snapshot can be removed');
select is(pg_temp.remove(:'alone', 'the reported line'), pg_temp.id_of('the reported line')::text,
  'the reported line can be removed');
select is(pg_temp.run('U-DRV', format($q$select (x ->> 'removed') || ' ' || coalesce(x ->> 'body', '-')
  from jsonb_array_elements(public.list_group_messages(%L, null, null, 100) -> 'messages') as x
  where x ->> 'id' = %L$q$, pg_temp.grp(), pg_temp.id_of('the reported line'))), 'true -',
  'the group reads it as removed');
select is(pg_temp.run('U-DRV', format('select count(*)::text from public.messages where id = %s',
  pg_temp.id_of('the reported line'))), '0', 'and RLS no longer shows it');

-- 4. A report is a safety act (02 §5.3): neither a block made after the line nor a lost seat stops it. The roster's
-- joins are moved back, so that a line can be dated before a block of this transaction (blocks are timed at its start).
update public.conversation_members set joined_at = now() - interval '2 days' where conversation_id = pg_temp.grp();
create function pg_temp.cancelled(p_code text) returns boolean
language sql stable as $$
  select m.left_at is not null from public.conversation_members as m
  where m.conversation_id = pg_temp.grp() and m.member_id = pg_temp.uid(p_code)
$$;
create function pg_temp.seat(p_code text) returns uuid
language sql stable as $$
  select b.id from public.bookings as b
  where b.trip_id = 'a2800000-0000-4000-8000-000000000001' and b.passenger_id = pg_temp.uid(p_code)
$$;
create function pg_temp.block(p_code text, p_other text) returns text
language sql as $$
  select coalesce(pg_temp.j(x.v) ->> 'blocked', x.v) from (select pg_temp.run(p_code,
    format('select public.block_user(%L)::text', pg_temp.uid(p_other))) as v) as x
$$;

\o /dev/null
select pg_temp.line('U-DRV', 'calm', now() - interval '3 minutes');
select pg_temp.line('U-REQ', 'rude, then blocked by the reader', now() - interval '2 minutes');
\o
-- Co-passengers with no request or thread between them cannot use block_user: the row is written as it would be.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-REQ'));
select matches(pg_temp.file('U-ACC', 'rude, then blocked by the reader', true), '^[0-9a-f-]{36}$',
  'the reader''s own block does not stop the report');
select pg_temp.line('U-REQ', 'sent under the block') \g /dev/null
select is(pg_temp.file('U-ACC', 'sent under the block', true), 'not_found', 'a line sent while the block stood');

-- Timed by the clock, as a sent line is: each is sent just before the seat is lost.
select pg_temp.line('U-DRV', 'rude, then removed') \g /dev/null
select pg_temp.run('U-DRV', format(
  'select public.remove_passenger(%L, p_reason_code => ''car_problem'', p_ack_late => true)::text',
  pg_temp.seat('U-REQ'))) \g /dev/null
select ok(pg_temp.cancelled('U-REQ'), 'the driver removes the reader');
select pg_temp.line('U-DRV', 'after the removal') \g /dev/null
select pg_temp.file('U-REQ', 'rude, then removed', false) as removed_alone \gset
select matches(:'removed_alone'::text, '^[0-9a-f-]{36}$', 'a removed passenger reports the line');
select pg_temp.file('U-REQ', 'rude, then removed', true) as removed \gset
select isnt(:'removed'::text, :'removed_alone'::text, 'adding the yes is a new report: there are neighbours');
select ok(pg_temp.snap(:'removed') like '%,rude, then removed', 'with the neighbours from the seat, none after it');
select is(pg_temp.file('U-REQ', 'after the removal', true), 'not_found', 'not a line sent after the seat was lost');

select pg_temp.line('U-DRV', 'rude, then left') \g /dev/null
select pg_temp.run('U-PIN', format('select public.cancel_booking(%L, p_ack_late => true)::text',
  pg_temp.seat('U-PIN'))) \g /dev/null
select ok(pg_temp.cancelled('U-PIN'), 'the reader cancels their own seat');
select matches(pg_temp.file('U-PIN', 'rude, then left', true), '^[0-9a-f-]{36}$', 'and still reports the line');

select pg_temp.line('U-DRV', 'rude, then blocks the reader', now() - interval '1 minute') \g /dev/null
select is(pg_temp.block('U-DRV', 'U-ACC'), 'true', 'the sender blocks the reader');
select ok(pg_temp.cancelled('U-ACC'), 'which ends the reader''s seat');
select matches(pg_temp.file('U-ACC', 'rude, then blocks the reader', true), '^[0-9a-f-]{36}$',
  'the sender''s block does not stop the report');

-- 5. Retention: an open report holds the group past its purge date; after the last one closes it goes.
delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001'; -- the fixtures' own contest
update public.conversations set read_only_at = now() - interval '2 days', purge_after = now() - interval '1 day'
where id = pg_temp.grp();
select is(pg_temp.file('U-ACC', 'calm', false), 'not_found', 'a group past its purge date takes no report, held or not');
select private.job_retention_chat(now()) \g /dev/null
select ok(pg_temp.grp() is not null, 'kept while a report on it is open');
update public.reports set status = 'dismissed', closed_at = now() - interval '40 days' where conversation_id = pg_temp.grp();
select private.job_retention_chat(now()) \g /dev/null
select is(pg_temp.grp(), null, 'deleted once the reports are long closed');

select * from finish();
rollback;
