-- B33 part 1b, the booked passenger joins the trip's links (design 02 §5.3, §6.3.3, §6.3.4, §7.2; 03 DL-9; 08 §6.3,
-- §6.8, DM-7, DM-8, V-4, V-9, PT-RT-01..03): private.rls_trip_participant is the driver or a passenger holding a seat
-- (02 §5.3's rls_trip_passenger list), the passenger active and no block between them and the driver, as get_trip
-- answers a passenger. It feeds the trip: Realtime topic, the trips row, trip_stops and a trip-level dispute. A stop
-- of a rider hidden from the caller (a block, a suspended rider: private.person) and a removed stop are never read by
-- a passenger from the table, so the table never shows what get_trip hides. Who may call what is the generated
-- matrix; this file proves the rules. Fictitious people and public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(48);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs a statement as a persona: {"ok": result} or {state, message}. The call is rolled back.
create function pg_temp.call(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute 'select to_jsonb(r.v) from (' || p_sql || ') as r(v)' into v;
    raise exception using errcode = 'P0099', message = 'rollback', detail = jsonb_build_object('ok', v)::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_message = pg_exception_detail;
      v := v_message::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
      v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  return v;
end;
$$;

-- private.rls_trip_participant(T1) as a persona, as text.
create function pg_temp.part(p_code text) returns text
language sql as $$
  select (pg_temp.call(p_code, $q$select private.rls_trip_participant('a2800000-0000-4000-8000-000000000001')$q$)) ->> 'ok'
$$;

-- A count of rows a persona reads: p_sql is "select count(*) from ...".
create function pg_temp.n(p_code text, p_sql text) returns text
language sql as $$
  select (pg_temp.call(p_code, p_sql)) ->> 'ok'
$$;

-- What a persona reads of realtime.messages on a topic, as Realtime's join check does (20-trip-read's helper).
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
      select count(*)::text from realtime.messages as m where m.topic = p_topic and m.extension = 'broadcast' and m.event = 'probe');
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  return case when v_state = 'P0U01' then v_message else v_state end;
end;
$$;

-- The participant answer for B1's seat set to a status, as the owner (the transition trigger is off in this
-- savepoint only: the status is the question, not the way to it).
create function pg_temp.part_status(p_status text) returns text
language plpgsql as $$
declare
  v text;
begin
  begin
    alter table public.bookings disable trigger bookings_status;
    update public.bookings set status = p_status::public.booking_status,
      status_before_dispute = case when p_status = 'disputed' then 'confirmed'::public.booking_status end,
      cancelled_at = case when p_status like 'cancelled%' then now() - interval '3 days' end
    where id = 'a3300000-0000-4000-8000-000000000001';
    v := pg_temp.part('U-ACC');
    raise exception using errcode = 'P0099', message = 'rollback';
  exception when sqlstate 'P0099' then
    null;
  end;
  return v;
end;
$$;

-- 1. Who counts on T1 (the fixtures): the driver; U-ACC through B1 (confirmed). Not U-REQ (a pending request), not
-- U-CXL (a seat cancelled 1 h ago: the 24 h branch belongs to rls_trip_linked, not here), not a stranger, staff, anon.
select is(pg_temp.part('U-DRV'), 'true', 'the driver is a participant of T1');
select is(pg_temp.part('U-ACC'), 'true', 'U-ACC, confirmed on T1, is a participant (02 §5.3)');
select is(pg_temp.part('U-REQ'), 'false', 'U-REQ, a pending requester, is not');
select is(pg_temp.part('U-CXL'), 'false', 'U-CXL, cancelled 1 h ago, is not (a cancelled passenger stops seeing the car at once)');
select is(pg_temp.part('U-UNR'), 'false', 'a stranger is not');
select is(pg_temp.part('MOD'), 'false', 'staff are not');
select is(pg_temp.n('U-ACC', $q$select private.rls_trip_participant('a2800000-0000-4000-8000-000000000002')::text$q$), 'false',
  'a seat on T1 makes U-ACC no participant of T2');

