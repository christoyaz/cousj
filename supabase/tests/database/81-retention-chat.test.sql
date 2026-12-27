-- B43 part 7b (design 02 §10.1, §6.5.1; 08 §20.7, T-RET-01): private.job_retention_chat deletes a conversation and
-- its messages at purge_after (trip end + 30 days); an open report or contest keeps it, and a held thread goes 30
-- days after its last report closes. On the fixtures' C1 (an open report and contest), Ccx and Cblk (neither).
-- Fictitious people only; everything rolls back.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
-- B92: the fixtures' group (G1) is 104-group-chat's; this file counts 1:1 threads.
delete from public.conversations where kind = 'trip_group';
select plan(34);
set local search_path = "$user", public, extensions;

create function pg_temp.c(p_n integer) returns uuid
language sql immutable as $$ select ('a3500000-0000-4000-8000-00000000000' || p_n)::uuid $$;
create function pg_temp.left_() returns text
language sql volatile as $$
  select coalesce(string_agg(right(c.id::text, 1), ',' order by c.id), 'none') from public.conversations as c
  where c.id in (pg_temp.c(1), pg_temp.c(2), pg_temp.c(3))
$$;
create function pg_temp.messages(p_n integer) returns integer
language sql stable as $$ select count(*)::int from public.messages as m where m.conversation_id = pg_temp.c(p_n) $$;
create function pg_temp.due(p_n integer) returns timestamptz
language sql stable as $$ select c.purge_after from public.conversations as c where c.id = pg_temp.c(p_n) $$;
-- R1, the fixture report on C1, closed at p_at.
create function pg_temp.close_r1(p_at timestamptz) returns void
language sql as $$
  update public.reports set status = 'dismissed', closed_at = p_at where id = 'a3900000-0000-4000-8000-000000000001'
$$;
create function pg_temp.end_contest() returns void
language sql as $$
  update public.disputes set status = 'withdrawn' where id = 'a3800000-0000-4000-8000-0000000000d1'
$$;

-- 1. Not before purge_after; at it, to the instant.
select is(private.job_retention_chat(now()), 0, 'nothing is due yet');
select is(private.job_retention_chat(pg_temp.due(2) - interval '1 second'), 0, 'not a second early');
savepoint due;
select is(private.job_retention_chat(now() + interval '90 days'), 2, 'past purge_after, the two plain threads go');
select is(pg_temp.left_(), '1', 'C1 is kept: an open report and contest name it');
select is(pg_temp.messages(2) + pg_temp.messages(3), 0, 'their messages go with them');
select is(pg_temp.messages(1), 3, 'C1 keeps its messages');
select is(private.job_retention_chat(now() + interval '90 days'), 0, 'a second run changes nothing (T-RET)');
rollback to savepoint due;

-- 2. A contest alone keeps a thread, and so does a report alone.
savepoint contest_only;
select pg_temp.close_r1(now() - interval '1 day');
select is(private.job_retention_chat(now() + interval '90 days'), 2, 'the open contest still keeps C1');
rollback to savepoint contest_only;
savepoint report_only;
select pg_temp.end_contest();
select is(private.job_retention_chat(now() + interval '90 days'), 2, 'the open report still keeps C1');
rollback to savepoint report_only;

-- 3. A held thread: 30 days after its last report closes.
savepoint held;
update public.conversations set legal_hold = true where id = pg_temp.c(1);
select pg_temp.end_contest();
select pg_temp.close_r1(now() + interval '60 days');
select is(private.job_retention_chat(now() + interval '90 days' - interval '1 second') || ' ' || pg_temp.left_(),
  '2 1', 'kept until 30 days after the close');
select is(private.job_retention_chat(now() + interval '90 days'), 1, 'then it goes');
select is((select r.evidence ->> 'schema' || ' ' || coalesce(r.conversation_id::text, 'unlinked') from public.reports as r
  where r.id = 'a3900000-0000-4000-8000-000000000001'), '1 unlinked', 'the report and its evidence stay');
