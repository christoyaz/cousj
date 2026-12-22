-- C07 part 2 (design 06 §9.7, §10, §5.6; 02 §6.2.1; 08 §13): public.admin_upsert_campus(p_campus, p_expected_updated_at,
-- p_reason), the one write to the campuses table, and campuses.updated_at that its stale-save check reads. Who may
-- execute it is the generated matrix (supabase/tests/rpc/admin_upsert_campus); this file proves what it does.
-- Fictitious personas; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(48);
set local search_path = "$user", public, extensions;
-- The fixtures below are written by hand as the owner, past the triggers; the calls run with them on again.
set local session_replication_role = replica;

create function pg_temp.campus(p_code text) returns uuid
language sql stable as $$
  select c.id from public.campuses as c where c.code = p_code
$$;
-- One call as a persona (aal2 for ADM): its result as jsonb, or {state, message, detail} when it raises.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code, false, false);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
    v := jsonb_build_object('state', v_state, 'message', v_message, 'detail', v_detail);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
-- A save as the admin: the campus object, the stored updated_at to expect (null on create), a reason.
create function pg_temp.save(p_campus jsonb, p_expected timestamptz default null, p_reason text default 'A reason of ten characters')
returns jsonb
language sql as $$
  select pg_temp.run_as('ADM', format('select public.admin_upsert_campus(%L::jsonb, %L::timestamptz, %L)',
    p_campus, p_expected, p_reason))
$$;
create function pg_temp.stamp(p_code text) returns timestamptz
language sql stable as $$
  select c.updated_at from public.campuses as c where c.code = p_code
$$;
create function pg_temp.pt(p_lng numeric, p_lat numeric) returns jsonb
language sql immutable as $$
  select jsonb_build_object('type', 'Point', 'coordinates', jsonb_build_array(p_lng, p_lat))
$$;
-- A square outline of half a side p_d degrees around a point.
create function pg_temp.square(p_lng numeric, p_lat numeric, p_d numeric) returns jsonb
language sql immutable as $$
  select jsonb_build_object('type', 'Polygon', 'coordinates', jsonb_build_array(jsonb_build_array(
    jsonb_build_array(p_lng - p_d, p_lat - p_d), jsonb_build_array(p_lng + p_d, p_lat - p_d),
    jsonb_build_array(p_lng + p_d, p_lat + p_d), jsonb_build_array(p_lng - p_d, p_lat + p_d),
    jsonb_build_array(p_lng - p_d, p_lat - p_d))))
$$;
create function pg_temp.new_campus(p_over jsonb default '{}') returns jsonb
language sql immutable as $$
  select jsonb_build_object('code', 'MXC', 'name', 'Matrix test campus', 'short_name', 'MXC test',
    'address', 'A fictitious street', 'location', pg_temp.pt(35.6, 33.9)) || p_over
$$;

-- Fixtures at CLS (no fixture touches it), copies of the fixture trip T2, series S1 and a CST pin, as in 77.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, seats_booked, status, cancelled_at, route_line,
  route_distance_m, route_duration_s, route_version)
select 'b7800000-0000-4000-8000-000000000001', (pg_catalog.date_trunc('hour', now()) + interval '3 days')::date,
  t.driver_id, pg_temp.campus('CLS'), t.direction, t.home_pin, t.home_label,
  pg_catalog.date_trunc('hour', now()) + interval '3 days',
  pg_catalog.date_trunc('hour', now()) + interval '3 days' + (t.latest_arrival_at - t.departure_at),
  pg_catalog.date_trunc('hour', now()) + interval '3 days' + (t.planned_arrival_at - t.departure_at),
  pg_catalog.date_trunc('hour', now()) + interval '3 days' + (t.window_end_at - t.departure_at), t.seats_total, 0,
  'scheduled', null, t.route_line, t.route_distance_m, t.route_duration_s, t.route_version
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays, local_departure_time,
  local_latest_arrival_time, seats_total, starts_on, route_line, route_distance_m, route_duration_s)
