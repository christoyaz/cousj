-- B30 part 1a, search_trips (design 03 §1.5, §4.4; 04 §2.2, §2.4, §2.10, E1-E8 and E11; 02 §7.1, §12.1; 08 V-1,
-- V-2, V-5, V-6, §14.2; 09 RU-MATCH, RU-CAMP, T-CAMP-1, T-ONB-1, T-VER-10): the checks in the plan's order, the
-- filters E1-E8 and E11 (E9 joins with B31, E10 with B33), the cheap ranking, the V-1 cap of 20, the two rate
-- limits, Beirut time with no session dependence, and the result row: no driver id, the two ends exact and
-- the pickups and drop-offs through private.stop_view (part 1b, 23-stop-view). Who may call it is
-- the generated matrix (supabase/tests/rpc/search_trips.test.sql); this file proves the rules. Fictitious
-- people and public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(156);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

create function pg_temp.cid(p_code text) returns uuid
language sql stable as $$
  select c.id from public.campuses as c where c.code = p_code
$$;

-- The instant of a Beirut wall-clock time p_days from today (03 §1.5).
create function pg_temp.at(p_days int, p_time time) returns timestamptz
language sql stable as $$
  select ((now() at time zone 'Asia/Beirut')::date + p_days + p_time) at time zone 'Asia/Beirut'
$$;

-- Runs a statement as a persona: {"ok": result}, or {state, message, detail, hint}. p_keep false (the default)
-- always rolls the call back, so a check leaves no rate-limit hit behind.
create function pg_temp.call(p_code text, p_sql text, p_keep boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
  v_hint text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    v := jsonb_build_object('ok', v);
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
    end if;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail,
        v_hint = pg_exception_hint;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end,
        'hint', nullif(v_hint, ''));
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- The outcome of a call as one word: 'ok', or the error's code and its detail's rule when it has one.
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then 'ok'
    else concat_ws(' ', p ->> 'message', p #>> '{detail,field}', p #>> '{detail,rule}') end
$$;

-- The call of search_trips for a campus (by code, or by id), a Beirut day p_days from today and a local time,
-- from a pin (lat, lng): by default the point on the Kaslik → CST line halfway along it, to the campus.
create function pg_temp.q(p_campus text, p_days int, p_time text, p_lat float8 default 33.92353,
  p_lng float8 default 35.59512, p_direction text default 'to_campus', p_limit int default null,
  p_campus_id uuid default null) returns text
language sql stable as $$
  select format('select public.search_trips(%L::text, %L::uuid, %L::double precision, %L::double precision, '
    || '%L::date, %L::time, %L::integer)',
    p_direction, coalesce(p_campus_id, pg_temp.cid(p_campus)), p_lat, p_lng,
    (now() at time zone 'Asia/Beirut')::date + p_days, p_time, p_limit)
$$;

-- What a persona's search returns, or its outcome when it fails.
create function pg_temp.s(p_sql text, p_code text default 'U-ACC') returns jsonb
language sql as $$
  select coalesce(r -> 'ok', to_jsonb(pg_temp.out(r))) from (select pg_temp.call(p_code, p_sql) as r) as x
$$;
create function pg_temp.try(p_sql text, p_code text default 'U-ACC') returns text
language sql as $$
  select pg_temp.out(pg_temp.call(p_code, p_sql))
$$;

-- The trip ids of a result, in order.
create function pg_temp.ids(p jsonb) returns text[]
language sql immutable as $$
  select coalesce(array_agg(r.x ->> 'trip_id' order by r.ord), '{}')
  from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]' end) with ordinality as r (x, ord)
$$;

-- The id of the n-th trip this file creates.
create function pg_temp.tid(p_n int) returns text
language sql immutable as $$
  select 'c3000000-0000-4000-8000-' || lpad(p_n::text, 12, '0')
$$;

-- Whether trip n is in a persona's result for that search.
create function pg_temp.has(p_n int, p_sql text, p_code text default 'U-ACC') returns boolean
language sql as $$
  select pg_temp.tid(p_n) = any (pg_temp.ids(pg_temp.s(p_sql, p_code)))
$$;

-- The Kaslik → CST line (T1's route in the fixtures) and a north–south line 5 km long whose nearest point to
-- the default pin is p_off metres east of it.
create function pg_temp.l0() returns geography
language sql stable as $$
  select st_makeline(st_setsrid(st_makepoint(35.6267, 33.9817), 4326), c.location::geometry)::geography
  from public.campuses as c where c.code = 'CST'
$$;
create function pg_temp.line(p_off float8) returns geography
language sql immutable as $$
  select st_makeline(st_project(x.q, 2500, 0)::geometry, st_project(x.q, 2500, pi())::geometry)::geography
  from (select st_project('SRID=4326;POINT(35.59512 33.92353)'::geography, p_off, pi() / 2) as q) as x
$$;

-- A trip written as the owner: n, its driver, campus, direction, departure, promise and route; 3 seats.
create function pg_temp.mk(p_n int, p_driver text, p_campus text, p_direction text, p_departure timestamptz,
  p_latest timestamptz, p_line geography, p_booked smallint default 0, p_status text default 'scheduled')
returns void
language sql as $$
  insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
    latest_arrival_at, window_end_at, seats_total, seats_booked, status, route_line, route_duration_s, route_version,
    cancelled_at)
  values (pg_temp.tid(p_n)::uuid, (p_departure at time zone 'Asia/Beirut')::date, pg_temp.uid(p_driver),
    pg_temp.cid(p_campus), p_direction::public.trip_direction, 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik',
    p_departure, p_latest, p_departure + interval '1 minute', 3, p_booked, p_status::public.trip_status, p_line,
    1320, 1, case when p_status = 'cancelled' then now() end)
$$;

-- A setting's value, as the console would set it (owner write, validated by the settings registry).
create function pg_temp.set(p_key text, p_value jsonb) returns void
language sql as $$
  update public.app_settings set value = p_value where key = p_key
$$;

-- 1. The function (03 §1.1, 02 §7.1: VOLATILE, it counts the rate limit).
select function_returns('public', 'search_trips',
  array['text', 'uuid', 'double precision', 'double precision', 'date', 'time without time zone', 'integer'], 'jsonb',
  'search_trips(direction, campus, lat, lng, local date, local time, limit) returns jsonb');
select is_definer('public', 'search_trips',
  array['text', 'uuid', 'double precision', 'double precision', 'date', 'time without time zone', 'integer'],
  'it is SECURITY DEFINER');
select volatility_is('public', 'search_trips',
  array['text', 'uuid', 'double precision', 'double precision', 'date', 'time without time zone', 'integer'],
  'volatile', 'it is VOLATILE (02 §7.1)');
select is((select p.proconfig from pg_catalog.pg_proc as p where p.oid = 'public.search_trips'::regproc),
  array['search_path=""'], 'its search_path is empty');
select is((select p.proconfig from pg_catalog.pg_proc as p where p.oid = 'private.check_pin_area'::regproc),
  array['search_path=""'], 'the shared pin check has an empty search_path too');

-- 2. The settings (04 §9, 08 §14.2, V-9; S0-95, S0-100).
select is((select jsonb_object_agg(s.key, s.value) from public.app_settings as s where s.key in (
    'match.detour_bucket_s', 'match.max_results', 'limits.search_per_10min', 'limits.search_per_day',
    'visibility.stops_before_acceptance', 'visibility.departure_pin_before_acceptance')),
  '{"match.detour_bucket_s": 120, "match.max_results": 20, "limits.search_per_10min": 60, "limits.search_per_day": 400,
    "visibility.stops_before_acceptance": "area", "visibility.departure_pin_before_acceptance": "exact"}'::jsonb,
  'the new defaults: a 120 s bucket, 20 results, 60 per 10 min, 400 a day, stops as areas, the start exact');
select is((select string_agg(distinct s.visibility::text || ' ' || s.phase || ' ' || s.editable::text, ',') from public.app_settings as s
    where s.key in ('match.detour_bucket_s', 'match.max_results', 'limits.search_per_10min', 'limits.search_per_day',
      'visibility.stops_before_acceptance', 'visibility.departure_pin_before_acceptance')),
  'staff Core true', 'all six are staff rows of the core, editable');
