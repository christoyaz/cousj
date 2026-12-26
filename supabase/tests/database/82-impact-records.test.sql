-- B72 part 1 (design 04 §8.1, §8.3 golden I1-I4; 02 §6.11.7; 03 TR-8): the Impact USJ figures, frozen once per
-- completed seat when its trip completes. Money stays null until prices are wired into bookings (B70). An estimated
-- distance never counts (04 §3.7). Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(28);
set local search_path = "$user", public, extensions;

-- The golden cases (04 §8.3). (direct_m, s_p, L_cf, k, detour share m, driver L/100 km)
select results_eq($$select litres_avoided_ml, co2_avoided_g from private.impact_figures(20300, 1, 6.8796, 1.14, 0, 8.0)$$,
  $$values (1592, 3738)$$, 'I1: an own car of 6.8796 L, drove alone, peak, no detour');
select results_eq($$select litres_avoided_ml, co2_avoided_g from private.impact_figures(20300, 0.5, 8.0, 1.14, 0, 8.0)$$,
  $$values (926, 2173)$$, 'I2: no car, did not answer');
select results_eq($$select litres_avoided_ml, co2_avoided_g from private.impact_figures(20300, 1, 6.8796, 1.14, 1200, 6.8796)$$,
  $$values (1498, 3517)$$, 'I3: I1 with a 1.2 km detour');
select results_eq($$select litres_avoided_ml, co2_avoided_g from private.impact_figures(20300, 0, 6.8796, 1.14, 1200, 6.8796)$$,
  $$values (0, 0)$$, 'I4: a bus rider with a detour: never below zero');

select is(has_function_privilege(r, f, 'execute'), false, r || ' may not execute ' || f)
from unnest(array['anon', 'authenticated', 'service_role']) as r,
  unnest(array['private.freeze_impact(uuid,timestamptz)',
    'private.impact_figures(integer,numeric,numeric,numeric,integer,numeric)']) as f;

-- T1 arrived two days ago with B1 completed: the passenger's leg is 20.3 km and the route 1.2 km over the driver's own.
create function pg_temp.arrived(p_route_status text, p_direct integer) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  delete from public.impact_records;
  delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
  delete from public.reliability_events where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set status = 'arrived', arrived_at = now() - interval '2 days', completed_at = null,
    route_status = p_route_status::public.route_status, base_distance_m = 20300, route_distance_m = 21500
  where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trip_stops set leg_distance_m = 20300
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'destination';
  update public.bookings set status = 'completed', completed_at = now() - interval '2 days', direct_distance_m = p_direct
  where id = 'a3300000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end;
$$;

select pg_temp.arrived('ready', 20300);
select lives_ok($$select private.job_complete_trips(now())$$, 'the job runs');
select is((select status::text from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), 'completed',
  'the trip completes');
select results_eq($$select booking_id, on_board_m, direct_m, detour_share_m, s_p, l_cf_per_100km, k,
    litres_avoided_ml, co2_avoided_g, money_saved_minor, method_version from public.impact_records$$,
  $$values ('a3300000-0000-4000-8000-000000000001'::uuid, 20300, 20300, 1200, 0.50::numeric(3,2), 8.0000::numeric(7,4),
    1.000::numeric(5,3), 716, 1681, null::bigint, 'v1')$$,
  'the completed seat is frozen: half a car not driven, less the detour, no money yet');
select lives_ok($$select private.freeze_impact('a2800000-0000-4000-8000-000000000001', now())$$, 'a second freeze');
select is((select count(*)::int from public.impact_records), 1, 'writes nothing more');

select pg_temp.arrived('ready', 20300);
update public.profile_private set commute_counterfactual = 'drive_alone'
where user_id = (select user_id from tests.personas where code = 'U-ACC');
select private.job_complete_trips(now());
select results_eq($$select s_p, litres_avoided_ml from public.impact_records$$,
  $$values (1.00::numeric(3,2), 1528)$$, 'the passenger''s answer counts: drive alone');

select pg_temp.arrived('estimated', 20300);
select private.job_complete_trips(now());
select is((select count(*)::int from public.impact_records), 0, 'an estimated route writes no record');

select pg_temp.arrived('ready', null);
select private.job_complete_trips(now());
select is((select count(*)::int from public.impact_records), 0, 'no direct distance, no record');

-- Another rider cancelled and the recompute has not applied (B36): the last real route still counts, their leg with it,
-- and B1 keeps a figure. A 'stale' route that was never a real one (no dataset version) does not.
create function pg_temp.released(p_dataset text) returns void
language plpgsql as $$
begin
  perform pg_temp.arrived('stale', 20300);
  set local session_replication_role = replica;
  update public.trips set osrm_dataset_version = p_dataset where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trip_stops set status = 'removed', leg_distance_m = 4000
  where booking_id = 'a3300000-0000-4000-8000-000000000002';
  update public.trip_stops as d set seq = 3 where d.trip_id = 'a2800000-0000-4000-8000-000000000001' and d.kind = 'destination';
  update public.trip_stops as r set seq = 2 where r.booking_id = 'a3300000-0000-4000-8000-000000000002';
  set local session_replication_role = origin;
end;
$$;
select pg_temp.released('2026-12-01');
select private.job_complete_trips(now());
select results_eq($$select on_board_m, detour_share_m from public.impact_records$$, $$values (24300, 1200)$$,
  'a stale real route: the seat is frozen along the route as last planned');
select pg_temp.released(null);
select private.job_complete_trips(now());
select is((select count(*)::int from public.impact_records), 0, 'a stale estimate writes no record');

