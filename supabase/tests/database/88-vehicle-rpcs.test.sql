-- B57 part 2, extra X1's car RPCs (review-log X1-2, X1-3, X1-5, X1-7; 03 §1.1 to §1.3): search_vehicle_models,
-- list_my_vehicles, upsert_vehicle, delete_vehicle and get_trip_vehicle, with features.vehicles off and on. Who may
-- call each is the generated matrix (supabase/tests/rpc). Fictitious rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(102);
set local search_path = "$user", public, extensions;

-- One call as a persona: the answer as jsonb, or {"error": "<sqlstate>:<message>", "detail": {...}}.
create function pg_temp.run(p_code text, p_call text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute 'select to_jsonb(' || p_call || ')' into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
    v := jsonb_build_object('error', v_state || ':' || v_message,
      'detail', case when v_detail like '{%' then v_detail::jsonb end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return coalesce(v, 'null'::jsonb);
end;
$$;
create function pg_temp.err(p_code text, p_call text) returns text
language sql volatile as $$ select pg_temp.run(p_code, p_call) ->> 'error' $$;
-- "<field> <rule>" of an invalid_input, else the whole answer.
create function pg_temp.bad(p_code text, p_call text) returns text
language sql volatile as $$
  select case when r ->> 'error' = 'PT400:invalid_input' then (r -> 'detail' ->> 'field') || ' ' || (r -> 'detail' ->> 'rule')
    else r::text end from (select pg_temp.run(p_code, p_call) as r) as x
$$;
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select user_id from tests.personas where code = p_code $$;
create function pg_temp.model_id(p_slug text) returns bigint
language sql stable as $$ select id from public.vehicle_models where slug = p_slug $$;
-- upsert_vehicle's call text, over a valid new grey 2020 hatch; a null key leaves the argument null.
create function pg_temp.save(p jsonb default '{}') returns text
language sql stable as $$
  select format('public.upsert_vehicle(%L::uuid, %L::bigint, %L, %L::integer, %L, %L, %L::boolean, %L::uuid)',
    a ->> 'id', a ->> 'model', a ->> 'category', a ->> 'year', a ->> 'colour', a ->> 'plate', a ->> 'def', a ->> 'key')
  from (select jsonb_build_object('model', pg_temp.model_id('fixture-hatch'), 'year', 2020, 'colour', 'grey',
    'plate', 'X424242', 'def', false) || p as a) as x
$$;
create function pg_temp.cars(p_code text) returns integer
language sql stable as $$
  select count(*)::integer from public.vehicles where owner_id = pg_temp.uid(p_code) and archived_at is null
$$;

insert into public.vehicle_models (slug, make, model, model_year_from, model_year_to, powertrain, fuel_grade, category,
  is_category_default, consumption_source, source_cycle, l_per_100km, co2_g_per_km, dataset_version, licence_note)
values ('t-zephyr', 'Zephyrine', 'Moulin', 2018, 2022, 'ice', 'ron95', 'family_sedan', false, 'epa', 'epa_label', 5.5, 128,
  'fixture', 'Fictitious test row.');
insert into public.vehicle_models (slug, make, model, model_year_from, model_year_to, alias_of, powertrain, fuel_grade,
  category, consumption_source, source_cycle, l_per_100km, co2_g_per_km, dataset_version, licence_note)
select 't-zephyr-alias', 'Quillon', 'Moulinet', 2018, 2022, m.id, 'ice', 'ron95', 'family_sedan', 'category',
  'category', 9.9, 230, 'fixture', 'Fictitious test row.' from public.vehicle_models as m where m.slug = 't-zephyr';
update public.trips set vehicle_id = 'a5700000-0000-4000-8000-000000000001'
where id = 'a2800000-0000-4000-8000-000000000001';

-- 1. The flag off (seeded): each RPC answers invalid_input, rule not_available, and changes nothing.
select is(pg_temp.bad('U-DRV', 'public.search_vehicle_models(''zephyr'', null)'), 'vehicles not_available', 'off: search');
select is(pg_temp.bad('U-DRV', 'public.list_my_vehicles()'), 'vehicles not_available', 'off: list');
select is(pg_temp.bad('U-DRV', pg_temp.save()), 'vehicles not_available', 'off: upsert');
select is(pg_temp.bad('U-DRV', 'public.delete_vehicle(''a5700000-0000-4000-8000-000000000001'')'),
  'vehicles not_available', 'off: delete');
select is(pg_temp.bad('U-ACC', 'public.get_trip_vehicle(''a2800000-0000-4000-8000-000000000001'')'),
  'vehicles not_available', 'off: the trip''s car');
select is(pg_temp.cars('U-DRV'), 1, 'off: nothing changed');

update public.app_settings set value = 'true' where key = 'features.vehicles';

-- 2. search_vehicle_models.
select is(jsonb_path_query_array(pg_temp.run('U-ACC', 'public.search_vehicle_models(''zephyr'', null)'), '$[*].make'),
  '["Zephyrine"]'::jsonb, 'a part of the make finds it');
select is(pg_temp.run('U-ACC', 'public.search_vehicle_models(''zephyrne'', null)') -> 0 ->> 'make', 'Zephyrine',
  'a typo still finds it (trigrams)');
select is((pg_temp.run('U-ACC', 'public.search_vehicle_models(''Quillon'', 2020)') -> 0)
    - 'id' - 'model_year_from' - 'model_year_to',
  '{"make": "Quillon", "model": "Moulinet", "variant": null, "powertrain": "ice", "category": "family_sedan",
    "consumption_source": "epa", "l_per_100km": 5.5, "kwh_per_100km": null, "co2_g_per_km": 128}'::jsonb,
  'an alias keeps its name and answers with its twin''s figures');
select is(pg_temp.run('U-ACC', 'public.search_vehicle_models(''zephyr'', 2017)'), '[]'::jsonb, 'the year filters');
select is(pg_temp.run('U-ACC', 'public.search_vehicle_models(''retired'', null)'), '[]'::jsonb, 'an inactive model is hidden');
select is(pg_temp.run('U-ACC', 'public.search_vehicle_models(''%%'', null)'), '[]'::jsonb, 'a wildcard is just text');
select is(pg_temp.run('U-ACC', 'public.search_vehicle_models(''__'', null)'), '[]'::jsonb, 'so is an underscore');
select is(pg_temp.run('U-ACC', 'public.search_vehicle_models(''ze\phyr'', null)')
  , '[]'::jsonb, 'a backslash is just text too');
select is(pg_temp.bad('U-ACC', 'public.search_vehicle_models('' z '', null)'), 'q min_length', 'under 2 characters');
select is(pg_temp.bad('U-ACC', 'public.search_vehicle_models(null, null)'), 'q min_length', 'no text');
select is(pg_temp.bad('U-ACC', 'public.search_vehicle_models(repeat(''a'', 61), null)'), 'q max_length', 'too long');
select is(pg_temp.run('U-ACC', 'public.search_vehicle_models(''other'', null)'), '[]'::jsonb,
  'the category rows are not search results: the picker offers them as categories');
insert into public.vehicle_models (slug, make, model, model_year_from, model_year_to, powertrain, fuel_grade, category,
  consumption_source, source_cycle, l_per_100km, dataset_version, licence_note)
select 't-many-' || n, 'Manymake', 'Model ' || n, 2015, 2020, 'ice', 'ron95', 'compact', 'epa', 'epa_label', 6,
  'fixture', 'Fictitious test row.' from generate_series(1, 25) as n;
select is(jsonb_array_length(pg_temp.run('U-ACC', 'public.search_vehicle_models(''manymake'', null)')), 20, 'at most 20');

-- 3. list_my_vehicles: the caller's active cars with the full plate.
select is(pg_temp.run('U-DRV', 'public.list_my_vehicles()'),
  jsonb_build_array(jsonb_build_object('id', 'a5700000-0000-4000-8000-000000000001',
    'vehicle_model_id', pg_temp.model_id('fixture-hatch'), 'make', 'Fixture', 'model', 'Hatch', 'variant', null,
    'category', 'small_city', 'powertrain', 'ice', 'model_year', 2020, 'colour', 'grey', 'plate', 'X100001',
    'seats_max', 4, 'is_default', true)), 'the owner''s active car, the archived one left out');
select is(pg_temp.run('U-ACC', 'public.list_my_vehicles()'), '[]'::jsonb, 'another member''s cars are not listed');

-- 4. upsert_vehicle: the input checks.
select is(pg_temp.bad('U-ACC', pg_temp.save('{"model": null}')), 'vehicle_model_id exactly_one', 'neither model nor category');
select is(pg_temp.bad('U-ACC', pg_temp.save('{"category": "compact"}')), 'vehicle_model_id exactly_one', 'both');
select is(pg_temp.bad('U-ACC', pg_temp.save('{"model": 999999999}')), 'vehicle_model_id not_found', 'an unknown model');
select is(pg_temp.bad('U-ACC', pg_temp.save(jsonb_build_object('model', pg_temp.model_id('fixture-retired'), 'year', 2003))),
  'vehicle_model_id not_found', 'an inactive model');
select is(pg_temp.bad('U-ACC', pg_temp.save('{"model": null, "category": "tank"}')), 'fallback_category enum', 'no such category');
update public.vehicle_models set is_category_default = false where slug = 'category-pickup';
select is(pg_temp.bad('U-ACC', pg_temp.save('{"model": null, "category": "pickup"}')), 'fallback_category not_found',
  'a category with no default row');
update public.vehicle_models set is_category_default = true where slug = 'category-pickup';
select is(pg_temp.bad('U-ACC', pg_temp.save('{"year": 2014}')), 'model_year out_of_range', 'before the model');
select is(pg_temp.bad('U-ACC', pg_temp.save('{"year": 2025}')), 'model_year out_of_range', 'after the model');
select is(pg_temp.bad('U-ACC', pg_temp.save('{"year": null}')), 'model_year out_of_range', 'no year');
select is(pg_temp.bad('U-ACC', pg_temp.save('{"colour": "pink"}')), 'colour enum', 'not one of the twelve');
select is(pg_temp.bad('U-ACC', pg_temp.save('{"colour": null}')), 'colour enum', 'no colour');
select is(pg_temp.bad('U-ACC', pg_temp.save('{"plate": null}')), 'plate format', 'no plate');
select is(pg_temp.bad('U-ACC', pg_temp.save('{"plate": "XX12"}')), 'plate format', 'two letters');
select is(pg_temp.bad('U-ACC', pg_temp.save('{"plate": "X1234567"}')), 'plate format', 'seven digits');
select is(pg_temp.bad('U-ACC', pg_temp.save(jsonb_build_object('plate', 'X1' || repeat(' ', 40)))), 'plate format',
  'an over-long plate text');
select is(pg_temp.cars('U-ACC'), 0, 'nothing was saved');

-- 5. Adding: the plate normalised, the first car the default, a replay by its key, the fallback, the cap of three.
select is(pg_temp.run('U-ACC', pg_temp.save('{"plate": " x 424 242 ", "key": "a5710000-0000-4000-8000-000000000001"}'))
    - 'id' - 'vehicle_model_id',
  '{"make": "Fixture", "model": "Hatch", "variant": null, "category": "small_city", "powertrain": "ice",
    "model_year": 2020, "colour": "grey", "plate": "X424242", "seats_max": 4, "is_default": true}'::jsonb,
  'the owner''s row, the plate normalised, the first car the default');