select throws_ok($$update public.app_settings set value = '21' where key = 'match.max_results'$$, '23514', null,
  'match.max_results is never above the V-1 cap of 20');
select throws_ok($$update public.app_settings set value = '"hidden"' where key = 'visibility.stops_before_acceptance'$$,
  '23514', null, 'the stops are exact, snapped or area only');
select throws_ok($$update public.app_settings set value = '"snapped"' where key = 'visibility.departure_pin_before_acceptance'$$,
  '23514', null, 'the start stays exact until part 1b brings the other mode (S0-100)');

-- 3. The result row (02 §7.1, 04 §2.5; T-ONB-1, T-VER-10): T1 for U-ACC, to CST tomorrow by 08:00, from the
-- pin halfway along its route. The driver has the earned mark here, to prove the boolean.
update public.profiles set verified_at = now() where id = pg_temp.uid('U-DRV');
-- B33 part 1a's fixtures give T1 B1's seat and pickup and U-CXL's cancelled one, at route version 2; this case
-- and the next read T1 as B30 wrote it, its two ends only, so those are taken off first (it all rolls back).
update public.bookings set pickup_stop_id = null where trip_id = 'a2800000-0000-4000-8000-000000000001';
delete from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001' and booking_id is not null;
-- B38 part 1b: RE1, U-CXL's late cancel of a T1 seat, holds its booking (restrict), so it goes first.
delete from public.reliability_events where trip_id = 'a2800000-0000-4000-8000-000000000001';
-- B38 part 1c: T1's timeline rows hold its bookings too (append-only, so purged as the retention job does).
select set_config('cousj.retention_job', 'on', true);
delete from public.arrival_events where trip_id = 'a2800000-0000-4000-8000-000000000001';
select set_config('cousj.retention_job', '', true);
-- B72: and B1's Impact USJ figure (IR1, restrict too).
delete from public.impact_records where trip_id = 'a2800000-0000-4000-8000-000000000001';
-- B38 part 1d: and T1's dispute (DP1, restrict too).
delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
delete from public.ratings where trip_id = 'a2800000-0000-4000-8000-000000000001'; -- B75: RA1, RA2 (restrict too)
delete from public.bookings where trip_id = 'a2800000-0000-4000-8000-000000000001';
update public.trip_stops set seq = 1 where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'destination';
update public.trips set seats_booked = 0, route_version = 1 where id = 'a2800000-0000-4000-8000-000000000001';
create temp table r1 as
  select r.x as v from jsonb_array_elements(pg_temp.s(pg_temp.q('CST', 1, '08:00'))) as r (x)
  where r.x ->> 'trip_id' = 'a2800000-0000-4000-8000-000000000001';
create temp table t1 as select * from public.trips where id = 'a2800000-0000-4000-8000-000000000001';
select is((select count(*)::int from r1), 1, 'T1 is found once');
select is((select array_agg(k order by k) from r1, jsonb_object_keys(r1.v) as k),
  array['campus_id', 'departure_at', 'direction', 'driver', 'est_detour_s', 'est_pickup_eta_at', 'home_label',
    'latest_arrival_at', 'route_fraction', 'route_parts', 'route_version', 'seats_left', 'series_weekdays', 'stops',
    'time_delta_s', 'trip_id'],
  'the row''s keys, exactly: no driver id, owner, booking, role, badge, faculty or note, and the weekly rule only as series_weekdays (78)');
select is((select v -> 'driver' from r1), '{"first_name": "Karim", "last_name": "Haddad", "verified": true, "has_photo": false}'::jsonb,
  'the driver: the full name and the verified boolean only (S0-35; no id, no date of the mark)');
-- B76 (05 M23, a prospect's card is built from the search row): with ratings on, the driver also carries the
-- counts and the grouped public average.
select pg_temp.set('features.ratings', 'true');
update public.profile_private set public_rating_avg = 4.50, public_rating_count = 6 where user_id = pg_temp.uid('U-DRV');
create temp table r1x as
  select r.x -> 'driver' as d from jsonb_array_elements(pg_temp.s(pg_temp.q('CST', 1, '08:00'))) as r (x)
  where r.x ->> 'trip_id' = 'a2800000-0000-4000-8000-000000000001';
select is((select d -> 'rating' from r1x), '{"average": 4.50, "count": 6}'::jsonb,
  'ratings on: the driver''s grouped average and count');
select is((select d -> 'reliability' from r1x), '{"late_cancellations": 0, "no_shows": 0, "late_arrivals": 0}'::jsonb,
  'ratings on: the driver''s counts');
select pg_temp.set('features.ratings', 'false');
select is((select row(v ->> 'direction', v ->> 'campus_id', v ->> 'seats_left', v ->> 'home_label', v ->> 'route_version',
    v ->> 'time_delta_s')::text from r1),
  format('(to_campus,%s,3,Kaslik,1,-300)', pg_temp.cid('CST')), 'its direction, campus, seats left, label, version and -300 s');
select is((select (v ->> 'departure_at')::timestamptz = t.departure_at and (v ->> 'latest_arrival_at')::timestamptz = t.latest_arrival_at
  from r1, t1 as t), true, 'its departure and its promise');
select is((select v -> 'route_parts' from r1),
  (select jsonb_build_array(st_asencodedpolyline(t.route_line::geometry, 5)) from t1 as t),
  'with no rider''s stop, route_parts is the whole line, one encoded polyline, precision 5, as get_trip');
select is((select (v ->> 'est_detour_s')::int from r1),
  (select round(2 * st_distance(t.route_line, 'SRID=4326;POINT(35.59512 33.92353)'::geography) * 1.4 / 8.33)::int from t1 as t),
  'est_detour_s = 2 × the distance to the route × 1.4 ÷ 8.33 m/s (03 §4.4)');
select is((select (v ->> 'route_fraction')::numeric from r1),
  (select round(st_linelocatepoint(t.route_line::geometry, 'SRID=4326;POINT(35.59512 33.92353)'::geometry)::numeric, 4)
   from t1 as t), 'route_fraction is where the pin falls along the line (04 §2.2)');
select is((select (v ->> 'est_pickup_eta_at')::timestamptz from r1),
  (select t.departure_at + make_interval(secs => round(st_linelocatepoint(t.route_line::geometry,
     'SRID=4326;POINT(35.59512 33.92353)'::geometry) * t.route_duration_s)) from t1 as t),
  'to the campus, the estimated pickup is the departure plus that share of the drive');
select is((select v -> 'stops' from r1), jsonb_build_array(
    '{"seq": 0, "kind": "origin", "label": "Kaslik", "point": {"lat": 33.9817, "lng": 35.6267}}'::jsonb,
    (select jsonb_build_object('seq', 1, 'kind', 'destination', 'label', c.short_name, 'point',
       jsonb_build_object('lat', st_y(c.location::geometry), 'lng', st_x(c.location::geometry)))
     from public.campuses as c where c.code = 'CST')),
  'the two ends, exact: the driver''s start (departure_pin_before_acceptance exact, S0-100) and the campus');
select is((select position(pg_temp.uid('U-DRV')::text in v::text) = 0 and not (v::text ~ '"(owner_id|booking_id|id|badge|faculty|role|verified_at|notes)"')
  from r1), true, 'nothing in it holds the driver''s id, an owner, a booking, a badge, a faculty, a role or a note');
select is(pg_temp.ids(pg_temp.s(pg_temp.q('CST', 1, '08:00'))) @> array['a2800000-0000-4000-8000-000000000002'], false,
  'a CST search never returns T2, the CSM trip (T-CAMP-1)');

-- 4. The stops and the cut line (08 V-4, V-9, S0-95; doc item 19 (f), answered by the cut, Wed 9 Dec 2026). A
-- pickup between the two ends is an area (stop_view); the line, which after an accept runs through the rider's exact
-- pickup, is returned only outside every stop circle, as route_parts, and every number of the row (the corridor, the
-- detour, the fraction, the estimated pickup) is measured on that cut line. 23-stop-view proves the areas and modes.
-- A pickup on T1, written as the owner, and T1's line through it at version 2, as an accept's quote makes it.
-- Since B33 a pickup names its booking (trip_stops_booking_chk): U-REQ's, cancelled so that no window clashes.
with b as (
  insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
    edit_seq_seen, cancelled_at)
  select t.id, pg_temp.uid('U-REQ'), t.driver_id, 'cancelled_by_passenger', 'Fixture pickup corner', t.departure_at,
    t.window_end_at, 1, now() from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
  returning id)
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, booking_id)
select 'a2800000-0000-4000-8000-000000000001', 2, 'pickup', pg_temp.uid('U-REQ'), 'SRID=4326;POINT(35.6012 33.9540)',
  'Fixture pickup corner', b.id from b;