-- 2. The seat statuses of 02 §5.3 count; a cancelled one does not.
select is(pg_temp.part_status('boarded'), 'true', 'boarded counts');
select is(pg_temp.part_status('completed'), 'true', 'completed counts');
select is(pg_temp.part_status('no_show'), 'true', 'no_show counts');
select is(pg_temp.part_status('driver_no_show'), 'true', 'driver_no_show counts');
select is(pg_temp.part_status('disputed'), 'true', 'disputed counts');
select is(pg_temp.part_status('cancelled_by_passenger'), 'false', 'cancelled_by_passenger does not');
select is(pg_temp.part_status('cancelled_by_driver'), 'false', 'cancelled_by_driver does not');
select is(pg_temp.part_status('cancelled_by_system'), 'false', 'cancelled_by_system does not');

-- 3. DM-7 and DM-8, as get_trip answers a passenger: a block with the driver, either way, an account that is not
-- active. The driver keeps the trip in any account state (20-trip-read; the trip: branch asks none of the driver).
savepoint blocks;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is(pg_temp.part('U-ACC'), 'false', 'the driver blocked U-ACC: not a participant (DM-7)');
select is(pg_temp.part('U-DRV'), 'true', 'and the driver still is');
rollback to savepoint blocks;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select is(pg_temp.part('U-ACC'), 'false', 'U-ACC blocked the driver: not a participant, the other way (DM-7)');
rollback to savepoint blocks;
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
  where user_id = pg_temp.uid('U-ACC');
select is(pg_temp.part('U-ACC'), 'false', 'a suspended passenger is not (DM-8)');
update public.profile_private set account_status = 'banned', suspended_until = null where user_id = pg_temp.uid('U-ACC');
select is(pg_temp.part('U-ACC'), 'false', 'a banned passenger is not (DM-8)');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-ACC');
select is(pg_temp.part('U-ACC'), 'true', 'active again: a participant again');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
  where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.part('U-DRV'), 'true', 'a suspended driver is still a participant of their trip (as before)');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-DRV');

-- 4. The trip: topic (02 §7.2; PT-RT-01..03): ids and counters only, now for the car as well.
select is(pg_temp.reads('U-ACC', 'trip:a2800000-0000-4000-8000-000000000001'), '1', 'U-ACC reads trip:<T1>');
select is(pg_temp.reads('U-DRV', 'trip:a2800000-0000-4000-8000-000000000001'), '1', 'the driver still does');
select is(pg_temp.reads('U-REQ', 'trip:a2800000-0000-4000-8000-000000000001'), '0', 'U-REQ reads nothing on it');
select is(pg_temp.reads('U-CXL', 'trip:a2800000-0000-4000-8000-000000000001'), '0', 'U-CXL reads nothing on it');
select is(pg_temp.reads('U-ACC', 'trip:a2800000-0000-4000-8000-000000000002'), '0', 'U-ACC reads nothing on T2');
select is(pg_temp.reads('MOD', 'trip:a2800000-0000-4000-8000-000000000001'), '0', 'no staff branch');
select is(pg_temp.reads('U-ACC', 'conversation:a2800000-0000-4000-8000-000000000001'), '0',
  'T1''s id under another prefix is refused to U-ACC: the branch checks trip:');
savepoint topic_blocked;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is(pg_temp.reads('U-ACC', 'trip:a2800000-0000-4000-8000-000000000001'), '0', 'a block with the driver ends the topic (PT-RT-03)');
rollback to savepoint topic_blocked;

-- 5. The reads that follow the helper: the trips row (rls_trip_linked), the trip's stops, a trip-level dispute.
select is(pg_temp.n('U-ACC', $q$select count(*)::text from public.trips where id = 'a2800000-0000-4000-8000-000000000001'$q$), '1',
  'U-ACC reads the T1 row');
select is(pg_temp.n('U-CXL', $q$select count(*)::text from public.trips where id = 'a2800000-0000-4000-8000-000000000001'$q$), '1',
  'U-CXL, cancelled 1 h ago, reads the T1 row through the 24 h branch of rls_trip_linked (67 holds the rest)');
insert into public.disputes (id, subject, trip_id, booking_id, opened_role, window_ends_at)
values ('a3800000-0000-4000-8000-0000000000d2', 'interrupted_trip', 'a2800000-0000-4000-8000-000000000001', null,
  'system', now() + interval '1 day');