select is(pg_temp.run('U-ACC', pg_temp.save('{"plate": " x 424 242 ", "key": "a5710000-0000-4000-8000-000000000001"}'))
  ->> 'plate', 'X424242', 'a replay answers the same car');
select is(pg_temp.cars('U-ACC'), 1, 'and adds none');
select is(pg_temp.err('U-ACC', pg_temp.save('{"plate": "X1", "key": "a5710000-0000-4000-8000-000000000001"}')),
  'PT422:idempotency_key_reused', 'the same key with other values');
select ok(not exists (select 1 from private.idempotency_keys as k
  where k.user_id = pg_temp.uid('U-ACC') and k.response::text ~ 'X424242'), 'the stored response holds no plate');
select is(pg_temp.run('U-ACC', pg_temp.save('{"model": null, "category": "compact", "plate": "X2"}'))
    - 'id' - 'vehicle_model_id',
  '{"make": "Other", "model": "Compact car", "variant": null, "category": "compact", "powertrain": "ice",
    "model_year": 2020, "colour": "grey", "plate": "X2", "seats_max": 4, "is_default": false}'::jsonb,
  'the fallback points at the category''s default row; a second car is not the default');
select is(pg_temp.run('U-ACC', pg_temp.save('{"plate": "X3", "def": true}')) ->> 'is_default', 'true', 'a third, as default');
select is((select array_agg(plate) from public.vehicles where owner_id = pg_temp.uid('U-ACC') and is_default),
  array['X3'], 'one default only');
