-- B38 part 1e, roster.changed on the trip: Realtime topic (design 02 §7.2; 05 §8; 08 §6.8, DM-7, V-9): private.broadcast
-- learns the event, {trip_id} and nothing else (no name, no seat count, no status, no id of a booking or a person), and
-- a statement trigger on bookings sends it once per trip and statement when a seat enters or leaves the live set
-- (booked, cancelled, boarded, completed...). The payload is the same for every participant, so a rider hidden from
-- another by a block (DM-7) is not named in the payload (only the event's timing shows a seat changed, an accepted residual). Who may call what is the generated matrix; this file proves
-- the rules. T1 (a2800...01): U-DRV drives it, U-ACC holds B1 (confirmed). T2 (a2800...02): U-DRV, no live seat.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(30);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- Runs one statement as a persona (or the owner) in a subtransaction that is always rolled back.
create function pg_temp.call(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    if p_code is not null then
      perform tests.authenticate_as(p_code);
    end if;
    execute p_sql into v;
    raise exception using errcode = 'P0099', message = 'rollback', detail = jsonb_build_object('ok', v)::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  return v;
end;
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

-- What private.broadcast says to a call: 'ok', or the code and the detail's rule.
create function pg_temp.send(p_topic text, p_event text, p_payload text) returns text
language sql as $$
  select case when r ? 'ok' then 'ok' else concat_ws(' ', r ->> 'message', r #>> '{detail,rule}') end
  from (select pg_temp.call(null, format('select to_jsonb(true) from private.broadcast(%L, %L, %L::jsonb)', p_topic, p_event, p_payload)) as r) as x
$$;

-- How many roster.changed rows a trip's topic holds.
create function pg_temp.n(p_trip text) returns integer
language sql stable as $$
  select count(*)::int from realtime.messages as m where m.topic = 'trip:' || p_trip and m.event = 'roster.changed'
$$;

-- A confirmed seat for U-REQ on T2 (the owner writes it, as the accept RPC does), then reads back its id.
create function pg_temp.seat_on_t2() returns uuid
language plpgsql as $$
declare
  v_id uuid;
begin
  insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
    edit_seq_seen)
  select t.id, pg_temp.uid('U-REQ'), t.driver_id, 'confirmed', 'Jounieh highway exit', t.departure_at, t.window_end_at,
    t.edit_seq
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002'
  returning id into v_id;
  return v_id;
end;
$$;

-- 1. The catalogue (02 §7.2; 05 §8): roster.changed {trip_id} on trip:, and nowhere else.
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'roster.changed',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001"}'), 'ok', 'roster.changed {trip_id} on its trip');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'roster.changed', '{}'), 'invalid_input ids_and_states',
  'the trip id is required');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'roster.changed',
  '{"trip_id": "a2800000-0000-4000-8000-000000000002"}'), 'invalid_input ids_and_states',
  'the trip id must be the topic''s own');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'roster.changed',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001", "passenger_id": "a2800000-0000-4000-8000-000000000002"}'),
  'invalid_input ids_and_states', 'no person id rides on it');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'roster.changed',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001", "seats_booked": 2}'), 'invalid_input ids_and_states',
  'no seat count rides on it (a count would show a rider hidden by a block)');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'roster.changed',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001", "status": "boarded"}'), 'invalid_input ids_and_states',
  'no seat status rides on it');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'roster.changed',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001", "lat": 33.9}'), 'invalid_input coordinate',
  'no coordinate rides on it');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'roster.changed',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001", "name": "Maya"}'), 'invalid_input ids_and_states',
  'no name rides on it');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-0000000000ff', 'roster.changed',
  '{"trip_id": "a2800000-0000-4000-8000-0000000000ff"}'), 'invalid_input current', 'a trip that does not exist is refused');
select is(pg_temp.send('user:' || pg_temp.uid('U-DRV'), 'roster.changed', '{"trip_id": "a2800000-0000-4000-8000-000000000001"}'),
  'invalid_input catalogue', 'roster.changed only on trip:');
select is(pg_temp.send('conversation:a3500000-0000-4000-8000-000000000001', 'roster.changed',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001"}'), 'invalid_input catalogue', 'nor on conversation:');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'eta.updated',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001"}'), 'invalid_input catalogue',
  'eta.updated stays out: planned times move with route_version (trip.updated); live ones ride live:');

-- 2. The helper is the owner's (T-FN-2).
select ok(not has_function_privilege('authenticated', 'private.broadcast_roster_changed()', 'execute')
  and not has_function_privilege('anon', 'private.broadcast_roster_changed()', 'execute')
  and not has_function_privilege('service_role', 'private.broadcast_roster_changed()', 'execute'),
  'the trigger function is the owner''s only');

-- 3. The trigger: a seat entering or leaving the live set sends one roster.changed, {trip_id} alone.
create temp table base as select pg_temp.n('a2800000-0000-4000-8000-000000000002') as t2;

