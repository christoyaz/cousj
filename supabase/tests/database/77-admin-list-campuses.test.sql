-- C07 (design 06 §9.7, §10; 02 §6.2.1; 08 §13): public.admin_list_campuses(), the campuses list with its counts and the
-- fields the edit form needs. A moderator and an admin read it; counts only, no member, no pin, no id of a person.
-- Who may execute it is the generated matrix (supabase/tests/rpc/admin_list_campuses); this file proves what it returns.
-- Fictitious personas; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(17);
set local search_path = "$user", public, extensions;
-- The fixtures below are written by hand as the owner, past the triggers; the read runs with them on again.
set local session_replication_role = replica;

create function pg_temp.campus(p_code text) returns uuid
language sql stable as $$
  select c.id from public.campuses as c where c.code = p_code
$$;
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code, false, false);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.list(p_code text default 'MOD') returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, 'select public.admin_list_campuses()')
$$;
create function pg_temp.row(p_dto jsonb, p_code text) returns jsonb
language sql immutable as $$
  select e from jsonb_array_elements(p_dto) as t (e) where e ->> 'code' = p_code
$$;

-- At CLS (no fixture touches it): trips in the next 7 days (3 and 6 days from now, and a boarding one at 5 days: counted),
-- one cancelled (4 days), one lapsed
-- (5 days), one in 10 days and one a day in the past (none counted), copies of the fixture trip T2.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, seats_booked, status, cancelled_at, route_line,
  route_distance_m, route_duration_s, route_version)
select v.id::uuid, (pg_catalog.date_trunc('hour', now()) + v.days * interval '1 day')::date, t.driver_id, pg_temp.campus('CLS'),
  t.direction, t.home_pin, t.home_label, pg_catalog.date_trunc('hour', now()) + v.days * interval '1 day',
  pg_catalog.date_trunc('hour', now()) + v.days * interval '1 day' + (t.latest_arrival_at - t.departure_at),
  pg_catalog.date_trunc('hour', now()) + v.days * interval '1 day' + (t.planned_arrival_at - t.departure_at),
  pg_catalog.date_trunc('hour', now()) + v.days * interval '1 day' + (t.window_end_at - t.departure_at), t.seats_total, 0,
  v.status::public.trip_status, case when v.status = 'cancelled' then now() end, t.route_line, t.route_distance_m,
  t.route_duration_s, t.route_version
from public.trips as t
cross join (values ('b7700000-0000-4000-8000-000000000001', 3, 'scheduled'), ('b7700000-0000-4000-8000-000000000002', 6, 'scheduled'),
                   ('b7700000-0000-4000-8000-000000000003', 4, 'cancelled'), ('b7700000-0000-4000-8000-000000000004', 5, 'lapsed'),
                   ('b7700000-0000-4000-8000-000000000005', 10, 'scheduled'), ('b7700000-0000-4000-8000-000000000006', -1, 'scheduled'),
                   ('b7700000-0000-4000-8000-000000000007', 5, 'boarding')
     ) as v (id, days, status)
where t.id = 'a2800000-0000-4000-8000-000000000002';
-- Series at CLS: one active, one paused, one ended (only the active one counts), copies of the fixture series S1.
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays, local_departure_time,
  local_latest_arrival_time, seats_total, starts_on, status, ended_at, route_line, route_distance_m, route_duration_s)
select v.id::uuid, s.driver_id, pg_temp.campus('CLS'), s.direction, s.home_pin, s.home_label, s.weekdays,
  s.local_departure_time, s.local_latest_arrival_time, s.seats_total, s.starts_on, v.status::public.series_status,
  case when v.status = 'ended' then now() end, s.route_line, s.route_distance_m, s.route_duration_s
from public.trip_series as s
cross join (values ('b7700000-0000-4000-8000-0000000000a1', 'active'), ('b7700000-0000-4000-8000-0000000000a2', 'paused'),
                   ('b7700000-0000-4000-8000-0000000000a3', 'ended')) as v (id, status)
where s.id = 'a2900000-0000-4000-8000-000000000001';
-- Pins at CLS: one open and live (counted), one open past its expiry, one cancelled (copies of a CST pin).
insert into public.passenger_requests (passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, status, expires_at)
select p.passenger_id, pg_temp.campus('CLS'), p.direction, p.pin, p.pin_label, p.time_kind, p.local_date, p.local_time,
  p.needed_at, v.status::public.passenger_request_status,
  case when v.expired then now() - interval '1 hour' else p.expires_at end -- the fixture pin's own expiry: it follows needed_at
