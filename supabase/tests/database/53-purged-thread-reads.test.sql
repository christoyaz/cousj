-- B35/B39 follow-up, audit finding M1 (design 02 §5.3 branch (2), §5.4, §6.5.1, §7.2 :1931; 03 §3.15; 08 §6.3, §6.4;
-- BUILD-STEPS B39 part 2): a thread past conversations.purge_after is hidden from BOTH members, held or not. The
-- table path (private.conversation_member behind conversations_select and messages_select, the conversation:
-- Realtime topic) and branch (2) of private.in_ride_context (profiles_select, get_person_card) test purge_after,
-- as list_conversations, list_messages and mark_conversation_read already do. Until the purge job (B43) deletes the
-- row, and for a held thread (legal_hold) for good, a thread that stayed visible told the other member a report
-- exists. Fictitious personas; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(23);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- One read as a persona, its single value as text (SQLSTATE when refused, '<null>' when no row); rolled back.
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

-- How many conversation and message rows of C1 the persona reads, as 'conversations messages'.
create function pg_temp.reads(p_code text) returns text
language sql as $$
  select pg_temp.read_as(p_code, 'select count(*)::text from public.conversations where id = ''a3500000-0000-4000-8000-000000000001''')
    || ' ' || pg_temp.read_as(p_code, 'select count(*)::text from public.messages where conversation_id = ''a3500000-0000-4000-8000-000000000001''')
$$;

-- The other member's first name through profiles_select, and through get_person_card.
create function pg_temp.profile(p_viewer text, p_subject text) returns text
language sql as $$
  select pg_temp.read_as(p_viewer, format('select first_name from public.profiles where id = %L', pg_temp.uid(p_subject)))
$$;
create function pg_temp.card(p_viewer text, p_subject text) returns text
language sql as $$
  select pg_temp.read_as(p_viewer, format('select public.get_person_card(%L) ->> ''first_name''', pg_temp.uid(p_subject)))
$$;
-- Whether the persona may join C1's conversation: topic (realtime_select's helper).
create function pg_temp.topic(p_code text) returns text
language sql as $$
  select pg_temp.read_as(p_code, 'select private.rls_conversation_topic(''conversation:a3500000-0000-4000-8000-000000000001'')::text')
$$;

-- B33 (branch (3) of the ride context): U-ACC's seat B1 on U-DRV's T1 links them by itself while it is live. The
-- sections below test branch (2) alone, so the seat is first made old news: cancelled 3 days ago, as the owner, with the
-- status trigger off for this write only.
create function pg_temp.seat_past() returns void
language plpgsql as $$
begin
  alter table public.bookings disable trigger bookings_status;
  update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() - interval '3 days'
  where id = 'a3300000-0000-4000-8000-000000000001';
  alter table public.bookings enable trigger bookings_status;
end;
$$;
set constraints all immediate;

