-- B33 part 2a, the insert quote (design 02 §6.4.2, §6.4.3; 03 §1.3, §3.7, §4.3, §4.5; 04 §3.3.3; 08 §20.7): the
-- mode `insert` of svc.store_route_quote, which trip-quote stores when a driver opens a request (the trip's live
-- stops in order with their ids, plus exactly one new pickup or drop-off; the legs; the shifts of the existing
-- stops), and which also writes the request's quote columns; and private.check_insert_quote, which
-- accept_ride_request (part 2b) runs on the quote it applies. Who may call the store is the generated matrix
-- (supabase/tests/rpc/svc.store_route_quote.test.sql); this file proves the rules. Fictitious people and public
-- corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(83);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- T1's live stop of a kind (its one pickup, B1's, while no other is added).
create function pg_temp.sid(p_kind text) returns uuid
language sql stable as $$
  select s.id from public.trip_stops as s
  where s.trip_id = 'a2800000-0000-4000-8000-000000000001' and s.kind::text = p_kind and s.status <> 'removed'
$$;

-- An instant as trip-quote sends it, in UTC with its offset (03 §1.5).
create function pg_temp.iso(p timestamptz) returns text
language sql immutable as $$
  select to_char(p at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
$$;

-- Runs one statement, as a persona when p_code is given: 'ok', or the SQLSTATE, the message and the detail's
-- field/rule. The raw detail is kept in cousj_test.detail (to prove no coordinate is echoed). Always rolled back.
create function pg_temp.run(p_sql text, p_code text default null) returns text
language plpgsql
as $$
declare
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    if p_code is not null then
      perform tests.authenticate_as(p_code);
    end if;
    execute p_sql;
    raise exception using errcode = 'P0U01', message = 'undo';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  if v_state = 'P0U01' then
    return 'ok';
  end if;
  perform pg_catalog.set_config('cousj_test.detail', coalesce(v_detail, ''), true);
  return v_state || ' ' || v_message || case when v_detail like '{%'
    then coalesce(' ' || (v_detail::jsonb ->> 'field') || '/' || (v_detail::jsonb ->> 'rule'), '') else '' end;
end;
$$;

-- A valid insert quote of U-DRV for RQ1 on T1 at route version 2: the start, RQ1's new pickup (the Jounieh
-- highway exit), B1's pickup and the campus, each existing stop with its id and the legs; B1's pickup shifted
-- 240 s later. p_over is merged in and p_drop removed.
create function pg_temp.iq(p_over jsonb default '{}', p_drop text[] default '{}') returns jsonb
language sql stable as $$
  select (jsonb_build_object(
    'mode', 'insert', 'trip_id', t.id, 'route_version', 2, 'subject_request_id', 'a3100000-0000-4000-8000-000000000001',
    'requested_by', t.driver_id, 'inputs_hash', repeat('2', 64),
    'stops', jsonb_build_array(
      jsonb_build_object('seq', 0, 'kind', 'origin', 'stop_id', pg_temp.sid('origin'), 'point', '[35.6267, 33.9817]'::jsonb,
        'label', 'Kaslik', 'eta_at', pg_temp.iso(t.departure_at)),
      jsonb_build_object('seq', 1, 'kind', 'pickup', 'point', '[35.6176, 33.9708]'::jsonb, 'label', 'Jounieh highway exit',
        'eta_at', pg_temp.iso(t.departure_at + interval '4 minutes'), 'leg_distance_m', 1500, 'leg_duration_s', 240),
      jsonb_build_object('seq', 2, 'kind', 'pickup', 'stop_id', pg_temp.sid('pickup'), 'point', '[35.6106, 33.9532]'::jsonb,
        'label', 'Zouk Mosbeh roundabout', 'eta_at', pg_temp.iso(t.departure_at + interval '15 minutes'),
        'promised_at', pg_temp.iso(t.departure_at + interval '15 minutes'), 'leg_distance_m', 2100, 'leg_duration_s', 660),
      jsonb_build_object('seq', 3, 'kind', 'destination', 'stop_id', pg_temp.sid('destination'),
        'point', jsonb_build_array(st_x(c.location::geometry), st_y(c.location::geometry)), 'label', c.short_name,
        'eta_at', pg_temp.iso(t.departure_at + interval '24 minutes'), 'leg_distance_m', 17300, 'leg_duration_s', 540)),
    'route_line', jsonb_build_object('type', 'LineString', 'coordinates',
      jsonb_build_array('[35.6267, 33.9817]'::jsonb, '[35.6176, 33.9708]'::jsonb, '[35.6106, 33.9532]'::jsonb,
        jsonb_build_array(st_x(c.location::geometry), st_y(c.location::geometry)))),
    'distance_m', 20900, 'duration_s', 1440, 'detour_m', 600, 'detour_s', 120,
    'campus_eta_at', pg_temp.iso(t.departure_at + interval '24 minutes'), 'breaks_promise', false,
    'shifts', jsonb_build_array(jsonb_build_object('stop_id', pg_temp.sid('pickup'), 'shift_s', 240)),
    'provider', 'osrm') || p_over) - p_drop
  from public.trips as t join public.campuses as c on c.id = t.campus_id
  where t.id = 'a2800000-0000-4000-8000-000000000001'