select is((select count(*)::integer from public.vehicles where owner_id = pg_temp.uid('U-DRV') and is_default
  and archived_at is null), 1, 'another member''s default is left alone');
-- One transaction, one now(): the default is made the newest, so only the ordering on is_default puts it first.
update public.vehicles set created_at = now() + interval '1 second' where plate = 'X3';
select is(pg_temp.run('U-ACC', 'public.list_my_vehicles()') -> 0 ->> 'plate', 'X3', 'the default is listed first');
select is(pg_temp.run('U-ACC', pg_temp.save('{"plate": "X4"}')),
  '{"error": "PT409:limit_reached", "detail": {"max": 3}}'::jsonb, 'no fourth car');

-- A saved alias keeps its name and takes its twin's category and powertrain, as the search does.
update public.vehicle_models set powertrain = 'hev', category = 'hybrid' where slug = 't-zephyr';
select is((select (r ->> 'make') || ' ' || (r ->> 'powertrain') || ' ' || (r ->> 'category')
  from (select private.vehicle_row(v.id) as r from public.vehicles as v where v.plate = 'X2') as x),
  'Other ice compact', 'a model of its own reads its own');
update public.vehicles set vehicle_model_id = (select id from public.vehicle_models where slug = 't-zephyr-alias')
where plate = 'X2';
select is((select (r ->> 'make') || ' ' || (r ->> 'powertrain') || ' ' || (r ->> 'category')
  from (select private.vehicle_row(v.id) as r from public.vehicles as v where v.plate = 'X2') as x),
  'Quillon hev hybrid', 'an alias reads its twin''s');
