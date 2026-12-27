-- B92 part 1 (docs/design/review-log.md X7-3; 02 §6.5): the trip's group chat, database only. The roster follows the
-- bookings through one trigger, nothing is written with features.group_chat off, a removed member loses the group at
-- once, and the 1:1 RPCs never see a group row. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(33);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- One value read as a persona, or the SQLSTATE when refused; the role and claims are reset after.
create function pg_temp.read_as(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    raise exception using errcode = 'P0099', message = coalesce(v, '<null>');
  exception
    when sqlstate 'P0099' then get stacked diagnostics v = message_text;
    when others then get stacked diagnostics v = returned_sqlstate;
  end;
  return v;
end;
$$;

create function pg_temp.book(p_code text, p_status public.booking_status default 'confirmed') returns uuid
language sql as $$
  insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
    confirmed_at, edit_seq_seen)
  select t.id, pg_temp.uid(p_code), t.driver_id, p_status, 'Fixture corner', t.departure_at, t.window_end_at, now(),
    t.edit_seq
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
  returning id
$$;

create function pg_temp.grp() returns uuid
language sql stable as $$
  select c.id from public.conversations as c
  where c.trip_id = 'a2800000-0000-4000-8000-000000000001' and c.kind = 'trip_group'
$$;
create function pg_temp.topic() returns uuid
language sql stable as $$ select c.topic_key from public.conversations as c where c.id = pg_temp.grp() $$;

-- The current roster, as sorted persona codes.
create function pg_temp.roster() returns text
language sql stable as $$
  select coalesce(string_agg(p.code, ',' order by p.code), '') from public.conversation_members as m
  join tests.personas as p on p.user_id = m.member_id
  where m.conversation_id = pg_temp.grp() and m.left_at is null
$$;

-- 'group row, roster rows, topic by key, topic by id' as the persona.
create function pg_temp.sees(p_code text) returns text
language sql as $$
  select concat_ws(' ',
    pg_temp.read_as(p_code, format('select count(*)::text from public.conversations where id = %L', pg_temp.grp())),
    pg_temp.read_as(p_code, format(
      'select count(*)::text from public.conversation_members where conversation_id = %L', pg_temp.grp())),
    pg_temp.read_as(p_code, format('select private.rls_conversation_topic(%L)::text', 'conversation:' || pg_temp.topic())),
    pg_temp.read_as(p_code, format('select private.rls_conversation_topic(%L)::text', 'conversation:' || pg_temp.grp())))
$$;

-- 1. The flag off (the default): a confirmed booking writes nothing of the group.
select pg_temp.book('U-REQ');
select is((select count(*)::int from public.conversations where kind = 'trip_group' and trip_id =
  'a2800000-0000-4000-8000-000000000001'), 0, 'flag off: no group');
select is((select count(*)::int from public.conversation_members as m join public.conversations as c
  on c.id = m.conversation_id where c.trip_id = 'a2800000-0000-4000-8000-000000000001'), 0, 'flag off: no roster');

update public.app_settings set value = 'true' where key = 'features.group_chat';

-- 2. The first confirmed booking opens the group with everyone who already has a seat.
select pg_temp.book('U-PIN');
select isnt(pg_temp.grp(), null, 'flag on: a confirmed booking opens the group');
select is(pg_temp.roster(), 'U-ACC,U-DRV,U-PIN,U-REQ', 'the driver and every seated passenger, not the cancelled one');
select ok((select c.booking_id is null and c.passenger_id is null and c.driver_id is null and c.topic_key is not null
  and c.read_only_at = t.window_end_at + interval '168 hours' and c.purge_after = t.window_end_at + interval '30 days'
  from public.conversations as c join public.trips as t on t.id = c.trip_id where c.id = pg_temp.grp()),
  'the group row: no booking, no pair, a topic key, the 1:1 chat''s window');
select is((select count(*)::int from public.conversations where trip_id = 'a2800000-0000-4000-8000-000000000001'
  and kind = 'direct'), 4, 'each booking keeps its 1:1 thread');

-- 3. One group a trip, and the shape checks.
select pg_temp.book('U-INV');
select is(pg_temp.roster(), 'U-ACC,U-DRV,U-INV,U-PIN,U-REQ', 'a later booking joins the same group');
select throws_ok($$ insert into public.conversations (trip_id, kind, topic_key, read_only_at, purge_after)
  values ('a2800000-0000-4000-8000-000000000001', 'trip_group', gen_random_uuid(), now(), now()) $$,
  '23505', null, 'one group per trip');
select throws_ok($$ update public.conversations set passenger_id = pg_temp.uid('U-ACC') where id = pg_temp.grp() $$,
  '23514', null, 'a group names no passenger');
select throws_ok($$ update public.conversations set booking_id = null
  where id = 'a3500000-0000-4000-8000-000000000001' $$, '23514', null, 'a direct thread keeps its booking');

-- 4. Who reads: members only, on the topic of the key and never of the id.
select is(pg_temp.sees('U-DRV'), '1 5 true false', 'the driver');
select is(pg_temp.sees('U-ACC'), '1 5 true false', 'a passenger');
select is(pg_temp.sees('U-UNR'), '0 0 false false', 'not a member');