select 'b7800000-0000-4000-8000-0000000000a1', s.driver_id, pg_temp.campus('CIS'), s.direction, s.home_pin, s.home_label,
  s.weekdays, s.local_departure_time, s.local_latest_arrival_time, s.seats_total, s.starts_on, s.route_line,
  s.route_distance_m, s.route_duration_s
from public.trip_series as s where s.id = 'a2900000-0000-4000-8000-000000000001';
insert into public.passenger_requests (passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, status, expires_at)
select p.passenger_id, pg_temp.campus('CSH'), p.direction, p.pin, p.pin_label, p.time_kind, p.local_date, p.local_time,
  p.needed_at, 'open', now() + interval '1 day'
from (select * from public.passenger_requests as q where q.campus_id = pg_temp.campus('CST') limit 1) as p;
set local session_replication_role = origin; -- the triggers (the audit chain, the touch) run again
select coalesce(max(id), 0) as audit_before from private.audit_log \gset

-- 1. Create: a new campus starts closed, and the answer is the list's row
create temp table created as select pg_temp.save(pg_temp.new_campus()) as dto;
select is((select dto ->> 'code' from created) || ':' || (select dto ->> 'active' from created), 'MXC:false',
  'a new campus is created closed');
select ok((select dto ? 'updated_at' and dto ? 'id' and dto -> 'geofence' = 'null'::jsonb from created),
  'the answer carries the id, the updated_at to expect next and no outline');
select is((select a.action || ':' || a.entity || ':' || coalesce(a.reason, '') from private.audit_log as a
           where a.id > :audit_before order by a.id limit 1), 'campus.create:campus:A reason of ten characters',
  'one campus.create audit row with the reason');
select ok((select not (a.diff::text ~ '3[0-9]\.[0-9]|35\.6') from private.audit_log as a where a.id > :audit_before order by a.id limit 1),
  'the audit diff holds no coordinate');
select is((select pg_temp.stamp('MXC') = (select (dto ->> 'updated_at')::timestamptz from created)), true,
  'updated_at is the stored one');

-- 2. Create refusals: each is invalid_input with its field and rule (a fresh code each, so the duplicate-code check cannot
-- answer for the rule under test)
create function pg_temp.why(p_answer jsonb) returns text
language sql immutable as $$
  select coalesce((p_answer ->> 'message'), '?') || ':' || coalesce(nullif(p_answer ->> 'detail', '')::jsonb ->> 'field', '') || ':'
    || coalesce(nullif(p_answer ->> 'detail', '')::jsonb ->> 'rule', '')
$$;
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus('{"code": "C1"}'))), 'invalid_input:code:format', 'a code the CHECK refuses (C1)');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus('{"code": "ABCDEFG-H"}'))), 'invalid_input:code:format', 'a code the CHECK refuses (ABCDEFG-H)');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus('{"code": "CST"}'))), 'invalid_input:code:duplicate', 'a code already used');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus('{"code": "MXG", "name": "ab"}'))), 'invalid_input:name:text_3_to_120', 'a name under 3 characters');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus('{"code": "MXP", "name": "  padded name"}'))), 'invalid_input:name:text_3_to_120', 'a name that starts with a space');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus('{"code": "MXQ", "address": " "}'))), 'invalid_input:address:text_1_to_200', 'a blank address');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus('{"code": "MXH", "short_name": "x"}'))), 'invalid_input:short_name:text_2_to_40', 'a short name under 2 characters');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus('{"code": "MXI", "aliases": ["AA","BB","CC","DD","EE","FF"]}'))), 'invalid_input:aliases:at_most_5', 'a sixth alias');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus(jsonb_build_object('code', 'MXJ', 'aliases', jsonb_build_array(repeat('a', 41)))))), 'invalid_input:aliases:text_2_to_40', 'an alias over 40 characters');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus(jsonb_build_object('code', 'MXK', 'location', pg_temp.pt(37, 33.9))))), 'invalid_input:location:lebanon_box', 'a point outside the Lebanon box');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus('{"code": "MXE", "active": true}'))), 'invalid_input:active:closed_on_create', 'a new campus cannot be created open');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus('{"code": "MXF", "colour": "red"}'))), 'invalid_input:campus:unknown_key', 'an unknown key');
select is(pg_temp.why(pg_temp.save((pg_temp.new_campus('{"code": "MXL"}') - 'address'))), 'invalid_input:campus:required_fields', 'a missing required field');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus('{"code": "MXM"}'), null, 'short')), 'reason_required::', 'a reason under 10 characters');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus(jsonb_build_object('code', 'MXD', 'geofence', pg_temp.square(35.7, 33.9, 0.001))))),
  'invalid_input:geofence:covers_reference_point', 'an outline that does not contain the reference point');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus(jsonb_build_object('code', 'MXD', 'geofence',
    (select extensions.st_asgeojson(extensions.st_buffer(extensions.st_makepoint(35.6, 33.9)::extensions.geography, 100, 60)::extensions.geometry)::jsonb))))),
  'invalid_input:geofence:at_most_200_vertices', 'an outline of more than 200 vertices');