-- A route written since that cancel no longer runs by the removed stop, so a later cancel must not count its leg again.
select pg_temp.released('2026-12-01');
update public.trips set route_status = 'ready' where id = 'a2800000-0000-4000-8000-000000000001';
update public.trips set route_status = 'stale' where id = 'a2800000-0000-4000-8000-000000000001';
select private.job_complete_trips(now());
select results_eq($$select on_board_m, detour_share_m from public.impact_records$$, $$values (20300, 1200)$$,
  'a stop removed before the last route write is not counted');

-- A passenger no longer known counts as not answered.
select pg_temp.arrived('ready', 20300);
set session_replication_role = replica;
update public.bookings set passenger_id = null where id = 'a3300000-0000-4000-8000-000000000001';
set session_replication_role = origin;
select private.job_complete_trips(now());
select is((select s_p from public.impact_records), 0.50::numeric(3,2), 'no passenger left: not answered');
set session_replication_role = replica;
update public.bookings set passenger_id = (select user_id from tests.personas where code = 'U-ACC')
where id = 'a3300000-0000-4000-8000-000000000001';
set session_replication_role = origin;

-- The record is frozen on the job's own clock: the day it falls on is what publishes it (private.job_close_impact_steps).
select pg_temp.arrived('ready', 20300);
select private.job_complete_trips(now() - interval '5 minutes');
select is((select created_at from public.impact_records), now() - interval '5 minutes', 'created_at is the job''s p_now');

-- X1 (B57): the passenger's own default car is what they did not drive; the driver's car burns the detour. A car
-- without a litres figure (electric) saves a passenger no petrol, and the default 8.0 stands in for a driver's.
create function pg_temp.car(p_owner uuid, p_category text, p_default boolean, p_archived boolean, p_plate text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  set local session_replication_role = replica;
  insert into public.vehicles (owner_id, vehicle_model_id, model_year, colour, plate, is_default, archived_at)
  select p_owner, m.id, 2020, 'grey', p_plate, p_default, case when p_archived then now() end
  from public.vehicle_models as m where m.is_category_default and m.category = p_category::public.vehicle_category
  returning id into v_id;
  set local session_replication_role = origin;
  return v_id;
end;
$$;
create function pg_temp.freeze_with(p_passenger text, p_driver text) returns void
language plpgsql as $$
declare v_car uuid; v_driver uuid;
begin
  perform pg_temp.arrived('ready', 20300);
  select t.driver_id into v_driver from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
  delete from public.vehicles;
  if p_passenger is not null then
    perform pg_temp.car((select user_id from tests.personas where code = 'U-ACC'), p_passenger, true, false, 'X900001');
  else
    -- A car that is not the default, and a default one since removed: neither counts.
    perform pg_temp.car((select user_id from tests.personas where code = 'U-ACC'), 'large_suv', false, false, 'X900001');
    perform pg_temp.car((select user_id from tests.personas where code = 'U-ACC'), 'pickup', true, true, 'X900002');
  end if;
  v_car := pg_temp.car(v_driver, p_driver, true, false, 'X900003');
  set local session_replication_role = replica;
  update public.trips set vehicle_id = v_car where id = 'a2800000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
  perform private.job_complete_trips(now());
end;
$$;
update public.profile_private set commute_counterfactual = 'drive_alone'
where user_id = (select user_id from tests.personas where code = 'U-ACC');
select pg_temp.freeze_with('large_suv', 'small_city');
select results_eq($$select l_cf_per_100km, litres_avoided_ml, co2_avoided_g from public.impact_records$$,
  $$values (13.1000::numeric(7,4), 2575, 6046)$$, 'the passenger''s default car, less the detour in the driver''s car');
select pg_temp.freeze_with('electric', 'small_city');
select results_eq($$select l_cf_per_100km, litres_avoided_ml, co2_avoided_g from public.impact_records$$,
  $$values (null::numeric(7,4), 0, 0)$$, 'an electric car not driven saves no petrol, and keeps its record');
select pg_temp.freeze_with(null, 'electric');
select results_eq($$select l_cf_per_100km, litres_avoided_ml, co2_avoided_g from public.impact_records$$,
  $$values (8.0000::numeric(7,4), 1528, 3587)$$, 'no default car: 8.0; an electric driver''s detour at 8.0 too');

-- A car kept under a local name takes its twin's figure, as the car's own page shows it (02 §6.11.1).
insert into public.vehicle_models (slug, make, model, model_year_from, model_year_to, powertrain, fuel_grade, category,
  consumption_source, source_cycle, l_per_100km, co2_g_per_km, dataset_version, licence_note, alias_of)
select 'test-alias', 'Zephyrine', 'Locale', 2000, 2030, m.powertrain, m.fuel_grade, m.category, m.consumption_source,
  m.source_cycle, 6.0, m.co2_g_per_km, m.dataset_version, m.licence_note, m.id
from public.vehicle_models as m where m.slug = 'category-large-suv';
select pg_temp.freeze_with('large_suv', 'small_city');
set session_replication_role = replica;
update public.vehicles set vehicle_model_id = (select id from public.vehicle_models where slug = 'test-alias')
where plate = 'X900001';
delete from public.impact_records;
set session_replication_role = origin;
select private.freeze_impact('a2800000-0000-4000-8000-000000000001', now());
select is((select l_cf_per_100km from public.impact_records), 13.1000::numeric(7,4), 'an alias takes its twin''s figure');

-- A failure in the figures never holds a trip back.
select pg_temp.arrived('ready', 20300);
create or replace function private.freeze_impact(p_trip_id uuid, p_now timestamptz) returns void
language plpgsql set search_path = '' as $$ begin raise exception 'planted'; end; $$;
select private.job_complete_trips(now());
select is((select status::text from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), 'completed',
  'the trip completes although the figures fail');

select * from finish();
rollback;