select pg_temp.seat_on_t2() as b2 \gset
select is(pg_temp.n('a2800000-0000-4000-8000-000000000002') - (select t2 from base), 1, 'a seat booked: one roster.changed on T2');
select is((select jsonb_agg(k order by k) from realtime.messages as m, jsonb_object_keys(m.payload) as k
  where m.topic = 'trip:a2800000-0000-4000-8000-000000000002' and m.event = 'roster.changed'), '["id", "trip_id"]'::jsonb,
  'its payload is the trip id alone (Realtime adds its own id)');

update public.bookings set status = 'boarded' where id = :'b2';
select is(pg_temp.n('a2800000-0000-4000-8000-000000000002') - (select t2 from base), 2, 'a seat boarded: one more');

-- A write that leaves a LIVE seat's status alone (an edit acknowledgement, a touch) sends nothing: the status-change
-- guard, so routine writes to a seat another rider cannot see are no timing signal.
update public.bookings set edit_seq_seen = edit_seq_seen + 1, updated_at = now() where id = :'b2';
select is(pg_temp.n('a2800000-0000-4000-8000-000000000002') - (select t2 from base), 2,
  'a write that leaves a boarded seat''s status alone: nothing');

update public.bookings set status = 'completed' where id = :'b2';
select is(pg_temp.n('a2800000-0000-4000-8000-000000000002') - (select t2 from base), 3, 'a seat dropped off (leaves the live set): one more');

update public.bookings set status = 'disputed', status_before_dispute = 'completed' where id = :'b2';
select is(pg_temp.n('a2800000-0000-4000-8000-000000000002') - (select t2 from base), 3,
  'a dispute on a finished seat (not live before or after): nothing');

update public.bookings set updated_at = now() where id = :'b2';
select is(pg_temp.n('a2800000-0000-4000-8000-000000000002') - (select t2 from base), 3, 'a write that leaves the status alone: nothing');

-- Two seats in one INSERT, then both leave in one UPDATE: one event each time, not one per seat.
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  edit_seq_seen)
select t.id, pg_temp.uid(v.code), t.driver_id, 'confirmed', 'Jounieh highway exit', t.departure_at, t.window_end_at, t.edit_seq
from public.trips as t cross join (values ('U-REQ'), ('U-UNR')) as v (code)
where t.id = 'a2800000-0000-4000-8000-000000000002';
select is(pg_temp.n('a2800000-0000-4000-8000-000000000002') - (select t2 from base), 4,
  'two seats booked in one statement: one more, not two');
update public.bookings set status = 'cancelled_by_driver', cancelled_at = now()
  where trip_id = 'a2800000-0000-4000-8000-000000000002' and status = 'confirmed';
select is(pg_temp.n('a2800000-0000-4000-8000-000000000002') - (select t2 from base), 5,
  'both seats cancelled in one statement: one more, not two');

-- One statement over two trips: one event on each.
create temp table base2 as select pg_temp.n('a2800000-0000-4000-8000-000000000001') as t1,
  pg_temp.n('a2800000-0000-4000-8000-000000000002') as t2;
select pg_temp.seat_on_t2() as b4 \gset
update public.bookings set status = 'cancelled_by_system', cancelled_at = now()
  where id in (:'b4', 'a3300000-0000-4000-8000-000000000001');
select is(pg_temp.n('a2800000-0000-4000-8000-000000000001') - (select t1 from base2), 1, 'one statement over two trips: T1 gets one');
select is(pg_temp.n('a2800000-0000-4000-8000-000000000002') - (select t2 from base2), 2, 'T2 gets its booking''s and this one');

-- Every roster.changed row carries the trip id alone, whoever wrote the seat.
select is((select count(*)::int from realtime.messages as m where m.event = 'roster.changed'
  and (select array_agg(k order by k) from jsonb_object_keys(m.payload) as k) is distinct from array['id', 'trip_id']), 0,
  'every roster.changed row holds only the trip id (and Realtime''s own id)');
select is((select count(*)::int from realtime.messages as m
  where m.event = 'roster.changed' and (m.private is not true or m.topic !~ '^trip:')), 0, 'private, and on trip: topics only');

-- 4. Who reads it: the participants of the trip topic, the same for each (a block between two co-riders changes
-- nothing in the payload; the app reads get_trip again, which hides the rider, DM-7).
select is(pg_temp.reads('U-DRV', 'trip:a2800000-0000-4000-8000-000000000001'), '1', 'the driver reads trip:<T1>');
select is(pg_temp.reads('U-UNR', 'trip:a2800000-0000-4000-8000-000000000001'), '0', 'an unrelated member reads nothing');
select is(pg_temp.reads('MOD', 'trip:a2800000-0000-4000-8000-000000000001'), '0', 'no staff branch (DM-9)');
select is((select count(*)::int from realtime.messages as m where m.topic = 'trip:a2800000-0000-4000-8000-000000000001'
  and m.event = 'roster.changed' and m.payload::text ~* '(maya|karim|first_name|name|seat|status|lat|lng)'), 0,
  'nothing about a rider or a seat is in the payload text');

select * from finish();
rollback;