$$;

-- svc.store_route_quote as the service (the trip-quote Edge Function's key).
create function pg_temp.store(p_quote jsonb) returns text
language sql as $$
  select pg_temp.run(format('select svc.store_route_quote(%L::jsonb)', p_quote::text), 'svc')
$$;

-- The same as the service, but kept when it succeeds (only a refusal is rolled back, in its own block), so a
-- refusal's effect on the request's columns can be seen.
create function pg_temp.store_kept(p_quote jsonb) returns text
language plpgsql
as $$
declare
  v_out text;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as('svc');
    perform svc.store_route_quote(p_quote);
    v_out := 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
    v_out := v_state || ' ' || v_message || case when v_detail like '{%'
      then coalesce(' ' || (v_detail::jsonb ->> 'field') || '/' || (v_detail::jsonb ->> 'rule'), '') else '' end;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v_out;
end;
$$;

-- A quote's stops with stop n (0-based) replaced by p_stop merged into it, or removed when p_stop is null.
create function pg_temp.with_stop(p_n int, p_stop jsonb) returns jsonb
language sql stable as $$
  select case when p_stop is null then pg_temp.iq() #- array['stops', p_n::text]
    else jsonb_set(pg_temp.iq(), array['stops', p_n::text], (pg_temp.iq() -> 'stops' -> p_n) || p_stop) end
$$;

-- 1. The store, mode insert (03 §4.3, 04 §3.3.3): a valid quote is stored, and the request's quote columns follow.
select is(pg_temp.store(pg_temp.iq()), 'ok', 'a valid insert quote for RQ1 is stored');
create temp table kept as select (svc.store_route_quote(pg_temp.iq()) ->> 'quote_id')::uuid as id;
select is((select row(q.mode, q.trip_id, q.route_version, q.subject_request_id, q.requested_by = pg_temp.uid('U-DRV'),
    q.detour_s, jsonb_array_length(q.stops), q.shifts -> 0 ->> 'shift_s', q.expires_at - q.created_at)::text
    from private.route_quotes as q join kept as k on k.id = q.id),
  '(insert,a2800000-0000-4000-8000-000000000001,2,a3100000-0000-4000-8000-000000000001,t,120,4,240,00:10:00)',
  'with its trip, version, request, numbers, stops and shifts, valid route.quote_ttl (10 min)');
select is((select row(r.latest_quote_id = k.id, r.detour_m, r.detour_s,
    r.pickup_eta_at = t.departure_at + interval '4 minutes', r.campus_eta_at = t.departure_at + interval '24 minutes',
    r.breaks_promise, r.status)::text
    from public.ride_requests as r, kept as k, public.trips as t
    where r.id = 'a3100000-0000-4000-8000-000000000001' and t.id = r.trip_id),
  '(t,600,120,t,t,f,pending)', 'RQ1 now shows the quote: its id, detour, pickup and campus ETAs, the promise held (02 §6.4.3)');
select is(pg_temp.store(pg_temp.iq('{"breaks_promise": true, "late_by_s": 300}')), 'ok', 'a quote that breaks the promise is stored too');

-- The trip, its version and the request.
select is(pg_temp.store(pg_temp.iq(p_drop => array['trip_id'])), 'PT400 invalid_input trip_id/required',
  'an insert quote is computed on a trip');
select is(pg_temp.store(pg_temp.iq('{"trip_id": "a2800000-0000-4000-8000-0000000000ff"}')), 'PT400 invalid_input trip_id/unknown',
  'a trip that exists');
select is(pg_temp.store(pg_temp.iq('{"trip_id": "T1"}')), 'PT400 invalid_input trip_id/uuid', 'named by its uuid');
select is(pg_temp.store(pg_temp.iq(p_drop => array['route_version'])), 'PT400 invalid_input route_version/required',
  'at a route version');
select is(pg_temp.store(pg_temp.iq('{"route_version": "2"}')), 'PT400 invalid_input route_version/non_negative_integer',
  'the route version is a number (round 1)');
select is(pg_temp.store(pg_temp.iq('{"route_version": 1}')), 'PT400 invalid_input route_version/stale',
  'the trip''s current one (a stale quote is never stored)');
select is(pg_temp.store(pg_temp.iq(p_drop => array['subject_request_id'])), 'PT400 invalid_input subject_request_id/required',
  'an insert quote prices a request');
select is(pg_temp.store(pg_temp.iq('{"subject_request_id": "a3100000-0000-4000-8000-0000000000ff"}')),
  'PT400 invalid_input subject_request_id/pending_request_on_trip', 'one that exists');
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, status,
  expires_at, decided_at)