select is(pg_temp.n('U-ACC', $q$select count(*)::text from public.disputes where id = 'a3800000-0000-4000-8000-0000000000d2'$q$), '1',
  'U-ACC reads the trip-level dispute (02 §6.8.2: the trip''s participants)');
select is(pg_temp.n('U-REQ', $q$select count(*)::text from public.disputes where id = 'a3800000-0000-4000-8000-0000000000d2'$q$), '0',
  'a requester does not');

-- trip_stops: origin, B1's pickup, U-CXL's removed pickup and the campus. U-ACC reads the three live ones; the removed
-- pickup of a cancelled seat is nobody's to read but the driver's.
select is(pg_temp.n('U-ACC', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '3',
  'U-ACC reads T1''s three live stops from the table (V-4: the car sees every stop)');
select is(pg_temp.n('U-DRV', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '4',
  'the driver reads all four, the removed one too');
select is(pg_temp.n('U-REQ', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '0',
  'a requester reads none (B31 round 2)');
select is(pg_temp.n('U-CXL', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '0',
  'U-CXL, cancelled, reads none');

-- A second rider, U-PIN, picked up at the Jounieh highway exit (20-trip-read-passenger's shape): U-ACC reads their stop
-- until a block or a suspension hides them (private.person, DM-7), exactly as get_trip does.
update public.trip_stops set seq = 3 where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'destination';
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  edit_seq_seen)
select 'a3300000-0000-4000-8000-0000000000e1', t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed',
  'Jounieh highway exit', t.departure_at, t.window_end_at, t.edit_seq
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at,
  leg_distance_m, leg_duration_s, status)
select b.trip_id, 2, 'pickup', b.passenger_id, b.id, 'SRID=4326;POINT(35.6176 33.9708)'::geography, b.pickup_label,
  t.departure_at + interval '15 minutes', t.departure_at + interval '15 minutes', 2000, 240, 'pending'
from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id = 'a3300000-0000-4000-8000-0000000000e1';
update public.bookings as b set pickup_stop_id = s.id from public.trip_stops as s
where s.booking_id = b.id and b.id = 'a3300000-0000-4000-8000-0000000000e1';
update public.trips set seats_booked = 2 where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.n('U-ACC', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '4',
  'with a second rider, U-ACC reads four live stops');
select is(pg_temp.n('U-PIN', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '4',
  'and U-PIN reads the same four');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-PIN'));
select is(pg_temp.n('U-ACC', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '0',
  'T-BLK-02: across a block between riders, U-ACC reads no stop row at all: the legs of the stops around a hidden pickup place it (get_trip drops the route for the same reason; Opus round 1)');
select is(pg_temp.n('U-ACC', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001' and (leg_distance_m is not null or leg_duration_s is not null)$q$), '0',
  'T-BLK-02: and no leg length or time of any stop');
select is(pg_temp.n('U-PIN', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '0',
  'T-BLK-02: and the other way');
select is(pg_temp.n('U-DRV', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '5',
  'the driver still reads every stop');
delete from public.blocks where blocker_id = pg_temp.uid('U-ACC') and blocked_id = pg_temp.uid('U-PIN');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
  where user_id = pg_temp.uid('U-PIN');
select is(pg_temp.n('U-ACC', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '0',
  'a suspended rider hides the car''s stop rows from U-ACC (private.person), as get_trip hides that rider''s stop');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-PIN');

-- 6. Nothing else widens: the arrival events helper is as it was, a passenger still reads no column kept back from
-- the table, and trip_changes stays the driver's.
select is(pg_temp.n('U-ACC', $q$select count(*)::text from public.trip_changes where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '0',
  'U-ACC reads no trip_changes row (the passenger reads the last change through get_last_trip_change)');
select is((pg_temp.call('U-ACC', 'select owner_id::text from public.trip_stops limit 1')) ->> 'state', '42501',
  'U-ACC still cannot select owner_id: names come only from get_trip (08 V-4)');
select is((pg_temp.call('U-ACC', 'select route_line::text from public.trips limit 1')) ->> 'state', '42501',
  'nor the route line from trips (08 V-9)');

select * from finish();
rollback;
