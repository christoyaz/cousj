-- B15 slice, the route quotes (design 02 §6.4.2; 03 §1.3, §3.7, §4.2 step 3, §4.3; 04 §3.3; 08 §20.7): the
-- private.route_quotes table, svc.store_route_quote (the trip-quote Edge Function's write, publish mode in this
-- slice) and private.check_publish_quote (publish_trip's read of the caller's unexpired quote). Who may execute
-- what is the generated matrix (supabase/tests/rpc/, rls/); this file proves the shape checks, the immutability
-- and the quote check. Fictitious people and corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(104);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- A campus's reference point as the [lng, lat] pair trip-quote sends (04 §3.3.2).
create function pg_temp.campus_point(p_code text) returns jsonb
language sql stable as $$
  select jsonb_build_array(st_x(c.location::geometry), st_y(c.location::geometry))
  from public.campuses as c where c.code = p_code
$$;

create function pg_temp.campus_id(p_code text) returns uuid
language sql stable as $$
  select c.id from public.campuses as c where c.code = p_code
$$;

-- The fixture corner (Kaslik), moved north by p_dlat degrees (1e-5 is about 1.1 m).
create function pg_temp.pin(p_dlat float8 default 0) returns geography
language sql immutable as $$
  select st_setsrid(st_makepoint(35.6267, 33.9817 + p_dlat), 4326)::geography
$$;

-- A [lng, lat] pair moved north by p_dlat degrees.
create function pg_temp.shifted(p_point jsonb, p_dlat numeric) returns jsonb
language sql immutable as $$
  select jsonb_build_array(p_point -> 0, (p_point ->> 1)::numeric + p_dlat)
$$;

-- A valid publish quote of U-DRV from the Kaslik corner to CST, with p_over merged in and p_drop removed.
create function pg_temp.quote(p_over jsonb default '{}', p_drop text[] default '{}') returns jsonb
language sql stable as $$
  select (jsonb_build_object(
    'mode', 'publish', 'requested_by', pg_temp.uid('U-DRV'), 'inputs_hash', repeat('b', 64),
    'stops', jsonb_build_array(
      jsonb_build_object('seq', 0, 'kind', 'origin', 'point', jsonb_build_array(35.6267, 33.9817), 'label', 'Kaslik',
        'eta_at', '2030-01-07T05:30:00Z'),
      jsonb_build_object('seq', 1, 'kind', 'destination', 'point', pg_temp.campus_point('CST'), 'label', 'CST',
        'eta_at', '2030-01-07T05:52:00Z')),
    'route_line', jsonb_build_object('type', 'LineString',
      'coordinates', jsonb_build_array(jsonb_build_array(35.6267, 33.9817), pg_temp.campus_point('CST'))),
    'distance_m', 20300, 'duration_s', 1320, 'detour_m', 0, 'detour_s', 0, 'provider', 'osrm',
    'base_distance_m', 20300, 'base_duration_s', 1320) || p_over) - p_drop
$$;

-- Runs one statement, as a persona when p_code is given: 'ok', or the SQLSTATE, the message and the detail's
-- field/rule. The raw detail is kept in cousj_test.detail (to prove no coordinate is echoed).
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
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    return 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
  end;
  perform pg_catalog.set_config('cousj_test.detail', coalesce(v_detail, ''), true);
  return v_state || ' ' || v_message || case when v_detail like '{%'
    then coalesce(' ' || (v_detail::jsonb ->> 'field') || '/' || (v_detail::jsonb ->> 'rule'), '') else '' end;
end;
$$;

