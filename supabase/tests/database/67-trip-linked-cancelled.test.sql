-- B33 part 1c, the 24 h branch of private.rls_trip_linked (design 02 §5.3, §6.3.3, §12.2 row "trips"; 08 §6.4, DM-7,
-- DM-8, V-4, V-9): a passenger whose seat was cancelled less than 24 h ago still reads the TRIP ROW (trips_select
-- calls rls_trip_linked), nothing more: not the stops, not the trip: topic, not get_trip (which stays not_found), no
-- route line. After 24 h, across a block either way, or for an account that is not active, nothing. Who may call what
-- is the generated matrix; this file proves the rules. T1 (a2800...01): U-DRV drives it; U-ACC holds B1 (confirmed);
-- U-CXL's seat B2 was cancelled by the passenger 1 h ago. T2: U-BLK's seat was cancelled by the driver 2 h ago, across
-- a block. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(29);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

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

-- The answer of a statement as text: the value, or the SQLSTATE and message of an error.
create function pg_temp.n(p_code text, p_sql text) returns text
language sql as $$
  select coalesce(r ->> 'ok', concat_ws(' ', r ->> 'state', r ->> 'message')) from (select pg_temp.call(p_code, p_sql) as r) as x
$$;

-- private.rls_trip_linked(T1) as a persona.
create function pg_temp.linked(p_code text) returns text
language sql as $$
  select pg_temp.n(p_code, $q$select private.rls_trip_linked('a2800000-0000-4000-8000-000000000001')::text$q$)
$$;

-- How many T1 rows the persona reads from the trips table (trips_select).
create function pg_temp.trip_rows(p_code text) returns text
language sql as $$
  select pg_temp.n(p_code, $q$select count(*)::text from public.trips where id = 'a2800000-0000-4000-8000-000000000001'$q$)
$$;

-- What a persona reads of realtime.messages on a topic, as Realtime's join check does (64's helper).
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