select 'a3100000-0000-4000-8000-0000000000a3', 'request', t.id, pg_temp.uid('U-UNR'), t.driver_id,
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'declined', t.departure_at - interval '15 minutes', now()
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.store(pg_temp.iq('{"subject_request_id": "a3100000-0000-4000-8000-0000000000a3"}')),
  'PT400 invalid_input subject_request_id/pending_request_on_trip', 'and is pending (U-UNR''s declined one is not)');
-- The next cases price a fresh pending request of U-PIN on T1 at RQ1's corner.
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, expires_at)
select 'a3100000-0000-4000-8000-0000000000a2', 'request', t.id, pg_temp.uid('U-PIN'), t.driver_id,
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', t.departure_at - interval '15 minutes'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
create function pg_temp.iq2(p_over jsonb default '{}', p_drop text[] default '{}') returns jsonb
language sql stable as $$
  select pg_temp.iq(jsonb_build_object('subject_request_id', 'a3100000-0000-4000-8000-0000000000a2') || p_over, p_drop)
$$;
select is(pg_temp.store(pg_temp.iq2()), 'ok', 'U-PIN''s pending request on T1 is priced');
select is(pg_temp.store(pg_temp.iq2('{"trip_id": "a2800000-0000-4000-8000-000000000002", "route_version": 1}')),
  'PT400 invalid_input subject_request_id/pending_request_on_trip', 'a request is priced on its own trip only');
select is(pg_temp.store(pg_temp.iq2('{"traffic_duration_s": 900}')), 'PT400 invalid_input traffic_duration_s/unknown_key',
  'a traffic value is never stored (04 PV-3)');
select is(pg_temp.store(pg_temp.iq2(p_drop => array['detour_s'])), 'PT400 invalid_input detour_s/non_negative_integer',
  'the detour is required');
select is(pg_temp.store(pg_temp.iq2(p_drop => array['base_duration_s'])), 'ok',
  'an insert quote needs no base route (that is the publish quote''s, 04 §3.3.2 step 6)');

-- The stops (02 §6.4.2, as built: the existing stops carry their ids and the legs come with each stop).
create function pg_temp.iq2s(p_stops jsonb) returns jsonb
language sql stable as $$
  select pg_temp.iq2(jsonb_build_object('stops', p_stops))