update public.trips as t set route_version = 2, route_line = st_makeline(array[
    st_setsrid(st_makepoint(35.6267, 33.9817), 4326), 'SRID=4326;POINT(35.6012 33.9540)'::geometry,
    c.location::geometry])::geography
from public.campuses as c where c.code = 'CST' and t.id = 'a2800000-0000-4000-8000-000000000001';
-- The row for a searcher standing on the rider's exact pickup, and the line's parts as one geography.
create function pg_temp.r4(p_mode text default 'area') returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.set('visibility.stops_before_acceptance', to_jsonb(p_mode));
  select r.x into v from jsonb_array_elements(pg_temp.s(pg_temp.q('CST', 1, '08:00', 33.9540, 35.6012))) as r (x)
  where r.x ->> 'trip_id' = 'a2800000-0000-4000-8000-000000000001';
  perform pg_temp.set('visibility.stops_before_acceptance', '"area"');
  return v;
end;
$$;
create function pg_temp.parts(p jsonb) returns geography
language sql immutable as $$
  select st_collect(st_linefromencodedpolyline(e.x, 5))::geography from jsonb_array_elements_text(p -> 'route_parts') as e (x)
$$;
-- The pickup's circle, as the area view shows it (owner read).
create temp table c4 as
  select st_setsrid(st_makepoint((a.x #>> '{centre,lng}')::float8, (a.x #>> '{centre,lat}')::float8), 4326)::geography
    as centre, (a.x ->> 'radius_m')::int as radius_m
  from jsonb_array_elements(private.stop_view('a2800000-0000-4000-8000-000000000001', 'area')) as a (x);
create temp table r4 as select pg_temp.r4() as v;
select is((select count(*)::int from c4), 1, 'the fixture: one pickup circle');
select is((select v ->> 'trip_id' from r4), 'a2800000-0000-4000-8000-000000000001',
  'T1 with an accepted rider''s pickup is in search again (the cut replaces the interim hide)');
select is((select string_agg(s.x ->> 'kind', ',' order by s.ord) from r4, jsonb_array_elements(r4.v -> 'stops')
    with ordinality as s (x, ord)), 'origin,pickup,destination', 'its stops: the start, the pickup''s area, the campus');
select cmp_ok((select jsonb_array_length(v -> 'route_parts') from r4), '>=', 1, 'route_parts holds the line outside the circle');
select cmp_ok((select st_distance(pg_temp.parts(r4.v), c4.centre) from r4, c4), '>=',
  (select c4.radius_m::float8 from c4), 'no part of the returned line comes inside the pickup''s circle');
select cmp_ok((select st_distance(pg_temp.parts(r4.v), 'SRID=4326;POINT(35.6012 33.9540)'::geography) from r4), '>',
  0::float8, 'so the line no longer reaches the rider''s exact pickup');
select is((select (v ->> 'est_detour_s')::int from r4),
  (select round(2 * st_distance(pg_temp.parts(r4.v), 'SRID=4326;POINT(35.6012 33.9540)'::geography) * 1.4 / 8.33)::int
   from r4), 'est_detour_s is measured on the cut line, not 0 as the whole line through the pickup would give');
-- route_fraction from the returned parts alone: the visible length before the pin's nearest visible point over the
-- whole visible length (round 1), so nothing hidden inside a circle enters it.
select cmp_ok((with p as (
      select o, st_linefromencodedpolyline(e, 5) as g from r4, jsonb_array_elements_text(r4.v -> 'route_parts')
        with ordinality as x (e, o)),
    k as (select o, g from p order by st_distance(g::geography, 'SRID=4326;POINT(35.6012 33.9540)'::geography), o limit 1)
  select abs((r4.v ->> 'route_fraction')::float8
    - ((select coalesce(sum(st_length(p.g::geography)), 0) from p where p.o < k.o)
      + st_linelocatepoint(k.g, 'SRID=4326;POINT(35.6012 33.9540)'::geometry) * st_length(k.g::geography))
    / (select sum(st_length(p.g::geography)) from p)) from r4, k), '<=', 0.001::float8,
  'route_fraction is the share of the visible line before the pin''s nearest visible point, from the parts alone');
select cmp_ok((select abs(extract(epoch from (r4.v ->> 'est_pickup_eta_at')::timestamptz - t.departure_at)
    - (r4.v ->> 'route_fraction')::float8 * t.route_duration_s) from r4, public.trips as t
    where t.id = 'a2800000-0000-4000-8000-000000000001'), '<=', 1::float8,
  'the estimated pickup is the departure plus that share of the drive');
select cmp_ok((select st_distance(pg_temp.parts(pg_temp.r4('exact')), c4.centre) from c4), '>=',
  (select c4.radius_m::float8 from c4), 'the line is cut the same when the stops are shown exact');
select cmp_ok((select st_distance(pg_temp.parts(pg_temp.r4('snapped')), c4.centre) from c4), '>=',
  (select c4.radius_m::float8 from c4), 'and when they are snapped');
-- Round 1: the hidden length inside a circle must not show in any number. Two lines with the same visible parts,
-- through the circle's centre, one with a 300 m spur out and back inside the circle: from a pin outside the circle,
-- the fraction and the estimated pickup are the same, and the parts run in the trip's order, start to campus.
create function pg_temp.via(p_spur boolean) returns jsonb
language plpgsql as $$
declare
  v_c geometry := (select c4.centre::geometry from c4);
  v_s geometry := st_project((select c4.centre from c4), 300, 0)::geometry;
begin
  update public.trips as t set route_line = st_makeline(case when p_spur then array[
      st_setsrid(st_makepoint(35.6267, 33.9817), 4326), v_c, v_s, v_c, c.location::geometry]
    else array[st_setsrid(st_makepoint(35.6267, 33.9817), 4326), v_c, c.location::geometry] end)::geography
  from public.campuses as c where c.code = 'CST' and t.id = 'a2800000-0000-4000-8000-000000000001';
  return (select r.x - 'est_detour_s' from jsonb_array_elements(pg_temp.s(pg_temp.q('CST', 1, '08:00'))) as r (x)
    where r.x ->> 'trip_id' = 'a2800000-0000-4000-8000-000000000001');
end;
$$;
create temp table v4 as select pg_temp.via(false) as straight, pg_temp.via(true) as spur;
select isnt((select straight from v4), null, 'the fixture: the straight line through the circle is found');
select is((select spur -> 'route_parts' from v4), (select straight -> 'route_parts' from v4),
  'the spur hides inside the circle: the same visible parts');
select is((select spur ->> 'route_fraction' from v4), (select straight ->> 'route_fraction' from v4),
  'route_fraction counts the visible length only, so the spur''s length does not show');
select is((select spur ->> 'est_pickup_eta_at' from v4), (select straight ->> 'est_pickup_eta_at' from v4),
  'nor in the estimated pickup');
select is((select st_distance(st_startpoint(st_linefromencodedpolyline(v4.straight #>> '{route_parts,0}', 5))::geography,
      'SRID=4326;POINT(35.6267 33.9817)'::geography) < 2
    and st_distance(st_endpoint(st_linefromencodedpolyline(v4.straight -> 'route_parts' ->> -1, 5))::geography, c.location) < 2
  from v4, public.campuses as c where c.code = 'CST'), true,
  'the parts run in the trip''s order: the first from the start, the last to the campus');
-- Round 1 of the lane review: the 25 m margin holds (within the buffer's polygon and the polyline's rounding), and
-- the corridor is tested on the cut line, not on the whole line alone. With a corridor narrower than the circle, a
-- pin on the hidden line at the circle's centre finds nothing, while a pin on the visible line still finds the trip.
select cmp_ok((select st_distance(pg_temp.parts(v4.straight), c4.centre) from v4, c4), '>=',
  (select c4.radius_m + 15::float8 from c4), 'the parts keep the 25 m margin outside the circle (less polygon and rounding)');
select pg_temp.via(false);
select pg_temp.set('match.corridor_radius_m', '200');
select cmp_ok((select c4.radius_m from c4), '>', 200, 'the fixture: the circle is wider than that corridor');
select is((select pg_temp.ids(pg_temp.s(pg_temp.q('CST', 1, '08:00', st_y(c4.centre::geometry), st_x(c4.centre::geometry))))
    @> array['a2800000-0000-4000-8000-000000000001'] from c4), false,
  'a pin on the hidden line, at the circle''s centre, is outside the corridor of the cut line: not found');
select is(pg_temp.ids(pg_temp.s(pg_temp.q('CST', 1, '08:00', 33.9817, 35.6267))) @> array['a2800000-0000-4000-8000-000000000001'],
  true, 'a pin on the visible line, at the start, finds it');
select pg_temp.set('match.corridor_radius_m', '3000');
-- A removed pickup leaves the route 'stale' (as private.release_booking does): the trip stays in search, and its line
-- is the straight one between the two ends, not the stored one through the removed rider's stop (88-*).
update public.trip_stops set status = 'removed' where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'pickup';
update public.trips set route_status = 'stale' where id = 'a2800000-0000-4000-8000-000000000001';
select cmp_ok((select st_distance(pg_temp.parts(r.x), c4.centre) from c4,
    jsonb_array_elements(pg_temp.s(pg_temp.q('CST', 1, '08:00'))) as r (x)
    where r.x ->> 'trip_id' = 'a2800000-0000-4000-8000-000000000001'), '>', 500::float8,
  'a trip with a removed pickup stays in search, its line nowhere near the removed stop');
update public.trips set route_status = 'ready' where id = 'a2800000-0000-4000-8000-000000000001';
update public.trips as t set route_version = 1, route_line = st_makeline(st_setsrid(st_makepoint(35.6267, 33.9817), 4326),
    c.location::geometry)::geography
from public.campuses as c where c.code = 'CST' and t.id = 'a2800000-0000-4000-8000-000000000001';
-- T1 as B30 wrote it again (the pickup and its booking deleted, as the owner; it all rolls back).
delete from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'pickup';
delete from public.bookings where trip_id = 'a2800000-0000-4000-8000-000000000001';
-- A removed end is left out (round 1): T1's campus stop marked removed, then put back.
update public.trip_stops set status = 'removed' where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'destination';
select is((select string_agg(s.x ->> 'kind', ',' order by s.ord)
  from jsonb_array_elements(pg_temp.s(pg_temp.q('CST', 1, '08:00'))) as r (x), jsonb_array_elements(r.x -> 'stops') with ordinality as s (x, ord)
  where r.x ->> 'trip_id' = 'a2800000-0000-4000-8000-000000000001'), 'origin', 'a removed stop is never returned');
delete from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'destination';
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
select t.id, 1, 'destination', null, c.location, c.short_name, t.planned_arrival_at
from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id = 'a2800000-0000-4000-8000-000000000001';

-- 5. E8 and V-5, V-6: not my own trip, not blocked either way, the driver active. Each trip is to CST on day 5,
-- leaving 07:30 with the promise 07:55, so a search by 08:00 fits.
select pg_temp.mk(51, 'U-BLK', 'CST', 'to_campus', pg_temp.at(5, '07:30'), pg_temp.at(5, '07:55'), pg_temp.l0());
select pg_temp.mk(52, 'U-SUS', 'CST', 'to_campus', pg_temp.at(5, '07:30'), pg_temp.at(5, '07:55'), pg_temp.l0());
select pg_temp.mk(53, 'U-BAN', 'CST', 'to_campus', pg_temp.at(5, '07:30'), pg_temp.at(5, '07:55'), pg_temp.l0());
select pg_temp.mk(54, 'U-NEW', 'CST', 'to_campus', pg_temp.at(5, '07:30'), pg_temp.at(5, '07:55'), pg_temp.l0());
select is(pg_temp.ids(pg_temp.s(pg_temp.q('CST', 1, '08:00'), 'U-DRV')) @> array['a2800000-0000-4000-8000-000000000001'],
  false, 'U-DRV never finds its own T1');
select is(pg_temp.ids(pg_temp.s(pg_temp.q('CST', 1, '08:00'), 'U-BLK')) @> array['a2800000-0000-4000-8000-000000000001'],
  false, 'T-BLK-01: U-BLK, whom U-DRV blocked, never finds T1 (02 §12.1)');
select is(pg_temp.has(51, pg_temp.q('CST', 5, '08:00'), 'U-DRV'), false, 'T-BLK-01: nor does U-DRV find U-BLK''s trip (the block, the other way)');
select is(pg_temp.has(51, pg_temp.q('CST', 5, '08:00')), true, 'which U-ACC finds');
select is(pg_temp.has(52, pg_temp.q('CST', 5, '08:00')), false, 'a suspended driver''s trip is not returned');
select is(pg_temp.has(53, pg_temp.q('CST', 5, '08:00')), false, 'nor a banned driver''s');
select is(pg_temp.has(54, pg_temp.q('CST', 5, '08:00')), false, 'nor that of a driver not onboarded');
update public.profile_private set suspended_until = now() - interval '1 minute' where user_id = pg_temp.uid('U-SUS');
select is(pg_temp.has(52, pg_temp.q('CST', 5, '08:00')), true, 'a suspension that has ended no longer hides the trip');
update public.profile_private set suspended_until = now() + interval '7 days' where user_id = pg_temp.uid('U-SUS');

-- 6. E1, E5, E6 and E7: requestable, a free seat, a route, the corridor (3,000 m).
select pg_temp.mk(55, 'U-PIN', 'CST', 'to_campus', pg_temp.at(5, '07:30'), pg_temp.at(5, '07:55'), pg_temp.l0(), 3::smallint);
select pg_temp.mk(56, 'U-CXL', 'CST', 'to_campus', pg_temp.at(5, '07:30'), pg_temp.at(5, '07:55'), pg_temp.l0(), 2::smallint);
select pg_temp.mk(57, 'U-PAST', 'CST', 'to_campus', pg_temp.at(5, '07:30'), pg_temp.at(5, '07:55'), null);
select pg_temp.mk(58, 'U-REQ', 'CST', 'to_campus', pg_temp.at(5, '07:30'), pg_temp.at(5, '07:55'), pg_temp.line(2999));
select pg_temp.mk(59, 'U-INV', 'CST', 'to_campus', pg_temp.at(5, '07:30'), pg_temp.at(5, '07:55'), pg_temp.line(3001));
select pg_temp.mk(60, 'U-UNR', 'CST', 'to_campus', pg_temp.at(5, '07:30'), pg_temp.at(5, '07:55'), pg_temp.l0(), 0::smallint, 'cancelled');
select pg_temp.mk(61, 'MOD', 'CST', 'to_campus', pg_temp.at(5, '07:30'), pg_temp.at(5, '07:55'), pg_temp.l0(), 0::smallint, 'completed');
select is(pg_temp.has(55, pg_temp.q('CST', 5, '08:00')), false, 'a full trip is not returned (E5)');
select is(pg_temp.has(56, pg_temp.q('CST', 5, '08:00')), true, 'a trip with one seat left is');
select is((select r.x -> 'driver' from jsonb_array_elements(pg_temp.s(pg_temp.q('CST', 5, '08:00'))) as r (x)
    where r.x ->> 'trip_id' = pg_temp.tid(56)),
  '{"first_name": "Hadi", "last_name": "Maalouf", "verified": false, "has_photo": false}'::jsonb,
  'a driver without the mark: verified false, and nothing else (round 1)');
select is(pg_temp.has(57, pg_temp.q('CST', 5, '08:00')), false, 'a trip with no route line is not (E6)');
select is((select st_distance(pg_temp.line(2999), 'SRID=4326;POINT(35.59512 33.92353)'::geography) < 3000
    and st_distance(pg_temp.line(3001), 'SRID=4326;POINT(35.59512 33.92353)'::geography) > 3000), true,
  'the two test routes pass 2,999 m and 3,001 m from the pin');
select is(pg_temp.has(58, pg_temp.q('CST', 5, '08:00')), true, 'a route 2,999 m from the pin is in the corridor (E7)');
select is(pg_temp.has(59, pg_temp.q('CST', 5, '08:00')), false, 'one 3,001 m from it is not');
select is(pg_temp.has(60, pg_temp.q('CST', 5, '08:00')), false, 'a cancelled trip is not returned (E1)');
select is(pg_temp.has(61, pg_temp.q('CST', 5, '08:00')), false, 'nor a completed one');

-- 7. E3, the time fit (±30 min, 1,800 s in and 1,801 s out): to the campus the promise against the arrive-by
-- (day 3, by 08:00), from it the departure against the leave-at (day 4, at 17:00).
select pg_temp.mk(31, 'U-PIN', 'CST', 'to_campus', pg_temp.at(3, '08:30') - interval '25 minutes', pg_temp.at(3, '08:30'), pg_temp.l0());
select pg_temp.mk(32, 'U-CXL', 'CST', 'to_campus', pg_temp.at(3, '08:30:01') - interval '25 minutes', pg_temp.at(3, '08:30:01'), pg_temp.l0());
select pg_temp.mk(33, 'U-PAST', 'CST', 'to_campus', pg_temp.at(3, '07:30') - interval '25 minutes', pg_temp.at(3, '07:30'), pg_temp.l0());
select pg_temp.mk(34, 'U-INV', 'CST', 'to_campus', pg_temp.at(3, '07:29:59') - interval '25 minutes', pg_temp.at(3, '07:29:59'), pg_temp.l0());
select pg_temp.mk(41, 'U-PIN', 'CST', 'from_campus', pg_temp.at(4, '17:30'), null, pg_temp.l0());
select pg_temp.mk(42, 'U-CXL', 'CST', 'from_campus', pg_temp.at(4, '17:30:01'), null, pg_temp.l0());
select pg_temp.mk(43, 'U-PAST', 'CST', 'from_campus', pg_temp.at(4, '16:30'), null, pg_temp.l0());
select pg_temp.mk(44, 'U-INV', 'CST', 'from_campus', pg_temp.at(4, '16:29:59'), null, pg_temp.l0());
select pg_temp.mk(35, 'U-REQ', 'CST', 'from_campus', pg_temp.at(3, '08:00'), null, pg_temp.l0());
-- Round 1: a trip to the campus leaving at the leave-at itself, so only the direction (E2) keeps it out.
select pg_temp.mk(45, 'U-REQ', 'CST', 'to_campus', pg_temp.at(4, '17:00'), pg_temp.at(4, '17:25'), pg_temp.l0());
select is(pg_temp.has(31, pg_temp.q('CST', 3, '08:00')), true, 'to the campus: a promise 1,800 s after the arrive-by fits');
select is(pg_temp.has(32, pg_temp.q('CST', 3, '08:00')), false, '1,801 s after it does not');
select is(pg_temp.has(33, pg_temp.q('CST', 3, '08:00')), true, 'a promise 1,800 s before it fits');
select is(pg_temp.has(34, pg_temp.q('CST', 3, '08:00')), false, '1,801 s before it does not');
select is(pg_temp.has(41, pg_temp.q('CST', 4, '17:00', p_direction => 'from_campus')), true,
  'from the campus: a departure 1,800 s after the leave-at fits');
select is(pg_temp.has(42, pg_temp.q('CST', 4, '17:00', p_direction => 'from_campus')), false, '1,801 s after it does not');
select is(pg_temp.has(43, pg_temp.q('CST', 4, '17:00', p_direction => 'from_campus')), true, 'a departure 1,800 s before it fits');
select is(pg_temp.has(44, pg_temp.q('CST', 4, '17:00', p_direction => 'from_campus')), false, '1,801 s before it does not');
select is((select string_agg(r.x ->> 'time_delta_s', ',' order by r.x ->> 'trip_id') from jsonb_array_elements(
    pg_temp.s(pg_temp.q('CST', 3, '08:00'))) as r (x) where r.x ->> 'trip_id' in (pg_temp.tid(31), pg_temp.tid(33))),
  '1800,-1800', 'time_delta_s is the promise minus the arrive-by, signed');
-- 04 §2.5: get_search_time_window names this same window, so the two cannot drift apart unseen.
select pg_temp.set('match.time_window_min', '45');
select is(pg_temp.has(32, pg_temp.q('CST', 3, '08:00')), true, 'at 45 minutes the promise 1,801 s after fits');
select is(pg_temp.s('select to_jsonb(public.get_search_time_window())'), '45'::jsonb,
  'and get_search_time_window answers that 45');
select is(pg_temp.has(34, pg_temp.q('CST', 3, '08:00')), true, 'as does the one 1,801 s before');
select pg_temp.set('match.time_window_min', '30');
select is(pg_temp.has(35, pg_temp.q('CST', 3, '08:00')), false,
  'a trip from the campus has no promise, so an arrive-by never fits it (E3)');
select is(pg_temp.has(45, pg_temp.q('CST', 4, '17:00', p_direction => 'from_campus')), false,
  'a trip to the campus leaving at the leave-at is never in a search from it (E2, round 1)');
select is((select row(r.x -> 'latest_arrival_at', r.x -> 'est_pickup_eta_at', r.x ->> 'direction')::text
  from jsonb_array_elements(pg_temp.s(pg_temp.q('CST', 4, '17:00', p_direction => 'from_campus'))) as r (x)
  where r.x ->> 'trip_id' = pg_temp.tid(41)), '(null,null,from_campus)',
  'from the campus: no promise and no pickup estimate, both JSON null (round 1)');

-- 8. E1, requestable: departure more than request.expiry_before_departure from now (03 DL-11). now() is the
-- transaction's, so the cut-off is set to the whole minutes until day 3 at 12:00 and the two trips leave one
-- minute after and one minute before it (the 16 and 14 minutes of 04 §2.10 at the default of 15).
create temp table cut as
  select floor(extract(epoch from pg_temp.at(3, '12:00') - now()) / 60)::int as m;
select pg_temp.set('trip.publish_min_lead', to_jsonb((select m + 1 from cut)));
select pg_temp.set('request.expiry_before_departure', to_jsonb((select m from cut)));
select pg_temp.mk(36, 'U-REQ', 'CST', 'to_campus', now() + make_interval(mins => (select m + 1 from cut)),
  now() + make_interval(mins => (select m + 26 from cut)), pg_temp.l0());
select pg_temp.mk(37, 'U-UNR', 'CST', 'to_campus', now() + make_interval(mins => (select m - 1 from cut)),
  now() + make_interval(mins => (select m + 24 from cut)), pg_temp.l0());
select is(pg_temp.has(36, pg_temp.q('CST', 3, '12:25')), true, 'a trip leaving a minute after the cut-off is returned');
select is(pg_temp.has(37, pg_temp.q('CST', 3, '12:25')), false, 'one leaving a minute before it is not');
select pg_temp.set('request.expiry_before_departure', '15');
select pg_temp.set('trip.publish_min_lead', '30');

-- 9. E2 and T-CAMP-1, RU-CAMP (02 §12.1, 04 §2.10): one campus, never a neighbour on the same street; the pin
-- (33.97, 35.60) lies within 3 km of both T1's and T2's routes.
select pg_temp.mk(71, 'U-PIN', 'CSH', 'to_campus', pg_temp.at(5, '09:30'), pg_temp.at(5, '09:55'),
  (select st_makeline(array[st_setsrid(st_makepoint(35.6267, 33.9817), 4326), m.location::geometry, h.location::geometry])::geography
   from public.campuses as m, public.campuses as h where m.code = 'CSM' and h.code = 'CSH'));
select is(pg_temp.has(71, pg_temp.q('CSM', 5, '10:00', 33.93216, 35.56935)), false,
  'a CSH trip whose route passes through CSM is never in a CSM search');
select is(pg_temp.has(71, pg_temp.q('CSH', 5, '10:00', 33.93216, 35.56935)), true, 'it is in the CSH search');
select is((select row('a2800000-0000-4000-8000-000000000001' = any (x), 'a2800000-0000-4000-8000-000000000002' = any (x))::text
  from (select pg_temp.ids(pg_temp.s(pg_temp.q('CST', 1, '08:00', 33.97, 35.60))) as x) as y), '(t,f)',
  'for CST at T1''s time: T1, never T2');
select is((select row('a2800000-0000-4000-8000-000000000001' = any (x), 'a2800000-0000-4000-8000-000000000002' = any (x))::text
  from (select pg_temp.ids(pg_temp.s(pg_temp.q('CSM', 2, '08:00', 33.97, 35.60))) as x) as y), '(f,t)',
  'for CSM at T2''s time: T2, never T1');
select is(pg_temp.ids(pg_temp.s(pg_temp.q('CSM', 1, '08:00', 33.97, 35.60))) && array['a2800000-0000-4000-8000-000000000001',
  'a2800000-0000-4000-8000-000000000002'], false, 'for CSM at T1''s time: neither');

-- 10. The campus and the pin (03 DL-18, 04 E11; the closed campus is not_found, 03 §4.4).
select is(pg_temp.try(pg_temp.q('FXTC', 1, '08:00')), 'not_found campus_id', 'a closed campus (FXTC) is not_found');
select is(pg_temp.try(pg_temp.q(null, 1, '08:00', p_campus_id => 'c3000000-0000-4000-8000-0000000000ff')),
  'not_found campus_id', 'an unknown campus is not_found');
select is(pg_temp.try(pg_temp.q(null, 1, '08:00')), 'not_found campus_id', 'a null campus is not_found');
select is(pg_temp.call('U-ACC', pg_temp.q('FXTC', 1, '08:00')) - 'state' - 'message',
  '{"detail": {"field": "campus_id"}, "hint": "errors.not_found"}'::jsonb, 'with the field and its hint only');
select is(pg_temp.try(pg_temp.q('CSM', 1, '08:00', 33.88713, 35.51200)), 'pin_out_of_area pin too_close',
  'a pin 0.5 km from CSM is too close for CSM (RU-CAMP)');
select is(pg_temp.try(pg_temp.q('CST', 1, '08:00', 33.88713, 35.51200)), 'ok', 'and valid for CST, measured from CST''s own point');
select is(pg_temp.call('U-ACC', pg_temp.q('CSM', 1, '08:00', 33.88713, 35.51200)) -> 'detail',
  '{"field": "pin", "rule": "too_close"}'::jsonb, 'the detail never holds a coordinate (03 §1.3)');
-- Review (cloud lane, Tue 8 Dec 2026): 04 §2.10's southern case, a pin in Saida is valid for CLS; it lies 1 to
-- 100 km from CLS's own point, and a pin 500 m from that point is too close.
select is((select st_distance(st_setsrid(st_makepoint(35.37500, 33.56000), 4326)::geography, c.location) between 1000 and 100000
  from public.campuses as c where c.code = 'CLS'), true, 'the Saida pin lies 1 to 100 km from CLS');
select is(pg_temp.try(pg_temp.q('CLS', 1, '08:00', 33.56000, 35.37500)), 'ok', 'a pin in Saida is valid for CLS (04 §2.10)');
select is((select pg_temp.try(pg_temp.q('CLS', 1, '08:00', round(st_y(p)::numeric, 5)::float8, round(st_x(p)::numeric, 5)::float8))
  from (select st_project(c.location, 500, 0)::geometry as p from public.campuses as c where c.code = 'CLS') as x),
  'pin_out_of_area pin too_close', 'and a pin 500 m from CLS is too close, measured from CLS''s own point');
select is(pg_temp.try(pg_temp.q('CSM', 1, '08:00', 33.00, 35.50)), 'pin_out_of_area pin outside_lebanon',
  'a pin outside Lebanon''s box');
select is(pg_temp.try(pg_temp.q('CSM', 1, '08:00', 34.69, 36.60)), 'pin_out_of_area pin too_far',
  'a pin more than 100 km from the campus');
-- Round 1, the edges: pins p_m metres north-east of CST, rounded to 5 decimals as search_trips rounds them,
-- then the four sides of Lebanon's box.
create function pg_temp.ne(p_m float8) returns geometry
language sql stable as $$
  select st_setsrid(st_makepoint(round(st_x(p)::numeric, 5)::float8, round(st_y(p)::numeric, 5)::float8), 4326)
  from (select st_project(c.location, p_m, pi() / 4)::geometry as p from public.campuses as c where c.code = 'CST') as x
$$;
create function pg_temp.at_cst(p_m float8) returns text
language sql as $$
  select pg_temp.try(pg_temp.q('CST', 1, '08:00', st_y(pg_temp.ne(p_m)), st_x(pg_temp.ne(p_m))))
$$;
select is((select array_agg(abs(st_distance(pg_temp.ne(m)::geography, c.location) - m) < 5 order by m)
  from public.campuses as c, unnest(array[990, 1010, 99900, 100100]::float8[]) as m where c.code = 'CST'),
  array[true, true, true, true], 'the four edge pins lie 990 m, 1,010 m, 99.9 km and 100.1 km from CST, within 5 m');
select is(pg_temp.at_cst(990), 'pin_out_of_area pin too_close', '990 m from the campus is too close');
select is(pg_temp.at_cst(1010), 'ok', '1,010 m is inside the area');
select is(pg_temp.at_cst(99900), 'ok', '99.9 km is inside it');
select is(pg_temp.at_cst(100100), 'pin_out_of_area pin too_far', '100.1 km is too far');
select is(array[pg_temp.try(pg_temp.q('CST', 1, '08:00', 34.69999, 35.6)), pg_temp.try(pg_temp.q('CST', 1, '08:00', 34.70001, 35.6)),
    pg_temp.try(pg_temp.q('CST', 1, '08:00', 33.87, 35.10001)), pg_temp.try(pg_temp.q('CST', 1, '08:00', 33.87, 35.09999))],
  array['ok', 'pin_out_of_area pin outside_lebanon', 'ok', 'pin_out_of_area pin outside_lebanon'],
  'the box''s north and west edges: just inside, just outside');
select is(array[pg_temp.try(pg_temp.q('CSM', 1, '08:00', 33.05001, 35.4)), pg_temp.try(pg_temp.q('CSM', 1, '08:00', 33.04999, 35.4)),
    pg_temp.try(pg_temp.q('CLN', 1, '08:00', 34.4, 36.62999)), pg_temp.try(pg_temp.q('CLN', 1, '08:00', 34.4, 36.63001))],
  array['ok', 'pin_out_of_area pin outside_lebanon', 'ok', 'pin_out_of_area pin outside_lebanon'],
  'its south and east edges: just inside, just outside');

-- 11. The other inputs (03 §4.4, DL-6).
select is(pg_temp.try(pg_temp.q('CST', 1, '08:00', p_direction => 'campus')), 'invalid_input direction one_of',
  'a direction other than to_campus or from_campus');
select is(pg_temp.try(pg_temp.q('CST', 1, '08:00', p_direction => null)), 'invalid_input direction one_of', 'a null direction');
select is(pg_temp.try(pg_temp.q('CST', 1, '08:00', 91, 35.6)), 'invalid_input pin lat_lng', 'a latitude above 90');
select is(pg_temp.try(pg_temp.q('CST', 1, '08:00', 33.9, null)), 'invalid_input pin lat_lng', 'a null longitude');
select is(pg_temp.try(pg_temp.q('CST', null, '08:00')), 'invalid_input local_date required', 'a null date');
select is(pg_temp.try(pg_temp.q('CST', 1, null)), 'invalid_input local_time required', 'a null time');
select is(pg_temp.try(pg_temp.q('CST', 1, '04:59')), 'invalid_input local_time local_time_window', 'a time before 05:00');
select is(pg_temp.try(pg_temp.q('CST', 1, '23:00')), 'invalid_input local_time local_time_window', 'a time after 22:59');
select is(row(pg_temp.try(pg_temp.q('CST', 1, '05:00')), pg_temp.try(pg_temp.q('CST', 1, '22:59')))::text, '(ok,ok)',
  '05:00 and 22:59 are inside the window');

-- 12. E4, the horizon: the needed time in [now, now + 7 × 24 h] (04 §2.2), Beirut time (03 §1.5).
select is(pg_temp.try(pg_temp.q('CST', -1, '08:00')), 'horizon_exceeded local_date past', 'yesterday is in the past');
select is(pg_temp.try(pg_temp.q('CST', 8, '08:00')), 'horizon_exceeded local_date horizon', 'eight days ahead is past the horizon');
select is(pg_temp.try(pg_temp.q('CST', 6, '08:00')), 'ok', 'six days ahead is inside it');
select is((select (r -> 'detail') - 'latest'::text from pg_temp.call('U-ACC', pg_temp.q('CST', 8, '08:00')) as r),
  '{"field": "local_date", "rule": "horizon", "days": 7}'::jsonb, 'with the horizon''s days');
-- Round 2: a date past the timestamp range is refused as past the horizon, never a raw 22008; a date far back as past.
select is(pg_temp.try(format('select public.search_trips(''to_campus'', %L::uuid, 33.92353, 35.59512, date ''300000-01-01'', time ''08:00'')',
  pg_temp.cid('CST'))), 'horizon_exceeded local_date horizon', 'the year 300000 is past the horizon');
select is(pg_temp.try(format('select public.search_trips(''to_campus'', %L::uuid, 33.92353, 35.59512, date ''4713-01-01 BC'', time ''08:00'')',
  pg_temp.cid('CST'))), 'horizon_exceeded local_date past', 'a date thousands of years back is refused as past on the day (a defensive case: the old code refused it too)');

-- 13. The V-1 cap (04 §2.2, 08 V-1): 1 to 20 rows, 20 by default, never more.
select is(pg_temp.try(pg_temp.q('CST', 1, '08:00', p_limit => 0)), 'invalid_input limit 1_to_20', 'a limit of 0');
select is(pg_temp.try(pg_temp.q('CST', 1, '08:00', p_limit => 21)), 'invalid_input limit 1_to_20', 'a limit of 21');
select is(pg_temp.try(pg_temp.q('CST', 1, '08:00', p_limit => 20)), 'ok', 'a limit of 20');
select is(pg_temp.s(pg_temp.q('CST', 1, '08:00', p_limit => 1)) -> 0 ->> 'trip_id', 'a2800000-0000-4000-8000-000000000001',
  'a limit of 1 is accepted and gives T1 (round 1)');

-- 14. The order of the checks (the plan's order, 03 §4.4): the first failure wins.
select is(pg_temp.try(pg_temp.q('FXTC', 1, '08:00', p_direction => 'campus')), 'not_found campus_id',
  'the campus before the direction');
select is(pg_temp.try(pg_temp.q('CST', 1, '08:00', 91, 35.6, 'campus')), 'invalid_input direction one_of',
  'the direction before the pin');
select is(pg_temp.try(pg_temp.q('FXTC', 1, '08:00'), 'U-SUS'), 'account_inactive', 'the caller before the campus');
select is(pg_temp.try(pg_temp.q('CSM', null, '08:00', 33.00, 35.50)), 'pin_out_of_area pin outside_lebanon',
  'the pin''s area before the date');
select is(pg_temp.try(pg_temp.q('CST', -1, '08:00', p_limit => 0)), 'horizon_exceeded local_date past',
  'the horizon before the limit');

-- 15. The cap and RU-MATCH (04 §2.4, 03 §4.4): 25 matches give 20 rows, ordered by est_detour_s, |Δt|,
-- departure, id. Day 6: U-INV's 25 trips to CST by 08:00, two minutes apart; the 20 that leave last are on T1's
-- line and the 5 that leave first 1,000 m off it (round 1), so the cap must keep the best 20, not the earliest.
select pg_temp.mk(k, 'U-INV', 'CST', 'to_campus', pg_temp.at(6, '07:00') - make_interval(mins => 2 * (k - 101)),
  pg_temp.at(6, '08:00'), case when k <= 120 then pg_temp.l0() else pg_temp.line(1000) end)
from generate_series(101, 125) as k;
select is(cardinality(pg_temp.ids(pg_temp.s(pg_temp.q('CST', 6, '08:00')))), 20, '25 matches give 20 rows');
select is(pg_temp.ids(pg_temp.s(pg_temp.q('CST', 6, '08:00'))),
  (select array_agg(pg_temp.tid(k) order by k desc) from generate_series(101, 120) as k),
  'the 20 best, the five larger detours cut; among equals the earliest departure first');
select is(cardinality(pg_temp.ids(pg_temp.s(pg_temp.q('CST', 6, '08:00', p_limit => 5)))), 5, 'a limit of 5 gives 5 rows');
select pg_temp.set('match.max_results', '3');
select is(cardinality(pg_temp.ids(pg_temp.s(pg_temp.q('CST', 6, '08:00')))), 3, 'match.max_results lowers the cap');
select pg_temp.set('match.max_results', '20');

-- Day 6, by 14:00: 201 is 1,000 m off the pin and on time; the others 200 m off: 204 and 205 300 s late leaving
-- together (the id decides), 203 600 s early leaving first and 202 600 s late leaving last (round 1: a signed
-- Δt would put 203 first).
select pg_temp.mk(201, 'U-PIN', 'CST', 'to_campus', pg_temp.at(6, '13:30'), pg_temp.at(6, '14:00'), pg_temp.line(1000));
select pg_temp.mk(202, 'U-CXL', 'CST', 'to_campus', pg_temp.at(6, '13:40'), pg_temp.at(6, '14:10'), pg_temp.line(200));
select pg_temp.mk(203, 'U-UNR', 'CST', 'to_campus', pg_temp.at(6, '13:20'), pg_temp.at(6, '13:50'), pg_temp.line(200));
select pg_temp.mk(204, 'U-REQ', 'CST', 'to_campus', pg_temp.at(6, '13:25'), pg_temp.at(6, '14:05'), pg_temp.line(200));
select pg_temp.mk(205, 'U-PAST', 'CST', 'to_campus', pg_temp.at(6, '13:25'), pg_temp.at(6, '14:05'), pg_temp.line(200));
select is(pg_temp.ids(pg_temp.s(pg_temp.q('CST', 6, '14:00'))),
  array[pg_temp.tid(204), pg_temp.tid(205), pg_temp.tid(203), pg_temp.tid(202), pg_temp.tid(201)],
  'RU-MATCH: the detour estimate, then |Δt|, then the departure, then the id');
select is(pg_temp.ids(pg_temp.s(pg_temp.q('CST', 6, '14:00', p_limit => 3))),
  array[pg_temp.tid(204), pg_temp.tid(205), pg_temp.tid(203)], 'a limit of 3 keeps the three best (round 1)');
select is(pg_temp.ids(pg_temp.s(pg_temp.q('CST', 6, '14:00', p_limit => 2))),
  array[pg_temp.tid(204), pg_temp.tid(205)], 'a limit of 2: |Δt| decides, not the signed Δt or the departure (round 2)');
select is(pg_temp.s(pg_temp.q('CST', 6, '14:00')), pg_temp.s(pg_temp.q('CST', 6, '14:00')), 'the same search twice gives the same rows');
select is((select count(distinct r.x -> 'est_detour_s')::int from jsonb_array_elements(pg_temp.s(pg_temp.q('CST', 6, '14:00'))) as r (x)
  where r.x ->> 'trip_id' <> pg_temp.tid(201)), 1, 'the four routes 200 m off share one estimate');

-- 16. No session dependence (03 §1.5): the same search under another session zone.
create temp table tz_base as select pg_temp.s(pg_temp.q('CST', 1, '08:00')) as v;
set local timezone = 'America/New_York';
create temp table tz_ny as select pg_temp.s(pg_temp.q('CST', 1, '08:00')) as v;
reset timezone;
create function pg_temp.norm(p jsonb) returns jsonb
language sql stable as $$
  select jsonb_agg(jsonb_build_object('id', r.x -> 'trip_id', 'dt', r.x -> 'time_delta_s',
    'dep', (r.x ->> 'departure_at')::timestamptz, 'by', (r.x ->> 'latest_arrival_at')::timestamptz,
    'eta', (r.x ->> 'est_pickup_eta_at')::timestamptz) order by r.ord)
  from jsonb_array_elements(p) with ordinality as r (x, ord)
$$;
select is((select pg_temp.ids(v) @> array['a2800000-0000-4000-8000-000000000001'] from tz_ny), true,
  'under America/New_York the Beirut 08:00 still finds T1');
select is((select pg_temp.norm(v) from tz_ny), (select pg_temp.norm(v) from tz_base),
  'with the same rows, deltas and instants');

-- 17. The two rate limits (08 §14.2): limits.search_per_10min and limits.search_per_day, U-UNR's calls kept.
-- A refused call rolls its hits back.
create function pg_temp.hits() returns text
language sql stable as $$
  select coalesce(string_agg(c.action || '=' || c.hits, ' ' order by c.action), 'none')
  from private.rate_limit_counters as c where c.subject = pg_temp.uid('U-UNR')::text and c.action like 'search_trips@%'
$$;
delete from private.rate_limit_counters where subject = pg_temp.uid('U-UNR')::text;
select pg_temp.set('limits.search_per_10min', '2');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.q('CST', 1, '08:00'), true)), 'ok', 'the first search');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.q('CST', 1, '08:00'), true)), 'ok', 'the second search');
select is(pg_temp.hits(), 'search_trips@600=2 search_trips@86400=2', 'two hits on each counter');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.q('CST', 1, '08:00'), true)), 'rate_limited',
  'the third in 10 minutes is rate_limited');