select is(pg_temp.why(pg_temp.save(pg_temp.new_campus(jsonb_build_object('code', 'MXN', 'geofence', jsonb_build_object('type', 'Polygon',
    'coordinates', jsonb_build_array(jsonb_build_array(jsonb_build_array(35.699, 33.899, 5), jsonb_build_array(35.701, 33.899, 5),
      jsonb_build_array(35.701, 33.901, 5), jsonb_build_array(35.699, 33.901, 5), jsonb_build_array(35.699, 33.899, 5)))))))), 'invalid_input:geofence:covers_reference_point',
  'a 3D outline is read as 2D (here it does not cover the point), not a raw database error');
select is((pg_temp.save(pg_temp.new_campus(jsonb_build_object('code', 'MXO', 'geofence', jsonb_build_object('type', 'Polygon',
    'coordinates', jsonb_build_array(jsonb_build_array(jsonb_build_array(35.599, 33.899, 5), jsonb_build_array(35.601, 33.899, 5),
      jsonb_build_array(35.601, 33.901, 5), jsonb_build_array(35.599, 33.901, 5), jsonb_build_array(35.599, 33.899, 5)))))))
    ->> 'geofence_kind'), 'outline', 'a 3D outline that covers the point is saved as 2D');
-- 08 §13.4: a value the audit diff refuses (an eight-digit postcode, like the seeded addresses) is logged as "withheld"
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('CST'), 'address', 'Mar Roukos, Beyrouth 1107 2050'), pg_temp.stamp('CST')) ->> 'address'),
  'Mar Roukos, Beyrouth 1107 2050', 'an address with an eight-digit postcode saves');
select is((select a.diff from private.audit_log as a where a.action = 'campus.update' and a.entity_id = pg_temp.campus('CST')::text order by a.id desc limit 1),
  '{"address": ["withheld", "withheld"]}'::jsonb, 'the audit diff withholds a value it refuses, and the save still succeeds');
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('CST'), 'address', 'Mar Roukos, Beyrouth'), pg_temp.stamp('CST')) ->> 'address'),
  'Mar Roukos, Beyrouth', 'an address can be saved over the withheld one');

-- 3. Update: the changed fields only, a stale save, no change
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('MXC'), 'name', 'Renamed matrix campus'), pg_temp.stamp('MXC')) ->> 'name'),
  'Renamed matrix campus', 'an update with the stored updated_at saves');