$$;
select is(pg_temp.store(pg_temp.iq2s(jsonb_build_array(pg_temp.iq() #> '{stops,0}', pg_temp.iq() #> '{stops,1}',
    pg_temp.iq() #> '{stops,3}' || '{"seq": 2}'))), 'PT400 invalid_input stops/existing_stops', 'every live stop of the trip is in the quote');
select is(pg_temp.store(pg_temp.iq2s(jsonb_build_array(pg_temp.iq() #> '{stops,0}', pg_temp.iq() #> '{stops,2}' || '{"seq": 1}',
    pg_temp.iq() #> '{stops,1}' || '{"seq": 2}', pg_temp.iq() #> '{stops,3}'))), 'ok',
  'the new stop may go after B1''s (the winner rule is trip-quote''s, 04 §2.3)');
select is(pg_temp.store(pg_temp.iq2s(jsonb_build_array(pg_temp.iq() #> '{stops,0}', pg_temp.iq() #> '{stops,1}',
    pg_temp.iq() #> '{stops,3}' || '{"seq": 2}', pg_temp.iq() #> '{stops,2}' || '{"seq": 3}'))),
  'PT400 invalid_input stops/origin_then_destination', 'the campus stays last');
select is(pg_temp.store(pg_temp.iq2s(jsonb_build_array(pg_temp.iq() #> '{stops,0}', pg_temp.iq() #> '{stops,1}',
    pg_temp.iq() #> '{stops,1}' || '{"seq": 2}', pg_temp.iq() #> '{stops,2}' || '{"seq": 3}', pg_temp.iq() #> '{stops,3}' || '{"seq": 4}'))),
  'PT400 invalid_input stops/one_new_stop', 'exactly one new stop');
select is(pg_temp.store(pg_temp.iq2s(jsonb_build_array(pg_temp.iq() #> '{stops,0}', pg_temp.iq() #> '{stops,2}' || '{"seq": 1}',
    pg_temp.iq() #> '{stops,3}' || '{"seq": 2}'))), 'PT400 invalid_input stops/one_new_stop', 'and one, not none');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{1,kind}', '"dropoff"')))),
  'PT400 invalid_input stops/passenger_kind', 'on a trip to the campus the new stop is a pickup');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{1,traffic_eta_at}', '"2030-01-07T05:31:00Z"')))),
  'PT400 invalid_input stops/keys', 'a stop holds only seq, kind, stop_id, point, label, eta_at, promised_at and its leg');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{1,leg_duration_s}', '-5')))),
  'PT400 invalid_input stops/leg', 'a leg is whole, non-negative');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{2,stop_id}', '"B1"')))),
  'PT400 invalid_input stops/stop_id', 'a stop id is a uuid');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{2,stop_id}', to_jsonb(upper(pg_temp.sid('pickup')::text)))))),
  'PT400 invalid_input stops/stop_id', 'in its lower-case form, as the check compares it (round 1)');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', (pg_temp.iq() -> 'stops') #- '{2,leg_duration_s}'))),
  'PT400 invalid_input stops/leg', 'every stop after the start carries both legs (02 §6.4.2 as built; round 1)');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{0,leg_distance_m}', '100')))), 'PT400 invalid_input stops/leg', 'and the start none');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{1,seq}', '2')))), 'PT400 invalid_input stops/origin_then_destination', 'the seqs run 0, 1, 2 … (round 1)');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{1,label}', '""')))), 'PT400 invalid_input stops/label', 'each stop has a label (round 1)');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{1,label}', to_jsonb('Zouk' || chr(1)))))),
  'PT400 invalid_input stops/label', 'a clean one: no control character (08 §15.2; round 1)');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{1,eta_at}', '"2030-01-07T05:30:00"')))), 'PT400 invalid_input stops/eta_at',
  'an ETA has its offset (round 1)');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{3,promised_at}', to_jsonb(pg_temp.iso(now())))))), 'PT400 invalid_input stops/promised_at',
  'a promise is a pickup''s, never the campus''s (round 1)');
-- Kept when stored (pg_temp.store_kept), so the request's columns below show what the refusal left.
select is(pg_temp.store_kept(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{1,point}', '[35.6176, 33.97082]')))), 'PT400 invalid_input stops/new_stop_point',
  'the new stop is at the request''s point, within 1 m: about 2 m away is refused (round 1)');
select is((select row(r.latest_quote_id, r.detour_s)::text from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-0000000000a2'),
  '(,)', 'and the request''s columns are left as they were');
-- Round 2: the store's bound at the other edge, and a request point that cannot be compared (fail closed).
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{1,point}', '[35.6176, 33.97081]')))),
  'PT400 invalid_input stops/new_stop_point', 'about 1.1 m away is refused too (round 2)');
update public.ride_requests set pickup_point = 'SRID=4326;POINT EMPTY' where id = 'a3100000-0000-4000-8000-0000000000a2';
select is(pg_temp.store(pg_temp.iq2()), 'PT400 invalid_input stops/new_stop_point', 'an empty request point is refused by the store');
update public.ride_requests set pickup_point = null where id = 'a3100000-0000-4000-8000-0000000000a2';
select is(pg_temp.store(pg_temp.iq2()), 'PT400 invalid_input stops/new_stop_point', 'and so is a null one');
update public.ride_requests set pickup_point = 'SRID=4326;POINT(35.6176 33.9708)' where id = 'a3100000-0000-4000-8000-0000000000a2';
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_build_array((pg_temp.iq() #> '{stops,0}') - 'stop_id',
    pg_temp.iq() #> '{stops,2}' || '{"seq": 1}', pg_temp.iq() #> '{stops,3}' || '{"seq": 2}')))),
  'PT400 invalid_input stops/passenger_kind', 'the new stop is never an end: a new origin is refused (round 1)');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{1,promised_at}',
    to_jsonb(pg_temp.iso(now())))))), 'PT400 invalid_input stops/promised_at',
  'a new stop has no promise yet (it is set when the request is accepted, 03 §3.7)');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('stops', jsonb_set(pg_temp.iq() -> 'stops', '{1,point}', '[200.1, 33.97]')))),
  'PT400 invalid_input stops/lng_lat', 'a stop point is a [lng, lat] pair on the globe');