rollback to savepoint held;
savepoint held_unexplained;
update public.conversations set legal_hold = true where id = pg_temp.c(2);
select is(private.job_retention_chat(now() + interval '400 days') || ' ' || pg_temp.left_(), '1 1,2',
  'a hold with no report to date it from is never lifted by the job');
rollback to savepoint held_unexplained;

-- The other open states of a report, a contest of the whole trip, the last of two closes and the setting itself.
savepoint open_states;
select pg_temp.end_contest();
update public.reports set status = 'open' where id = 'a3900000-0000-4000-8000-000000000001';
select is(private.job_retention_chat(now() + interval '90 days'), 2, 'an open report keeps C1');
update public.reports set status = 'in_review' where id = 'a3900000-0000-4000-8000-000000000001';
update public.reports set status = 'escalated' where id = 'a3900000-0000-4000-8000-000000000001';
select is(private.job_retention_chat(now() + interval '90 days'), 0, 'so does an escalated one');
rollback to savepoint open_states;
savepoint trip_contest;
insert into public.disputes (subject, trip_id, booking_id, opened_by, opened_role, reason_code, window_ends_at)
select 'interrupted_trip', t.id, null, t.driver_id, 'driver', 'late_not_measured', now() + interval '1 day'
from public.trips as t join public.conversations as c on c.trip_id = t.id where c.id = pg_temp.c(2);
select is(private.job_retention_chat(now() + interval '90 days') || ' ' || pg_temp.left_(), '1 1,2',
  'an open contest of the whole trip keeps its threads');
rollback to savepoint trip_contest;
savepoint two_reports;
update public.conversations set legal_hold = true where id = pg_temp.c(1);
select pg_temp.end_contest();
select pg_temp.close_r1(now() + interval '20 days');
insert into public.reports (reporter_id, target_kind, target_user_id, conversation_id, category, source, evidence,
  status, closed_at)
select r.reporter_id, r.target_kind, r.target_user_id, r.conversation_id, r.category, r.source, r.evidence,
  'dismissed', now() + interval '65 days'
from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000001';
select is(private.job_retention_chat(now() + interval '90 days') || ' ' || pg_temp.left_(), '2 1',
  'the last close counts, not the first');
update public.app_settings set value = '10' where key = 'chat.purge_after_trip';
select is(private.job_retention_chat(now() + interval '90 days'), 1, 'and the days are the setting''s');
rollback to savepoint two_reports;

-- The path a moderator takes (03 §3.17): closing a report leaves legal_hold set, so the thread lasts 30 days from the
-- close even when that is after its purge date, and then goes. A contest opened and ended on a held thread changes none
-- of it.
savepoint moderated;
select pg_temp.end_contest();
update public.conversations set legal_hold = true where id = pg_temp.c(1);
update public.reports set status = 'in_review' where id = 'a3900000-0000-4000-8000-000000000001';
select tests.authenticate_as('MOD');
select public.admin_dismiss_report('a3900000-0000-4000-8000-000000000001', 'No rule was broken here.');
reset role;
select is((select c.legal_hold::text || ' ' || r.status from public.conversations as c
  join public.reports as r on r.conversation_id = c.id where c.id = pg_temp.c(1)), 'true dismissed',
  'a dismissed report leaves the flag set');
select private.release_dispute_hold((select c.booking_id from public.conversations as c where c.id = pg_temp.c(1)));
update public.reports set closed_at = pg_temp.due(1) - interval '1 day' where id = 'a3900000-0000-4000-8000-000000000001';
select private.job_retention_chat(pg_temp.due(1) + interval '29 days' - interval '1 second');
select ok(exists (select 1 from public.conversations where id = pg_temp.c(1)),
  'kept past its purge date until 30 days after the close');
select private.job_retention_chat(pg_temp.due(1) + interval '29 days');
select ok(not exists (select 1 from public.conversations where id = pg_temp.c(1)), 'and gone on that day, flag set or not');
rollback to savepoint moderated;

savepoint one_of_two;
select pg_temp.end_contest();
update public.conversations set legal_hold = true where id = pg_temp.c(1);
insert into public.reports (reporter_id, target_kind, target_user_id, conversation_id, category, source, evidence,
  status, closed_at)