select is((select a.diff from private.audit_log as a where a.action = 'campus.update' order by a.id desc limit 1),
  '{"name": ["Matrix test campus", "Renamed matrix campus"]}'::jsonb, 'the audit diff holds the changed field only, before and after');
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('MXC'), 'name', 'Other name'), pg_temp.stamp('MXC') - interval '1 second') -> 'message'),
  '"version_conflict"'::jsonb, 'a stale updated_at is a version_conflict');
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('MXC'), 'name', 'Other name'), null) -> 'message'),
  '"invalid_input"'::jsonb, 'an update without the updated_at to expect');
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('MXC'), 'name', 'Renamed matrix campus'), pg_temp.stamp('MXC')) -> 'message'),
  '"invalid_input"'::jsonb, 'a save that changes nothing');
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('MXC'), 'code', 'MXZ', 'name', 'Another name'), pg_temp.stamp('MXC')) -> 'message'),
  '"invalid_input"'::jsonb, 'the code cannot change after creation');
select is((pg_temp.save(jsonb_build_object('id', gen_random_uuid(), 'name', 'Nobody'), now()) -> 'message'), '"not_found"'::jsonb,
  'an unknown campus is not_found');

-- 4. The point and the outline: a move is logged in metres, never as a coordinate
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('MXC'), 'location', pg_temp.pt(35.601, 33.9)), pg_temp.stamp('MXC')) ->> 'name'),
  'Renamed matrix campus', 'a move of the reference point saves');
select ok((select (a.diff -> 'reference_point_moved_m' ->> 1)::int between 80 and 120 and not (a.diff::text ~ '35\.60')
           from private.audit_log as a where a.action = 'campus.update' order by a.id desc limit 1),
  'the audit row says how far (about 93 m) and holds no coordinate');
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('MXC'), 'geofence', pg_temp.square(35.601, 33.9, 0.001)), pg_temp.stamp('MXC'))
           #>> '{geofence_kind}'), 'outline', 'an outline that contains the point saves');
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('MXC'), 'location', pg_temp.pt(35.7, 33.9)), pg_temp.stamp('MXC')) -> 'message'),
  '"invalid_input"'::jsonb, 'a point that leaves the stored outline is refused');
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('MXC'), 'geofence', null), pg_temp.stamp('MXC')) ->> 'geofence_kind'),
  'fallback', 'a null outline clears it: the fallback circle applies');

-- 5. Open and close: free, in use (a trip at CLS, an active series at CIS, an open pin at CSH), last active campus
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('MXC'), 'active', true), pg_temp.stamp('MXC')) ->> 'active'), 'true', 'a closed campus opens');
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('CZB'), 'active', false), pg_temp.stamp('CZB')) ->> 'active'), 'false',
  'a campus with nothing scheduled closes, and its row stays');
create temp table in_use as
  select 'trip' as kind, pg_temp.save(jsonb_build_object('id', pg_temp.campus('CLS'), 'active', false), pg_temp.stamp('CLS')) as r
  union all select 'series', pg_temp.save(jsonb_build_object('id', pg_temp.campus('CIS'), 'active', false), pg_temp.stamp('CIS'))
  union all select 'pin', pg_temp.save(jsonb_build_object('id', pg_temp.campus('CSH'), 'active', false), pg_temp.stamp('CSH'));
select is((select r ->> 'message' || ':' || (r ->> 'state') from in_use where kind = 'trip'), 'campus_in_use:PT409', 'a campus with a future trip is campus_in_use (409)');
select is((select r ->> 'message' from in_use where kind = 'series'), 'campus_in_use', 'a campus with an active series is campus_in_use');
select is((select r ->> 'message' from in_use where kind = 'pin'), 'campus_in_use', 'a campus with an open pin is campus_in_use');
select ok((select (r ->> 'detail')::jsonb @> '{"count": 1, "trips": 1}'::jsonb from in_use where kind = 'trip'), 'the detail counts what is in use');
-- Only what has ended does not block: a cancelled, a lapsed and a completed trip, a paused series and an expired pin at CLN
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, seats_booked, status, cancelled_at, route_line,
  route_distance_m, route_duration_s, route_version)