update public.vehicles set vehicle_model_id = (select id from public.vehicle_models where slug = 'category-compact')
where plate = 'X2';
update public.vehicle_models set powertrain = 'ice', category = 'family_sedan' where slug = 't-zephyr';

-- 6. Editing: the caller's own active car only; the default stays unless another is made the default.
select is(pg_temp.err('U-ACC', pg_temp.save('{"id": "a5700000-0000-4000-8000-000000000001"}')), 'PT404:not_found',
  'another member''s car');
select is(pg_temp.err('U-DRV', pg_temp.save('{"id": "a5700000-0000-4000-8000-000000000002"}')), 'PT404:not_found',
  'an archived car');
select is(pg_temp.err('U-DRV', pg_temp.save('{"id": "a5700000-0000-4000-8000-0000000000ff"}')), 'PT404:not_found',
  'no such car');
select is(pg_temp.run('U-ACC', pg_temp.save(jsonb_build_object('id',
    (select id from public.vehicles where plate = 'X3'), 'plate', 'X33', 'colour', 'red'))) ->> 'plate', 'X33',
  'an edit at the cap');
select is((select is_default::text || ' ' || colour from public.vehicles where plate = 'X33'), 'true red',
  'the default is kept');
select is(pg_temp.run('U-ACC', pg_temp.save(jsonb_build_object('id',
    (select id from public.vehicles where plate = 'X2'), 'plate', 'X2', 'def', true))) ->> 'is_default', 'true',
  'an edit moves the default');