-- B2 (U-CXL's seat) set as the owner with the status trigger off for this write only: the state is the question, not
-- the way to it. p_status null keeps the status; p_ago is how long ago it was cancelled.
create function pg_temp.set_b2(p_status text, p_ago interval) returns void
language plpgsql as $$
begin
  alter table public.bookings disable trigger bookings_status;
  update public.bookings set status = coalesce(p_status, status::text)::public.booking_status,
    cancelled_at = now() - p_ago
  where id = 'a3300000-0000-4000-8000-000000000002';
  alter table public.bookings enable trigger bookings_status;
end;
$$;

-- 1. The fixtures: U-CXL's seat on T1 was cancelled 1 h ago: linked, and the trip row is readable.
select is(pg_temp.linked('U-CXL'), 'true', 'U-CXL, cancelled 1 h ago, is linked to T1 (the 24 h branch)');
select is(pg_temp.trip_rows('U-CXL'), '1', 'and reads the T1 row (trips_select)');
select is(pg_temp.linked('U-DRV'), 'true', 'the driver is still linked');
select is(pg_temp.linked('U-ACC'), 'true', 'U-ACC (confirmed) is still linked');
select is(pg_temp.linked('U-REQ'), 'true', 'U-REQ (a pending request) is still linked');
select is(pg_temp.linked('U-UNR'), 'false', 'a stranger is not');
select is(pg_temp.linked('MOD'), 'false', 'staff are not');
select is(pg_temp.linked('U-BLK'), 'false', 'U-BLK: no seat on T1');
select is(pg_temp.n('U-CXL', $q$select private.rls_trip_linked('a2800000-0000-4000-8000-000000000002')::text$q$), 'false',
  'a cancelled seat on T1 links nothing on T2');

-- 2. The trip row only: nothing else the link could open.
select is(pg_temp.n('U-CXL', $q$select private.rls_trip_participant('a2800000-0000-4000-8000-000000000001')::text$q$), 'false',
  'U-CXL is no participant (a cancelled passenger stops seeing the car at once)');
select is(pg_temp.n('U-CXL', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '0',
  'U-CXL reads no stop of T1');
select is(pg_temp.reads('U-CXL', 'trip:a2800000-0000-4000-8000-000000000001'), '0', 'U-CXL cannot join trip:<T1>');
select is(pg_temp.n('U-CXL', $q$select (public.get_trip('a2800000-0000-4000-8000-000000000001')) ->> 'relation'$q$),
  'PT404 not_found', 'get_trip stays not_found for U-CXL: the link opens the row, not the page');
select ok(pg_temp.n('U-CXL', $q$select route_line::text from public.trips where id = 'a2800000-0000-4000-8000-000000000001'$q$) ~ '^42501',
  'U-CXL cannot read the route line (no member reads it from the table)');

-- 3. The 24 h boundary: strictly under 24 h counts; exactly 24 h and older do not.
select pg_temp.set_b2(null, interval '23 hours 59 minutes');
select is(pg_temp.linked('U-CXL'), 'true', 'cancelled 23 h 59 min ago: still linked');
select pg_temp.set_b2(null, interval '24 hours');
select is(pg_temp.linked('U-CXL'), 'false', 'cancelled exactly 24 h ago: no longer (booking_is_live: cancelled_at > now() - 24 h)');
select is(pg_temp.trip_rows('U-CXL'), '0', 'and the T1 row is gone with it');
select pg_temp.set_b2(null, interval '3 days');
select is(pg_temp.linked('U-CXL'), 'false', 'cancelled 3 days ago: not linked');

-- 4. All three cancelled statuses count while recent; a status that is not cancelled does not come in by this branch.
select pg_temp.set_b2('cancelled_by_driver', interval '1 hour');
select is(pg_temp.linked('U-CXL'), 'true', 'cancelled_by_driver 1 h ago: linked');
select pg_temp.set_b2('cancelled_by_system', interval '1 hour');
select is(pg_temp.linked('U-CXL'), 'true', 'cancelled_by_system 1 h ago: linked');
select pg_temp.set_b2('cancelled_by_passenger', interval '1 hour');
select is(pg_temp.linked('U-CXL'), 'true', 'cancelled_by_passenger 1 h ago: linked (back to the fixture)');

-- 5. DM-7 and DM-8, as the passenger branch of rls_trip_participant answers: a block with the driver, either way,
-- an account that is not active; U-BLK's driver-cancelled seat on T2 stands across the block.
savepoint blocks;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-CXL'));
select is(pg_temp.linked('U-CXL'), 'false', 'the driver blocked U-CXL: not linked (DM-7)');
select is(pg_temp.trip_rows('U-CXL'), '0', 'and no trip row');
rollback to savepoint blocks;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-CXL'), pg_temp.uid('U-DRV'));
select is(pg_temp.linked('U-CXL'), 'false', 'U-CXL blocked the driver: not linked, the other way (DM-7)');
rollback to savepoint blocks;
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
  where user_id = pg_temp.uid('U-CXL');
select is(pg_temp.linked('U-CXL'), 'false', 'a suspended passenger is not linked (DM-8)');
update public.profile_private set account_status = 'banned', suspended_until = null where user_id = pg_temp.uid('U-CXL');
select is(pg_temp.linked('U-CXL'), 'false', 'a banned passenger is not linked (DM-8)');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-CXL');
select is(pg_temp.linked('U-CXL'), 'true', 'active again: linked again');
select is(pg_temp.n('U-BLK', $q$select private.rls_trip_linked('a2800000-0000-4000-8000-000000000002')::text$q$), 'false',
  'U-BLK: a seat cancelled by the driver 2 h ago, across a block: not linked (DM-7)');

-- 6. A second seat does not change the answer for a live one, and a cancelled seat never gives more than the live one.
select is(pg_temp.linked('U-ACC'), 'true', 'U-ACC stays linked through B1');

select * from finish();
rollback;