select ('b7800000-0000-4000-8000-00000000001' || n)::uuid, (pg_catalog.date_trunc('hour', now()) + n * interval '1 day' + interval '9 days')::date,
  t.driver_id, pg_temp.campus('CLN'), t.direction, t.home_pin, t.home_label,
  pg_catalog.date_trunc('hour', now()) + n * interval '1 day' + interval '9 days',
  pg_catalog.date_trunc('hour', now()) + n * interval '1 day' + interval '9 days' + (t.latest_arrival_at - t.departure_at),
  pg_catalog.date_trunc('hour', now()) + n * interval '1 day' + interval '9 days' + (t.planned_arrival_at - t.departure_at),
  pg_catalog.date_trunc('hour', now()) + n * interval '1 day' + interval '9 days' + (t.window_end_at - t.departure_at), t.seats_total, 0,
  'scheduled', null, t.route_line, t.route_distance_m, t.route_duration_s, t.route_version
from public.trips as t, generate_series(1, 3) as n where t.id = 'a2800000-0000-4000-8000-000000000002';
set local session_replication_role = replica; -- the status walk is not under test here
update public.trips set status = 'cancelled', cancelled_at = now() where id = 'b7800000-0000-4000-8000-000000000011';
update public.trips set status = 'lapsed' where id = 'b7800000-0000-4000-8000-000000000012';
update public.trips set status = 'completed' where id = 'b7800000-0000-4000-8000-000000000013';
set local session_replication_role = origin;
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays, local_departure_time,
  local_latest_arrival_time, seats_total, starts_on, route_line, route_distance_m, route_duration_s)
select 'b7800000-0000-4000-8000-0000000000a2', s.driver_id, pg_temp.campus('CLN'), s.direction, s.home_pin, s.home_label,
  s.weekdays, s.local_departure_time, s.local_latest_arrival_time, s.seats_total, s.starts_on, s.route_line,
  s.route_distance_m, s.route_duration_s
from public.trip_series as s where s.id = 'a2900000-0000-4000-8000-000000000001';
update public.trip_series set status = 'paused' where id = 'b7800000-0000-4000-8000-0000000000a2';
insert into public.passenger_requests (id, passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, status, expires_at)
select 'b7800000-0000-4000-8000-0000000000b1', p.passenger_id, pg_temp.campus('CLN'), p.direction, p.pin, p.pin_label, p.time_kind, p.local_date, p.local_time,
  p.needed_at, 'open', now() + interval '1 day'
from (select * from public.passenger_requests as q where q.campus_id = pg_temp.campus('CST') limit 1) as p;
update public.passenger_requests set expires_at = now() - interval '1 minute' where id = 'b7800000-0000-4000-8000-0000000000b1';
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('CLN'), 'active', false), pg_temp.stamp('CLN')) ->> 'active'), 'false',
  'a cancelled, a lapsed and a completed trip, a paused series and an expired pin do not block a close');
select has_trigger('public', 'campuses', 'campuses_touch', 'the touch trigger keeps campuses.updated_at');
set local session_replication_role = replica;
update public.trips set status = 'in_progress', departure_at = departure_at - interval '4 days',
  latest_arrival_at = latest_arrival_at - interval '4 days', planned_arrival_at = planned_arrival_at - interval '4 days',
  window_end_at = window_end_at - interval '4 days', occurrence_date = occurrence_date - 4 where id = 'b7800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select is((select r ->> 'detail' from (select pg_temp.save(jsonb_build_object('id', pg_temp.campus('CLS'), 'active', false), pg_temp.stamp('CLS')) as r) as x)::jsonb ->> 'trips', '1',
  'a trip under way counts as in use');
update public.campuses set active = false where code <> 'CSM';
select is((pg_temp.save(jsonb_build_object('id', pg_temp.campus('CSM'), 'active', false), pg_temp.stamp('CSM')) ->> 'message') || ':' ||
  (pg_temp.save(jsonb_build_object('id', pg_temp.campus('CSM'), 'active', false), pg_temp.stamp('CSM')) ->> 'state'),
  'last_active_campus:PT409', 'the last active campus cannot close (409)');

select * from finish();
rollback;