-- 1. Before the date (the fixtures' C1, U-DRV and U-ACC, purged 30 days after the window): both read it, see each
-- other, and join the topic.
select is(pg_temp.reads('U-DRV') || ' | ' || pg_temp.reads('U-ACC'), '1 3 | 1 3', 'C1 is read by both members before its purge date');
select is(pg_temp.profile('U-DRV', 'U-ACC') || ' ' || pg_temp.profile('U-ACC', 'U-DRV'), 'Maya Karim',
  'and each reads the other''s profile');
select is(pg_temp.card('U-DRV', 'U-ACC') || ' ' || pg_temp.card('U-ACC', 'U-DRV'), 'Maya Karim', 'and gets the other''s card');
select is(pg_temp.topic('U-DRV') || ' ' || pg_temp.topic('U-ACC'), 'true true', 'and both join its topic');

-- 2. Past purge_after, not held: the thread is gone for both, and so is the link it gave (no other context links
-- U-DRV and U-ACC once the seat is past: RQ1 is U-DRV's and U-REQ's).
savepoint purged;
select pg_temp.seat_past();
update public.conversations set read_only_at = now() - interval '2 days', purge_after = now() - interval '1 day'
where id = 'a3500000-0000-4000-8000-000000000001';
select is(pg_temp.reads('U-DRV') || ' | ' || pg_temp.reads('U-ACC'), '0 0 | 0 0',
  'past purge_after neither member reads the conversation or its messages (M1)');
select is(pg_temp.profile('U-DRV', 'U-ACC') || ' ' || pg_temp.profile('U-ACC', 'U-DRV'), '<null> <null>',
  'nor the other''s profile');
select is(pg_temp.card('U-DRV', 'U-ACC') || ' ' || pg_temp.card('U-ACC', 'U-DRV'), 'PT404 PT404',
  'and get_person_card answers not_found both ways');
select ok(not private.in_ride_context(pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'))
  and not private.in_ride_context(pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV')), 'the ride context ends both ways');
select is(pg_temp.topic('U-DRV') || ' ' || pg_temp.topic('U-ACC'), 'false false', 'and the conversation: topic is closed');
select ok(not private.conversation_member(pg_temp.uid('U-DRV'), 'a3500000-0000-4000-8000-000000000001')
  and not private.conversation_member(pg_temp.uid('U-ACC'), 'a3500000-0000-4000-8000-000000000001'),
  'private.conversation_member is false for both');
select is(pg_temp.profile('U-DRV', 'U-REQ'), 'Jad', 'while RQ1, a pending request, still links U-DRV and U-REQ');
select is((select count(*)::int from public.messages where conversation_id = 'a3500000-0000-4000-8000-000000000001'), 3,
  'and the rows stay for the purge job and for staff evidence (nothing is deleted here)');
rollback to savepoint purged;

-- 3. Past purge_after and held (a report or a contest holds it): the same, the held row is not a way back in.
savepoint held;
select pg_temp.seat_past();
update public.conversations set read_only_at = now() - interval '40 days', purge_after = now() - interval '5 days',
  legal_hold = true
where id = 'a3500000-0000-4000-8000-000000000001';
select is(pg_temp.reads('U-DRV') || ' | ' || pg_temp.reads('U-ACC'), '0 0 | 0 0',
  'a held thread past purge_after is hidden from both members (BUILD-STEPS B39 part 2)');
select is(pg_temp.profile('U-DRV', 'U-ACC') || ' ' || pg_temp.profile('U-ACC', 'U-DRV'), '<null> <null>',
  'its members no longer read each other''s profile through it');
select is(pg_temp.card('U-DRV', 'U-ACC') || ' ' || pg_temp.card('U-ACC', 'U-DRV'), 'PT404 PT404', 'nor get a card');
select is(pg_temp.topic('U-DRV') || ' ' || pg_temp.topic('U-ACC'), 'false false', 'nor join the topic');
rollback to savepoint held;

-- 4. A held thread whose date has not come stays readable, as the fixtures' C1 does without the hold.
savepoint held_early;
update public.conversations set legal_hold = true where id = 'a3500000-0000-4000-8000-000000000001';
select is(pg_temp.reads('U-DRV') || ' | ' || pg_temp.reads('U-ACC'), '1 3 | 1 3', 'a held thread before its date is read by both');
rollback to savepoint held_early;

-- 5. The boundary, like the RPCs'' purge_after <= now(): at the instant it is purged, one second before it is not.
-- now() is fixed inside the transaction.
savepoint edge;
select pg_temp.seat_past();
update public.conversations set read_only_at = now() - interval '1 day', purge_after = now()
where id = 'a3500000-0000-4000-8000-000000000001';
select is(pg_temp.reads('U-DRV') || ' | ' || pg_temp.reads('U-ACC'), '0 0 | 0 0', 'purge_after = now() is purged');
select is(pg_temp.card('U-DRV', 'U-ACC'), 'PT404', 'and the card is gone');
update public.conversations set purge_after = now() + interval '1 second'
where id = 'a3500000-0000-4000-8000-000000000001';
select is(pg_temp.reads('U-DRV') || ' | ' || pg_temp.reads('U-ACC'), '1 3 | 1 3', 'one second before it is not purged');
select is(pg_temp.card('U-DRV', 'U-ACC'), 'Maya', 'and the card is open');
rollback to savepoint edge;

-- 6. Other members and the block, suspension and ban rules are untouched: U-UNR still reads nothing.
select is(pg_temp.reads('U-UNR'), '0 0', 'a stranger still reads neither');
select ok(private.conversation_member(pg_temp.uid('U-DRV'), 'a3500000-0000-4000-8000-000000000001'),
  'and the member helper still answers true for a live thread');

select * from finish();
rollback;