select r.reporter_id, r.target_kind, r.target_user_id, r.conversation_id, r.category, r.source, r.evidence,
  'dismissed', now()
from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000001';
select private.job_retention_chat(now() + interval '400 days');
select ok(exists (select 1 from public.conversations where id = pg_temp.c(1)),
  'closing one of two reports keeps the thread');
rollback to savepoint one_of_two;

-- 4. The nightly job runs the step, and names it when it fails.
savepoint nightly;
select private.job_privacy_retention(now() + interval '90 days');
select is(pg_temp.left_(), '1', 'privacy-retention deletes the due threads');
select is((select r.error from private.job_runs as r where r.job = 'privacy-retention' order by r.id desc limit 1),
  null::text, 'with no error');
rollback to savepoint nightly;
create function tests.refuse_delete() returns trigger language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = 'planted';
end;
$$;
create trigger refuse_delete before delete on public.conversations for each row execute function tests.refuse_delete();
select private.job_privacy_retention(now() + interval '90 days');
select is((select r.error from private.job_runs as r where r.job = 'privacy-retention' order by r.id desc limit 1),
  'retention_chat: P0001', 'a failure names the step and the SQLSTATE');
select is(pg_temp.left_(), '1,2,3', 'and deletes nothing');

-- 5. A trip moved by a time edit takes its chats' dates with it (02 §6.5.1 "re-fixed by the steps that move a
-- trip's end"), so the job never deletes a moved trip's chat on the old date. T1 (C1 open, C2 closed by its cancellation).
create function pg_temp.move(p_by interval) returns void
language sql as $$
  update public.trips set departure_at = departure_at + p_by, planned_arrival_at = planned_arrival_at + p_by,
    latest_arrival_at = latest_arrival_at + p_by, window_end_at = window_end_at + p_by
  where id = (select c.trip_id from public.conversations as c where c.id = pg_temp.c(2))
$$;
create function pg_temp.dates(p_n integer) returns text
language sql volatile as $$
  select (c.read_only_at - t.window_end_at)::text || ' | ' || (c.purge_after - t.window_end_at)::text
  from public.conversations as c join public.trips as t on t.id = c.trip_id where c.id = pg_temp.c(p_n)
$$;
drop trigger refuse_delete on public.conversations;
savepoint moved;
select pg_temp.move(interval '40 days');
select is(pg_temp.dates(1), '7 days | 30 days', 'moved later: read-only and purge follow the trip');
select private.job_retention_chat(now() + interval '45 days');
select ok(exists (select 1 from public.conversations where id = pg_temp.c(2)), 'and it outlives the old purge date');
select pg_temp.move(interval '-90 days');
select is(pg_temp.dates(1), '7 days | 30 days', 'moved earlier too');
rollback to savepoint moved;
savepoint closed;
update public.conversations set closed_reason = 'blocked', read_only_at = now() where id = pg_temp.c(2);
select pg_temp.move(interval '40 days');
select is((select c.read_only_at from public.conversations as c where c.id = pg_temp.c(2)), now(),
  'a closed thread stays closed from the same instant');
select is(split_part(pg_temp.dates(2), ' | ', 2), '30 days', 'while its purge date follows');
select pg_temp.move(interval '-90 days');
select ok((select c.read_only_at = c.purge_after from public.conversations as c where c.id = pg_temp.c(2)),
  'a move far earlier never leaves read-only after the purge date');
rollback to savepoint closed;
-- A row left wrong by an edit made before the trigger: private.refix_conversations puts it right.
savepoint stale;
update public.conversations set purge_after = purge_after - interval '20 days' where id = pg_temp.c(1);
select lives_ok($$ select private.refix_conversations(c.trip_id) from public.conversations as c
  where c.id = pg_temp.c(1) $$, 'the refix runs');
select is(pg_temp.dates(1), '7 days | 30 days', 'and restores the dates');
rollback to savepoint stale;

select * from finish();
rollback;