-- svc.store_route_quote as the service (the trip-quote Edge Function's key).
create function pg_temp.store(p_quote jsonb) returns text
language sql as $$
  select pg_temp.run(format('select svc.store_route_quote(%L::jsonb)', p_quote::text), 'svc')
$$;

create function pg_temp.use_quote(p_caller text, p_quote uuid, p_campus text, p_direction text, p_pin geography,
  p_now timestamptz default now()) returns text
language sql as $$
  select pg_temp.run(format('select private.check_publish_quote(%L, %L, %L, %L, %L, %L)', pg_temp.uid(p_caller),
    p_quote, pg_temp.campus_id(p_campus), p_direction, p_pin, p_now))
$$;

-- An owner insert copying Q0 with the given mode, trip, route version and provider: 'ok' or the SQLSTATE.
create function pg_temp.raw(p_mode text, p_trip uuid, p_version int, p_provider text) returns text
language sql as $$
  select split_part(pg_temp.run(format($f$insert into private.route_quotes (trip_id, route_version, mode, requested_by,
    inputs_hash, stops, route_line, distance_m, duration_s, detour_m, detour_s, provider, expires_at)
    select %L, %L, %L, q.requested_by, repeat('f', 64), q.stops, q.route_line, 1, 1, 0, 0, %L, q.expires_at
    from private.route_quotes as q where q.id = 'a1500000-0000-4000-8000-000000000001'$f$,
    p_trip, p_version, p_mode, p_provider)), ' ', 1)
$$;

-- 1. The table: 02 §6.4.2's foreign key and indexes; immutable once written.
select fk_ok('private', 'route_quotes', 'trip_id', 'public', 'trips', 'id', 'route_quotes.trip_id references trips (02 §6.4.2)');
select is((select confdeltype::text from pg_constraint where conrelid = 'private.route_quotes'::regclass and contype = 'f'),
  'c', 'a quote goes with its trip (on delete cascade)');
select ok(exists (select 1 from pg_indexes where schemaname = 'private' and tablename = 'route_quotes'
  and indexdef like '%(trip_id, created_at DESC)%'), 'the (trip_id, created_at desc) index exists');
select ok(exists (select 1 from pg_indexes where schemaname = 'private' and tablename = 'route_quotes'
  and indexdef like '%(requested_by, inputs_hash)%'), 'the (requested_by, inputs_hash) index exists');
select is(pg_temp.run($$update private.route_quotes set duration_s = 1 where id = 'a1500000-0000-4000-8000-000000000001'$$),
  'PT403 forbidden', 'a stored quote is immutable, even for the owner (02 §6.4.2)');

-- 2. svc.store_route_quote: a valid publish quote is stored with the server's expiry.
select is(pg_temp.store(pg_temp.quote()), 'ok', 'the service stores a valid publish quote');
select is((select jsonb_build_object('mode', q.mode, 'by', q.requested_by, 'trip', q.trip_id, 'version', q.route_version,
    'ttl', extract(epoch from q.expires_at - q.created_at), 'estimated', q.estimated, 'breaks', q.breaks_promise,
    'shifts', q.shifts, 'base', q.base_duration_s)
  from private.route_quotes as q where q.inputs_hash = repeat('b', 64)),
  jsonb_build_object('mode', 'publish', 'by', pg_temp.uid('U-DRV'), 'trip', null, 'version', null, 'ttl', 600,
    'estimated', false, 'breaks', false, 'shifts', '[]'::jsonb, 'base', 1320),
  'it holds the caller, no trip, the defaults and expires route.quote_ttl (10 min) after it was made');
select is((select q.stops from private.route_quotes as q where q.inputs_hash = repeat('b', 64)), pg_temp.quote() -> 'stops',
  'the stops are stored as sent');
select is((select geometrytype(q.route_line::geometry) || ' ' || st_npoints(q.route_line::geometry)
  from private.route_quotes as q where q.inputs_hash = repeat('b', 64)), 'LINESTRING 2', 'the route line is a 2-point line');
select is(pg_temp.run(format($$select set_config('cousj_test.out', svc.store_route_quote(%L::jsonb)::text, true)$$,
  pg_temp.quote(jsonb_build_object('inputs_hash', repeat('d', 64)))::text), 'svc'), 'ok', 'a second quote is stored');
select is((select array_agg(k order by k) from jsonb_object_keys(current_setting('cousj_test.out')::jsonb) as k),
  array['expires_at', 'quote_id'], 'it returns only the quote id and its expiry');
select is((current_setting('cousj_test.out')::jsonb ->> 'quote_id')::uuid,
  (select q.id from private.route_quotes as q where q.inputs_hash = repeat('d', 64)), 'the returned id is the stored row');

-- 3. The shape checks (03 §4.3 "validates the shape"): each refusal is invalid_input with its field and rule.
select is(pg_temp.store('[]'), 'PT400 invalid_input quote/object', 'a quote must be a JSON object');
select is(pg_temp.store(pg_temp.quote('{"traffic_duration_s": 900}')), 'PT400 invalid_input traffic_duration_s/unknown_key',
  'a traffic value is never stored (04 PV-3)');
select is(pg_temp.store(pg_temp.quote('{"price_seen_minor": 250}')), 'PT400 invalid_input price_seen_minor/unknown_key',
  'no price before X3');
select is(pg_temp.store(pg_temp.quote('{"mode": "insert"}')), 'PT400 invalid_input trip_id/required',
  'a publish-shaped quote in mode insert has no trip (B33 part 2a stores insert quotes; 27-insert-quote proves them)');
select is(pg_temp.store(pg_temp.quote('{"mode": "invite"}')), 'PT400 invalid_input trip_id/required',
  'a publish-shaped quote in mode invite has no trip either (B32 part 4 stores invite quotes; 70-invite-quote proves them)');
select is(pg_temp.store(pg_temp.quote('{"mode": "refine"}')), 'PT400 invalid_input mode/publish_insert_or_invite',
  'a refine result is never stored');
select is(pg_temp.store(pg_temp.quote(p_drop => array['inputs_hash'])), 'PT400 invalid_input inputs_hash/sha256_hex',
  'the inputs hash is required');
select is(pg_temp.store(pg_temp.quote('{"inputs_hash": "abc"}')), 'PT400 invalid_input inputs_hash/sha256_hex',
  'the inputs hash is a sha256 in hex');
select is(pg_temp.store(pg_temp.quote('{"requested_by": "me"}')), 'PT400 invalid_input requested_by/uuid',
  'requested_by is a uuid');
select is(pg_temp.store(pg_temp.quote('{"distance_m": -1}')), 'PT400 invalid_input distance_m/non_negative_integer',
  'a distance is not negative');
select is(pg_temp.store(pg_temp.quote('{"duration_s": 1.5}')), 'PT400 invalid_input duration_s/non_negative_integer',
  'a duration is whole seconds');
select is(pg_temp.store(pg_temp.quote(p_drop => array['detour_s'])), 'PT400 invalid_input detour_s/non_negative_integer',
  'the detour is required');
select is(pg_temp.store(pg_temp.quote(p_drop => array['base_duration_s'])),
  'PT400 invalid_input base_duration_s/non_negative_integer', 'a publish quote carries its base route (04 §3.3.2 step 6)');
select is(pg_temp.store(pg_temp.quote('{"late_by_s": "late"}')), 'PT400 invalid_input late_by_s/non_negative_integer',
  'late_by_s, when sent, is whole seconds');
select is(pg_temp.store(pg_temp.quote('{"provider": "mapbox"}')), 'PT400 invalid_input provider/osrm_or_fallback',
  'the provider is osrm or fallback, never a traffic provider (02 §6.4.2)');
-- Review round 1 (cloud lane, Tue 8 Dec 2026): the dataset version is text, never a JSON number or boolean read as text.
select is(pg_temp.store(pg_temp.quote(jsonb_build_object('inputs_hash', repeat('3', 64), 'osrm_dataset_version',
  'lebanon-2026.11'))), 'ok', 'osrm_dataset_version, when sent, is a short text');
select is(pg_temp.store(pg_temp.quote('{"osrm_dataset_version": 20261101}')),
  'PT400 invalid_input osrm_dataset_version/text_64', 'not a JSON number');
select is(pg_temp.store(pg_temp.quote('{"osrm_dataset_version": true}')),
  'PT400 invalid_input osrm_dataset_version/text_64', 'nor a JSON boolean');
select is(pg_temp.store(pg_temp.quote('{"estimated": "yes"}')), 'PT400 invalid_input estimated/boolean',
  'estimated is a boolean');
select is(pg_temp.store(pg_temp.quote('{"campus_eta_at": "soon"}')), 'PT400 invalid_input campus_eta_at/timestamp',
  'campus_eta_at, when sent, is a timestamp');
select is(pg_temp.store(pg_temp.quote(jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001'))),
  'PT400 invalid_input trip_id/publish_has_no_trip', 'a publish quote has no trip');
select is(pg_temp.store(pg_temp.quote('{"route_version": 1}')), 'PT400 invalid_input route_version/publish_has_no_trip',
  'a publish quote has no route version');
select is(pg_temp.store(pg_temp.quote('{"shifts": [{"stop_id": "x", "shift_s": 60}]}')),
  'PT400 invalid_input shifts/publish_has_no_shifts', 'a publish quote shifts no stop');
select is(pg_temp.store(pg_temp.quote(jsonb_build_object('stops', (pg_temp.quote() -> 'stops') || (pg_temp.quote() -> 'stops' -> 1)))),
  'PT400 invalid_input stops/origin_then_destination', 'a publish quote has exactly two stops');
select is(pg_temp.store(pg_temp.quote(jsonb_build_object('stops', jsonb_build_array(pg_temp.quote() -> 'stops' -> 1,
  pg_temp.quote() -> 'stops' -> 0)))), 'PT400 invalid_input stops/origin_then_destination', 'the origin comes first');
select is(pg_temp.store(pg_temp.quote('{"stops": "Kaslik to CST"}')), 'PT400 invalid_input stops/origin_then_destination',
  'the stops are an array');
select is(pg_temp.store(jsonb_set(pg_temp.quote(), '{stops,0,point}', '[200.123, 33.9817]')),
  'PT400 invalid_input stops/lng_lat', 'a stop point is a [lng, lat] pair on the globe');
select ok(current_setting('cousj_test.detail') !~ '200|33\.98', 'the refusal echoes no coordinate (08 §20.7)');
select is(pg_temp.store(jsonb_set(pg_temp.quote(), '{stops,1,point}', '"CST"')), 'PT400 invalid_input stops/lng_lat',
  'a stop point is not text');
select is(pg_temp.store(jsonb_set(pg_temp.quote(), '{stops,0,eta_at}', '"tomorrow"')), 'PT400 invalid_input stops/eta_at',
  'each stop has a timestamp ETA');
select is(pg_temp.store(jsonb_set(pg_temp.quote(), '{stops,0,eta_at}', '"2030-01-07"')), 'PT400 invalid_input stops/eta_at',
  'a date alone is no instant (it would be read in the session time zone, 03 §1.5)');
select is(pg_temp.store(jsonb_set(pg_temp.quote(), '{stops,0,eta_at}', '"2030-01-07T05:30:00"')),
  'PT400 invalid_input stops/eta_at', 'nor a time without its offset');
select is(pg_temp.store(pg_temp.quote('{"campus_eta_at": "2030-01-07"}')), 'PT400 invalid_input campus_eta_at/timestamp',
  'campus_eta_at refuses a date alone too');
select is(pg_temp.store(pg_temp.quote() #- '{stops,0,eta_at}'), 'PT400 invalid_input stops/eta_at',
  'each stop needs its ETA');
select is(pg_temp.store(jsonb_set(pg_temp.quote(jsonb_build_object('inputs_hash', repeat('7', 64),
  'campus_eta_at', '2030-01-07T07:52:00.5+02:00')), '{stops,0,eta_at}', '"2030-01-07 05:30:00+00"')), 'ok',
  'an instant with fractional seconds or a space and its offset passes');
select is(pg_temp.store(jsonb_set(pg_temp.quote(), '{stops,0,label}', '""')), 'PT400 invalid_input stops/label',
  'each stop has a clean label');
select is(pg_temp.store(jsonb_set(pg_temp.quote(), '{stops,0,label}', to_jsonb(repeat('K', 121)))),
  'PT400 invalid_input stops/label', 'of at most 120 characters');
select is(pg_temp.store(jsonb_set(pg_temp.quote(), '{stops,0,traffic_eta_at}', '"2030-01-07T05:31:00Z"')),
  'PT400 invalid_input stops/origin_then_destination', 'a stop holds only seq, kind, point, label, eta_at, promised_at');
select is(pg_temp.store(jsonb_set(jsonb_set(pg_temp.quote(), '{stops,0,seq}', '1'), '{stops,1,seq}', '0')),
  'PT400 invalid_input stops/origin_then_destination', 'the seqs are 0 then 1, whatever the kinds say');
select is(pg_temp.store(jsonb_set(pg_temp.quote(), '{stops,0,promised_at}', '"2030-01-07T05:30:00Z"')),
  'PT400 invalid_input stops/origin_then_destination', 'a publish quote promises no pickup time (pickups only)');
select is(pg_temp.store(pg_temp.quote('{"route_line": {"type": "Point", "coordinates": [35.6, 33.9]}}')),
  'PT400 invalid_input route_line/linestring', 'the route line is a LineString');
select is(pg_temp.store(pg_temp.quote('{"route_line": {"type": "LineString", "coordinates": [[35.6, 33.9]]}}')),
  'PT400 invalid_input route_line/linestring', 'the route line has at least two points');
select is(pg_temp.store(pg_temp.quote('{"route_line": "LINESTRING(35.6 33.9, 35.5 33.8)"}')),
  'PT400 invalid_input route_line/linestring', 'the route line is GeoJSON');
-- Review of Wed 9 Dec 2026: the store's other refusals, each failing closed.
select is(pg_temp.store(pg_temp.quote('{"route_line": {"type": "LineString", "coordinates": [[35.6, 33.9, 10], [35.5, 33.8, 12]]}}')),
  'PT400 invalid_input route_line/linestring', 'the route line is 2-D');
select is(pg_temp.store(pg_temp.quote('{"route_line": {"type": "LineString", "coordinates": [[35.6, 95], [35.5, 33.8]]}}')),
  'PT400 invalid_input route_line/linestring', 'its points are on the globe');
select is(pg_temp.store(pg_temp.quote(jsonb_build_object('route_line', jsonb_build_object('type', 'LineString',
  'coordinates', (select jsonb_agg(jsonb_build_array(35.5 + i * 0.00001, 33.9)) from generate_series(1, 10001) as i))))),
  'PT400 invalid_input route_line/linestring', 'it has at most 10,000 points');
-- PostGIS's GeoJSON reader turns a coordinate that is not a number into one (null and "abc" become 0, true 1,
-- "35.6" 35.6) and honours a crs member; publish_trip copies this line into the trip, so each is refused first.
select is(pg_temp.store(pg_temp.quote('{"route_line": {"type": "LineString", "coordinates": [[null, 33.9], [35.5, 33.8]]}}')),
  'PT400 invalid_input route_line/linestring', 'a null coordinate is refused (JSON.stringify writes NaN as null)');
select is(pg_temp.store(pg_temp.quote('{"route_line": {"type": "LineString", "coordinates": [[true, 33.9], [35.5, 33.8]]}}')),
  'PT400 invalid_input route_line/linestring', 'a boolean coordinate is refused');
select is(pg_temp.store(pg_temp.quote('{"route_line": {"type": "LineString", "coordinates": [["abc", 33.9], [35.5, 33.8]]}}')),
  'PT400 invalid_input route_line/linestring', 'a coordinate that is a text is refused');
select is(pg_temp.store(pg_temp.quote('{"route_line": {"type": "LineString", "coordinates": [["35.6", "33.9"], ["35.5", "33.8"]]}}')),
  'PT400 invalid_input route_line/linestring', 'a number written as a text is refused');
select is(pg_temp.store(pg_temp.quote('{"route_line": {"type": "LineString", "crs": {"type": "name", "properties": {"name": "EPSG:3857"}}, "coordinates": [[35.6, 33.9], [35.5, 33.8]]}}')),
  'PT400 invalid_input route_line/linestring', 'a crs member is refused (the line is WGS 84 only)');
select is(pg_temp.store(pg_temp.quote('{"route_line": {"type": "LineString", "bbox": [35.5, 33.8, 35.6, 33.9], "coordinates": [[35.6, 33.9], [35.5, 33.8]]}}')),
  'PT400 invalid_input route_line/linestring', 'a member other than type and coordinates is refused');
select is(pg_temp.store(pg_temp.quote('{"breaks_promise": "yes"}')), 'PT400 invalid_input breaks_promise/boolean',
  'breaks_promise is a JSON boolean');
select is((select count(*)::int from private.route_quotes), 7,
  'a refused quote stores nothing (the fixtures'' Q0, Q1 and QI2 and four)');

-- 4. private.check_publish_quote (03 §4.2 step 3): the caller's own publish quote, the same pin (≤ 1 m), campus
-- and direction, not expired.
select is(pg_temp.use_quote('U-DRV', 'a1500000-0000-4000-8000-000000000001', 'CST', 'to_campus', pg_temp.pin()), 'ok',
  'the fixture quote Q0 passes for its driver, pin, campus and direction');
select is((select (private.check_publish_quote(pg_temp.uid('U-DRV'), q.id, pg_temp.campus_id('CST'), 'to_campus',
  pg_temp.pin(0.000004))).duration_s from private.route_quotes as q where q.inputs_hash = repeat('b', 64)), 1320,
  'it returns the quote (its free-flow duration for the promise check) for a pin 0.4 m away');
select is(pg_temp.use_quote('U-DRV', (select id from private.route_quotes where inputs_hash = repeat('b', 64)), 'CST', 'to_campus',
  pg_temp.pin(0.000008)), 'ok', 'a pin 0.9 m away matches');
select is(pg_temp.use_quote('U-DRV', (select id from private.route_quotes where inputs_hash = repeat('b', 64)), 'CST', 'to_campus',
  pg_temp.pin(0.0000135)), 'PT400 invalid_input p_route_quote_id/quote_mismatch', 'a pin 1.5 m away does not (≤ 1 m)');
select is(pg_temp.store(jsonb_set(pg_temp.quote(jsonb_build_object('inputs_hash', repeat('8', 64))), '{stops,1,point}',
  pg_temp.shifted(pg_temp.campus_point('CST'), 0.0000135))), 'ok', 'a quote whose campus end is 1.5 m off CST''s point');
select is(pg_temp.use_quote('U-DRV', (select id from private.route_quotes where inputs_hash = repeat('8', 64)), 'CST', 'to_campus',
  pg_temp.pin()), 'PT400 invalid_input p_route_quote_id/quote_mismatch', 'is not a quote for CST');
select is(pg_temp.store(jsonb_set(pg_temp.quote(jsonb_build_object('inputs_hash', repeat('9', 64))), '{stops,1,point}',
  pg_temp.shifted(pg_temp.campus_point('CST'), 0.000008))), 'ok', 'one whose campus end is 0.9 m off');
select is(pg_temp.use_quote('U-DRV', (select id from private.route_quotes where inputs_hash = repeat('9', 64)), 'CST', 'to_campus',
  pg_temp.pin()), 'ok', 'is');
-- The 1 m edge at both ends (B15 round 2): one degree of latitude is about 110,920 m here, so 0.0000089° is
-- 0.987 m and 0.0000095° is 1.054 m (st_distance on the spheroid; a tolerance up to 1.05 m would fail).
select is(pg_temp.use_quote('U-DRV', (select id from private.route_quotes where inputs_hash = repeat('b', 64)), 'CST', 'to_campus',
  pg_temp.pin(0.0000089)), 'ok', 'a pin 0.987 m away matches');
select is(pg_temp.use_quote('U-DRV', (select id from private.route_quotes where inputs_hash = repeat('b', 64)), 'CST', 'to_campus',
  pg_temp.pin(0.0000095)), 'PT400 invalid_input p_route_quote_id/quote_mismatch', 'a pin 1.054 m away does not');
select is(pg_temp.store(jsonb_set(pg_temp.quote(jsonb_build_object('inputs_hash', repeat('5', 64))), '{stops,1,point}',
  pg_temp.shifted(pg_temp.campus_point('CST'), 0.0000089))), 'ok', 'a quote whose campus end is 0.987 m off CST''s point');
select is(pg_temp.use_quote('U-DRV', (select id from private.route_quotes where inputs_hash = repeat('5', 64)), 'CST', 'to_campus',
  pg_temp.pin()), 'ok', 'is a quote for CST');
select is(pg_temp.store(jsonb_set(pg_temp.quote(jsonb_build_object('inputs_hash', repeat('6', 64))), '{stops,1,point}',
  pg_temp.shifted(pg_temp.campus_point('CST'), 0.0000095))), 'ok', 'one whose campus end is 1.054 m off');
select is(pg_temp.use_quote('U-DRV', (select id from private.route_quotes where inputs_hash = repeat('6', 64)), 'CST', 'to_campus',
  pg_temp.pin()), 'PT400 invalid_input p_route_quote_id/quote_mismatch', 'is not');
-- An empty point fails closed (B15 round 2: st_distance of an empty geography is null).
select is(pg_temp.use_quote('U-DRV', 'a1500000-0000-4000-8000-000000000001', 'CST', 'to_campus',
  'SRID=4326;POINT EMPTY'::geography), 'PT400 invalid_input p_route_quote_id/quote_mismatch', 'an empty pin is no match');
update public.campuses set location = 'SRID=4326;POINT EMPTY' where code = 'FXTC';
select is(pg_temp.use_quote('U-DRV', 'a1500000-0000-4000-8000-000000000001', 'FXTC', 'to_campus', pg_temp.pin()),
  'PT400 invalid_input p_route_quote_id/quote_mismatch', 'a campus with an empty point is no match');
-- A from_campus quote: [campus, driver pin] (04 §3.3.1).
select is(pg_temp.store(pg_temp.quote(jsonb_build_object('inputs_hash', repeat('c', 64),
  'stops', jsonb_build_array(
    jsonb_build_object('seq', 0, 'kind', 'origin', 'point', pg_temp.campus_point('CST'), 'label', 'CST',
      'eta_at', '2030-01-07T14:00:00Z'),
    jsonb_build_object('seq', 1, 'kind', 'destination', 'point', jsonb_build_array(35.6267, 33.9817), 'label', 'Kaslik',
      'eta_at', '2030-01-07T14:22:00Z')),
  'route_line', jsonb_build_object('type', 'LineString',
    'coordinates', jsonb_build_array(pg_temp.campus_point('CST'), jsonb_build_array(35.6267, 33.9817)))))),
  'ok', 'the service stores a from-campus publish quote');
select is(pg_temp.use_quote('U-DRV', (select id from private.route_quotes where inputs_hash = repeat('c', 64)), 'CST',
  'from_campus', pg_temp.pin()), 'ok', 'it passes from CST to the same pin');
select is(pg_temp.use_quote('U-DRV', (select id from private.route_quotes where inputs_hash = repeat('c', 64)), 'CST',
  'to_campus', pg_temp.pin()), 'PT400 invalid_input p_route_quote_id/quote_mismatch', 'and not to CST');
select is(pg_temp.use_quote('U-DRV', 'a1500000-0000-4000-8000-000000000001', 'CSM', 'to_campus', pg_temp.pin()),
  'PT400 invalid_input p_route_quote_id/quote_mismatch', 'a quote computed for another campus never passes');
select is(pg_temp.use_quote('U-DRV', 'a1500000-0000-4000-8000-000000000001', 'CST', 'from_campus', pg_temp.pin()),
  'PT400 invalid_input p_route_quote_id/quote_mismatch', 'nor one for the other direction');
select is(pg_temp.use_quote('U-ACC', 'a1500000-0000-4000-8000-000000000001', 'CST', 'to_campus', pg_temp.pin()),
  'PT400 invalid_input p_route_quote_id/quote_unknown', 'another member may not use the quote (requested_by)');
select is(pg_temp.use_quote('U-DRV', 'a1500000-0000-4000-8000-0000000000ff', 'CST', 'to_campus', pg_temp.pin()),
  'PT400 invalid_input p_route_quote_id/quote_unknown', 'an unknown quote reads the same as another member''s');
select is(pg_temp.run(format('select private.check_publish_quote(null, %L, %L, %L, %L)',
  'a1500000-0000-4000-8000-000000000001', pg_temp.campus_id('CST'), 'to_campus', pg_temp.pin())),
  'PT400 invalid_input p_route_quote_id/quote_unknown', 'a null caller uses no quote');
select is(pg_temp.use_quote('U-DRV', 'a1500000-0000-4000-8000-000000000001', 'CST', 'to_campus', pg_temp.pin(),
  (select expires_at - interval '1 second' from private.route_quotes where id = 'a1500000-0000-4000-8000-000000000001')),
  'ok', 'a quote is good until its expiry');
select is(pg_temp.use_quote('U-DRV', 'a1500000-0000-4000-8000-000000000001', 'CST', 'to_campus', pg_temp.pin(),
  (select expires_at from private.route_quotes where id = 'a1500000-0000-4000-8000-000000000001')),
  'PT409 quote_expired', 'and expired from it on (03 §3.7, quote_expired)');
select is(pg_temp.run(format('select private.check_publish_quote(%L, %L, %L, %L, %L, null)', pg_temp.uid('U-DRV'),
  'a1500000-0000-4000-8000-000000000001', pg_temp.campus_id('CST'), 'to_campus', pg_temp.pin())),
  'PT409 quote_expired', 'a null clock never passes the expiry (review of Wed 9 Dec 2026)');
select is(pg_temp.run(format('select private.check_publish_quote(%L, %L, %L, %L, %L)', pg_temp.uid('U-DRV'),
  'a1500000-0000-4000-8000-000000000001', 'a1500000-0000-4000-8000-0000000000ee', 'to_campus', pg_temp.pin())),
  'PT400 invalid_input p_route_quote_id/quote_mismatch', 'an unknown campus is no match');
select is(pg_temp.run(format('select private.check_publish_quote(%L, %L, %L, %L, null)', pg_temp.uid('U-DRV'),
  'a1500000-0000-4000-8000-000000000001', pg_temp.campus_id('CST'), 'to_campus')),
  'PT400 invalid_input p_route_quote_id/quote_mismatch', 'nor a null pin');

-- 5. The table's own checks and the trip link (written as the owner, as later modes will write them).
select is(pg_temp.run(format($$insert into private.route_quotes (trip_id, route_version, mode, requested_by, inputs_hash,
  stops, route_line, distance_m, duration_s, detour_m, detour_s, provider, expires_at)
  select 'a2800000-0000-4000-8000-000000000001', 1, 'edit', %L, repeat('e', 64), '[]', q.route_line, 1, 1, 0, 0, 'osrm',
  now() + interval '10 minutes' from private.route_quotes as q where q.id = 'a1500000-0000-4000-8000-000000000001'$$,
  pg_temp.uid('U-DRV'))), 'ok', 'an edit quote names its trip and route version');
select is(pg_temp.use_quote('U-DRV', (select id from private.route_quotes where inputs_hash = repeat('e', 64)), 'CST', 'to_campus',
  pg_temp.pin()), 'PT400 invalid_input p_route_quote_id/quote_unknown', 'publish_trip uses publish quotes only');
select is(pg_temp.run($$update private.route_quotes set trip_id = 'a2800000-0000-4000-8000-000000000001'
  where id = 'a1500000-0000-4000-8000-000000000001'$$), 'PT403 forbidden', 'a publish quote never gains a trip');
select is(pg_temp.raw('publish', 'a2800000-0000-4000-8000-000000000001', 1, 'osrm'), '23514',
  'the table refuses a publish quote with a trip');
select is(pg_temp.raw('edit', null, null, 'osrm'), '23514', 'and an edit quote without one');
-- Review round 2: the refine row names a trip and a route version, so route_quotes_trip_chk holds and only the
-- mode list can refuse it.
select is(pg_temp.raw('refine', 'a2800000-0000-4000-8000-000000000001', 1, 'osrm'), '23514',
  'a refine result is never a row (02 mode list)');
select is(pg_temp.raw('publish', null, null, 'mapbox'), '23514', 'nor a traffic provider''s');
-- Since B33 a trip with bookings cannot be deleted (restrict): T1's bookings go first, as the owner, and since
-- B38 part 1b the marks on them (RE1, restrict too).
delete from public.reliability_events where trip_id = 'a2800000-0000-4000-8000-000000000001';
-- B38 part 1c: and T1's timeline rows, restrict too (append-only, so purged as the retention job does).
select set_config('cousj.retention_job', 'on', true);
delete from public.arrival_events where trip_id = 'a2800000-0000-4000-8000-000000000001';
select set_config('cousj.retention_job', '', true);
-- B72: and B1's Impact USJ figure (IR1, restrict too).
delete from public.impact_records where trip_id = 'a2800000-0000-4000-8000-000000000001';
-- B38 part 1d: and T1's dispute (DP1, restrict too).
delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
delete from public.ratings where trip_id = 'a2800000-0000-4000-8000-000000000001'; -- B75: RA1, RA2 (restrict too)
delete from public.bookings where trip_id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.run($$delete from public.trips where id = 'a2800000-0000-4000-8000-000000000001'$$), 'ok',
  'the trip T1 is deleted');
select is((select count(*)::int from private.route_quotes where inputs_hash = repeat('e', 64)), 0,
  'and its quotes with it');

select * from finish();
rollback;
