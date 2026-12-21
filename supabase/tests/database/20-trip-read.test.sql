-- B28 part 2b, the trip reads (design 02 §7.1, §7.2; 03 §1.7, §4.3; 05 M26; 08 §6.8, V-4): get_trip for the
-- driver (the passengers, requesters and invitees join with B31 and B33), svc.get_trip_for_quote for the
-- trip-quote Edge Function (no caller yet), private.topic_uuid and the trip: branch of realtime_select, and
-- private.broadcast's trip.updated. Who may call what is the generated matrix; this file proves the rules.
-- Fictitious people and public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(64);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs a statement as a persona (anon, svc or a member), or as the owner when p_code is null: {"ok": result}
-- or {state, message, detail}. The call is rolled back.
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

create function pg_temp.trip(p_code text, p_trip text) returns jsonb
language sql as $$
  select pg_temp.call(p_code, format('select public.get_trip(%s)', p_trip))
$$;

-- What a persona reads of realtime.messages on a topic, as Realtime's join check does (12-realtime's helper).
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

-- What private.broadcast says to a call: 'ok', or the code and the detail's rule.
create function pg_temp.send(p_topic text, p_event text, p_payload text) returns text
language sql as $$
  select case when r ? 'ok' then 'ok' else concat_ws(' ', r ->> 'message', r #>> '{detail,rule}') end
  from (select pg_temp.call(null, format('select to_jsonb(true) from private.broadcast(%L, %L, %L::jsonb)', p_topic, p_event, p_payload)) as r) as x
$$;

-- 1. get_trip for the driver (02 §7.1; 05 M26): the trip, its campus, the driver's name and mark, the route
-- as an encoded polyline and every live stop with its exact point (the driver's own trip, 08 V-4).
create temp table t1 as select (pg_temp.trip('U-DRV', '''a2800000-0000-4000-8000-000000000001''') -> 'ok') as v;
select is((select v ->> 'relation' from t1), 'driver', 'U-DRV is the driver of T1');
select is((select row(v ->> 'id', v ->> 'status', v ->> 'direction', v #>> '{campus,short_name}', v ->> 'seats_total',
    v ->> 'seats_left', v ->> 'edit_seq', v ->> 'route_version', v ->> 'route_status', v ->> 'is_full')::text from t1),
  '(a2800000-0000-4000-8000-000000000001,scheduled,to_campus,"CST Mar Roukoz",3,2,1,2,ready,false)',
  'the trip''s state, campus, seats and versions (B33: B1 holds a seat, at route version 2)');
select is((select (v ->> 'departure_at')::timestamptz = t.departure_at and (v ->> 'latest_arrival_at')::timestamptz = t.latest_arrival_at
    and (v ->> 'planned_arrival_at')::timestamptz = t.planned_arrival_at
  from t1, public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), true, 'its three times');
select is((select v -> 'driver' from t1),
  jsonb_build_object('id', pg_temp.uid('U-DRV'), 'first_name', 'Karim', 'last_name', 'Haddad', 'verified', false),
  'the driver: the full name and the verified boolean only (02 §7.1, S0-34, S0-35)');
select is((select jsonb_array_length(v -> 'stops') from t1), 3, 'three live stops: the start, B1''s pickup, the campus (B33)');
select ok((select bool_and((e ->> 'eta_at')::timestamptz = s.planned_eta_at) from t1, jsonb_array_elements(v -> 'stops') as e
    join public.trip_stops as s on s.trip_id = 'a2800000-0000-4000-8000-000000000001' and s.seq = (e ->> 'seq')::int
      and s.status <> 'removed'),
  'each stop''s eta_at is its planned ETA (round 1)');
select is((select v #>> '{campus,id}' from t1), (select c.id::text from public.campuses as c where c.code = 'CST'), 'the campus id');
update public.profiles set verified_at = now() - interval '3 days' where id = pg_temp.uid('U-DRV');
update public.trips set seats_booked = 2, notes = 'Leaving from the corner' where id = 'a2800000-0000-4000-8000-000000000001';
select is((select row(r #>> '{ok,driver,verified}', r #>> '{ok,seats_left}', r #>> '{ok,notes}')::text
    from (select pg_temp.trip('U-DRV', '''a2800000-0000-4000-8000-000000000001''') as r) as x),
  '(true,1,"Leaving from the corner")', 'the verified mark once earned, seats left = total − booked, the note (round 1)');
update public.trips set seats_booked = 1, notes = null where id = 'a2800000-0000-4000-8000-000000000001';
update public.profiles set verified_at = null where id = pg_temp.uid('U-DRV');
select is((select (v #> '{stops,0}') - 'eta_at'::text from t1),
  '{"seq": 0, "kind": "origin", "label": "Kaslik", "point": {"lat": 33.9817, "lng": 35.6267}, "status": "pending", "promised_at": null}'::jsonb,
  'the driver''s start, at its exact point');
select is((select row(v #>> '{stops,1,kind}', v #>> '{stops,1,label}', v #>> '{stops,1,seq}')::text from t1),
  '(pickup,"Zouk Mosbeh roundabout",1)', 'then B1''s pickup (B33)');
select is((select v #>> '{stops,2,label}' from t1), 'CST Mar Roukoz', 'then the campus');
select is((select v -> 'co_riders' from t1), '[]'::jsonb, 'no co-rider yet (B33)');
select ok((select not (v ?| array['badge', 'email', 'faculty', 'conversation_id', 'live_session_id']) from t1),
  'no badge, e-mail or faculty, and no conversation or live session yet (B35, B38a)');
update public.trips set route_line = null where id = 'a2800000-0000-4000-8000-000000000001';
select is((pg_temp.trip('U-DRV', '''a2800000-0000-4000-8000-000000000001''') -> 'ok' -> 'route'), 'null'::jsonb,
  'a trip with no route line has no polyline (the fixtures give T1 one since B30), and the read succeeds');
update public.trips set route_line = st_makeline(st_setsrid(st_makepoint(35.6267, 33.9817), 4326),
  (select c.location::geometry from public.campuses as c where c.code = 'CST'))::geography
where id = 'a2800000-0000-4000-8000-000000000001';
update public.trip_stops set status = 'removed' where trip_id = 'a2800000-0000-4000-8000-000000000002' and kind = 'destination';
select is((pg_temp.trip('U-DRV', '''a2800000-0000-4000-8000-000000000001''') #>> '{ok,route}'),
  (select st_asencodedpolyline(t.route_line::geometry, 5) from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
  'the route is the encoded polyline of the route line (05 M26)');
select is((select jsonb_array_length(pg_temp.trip('U-DRV', '''a2800000-0000-4000-8000-000000000002''') #> '{ok,stops}')), 1,
  'a removed stop is left out');

-- 2. Who else: nobody unlinked; never a hint of why (02 §7.1, DM-5, DM-9). The passenger's page (B1's U-ACC) is
-- 20-trip-read-passenger's.
select is((pg_temp.trip('U-UNR', '''a2800000-0000-4000-8000-000000000001''') ->> 'message'), 'not_found', 'U-UNR: not_found');
select is((pg_temp.trip('U-BLK', '''a2800000-0000-4000-8000-000000000001''') ->> 'message'), 'not_found',
  'U-BLK, whom the driver blocked: the same not_found (a block is never revealed)');
select is((pg_temp.trip('MOD', '''a2800000-0000-4000-8000-000000000001''') ->> 'message'), 'not_found', 'a moderator: no staff bypass');
select is((pg_temp.trip('U-DRV', 'null') ->> 'message'), 'not_found', 'a null trip id: not_found');
select is((pg_temp.trip('U-DRV', 'gen_random_uuid()') ->> 'message'), 'not_found', 'an unknown trip id: not_found');
select is((select row(r ->> 'state', r #>> '{detail,field}')::text
    from (select pg_temp.trip('U-UNR', '''a2800000-0000-4000-8000-000000000001''') as r) as x), '(PT404,trip_id)',
  'not_found is a 404 naming the field only');
select is((pg_temp.trip('U-SUS', '''a2800000-0000-4000-8000-000000000001''') ->> 'message'), 'account_inactive',
  'a suspended member: account_inactive (suggested; waits for the student, doc item 15)');
select is((pg_temp.trip('U-NEW', '''a2800000-0000-4000-8000-000000000001''') ->> 'message'), 'account_inactive',
  'a member not onboarded: account_inactive');

-- 3. svc.get_trip_for_quote (03 §4.3): the snapshot trip-quote computes on, [lng, lat] points as route_quotes.
create temp table snap as select (pg_temp.call('svc', 'select svc.get_trip_for_quote(''a2800000-0000-4000-8000-000000000001'')') -> 'ok') as v;
select is((select row(v ->> 'trip_id', v ->> 'direction', v ->> 'status', v ->> 'route_version', v ->> 'seats_total',
    v ->> 'seats_booked', v ->> 'campus_id' = (select c.id::text from public.campuses as c where c.code = 'CST'))::text from snap),
  '(a2800000-0000-4000-8000-000000000001,to_campus,scheduled,2,3,1,t)', 'the trip''s numbers (B33: B1, route version 2)');
select is((select v -> 'campus_point' from snap),
  (select jsonb_build_array(st_x(c.location::geometry), st_y(c.location::geometry)) from public.campuses as c where c.code = 'CST'),
  'the campus point as [lng, lat]');
select is((select v #> '{stops,0,point}' from snap), '[35.6267, 33.9817]'::jsonb, 'the stops'' points as [lng, lat]');
select is((select jsonb_array_length(v -> 'stops') from snap), 3, 'its three live stops (B33: B1''s pickup)');
select ok((select (v #>> '{stops,0,id}')::uuid is not null and v #>> '{stops,1,kind}' = 'pickup'
    and v #>> '{stops,2,kind}' = 'destination' from snap), 'each stop with its id and kind');
select is((select (pg_temp.call('svc', 'select svc.get_trip_for_quote(gen_random_uuid())') ->> 'message')), 'not_found',
  'an unknown trip: not_found');
select is((select (pg_temp.call('svc', 'select svc.get_trip_for_quote(null)') ->> 'message')), 'not_found', 'a null trip: not_found');
select is((select jsonb_array_length(pg_temp.call('svc', 'select svc.get_trip_for_quote(''a2800000-0000-4000-8000-000000000002'')')
  #> '{ok,stops}')), 1, 'T2''s removed stop is left out of the snapshot (round 1)');
-- Each state of 02 §9 on T2, as the owner moves it (the trigger lets each edge through): the live ones give a
-- snapshot, the others invalid_state (round 1).
create function pg_temp.snapshot_in(p_status text) returns text
language plpgsql as $$
declare
  r jsonb;
begin
  update public.trips set status = p_status::public.trip_status where id = 'a2800000-0000-4000-8000-000000000002';
  r := pg_temp.call('svc', 'select svc.get_trip_for_quote(''a2800000-0000-4000-8000-000000000002'')');
  -- A snapshot is 'ok' and its status; a refusal its code and the state its detail names (round 2: a refusal's
  -- detail also carries the state, so the two are never folded into one value).
  return case when r ? 'ok' then 'ok ' || (r #>> '{ok,status}') else concat_ws(' ', r ->> 'message', r #>> '{detail,state}') end;
end;
$$;
select is(pg_temp.snapshot_in('boarding'), 'ok boarding', 'boarding gives a snapshot');
select is(pg_temp.snapshot_in('in_progress'), 'ok in_progress', 'in_progress gives a snapshot');
select is(pg_temp.snapshot_in('arrived'), 'invalid_state arrived', 'arrived: invalid_state');
select is(pg_temp.snapshot_in('completed'), 'invalid_state completed', 'completed: invalid_state');
update public.trips set status = 'lapsed' where id = 'a2800000-0000-4000-8000-000000000001';
select is((select row(r ->> 'message', r #>> '{detail,state}')::text
    from (select pg_temp.call('svc', 'select svc.get_trip_for_quote(''a2800000-0000-4000-8000-000000000001'')') as r) as x),
  '(invalid_state,lapsed)', 'lapsed: invalid_state');
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, window_end_at, seats_total, status, cancelled_at)
select 'a2800000-0000-4000-8000-0000000000c1', t.occurrence_date, t.driver_id, t.campus_id, t.direction, t.home_pin,
  t.home_label, t.departure_at, t.latest_arrival_at, t.window_end_at, t.seats_total, 'cancelled', now()
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
select is((select row(r ->> 'message', r #>> '{detail,state}')::text
    from (select pg_temp.call('svc', 'select svc.get_trip_for_quote(''a2800000-0000-4000-8000-0000000000c1'')') as r) as x),
  '(invalid_state,cancelled)', 'a cancelled trip: invalid_state, nothing to quote');

-- 4. private.topic_uuid (02 §5.4): the uuid of a well-formed topic, else null; it never raises.
select is(private.topic_uuid('trip:a2800000-0000-4000-8000-000000000001'), 'a2800000-0000-4000-8000-000000000001'::uuid,
  'the uuid of trip:<uuid>');
select is(private.topic_uuid('trip:A2800000-0000-4000-8000-000000000001'), null, 'an upper-case uuid is malformed');
select is(private.topic_uuid('trip:not-a-uuid'), null, 'a word is malformed');
select is(private.topic_uuid('trip:a2800000-0000-4000-8000-000000000001:x'), null, 'a suffix is malformed');
select is(private.topic_uuid(null), null, 'null is null');

-- 5. The trip: branch of realtime_select (02 §7.2): the trip's participants, the driver and (B33 part 1b) a booked
-- passenger; 64-trip-participant proves the passenger's rules.
select is(pg_temp.reads('U-DRV', 'trip:a2800000-0000-4000-8000-000000000001'), '1',
  'the driver reads trip:<T1> (suggested; waits for the student, doc item 15)');
select is(pg_temp.reads('U-ACC', 'trip:a2800000-0000-4000-8000-000000000001'), '1', 'U-ACC, booked on T1, reads it (B33 part 1b)');
select is(pg_temp.reads('U-REQ', 'trip:a2800000-0000-4000-8000-000000000001'), '0', 'a pending requester reads nothing on it');
select is(pg_temp.reads('MOD', 'trip:a2800000-0000-4000-8000-000000000001'), '0', 'no staff branch');
select is(pg_temp.reads('U-DRV', 'trip:not-a-uuid'), '0', 'a malformed trip: topic reads nothing and does not error');
select is(pg_temp.reads('U-DRV', 'trip:' || pg_temp.uid('U-DRV')), '0', 'the driver''s own id is no trip');
select is(pg_temp.reads('U-DRV', 'user:' || pg_temp.uid('U-DRV')), '1', 'the user: branch still holds');
select is(pg_temp.reads('U-DRV', 'conversation:a2800000-0000-4000-8000-000000000001'), '0',
  'T1''s id under another prefix is refused to its driver: the branch checks trip: (round 1)');
select is(pg_temp.reads('U-DRV', 'user:a2800000-0000-4000-8000-000000000001'), '0', 'under user: too');
-- Review of Wed 9 Dec 2026, a nit: the trip: branch asks for no account state, as user: does not; a suspended or
-- banned driver keeps receiving their trip's ids and counters (get_trip refuses them; their trips are cancelled).
savepoint driver_suspended;
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
  where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.reads('U-DRV', 'trip:a2800000-0000-4000-8000-000000000001'), '1',
  'a suspended driver still reads trip:<T1>, in any account state as user:');
rollback to savepoint driver_suspended;

-- 6. private.broadcast's trip.updated (02 §7.2; BUILD-STEPS B28): ids and counters only, on its own prefix.
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'trip.updated',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001", "edit_seq": 1, "route_version": 2}'), 'ok',
  'trip.updated with its id and the row''s own counters');
-- Review of Wed 9 Dec 2026: two counters within 2^31 − 1 can carry a lat and a lng (here at 6 decimals), so each must be
-- the trip row's own value, and the trip must exist.
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'trip.updated',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001", "edit_seq": 33893800, "route_version": 35501800}'), 'invalid_input current',
  'counters that are not the row''s (a packed coordinate) are refused');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'trip.updated',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001", "edit_seq": 2, "route_version": 1}'), 'invalid_input current',
  'an edit_seq that is not the row''s is refused');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-0000000000ff', 'trip.updated',
  '{"trip_id": "a2800000-0000-4000-8000-0000000000ff", "edit_seq": 1, "route_version": 1}'), 'invalid_input current',
  'an unknown trip''s topic is refused');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'trip.updated',
  '{"trip_id": "a2800000-0000-4000-8000-000000000002", "edit_seq": 2, "route_version": 1}'), 'invalid_input ids_and_states',
  'a trip_id that is not the topic''s is refused');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'trip.updated',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001", "edit_seq": 2147483648, "route_version": 1}'), 'invalid_input ids_and_states',
  'a counter over 2^31 − 1 is refused');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'trip.updated',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001", "edit_seq": 2.0, "route_version": 1}'), 'invalid_input ids_and_states',
  'a counter with a fraction is refused');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'trip.updated',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001", "edit_seq": 2}'), 'invalid_input ids_and_states',
  'trip.updated needs all three keys');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'trip.updated',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001", "edit_seq": 2, "route_version": 1, "lat": 33}'), 'invalid_input coordinate',
  'a coordinate key is refused');
select is(pg_temp.send('trip:a2800000-0000-4000-8000-000000000001', 'account.changed', '{"status": "active"}'),
  'invalid_input catalogue', 'account.changed is not sent on a trip: topic');
select is(pg_temp.send('user:' || pg_temp.uid('U-DRV'), 'trip.updated',
  '{"trip_id": "a2800000-0000-4000-8000-000000000001", "edit_seq": 2, "route_version": 1}'), 'invalid_input catalogue',
  'nor trip.updated on a user: topic');

select * from finish();
rollback;