-- 7. delete_vehicle: archives; refused while a coming or running ride or a live series uses the car.
select is(pg_temp.err('U-ACC', 'public.delete_vehicle(''a5700000-0000-4000-8000-000000000001'')'), 'PT404:not_found',
  'another member''s car is not deleted');
select is(pg_temp.err('U-ACC', 'public.delete_vehicle(null)'), 'PT404:not_found', 'no id');
select is(pg_temp.run('U-DRV', 'public.delete_vehicle(''a5700000-0000-4000-8000-000000000001'')'),
  jsonb_build_object('error', 'PT409:vehicle_in_use', 'detail', jsonb_build_object('departure_at',
    (select departure_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001'))),
  'a coming ride uses it');
alter table public.trips disable trigger trips_status;
alter table public.bookings disable trigger bookings_status;
update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.err('U-DRV', 'public.delete_vehicle(''a5700000-0000-4000-8000-000000000001'')'),
  'PT409:vehicle_in_use', 'a boarding ride uses it');
update public.trips set status = 'in_progress' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.err('U-DRV', 'public.delete_vehicle(''a5700000-0000-4000-8000-000000000001'')'),
  'PT409:vehicle_in_use', 'a running ride uses it');
update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
  local_departure_time, local_latest_arrival_time, seats_total, starts_on, vehicle_id, status)
select 'a5720000-0000-4000-8000-000000000001', t.driver_id, t.campus_id, t.direction, t.home_pin, t.home_label,
  array[1]::smallint[], '07:30', '08:00', 3, current_date, t.vehicle_id, 'paused'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.run('U-DRV', 'public.delete_vehicle(''a5700000-0000-4000-8000-000000000001'')') -> 'error',
  '"PT409:vehicle_in_use"'::jsonb, 'a series that has not ended uses it');
update public.trip_series set status = 'ended', ended_at = now() where id = 'a5720000-0000-4000-8000-000000000001';
select is(pg_temp.run('U-DRV', 'public.delete_vehicle(''a5700000-0000-4000-8000-000000000001'')'),
  '{"id": "a5700000-0000-4000-8000-000000000001"}'::jsonb, 'free once the ride and the series are over');
select ok((select archived_at is not null from public.vehicles where id = 'a5700000-0000-4000-8000-000000000001'),
  'archived, not removed');
select is(pg_temp.run('U-DRV', 'public.delete_vehicle(''a5700000-0000-4000-8000-000000000001'')'),
  '{"id": "a5700000-0000-4000-8000-000000000001"}'::jsonb, 'a second tap answers the same');
-- The test's saves share one transaction's now(): age the first car so « oldest » means something.
update public.vehicles set created_at = now() - interval '1 day' where plate = 'X424242';
-- An archived car, older than every other: the default never passes to it.
insert into public.vehicles (owner_id, vehicle_model_id, model_year, colour, plate, seats_max, created_at, archived_at)
select pg_temp.uid('U-ACC'), pg_temp.model_id('fixture-hatch'), 2020, 'grey', 'X9', 4, now() - interval '2 days', now();
select is(pg_temp.run('U-ACC', format('public.delete_vehicle(%L)',
  (select id from public.vehicles where plate = 'X2' and owner_id = pg_temp.uid('U-ACC')))) ? 'id', true,
  'the default car is deleted');
select is((select array_agg(plate) from public.vehicles where owner_id = pg_temp.uid('U-ACC') and is_default
  and archived_at is null), array['X424242'], 'the oldest car left becomes the default, not an archived one');