-- 5. A block between two passengers hides each roster row from the other; neither leaves.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-PIN'), pg_temp.uid('U-REQ'));
select is(pg_temp.sees('U-PIN') || ' / ' || pg_temp.sees('U-REQ'), '1 4 true false / 1 4 true false',
  'a blocked pair: both stay, neither reads the other''s row');

-- 6. A cancellation removes at once and rotates the topic.
create temporary table before_loss on commit drop as select pg_temp.topic() as k;
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-ACC');
select is(pg_temp.roster(), 'U-DRV,U-INV,U-PIN,U-REQ', 'the cancelled passenger left');
select isnt(pg_temp.topic(), (select k from before_loss), 'the topic key rotated');
select is(pg_temp.sees('U-ACC'), '0 0 false false', 'the removed member reads nothing');
select is(pg_temp.read_as('U-ACC', format('select private.rls_conversation_topic(%L)::text',
  'conversation:' || (select k from before_loss))), 'false', 'nor the old topic');

-- 7. Booking again rejoins, from the new join.
update public.conversation_members set joined_at = now() - interval '1 day', read_at = now()
where conversation_id = pg_temp.grp() and member_id = pg_temp.uid('U-ACC');
select pg_temp.book('U-ACC');
select ok((select left_at is null and joined_at > now() and joined_at <= clock_timestamp() and read_at is null from public.conversation_members
  where conversation_id = pg_temp.grp() and member_id = pg_temp.uid('U-ACC')), 'rejoined, with a new joined_at');

-- 8. The other ways out, and the ones that are not.
update public.bookings set status = 'boarded'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-PIN');
update public.bookings set status = 'completed'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-PIN');
select is(pg_temp.roster(), 'U-ACC,U-DRV,U-INV,U-PIN,U-REQ', 'boarded and completed stay');
update public.bookings set status_before_dispute = status, status = 'disputed'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-PIN');
select is(pg_temp.roster(), 'U-ACC,U-DRV,U-INV,U-PIN,U-REQ', 'a contest of a completed seat keeps the member');
update public.bookings set status = 'no_show', status_before_dispute = null
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-PIN');
select is(pg_temp.roster(), 'U-ACC,U-DRV,U-INV,U-REQ', 'a no-show leaves');
update public.bookings set status = 'boarded'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-INV');
update public.bookings set status = 'completed'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-INV');
update public.bookings set passenger_id = null
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-INV');
select is(pg_temp.roster(), 'U-ACC,U-DRV,U-REQ', 'an anonymised booking (account deletion) leaves');
create temporary table before_delete on commit drop as select pg_temp.topic() as k;
delete from public.conversation_members where conversation_id = pg_temp.grp() and member_id = pg_temp.uid('U-REQ');
select isnt(pg_temp.topic(), (select k from before_delete), 'a roster row deleted (profile cascade) rotates the key');

-- 9. The flag turned off again: the roster is still kept true.
update public.app_settings set value = 'false' where key = 'features.group_chat';
update public.bookings set status = 'cancelled_by_system', cancelled_at = now()
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-ACC') and status = 'confirmed';
select is(pg_temp.roster(), 'U-DRV,U-REQ', 'flag off: losses still apply to an existing group');

-- 10. The 1:1 RPCs do not know a group: never listed, never an error, nothing written.
select is(pg_temp.read_as('U-DRV', format(
  'select count(*)::text from jsonb_array_elements(public.list_conversations()) as x where x ->> ''id'' = %L',
  pg_temp.grp())), '0', 'list_conversations leaves it out');
select is(pg_temp.read_as('U-DRV', format('select public.send_message(%L, ''Hello'', null, null)::text', pg_temp.grp())),
  'PT404', 'send_message: not_found until part 2');
select is(pg_temp.read_as('U-DRV', format('select public.list_messages(%L)::text', pg_temp.grp())), 'PT404',
  'list_messages: not_found');
select is(pg_temp.read_as('U-DRV', format('select public.mark_conversation_read(%L, 1)::text', pg_temp.grp())), 'PT404',
  'mark_conversation_read: not_found');
insert into public.messages (conversation_id, sender_id, kind, body)
values (pg_temp.grp(), pg_temp.uid('U-DRV'), 'text', 'Written by the owner, for the policy.');
select is(pg_temp.read_as('U-DRV', format('select count(*)::text from public.messages where conversation_id = %L',
  pg_temp.grp())), '0', 'no group message is readable until part 2 filters it');

select is(jsonb_array_length(private.export_data(pg_temp.uid('U-DRV')) -> 'group_chats'), 2,
  'the export holds the member''s groups (G1 of the fixtures and this one)');

-- 11. The trip's window moves the group with it, and the chat job purges it with its roster.
update public.trips set window_end_at = window_end_at + interval '1 hour'
where id = 'a2800000-0000-4000-8000-000000000001';
select ok((select c.purge_after = t.window_end_at + interval '30 days' from public.conversations as c
  join public.trips as t on t.id = c.trip_id where c.id = pg_temp.grp()), 'the window is re-fixed');
-- Part 2: an open contest of a booking on the trip holds its group (105); the fixtures have one on this trip.
delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
create temporary table gone on commit drop as select pg_temp.grp() as id;
select private.job_retention_chat(now() + interval '90 days');
select is((select count(*)::int from public.conversation_members where conversation_id = (select id from gone)), 0,
  'the chat job deletes the group and its roster');

select * from finish();
rollback;