select is((select row(r #>> '{detail,limit}', (r #>> '{detail,retry_after_s}')::int between 1 and 600, r ->> 'hint')::text
  from pg_temp.call('U-UNR', pg_temp.q('CST', 1, '08:00'), true) as r), '(2,t,errors.rate_limited)',
  'with the limit and the seconds to wait');
select is(pg_temp.hits(), 'search_trips@600=2 search_trips@86400=2', 'a refused call leaves both counters as they were');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.q('CST', 1, '08:00', p_direction => 'campus'), true)),
  'invalid_input direction one_of', 'an invalid search');
select is(pg_temp.hits(), 'search_trips@600=2 search_trips@86400=2', 'is not counted');
select pg_temp.set('limits.search_per_10min', '60');
select pg_temp.set('limits.search_per_day', '2');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.q('CST', 1, '08:00'), true)), 'rate_limited',
  'the third in the Beirut day is rate_limited by the daily limit');

-- Lane round 2 (doc item 19 (f)): a trip home is cut the same around a rider's drop-off, and every rider stop
-- with no point (no circle can be cut) keeps its trip out (fail closed); a removed drop-off leaves the route stale. Trip 46, from CST on
-- day 6 at 17:00, its line through U-REQ's drop-off at version 2 (the booking cancelled so no window clashes).
select pg_temp.mk(46, 'U-UNR', 'CST', 'from_campus', pg_temp.at(6, '17:00'), null, (select st_makeline(array[
    c.location::geometry, 'SRID=4326;POINT(35.6012 33.9540)'::geometry, st_setsrid(st_makepoint(35.6267, 33.9817), 4326)])::geography
  from public.campuses as c where c.code = 'CST'));