-- 8. get_trip_vehicle (X1-2): the plate to the driver and a confirmed or boarded passenger, to the trip's end + 1 h.
update public.vehicles set archived_at = null, is_default = true where id = 'a5700000-0000-4000-8000-000000000001';
update public.trips set status = 'scheduled', cancelled_at = null where id = 'a2800000-0000-4000-8000-000000000001';
create function pg_temp.trip_car(p_code text) returns jsonb
language sql volatile as $$
  select pg_temp.run(p_code, 'public.get_trip_vehicle(''a2800000-0000-4000-8000-000000000001'')')
$$;
select is(pg_temp.trip_car('U-ACC'),
  '{"make": "Fixture", "model": "Hatch", "category": "small_city", "colour": "grey", "plate": "X100001"}'::jsonb, 'a confirmed passenger');
select is(pg_temp.trip_car('U-DRV') ->> 'plate', 'X100001', 'the driver');
select is(pg_temp.trip_car('U-REQ'),
  '{"make": "Fixture", "model": "Hatch", "category": "small_city", "colour": "grey", "plate": null}'::jsonb, 'a pending requester: no plate');
select is(pg_temp.trip_car('U-CXL') ->> 'plate', null, 'a cancelled seat: no plate');
select is(pg_temp.trip_car('U-UNR') ->> 'error', 'PT404:not_found', 'a member not linked to the trip');
select is(pg_temp.err('U-ACC', 'public.get_trip_vehicle(''a2800000-0000-4000-8000-0000000000ff'')'), 'PT404:not_found',
  'no such trip');
select is(pg_temp.run('U-DRV', 'public.get_trip_vehicle(''a2800000-0000-4000-8000-000000000002'')'), 'null'::jsonb,
  'a trip with no car');
select is(pg_temp.trip_car('U-SUS') ->> 'error', 'PT404:not_found', 'a suspended caller');
select is(pg_temp.trip_car('U-BAN') ->> 'error', 'PT404:not_found', 'a banned caller');

update public.trips set status = 'arrived', arrived_at = now() - interval '59 minutes'
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip_car('U-ACC') ->> 'plate', 'X100001', 'within an hour of the arrival');
update public.bookings set status = 'completed' where trip_id = 'a2800000-0000-4000-8000-000000000001'
  and passenger_id = pg_temp.uid('U-ACC');