select ok(current_setting('cousj_test.detail') !~ '200|33\.97', 'the refusal echoes no coordinate (08 §20.7)');

-- The shifts: [{stop_id, shift_s}] of existing stops.
select is(pg_temp.store(pg_temp.iq2('{"shifts": [{"stop_id": "a2800000-0000-4000-8000-0000000000ff", "shift_s": 60}]}')),
  'PT400 invalid_input shifts/stop_id', 'a shift names one of the quote''s existing stops');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('shifts', jsonb_build_array(jsonb_build_object('stop_id',
    pg_temp.sid('pickup'), 'shift_s', 60, 'traffic', 1))))), 'PT400 invalid_input shifts/shape', 'as {stop_id, shift_s} only');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('shifts', jsonb_build_array(jsonb_build_object('stop_id',
    pg_temp.sid('pickup'), 'shift_s', -90))))), 'ok', 'a stop may be reached earlier (a negative shift)');
select is(pg_temp.store(pg_temp.iq2('{"shifts": {}}')), 'PT400 invalid_input shifts/shape', 'the shifts are a list (round 1)');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('shifts', jsonb_build_array(jsonb_build_object('stop_id',
    pg_temp.sid('pickup'), 'shift_s', 90000))))), 'PT400 invalid_input shifts/shape', 'of shifts within a day (round 1)');
select is(pg_temp.store(pg_temp.iq2(jsonb_build_object('shifts', jsonb_build_array(jsonb_build_object('stop_id',
    upper(pg_temp.sid('pickup')::text), 'shift_s', 60))))), 'PT400 invalid_input shifts/stop_id',
  'a shift''s stop id is lower case too (round 1)');

-- The publish path is as B15 made it.
select is(pg_temp.store(pg_temp.iq2('{"mode": "refine"}')), 'PT400 invalid_input mode/publish_insert_or_invite',
  'a refine result is never stored; edit and recompute come with their steps');

-- 2. private.check_insert_quote (03 §3.7 step 3, §4.5): the quote accept_ride_request applies.
create function pg_temp.check(p_quote uuid, p_request uuid default 'a3100000-0000-4000-8000-000000000001',
  p_trip uuid default 'a2800000-0000-4000-8000-000000000001', p_now timestamptz default now()) returns text
language sql as $$
  select pg_temp.run(format('select private.check_insert_quote(%L, %L, %L, %L)', p_quote, p_trip, p_request, p_now))
$$;
-- U-PIN's request takes RQ1's place below: a quote stored for it, as the service.
create temp table q2 as select (svc.store_route_quote(pg_temp.iq2()) ->> 'quote_id')::uuid as id;
select is(pg_temp.check((select id from q2), 'a3100000-0000-4000-8000-0000000000a2'), 'ok', 'the request''s own unexpired quote passes');
select is((select (private.check_insert_quote(q.id, 'a2800000-0000-4000-8000-000000000001', 'a3100000-0000-4000-8000-0000000000a2')).id = q.id
    from q2 as q), true, 'and is returned');
select is(pg_temp.check('a1500000-0000-4000-8000-000000000002', 'a3100000-0000-4000-8000-0000000000a2'),
  'PT400 invalid_input p_route_quote_id/quote_unknown', 'another request''s quote (Q1, RQ1''s) is unknown');
select is(pg_temp.check('a1500000-0000-4000-8000-000000000001', 'a3100000-0000-4000-8000-0000000000a2'),
  'PT400 invalid_input p_route_quote_id/quote_unknown', 'a publish quote is unknown');