update public.trips set route_version = 2 where id = pg_temp.tid(46)::uuid;
with b as (
  insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
    edit_seq_seen, cancelled_at)
  select t.id, pg_temp.uid('U-REQ'), t.driver_id, 'cancelled_by_passenger', 'Fixture drop-off corner', t.departure_at,
    t.window_end_at + interval '1 hour', 1, now() from public.trips as t where t.id = pg_temp.tid(46)::uuid
  returning id)
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, booking_id)
select pg_temp.tid(46)::uuid, 2, 'dropoff', pg_temp.uid('U-REQ'), 'SRID=4326;POINT(35.6012 33.9540)',
  'Fixture drop-off corner', b.id from b;
create temp table c46 as
  select st_setsrid(st_makepoint((a.x #>> '{centre,lng}')::float8, (a.x #>> '{centre,lat}')::float8), 4326)::geography
    as centre, (a.x ->> 'radius_m')::int as radius_m
  from jsonb_array_elements(private.stop_view(pg_temp.tid(46)::uuid, 'area')) as a (x);
create function pg_temp.r46() returns jsonb
language sql as $$
  select r.x from jsonb_array_elements(pg_temp.s(pg_temp.q('CST', 6, '17:00', p_direction => 'from_campus'))) as r (x)
  where r.x ->> 'trip_id' = pg_temp.tid(46)
$$;
create temp table r46 as select pg_temp.r46() as v;
select is((select count(*)::int from c46), 1, 'the fixture: one drop-off circle on the trip home');
select isnt((select v from r46), null, 'a trip home with a rider''s drop-off is in search');
select cmp_ok((select st_distance(pg_temp.parts(r46.v), c46.centre) from r46, c46), '>=',
  (select c46.radius_m + 15::float8 from c46), 'its returned line stays outside the drop-off''s circle, with the margin');
update public.trip_stops set point = null where trip_id = pg_temp.tid(46)::uuid and kind = 'dropoff';
select is(pg_temp.r46(), null, 'a drop-off with no point has no circle: its trip stays out of search');
update public.trip_stops set point = 'SRID=4326;POINT(35.6012 33.9540)', status = 'removed'
where trip_id = pg_temp.tid(46)::uuid and kind = 'dropoff';
update public.trips set route_status = 'stale' where id = pg_temp.tid(46)::uuid;
select cmp_ok((select st_distance(pg_temp.parts(pg_temp.r46()), c46.centre) from c46), '>',
  (select c46.radius_m + 15::float8 from c46),
  'a removed drop-off: its trip is in search, its line away from the removed stop');
select cmp_ok((select st_distance(st_startpoint(st_linefromencodedpolyline(pg_temp.r46() #>> '{route_parts,0}', 5))::geography,
    c.location) from public.campuses as c where c.code = 'CST'), '<', 50::float8,
  'a stale trip home: its straight line starts at the campus');

-- B58, review-log X1-9: the row says whether the driver has a photo, only while features.photos is on.
update public.profiles set avatar_path = id::text || '/0a000000-0000-4000-8000-000000000001.jpg'
where id = pg_temp.uid('U-DRV');
select ok(not exists (select 1 from jsonb_array_elements(pg_temp.s(pg_temp.q('CST', 1, '08:00'))) as r (x)
  where (r.x #>> '{driver,has_photo}')::boolean is distinct from false), 'photos off: no driver has one');
update public.app_settings set value = 'true' where key = 'features.photos';
select ok(exists (select 1 from jsonb_array_elements(pg_temp.s(pg_temp.q('CST', 1, '08:00'))) as r (x)
  where r.x #>> '{driver,first_name}' = 'Karim' and (r.x #>> '{driver,has_photo}')::boolean),
  'photos on: the driver''s row says so');

select * from finish();
rollback;