select is(pg_temp.trip_car('U-ACC') ->> 'plate', 'X100001', 'the seat completed, within the hour');
select is(pg_temp.err('U-DRV', pg_temp.save('{"id": "a5700000-0000-4000-8000-000000000001", "plate": "X999999",
  "key": "a5710000-0000-4000-8000-0000000000e1"}')), 'PT409:vehicle_in_use', 'nor can the plate riders read change');
update public.trips set arrived_at = now() - interval '61 minutes' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip_car('U-ACC') -> 'plate', 'null'::jsonb, 'an hour after the arrival: no plate');
select is(pg_temp.err('U-DRV', pg_temp.save('{"id": "a5700000-0000-4000-8000-000000000001", "plate": "X999999",
  "key": "a5710000-0000-4000-8000-0000000000e2"}')), null, 'after that hour it can');
update public.vehicles set plate = 'X100001' where id = 'a5700000-0000-4000-8000-000000000001';
select is(pg_temp.trip_car('U-DRV') -> 'plate', 'null'::jsonb, 'nor for the driver''s trip page');
update public.trips set status = 'cancelled', arrived_at = null, cancelled_at = now()
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip_car('U-DRV') -> 'plate', 'null'::jsonb, 'a cancelled trip: no plate');
update public.trips set status = 'scheduled', cancelled_at = null where id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set status = 'boarded' where trip_id = 'a2800000-0000-4000-8000-000000000001'
  and passenger_id = pg_temp.uid('U-ACC');
select is(pg_temp.trip_car('U-ACC') ->> 'plate', 'X100001', 'a boarded passenger');

-- Every other seat state reads no plate.
create function pg_temp.seat_reads(p_status text) returns text
language plpgsql as $$
declare v text;
begin
  update public.bookings set status = p_status::public.booking_status,
    status_before_dispute = case when p_status = 'disputed' then 'boarded'::public.booking_status end
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-ACC');
  v := pg_temp.trip_car('U-ACC') ->> 'plate';
  update public.bookings set status = 'boarded', status_before_dispute = null
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-ACC');
  return v;
end;
$$;
select is(pg_temp.seat_reads('no_show'), null, 'a no-show seat: no plate');
select is(pg_temp.seat_reads('driver_no_show'), null, 'a driver no-show seat: no plate');
select is(pg_temp.seat_reads('disputed'), null, 'a disputed seat: no plate');
update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip_car('U-ACC') ->> 'plate', 'X100001', 'while boarding');
update public.trips set status = 'in_progress' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip_car('U-ACC') ->> 'plate', 'X100001', 'while under way');
update public.trips set status = 'completed', arrived_at = now() - interval '30 minutes', completed_at = now()
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip_car('U-ACC') ->> 'plate', 'X100001', 'completed, within an hour of the arrival');
update public.trips set arrived_at = now() - interval '61 minutes' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip_car('U-ACC') -> 'plate', 'null'::jsonb, 'the hour counts from the arrival, not the completion');
update public.trips set status = 'scheduled', arrived_at = null, completed_at = null
where id = 'a2800000-0000-4000-8000-000000000001';
update public.vehicles set owner_id = pg_temp.uid('U-UNR'), is_default = false
where id = 'a5700000-0000-4000-8000-000000000001';
select is(pg_temp.trip_car('U-ACC'), 'null'::jsonb, 'a car that is not the driver''s is never shown');
update public.vehicles set owner_id = pg_temp.uid('U-DRV'), is_default = true
where id = 'a5700000-0000-4000-8000-000000000001';
-- A deleted car is hidden from everyone but its owner, once the plate's hour is over.
update public.vehicles set archived_at = now(), is_default = false where id = 'a5700000-0000-4000-8000-000000000001';
update public.trips set status = 'completed', arrived_at = now() - interval '30 minutes', completed_at = now()
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip_car('U-ACC') ->> 'plate', 'X100001', 'a deleted car within the hour: the plate still reads');
update public.trips set arrived_at = now() - interval '61 minutes' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip_car('U-ACC'), 'null'::jsonb, 'after it, a deleted car is not shown to a passenger');
select is(pg_temp.trip_car('U-DRV') ->> 'make', 'Fixture', 'its owner still reads it');
update public.trips set status = 'scheduled', arrived_at = null, completed_at = null
where id = 'a2800000-0000-4000-8000-000000000001';
update public.vehicles set archived_at = null, is_default = true where id = 'a5700000-0000-4000-8000-000000000001';
update public.profile_private set account_status = 'suspended', suspended_until = now() - interval '1 day'
where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.trip_car('U-ACC') ->> 'plate', 'X100001', 'a suspension that has run out hides nothing');
update public.profile_private set account_status = 'deleting', suspended_until = null
where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.trip_car('U-ACC') ->> 'error', 'PT404:not_found', 'a driver being deleted');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.trip_car('U-ACC') ->> 'error', 'PT404:not_found', 'a suspended driver''s car goes dark');
update public.profile_private set account_status = 'banned', suspended_until = null where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.trip_car('U-ACC') ->> 'error', 'PT404:not_found', 'a banned driver''s too');
update public.profile_private set account_status = 'active' where user_id = pg_temp.uid('U-DRV');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is(pg_temp.trip_car('U-ACC') ->> 'error', 'PT404:not_found', 'a blocked pair');
delete from public.blocks where blocker_id = pg_temp.uid('U-DRV') and blocked_id = pg_temp.uid('U-ACC');

-- 9. The daily limit of car saves (08 §14.2).
update public.app_settings set value = '1' where key = 'limits.vehicle_saves_per_day';
select is(pg_temp.run('U-REQ', pg_temp.save()) ->> 'plate', 'X424242', 'the first save of the day');
select is(pg_temp.err('U-REQ', pg_temp.save('{"plate": "X5"}')), 'PT429:rate_limited', 'the next is refused');

select * from finish();
rollback;