select is(pg_temp.check(gen_random_uuid(), 'a3100000-0000-4000-8000-0000000000a2'),
  'PT400 invalid_input p_route_quote_id/quote_unknown', 'an unknown quote');
select is(pg_temp.check(null, 'a3100000-0000-4000-8000-0000000000a2'),
  'PT400 invalid_input p_route_quote_id/quote_unknown', 'a null quote');
select is(pg_temp.check((select id from q2), 'a3100000-0000-4000-8000-0000000000a2', 'a2800000-0000-4000-8000-000000000002'),
  'PT400 invalid_input p_route_quote_id/quote_unknown', 'a quote of another trip');
-- Only the trip's driver asks for an insert quote (issue #216, hardening): the same quote asked by its passenger.
create function pg_temp.pax_quote() returns uuid
language sql as $$
  insert into private.route_quotes (trip_id, route_version, mode, subject_request_id, requested_by, inputs_hash, stops,
    route_line, distance_m, duration_s, detour_m, detour_s, provider, expires_at)
  select q.trip_id, q.route_version, 'insert', q.subject_request_id, (select p.user_id from tests.personas as p
    where p.code = 'U-PIN'), repeat('4', 64), q.stops, q.route_line, q.distance_m, q.duration_s, q.detour_m, q.detour_s,
    q.provider, q.expires_at
  from private.route_quotes as q join q2 on q2.id = q.id
  returning id
$$;
create temp table q_pax as select pg_temp.pax_quote() as id;
select is(pg_temp.check((select id from q_pax), 'a3100000-0000-4000-8000-0000000000a2'),
  'PT400 invalid_input p_route_quote_id/quote_unknown', 'a quote the passenger asked for is unknown (#216)');