from (select * from public.passenger_requests as q where q.campus_id = pg_temp.campus('CST') limit 1) as p
cross join (values ('open', false), ('open', true), ('cancelled', false)) as v (status, expired);
-- Gates at CLS: two active (counted) and one closed; a landmark (no campus) and a gate of another campus are never counted.
insert into public.places (name, kind, location, locality, district, campus_id, active)
select v.name, v.kind::public.place_kind, 'SRID=4326;POINT(35.37 33.56)', 'Saida', 'Saida',
  case when v.kind = 'campus_gate' then pg_temp.campus(v.campus) end, v.active
from (values ('CLS main gate', 'campus_gate', 'CLS', true), ('CLS side gate', 'campus_gate', 'CLS', true),
             ('CLS old gate', 'campus_gate', 'CLS', false), ('CST gate', 'campus_gate', 'CST', true),
             ('A landmark', 'landmark', null, true)) as v (name, kind, campus, active);
select count(*) as audit_before from private.audit_log \gset

create temp table mod_list as select pg_temp.list('MOD') as dto;
create temp table adm_list as select pg_temp.list('ADM') as dto;
select is((select jsonb_array_length(dto) from mod_list), 10,
  'every campus is listed: the 9 seeded ones and the closed fixture campus');
select is((select jsonb_agg(e ->> 'code' order by ord) from mod_list, jsonb_array_elements(dto) with ordinality as t (e, ord)),
  '["CSM","CFDSS","CST","CSH","CIS","CLN","CLS","CZB","CZB-TAA","FXTC"]'::jsonb,
  'in the sort order (then the code), the closed fixture campus (sort 99) last');
select is((select dto from adm_list), (select dto from mod_list), 'an admin reads the same list as a moderator');
select is((select pg_temp.row(dto, 'CLS') -> 'trips_next_7d' from mod_list), '3'::jsonb,
  'CLS counts the 3 trips of the next 7 days (2 scheduled, 1 boarding), not the cancelled, lapsed, later or past ones');
select is((select pg_temp.row(dto, 'CLS') -> 'active_series' from mod_list), '1'::jsonb,
  'CLS counts its active series only, not the paused or the ended');
select is((select pg_temp.row(dto, 'CLS') -> 'open_pins' from mod_list), '1'::jsonb,
  'CLS counts its open live pin, not the expired or the cancelled one');
select is((select pg_temp.row(dto, 'CLS') -> 'active_gates' from mod_list), '2'::jsonb,
  'CLS counts its 2 active gates, not the closed one, the gate of CST or the landmark');
select is((select pg_temp.row(dto, 'CLS') -> 'geofence_kind' from mod_list), '"outline"'::jsonb,
  'CLS has an outline (seeded)');
select is((select pg_temp.row(dto, 'CFDSS') -> 'geofence_kind' from mod_list), '"fallback"'::jsonb,
  'CFDSS has none: the fallback circle applies');
select is((select pg_temp.row(dto, 'FXTC') - 'id' - 'location' - 'address' - 'name' - 'short_name' - 'aliases' - 'sort' - 'geofence' - 'geofence_kind' - 'code' - 'updated_at' from mod_list),
  '{"active": false, "trips_next_7d": 0, "active_series": 0, "open_pins": 0, "active_gates": 0}'::jsonb,
  'the closed fixture campus is listed, closed, with zero counts');
select is((select jsonb_typeof(pg_temp.row(dto, 'CST') -> 'geofence') from mod_list), 'object',
  'the outline is returned as GeoJSON for the form');
select is((select pg_temp.row(dto, 'CFDSS') -> 'geofence' from mod_list), 'null'::jsonb, 'no outline is null');
select is((select pg_temp.row(dto, 'CST') #>> '{location,type}' from mod_list), 'Point',
  'the reference point is GeoJSON');
select ok((select (pg_temp.row(dto, 'CST') #>> '{location,coordinates,1}')::numeric between 33.05 and 34.70 from mod_list),
  'GeoJSON order: longitude first, latitude second');
select is((select pg_temp.row(dto, 'CST') - 'id' - 'location' - 'geofence' - 'geofence_kind' - 'active' - 'sort' - 'trips_next_7d' - 'active_series' - 'open_pins' - 'active_gates' - 'updated_at' from mod_list),
  (select jsonb_build_object('code', c.code, 'name', c.name, 'short_name', c.short_name, 'aliases', to_jsonb(c.aliases), 'address', c.address)
   from public.campuses as c where c.code = 'CST'),
  'the code, name, short name, aliases and address come as stored');
select ok((select not (dto::text ~* '(user|driver|passenger|email|mail)') from mod_list),
  'counts only: no member, driver, passenger or e-mail anywhere in the answer');
select is((select count(*) from private.audit_log), :audit_before::bigint, 'a read writes no audit row');
select * from finish();
rollback;