-- Every other column of the request stays readable from the table by its two members (#216, round 2).
select is(pg_temp.run('select 1 / count(*)::int from (select id, kind, trip_id, passenger_id, driver_id, scope,
    pickup_point, pickup_label, note, status, closed_reason, expires_at, decided_at, created_at, updated_at, booking_id
    from public.ride_requests where id = ''a3100000-0000-4000-8000-000000000001'') as r', c), 'ok',
  c || ' reads RQ1''s other sixteen columns') from unnest(array['U-REQ', 'U-DRV']) as c;
select is(pg_temp.check((select id from q2), 'a3100000-0000-4000-8000-0000000000a2', p_now => (select q.expires_at from private.route_quotes as q
    join q2 on q2.id = q.id)), 'PT409 quote_expired', 'at its expiry it is expired');
select is(pg_temp.check((select id from q2), 'a3100000-0000-4000-8000-0000000000a2', p_now => null),
  'PT409 quote_expired', 'and with no clock it fails closed');

-- The stops, compared with the trip's live ones and the request's point (fail closed).
create function pg_temp.owner_quote(p_stops jsonb) returns uuid
language sql as $$
  insert into private.route_quotes (trip_id, route_version, mode, subject_request_id, requested_by, inputs_hash, stops, route_line,
    distance_m, duration_s, detour_m, detour_s, provider, expires_at)
  select q.trip_id, q.route_version, 'insert', q.subject_request_id, q.requested_by, repeat('3', 64), p_stops, q.route_line,
    q.distance_m, q.duration_s, q.detour_m, q.detour_s, q.provider, q.expires_at
  from private.route_quotes as q join q2 on q2.id = q.id
  returning id
$$;
select is(pg_temp.check(pg_temp.owner_quote(jsonb_build_array(pg_temp.iq() #> '{stops,0}', pg_temp.iq() #> '{stops,1}',
    pg_temp.iq() #> '{stops,3}', pg_temp.iq() #> '{stops,2}')), 'a3100000-0000-4000-8000-0000000000a2'),
  'PT400 invalid_input p_route_quote_id/quote_mismatch', 'the existing stops out of the trip''s order');
select is(pg_temp.check(pg_temp.owner_quote((pg_temp.iq() -> 'stops') - 2), 'a3100000-0000-4000-8000-0000000000a2'),
  'PT400 invalid_input p_route_quote_id/quote_mismatch', 'a live stop missing');
select is(pg_temp.check(pg_temp.owner_quote(jsonb_build_array(pg_temp.iq() #> '{stops,0}', pg_temp.iq() #> '{stops,1}',
    pg_temp.iq() #> '{stops,1}', pg_temp.iq() #> '{stops,2}', pg_temp.iq() #> '{stops,3}')), 'a3100000-0000-4000-8000-0000000000a2'),
  'PT400 invalid_input p_route_quote_id/quote_mismatch', 'two new stops');
select is(pg_temp.check(pg_temp.owner_quote(jsonb_set(pg_temp.iq() -> 'stops', '{1,kind}', '"dropoff"')),
    'a3100000-0000-4000-8000-0000000000a2'), 'PT400 invalid_input p_route_quote_id/quote_mismatch',
  'a new stop of the wrong kind');
select is(pg_temp.check(pg_temp.owner_quote(jsonb_set(pg_temp.iq() -> 'stops', '{1,point}', '[35.61762, 33.9708]')),
    'a3100000-0000-4000-8000-0000000000a2'), 'PT400 invalid_input p_route_quote_id/quote_mismatch',
  'a new stop about 2 m from the request''s point');
select is(pg_temp.check(pg_temp.owner_quote(jsonb_set(pg_temp.iq() -> 'stops', '{1,point}', '[35.617605, 33.9708]')),
    'a3100000-0000-4000-8000-0000000000a2'), 'ok', 'about 0.5 m from it is the same pickup');
select is(pg_temp.check(pg_temp.owner_quote(jsonb_set(pg_temp.iq() -> 'stops', '{1,point}', '[35.6176, 33.97081]')),
    'a3100000-0000-4000-8000-0000000000a2'), 'PT400 invalid_input p_route_quote_id/quote_mismatch',
  'about 1.1 m from it is not (round 1)');
select is(pg_temp.check(pg_temp.owner_quote(jsonb_set(pg_temp.iq() -> 'stops', '{2,stop_id}', to_jsonb(upper(pg_temp.sid('pickup')::text)))),
    'a3100000-0000-4000-8000-0000000000a2'), 'ok', 'a stop id compares as a uuid, whatever its case (round 1)');
select is(pg_temp.check(pg_temp.owner_quote((pg_temp.iq() -> 'stops') #- '{1,point}'), 'a3100000-0000-4000-8000-0000000000a2'),
  'PT400 invalid_input p_route_quote_id/quote_mismatch', 'a new stop with no point');
update public.ride_requests set pickup_point = 'SRID=4326;POINT EMPTY' where id = 'a3100000-0000-4000-8000-0000000000a2';
select is(pg_temp.check((select id from q2), 'a3100000-0000-4000-8000-0000000000a2'),
  'PT400 invalid_input p_route_quote_id/quote_mismatch', 'an empty request point fails closed');
update public.ride_requests set pickup_point = null where id = 'a3100000-0000-4000-8000-0000000000a2';
select is(pg_temp.check((select id from q2), 'a3100000-0000-4000-8000-0000000000a2'),
  'PT400 invalid_input p_route_quote_id/quote_mismatch', 'so does a null one (retention nulls it)');
update public.ride_requests set pickup_point = 'SRID=4326;POINT(35.6176 33.9708)' where id = 'a3100000-0000-4000-8000-0000000000a2';

-- The route version: a change since the quote is route_changed, checked before the stops (a stale quote's
-- stops differ too, and the app must re-quote, not report a mismatch).
update public.trips set route_version = 3 where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.check((select id from q2), 'a3100000-0000-4000-8000-0000000000a2'), 'PT409 route_changed',
  'a quote of route version 2 on a trip now at 3: route_changed (a second use of an applied quote, 04 §3.3.3)');
select is(pg_temp.check(pg_temp.owner_quote((pg_temp.iq() -> 'stops') - 2), 'a3100000-0000-4000-8000-0000000000a2'),
  'PT409 route_changed', 'and route_changed, not quote_mismatch, when its stops are wrong too (round 1)');
select ok(current_setting('cousj_test.detail') !~ '35\.|33\.', 'no refusal echoes a coordinate (08 §20.7)');
update public.trips set route_version = 2 where id = 'a2800000-0000-4000-8000-000000000001';

-- The fixture Q1 stays a valid quote for RQ1 (part 2b's accept applies it).
select is(pg_temp.check('a1500000-0000-4000-8000-000000000002'), 'ok', 'Q1 is RQ1''s valid quote on T1');
select is(pg_temp.check('a1500000-0000-4000-8000-000000000002', p_now => now() + interval '11 minutes'),
  'PT409 quote_expired', 'for its 10 minutes');

-- 3. From the campus (02 §6.3.4: the passengers' stops are drop-offs): T2 turned into a from-campus trip (no promise)
-- in this transaction, with U-PIN's pending request on it. The store and the check both want a drop-off.
update public.trips set direction = 'from_campus', latest_arrival_at = null where id = 'a2800000-0000-4000-8000-000000000002';
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, expires_at)
select 'a3100000-0000-4000-8000-0000000000a4', 'request', t.id, pg_temp.uid('U-PIN'), t.driver_id,
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', t.departure_at - interval '15 minutes'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
-- An insert quote for it on T2: its start, the new stop of kind p_kind at the request's corner, its end.
create function pg_temp.fq(p_kind text) returns jsonb
language sql stable as $$
  select jsonb_build_object('mode', 'insert', 'trip_id', t.id, 'route_version', t.route_version,
    'subject_request_id', 'a3100000-0000-4000-8000-0000000000a4', 'requested_by', t.driver_id, 'inputs_hash', repeat('4', 64),
    'stops', jsonb_build_array(
      jsonb_build_object('seq', 0, 'kind', 'origin', 'stop_id', o.id,
        'point', jsonb_build_array(st_x(o.point::geometry), st_y(o.point::geometry)), 'label', o.label,
        'eta_at', pg_temp.iso(t.departure_at)),
      jsonb_build_object('seq', 1, 'kind', p_kind, 'point', '[35.6176, 33.9708]'::jsonb, 'label', 'Jounieh highway exit',
        'eta_at', pg_temp.iso(t.departure_at + interval '20 minutes'), 'leg_distance_m', 16000, 'leg_duration_s', 1200),
      jsonb_build_object('seq', 2, 'kind', 'destination', 'stop_id', d.id,
        'point', jsonb_build_array(st_x(d.point::geometry), st_y(d.point::geometry)), 'label', d.label,
        'eta_at', pg_temp.iso(t.departure_at + interval '28 minutes'), 'leg_distance_m', 1500, 'leg_duration_s', 480)),
    'route_line', jsonb_build_object('type', 'LineString', 'coordinates', jsonb_build_array(
      jsonb_build_array(st_x(o.point::geometry), st_y(o.point::geometry)), '[35.6176, 33.9708]'::jsonb,
      jsonb_build_array(st_x(d.point::geometry), st_y(d.point::geometry)))),
    'distance_m', 17500, 'duration_s', 1680, 'detour_m', 900, 'detour_s', 180, 'breaks_promise', false,
    'shifts', '[]'::jsonb, 'provider', 'osrm')
  from public.trips as t
  join public.trip_stops as o on o.trip_id = t.id and o.kind = 'origin'
  join public.trip_stops as d on d.trip_id = t.id and d.kind = 'destination'
  where t.id = 'a2800000-0000-4000-8000-000000000002'
$$;
-- The same quote written as the owner, so the check sees a kind the store would refuse.
create function pg_temp.fquote(p_kind text) returns uuid
language sql as $$
  insert into private.route_quotes (trip_id, route_version, mode, subject_request_id, requested_by, inputs_hash, stops,
    route_line, distance_m, duration_s, detour_m, detour_s, provider, expires_at)
  select t.id, t.route_version, 'insert', 'a3100000-0000-4000-8000-0000000000a4', t.driver_id, repeat('4', 64),
    pg_temp.fq(p_kind) -> 'stops', st_geomfromgeojson((pg_temp.fq(p_kind) -> 'route_line')::text)::geography,
    17500, 1680, 900, 180, 'osrm', now() + interval '10 minutes'
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002'
  returning id
$$;
select is(pg_temp.store(pg_temp.fq('dropoff')), 'ok', 'from the campus, a new drop-off is stored');
select is(pg_temp.store(pg_temp.fq('pickup')), 'PT400 invalid_input stops/passenger_kind',
  'and a new pickup is refused (the passengers are dropped off)');
select is(pg_temp.check(pg_temp.fquote('dropoff'), 'a3100000-0000-4000-8000-0000000000a4', 'a2800000-0000-4000-8000-000000000002'),
  'ok', 'the check takes a drop-off on a from-campus trip');
select is(pg_temp.check(pg_temp.fquote('pickup'), 'a3100000-0000-4000-8000-0000000000a4', 'a2800000-0000-4000-8000-000000000002'),
  'PT400 invalid_input p_route_quote_id/quote_mismatch', 'and refuses a pickup there (quote_mismatch)');

select * from finish();
rollback;
