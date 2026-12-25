-- B57 piece 3, extra X1: delete_vehicle and get_trip_vehicle (review-log X1-2, X1-7; 03 §1.1 to §1.3), with
-- features.vehicles off and on. Who may call each is the generated matrix (supabase/tests/rpc). Fictitious rows only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(58);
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

-- 1. The flag off (seeded).
select is(pg_temp.bad('U-DRV', 'public.delete_vehicle(''a5700000-0000-4000-8000-000000000001'')'),
  'vehicles not_available', 'off: delete');
select is(pg_temp.bad('U-ACC', 'public.get_trip_vehicle(''a2800000-0000-4000-8000-000000000001'')'),
  'vehicles not_available', 'off: the trip''s car');

update public.app_settings set value = 'true' where key = 'features.vehicles';

-- U-ACC's two cars, the first one the default.
select is(pg_temp.run('U-ACC', pg_temp.save()) ->> 'is_default', 'true', 'a first car');
select is(pg_temp.run('U-ACC', pg_temp.save('{"plate": "X2"}')) ->> 'is_default', 'false', 'a second');

-- 2. delete_vehicle: archives; refused while a coming or running ride or a live series uses the car.
select is(pg_temp.err('U-ACC', 'public.delete_vehicle(''a5700000-0000-4000-8000-000000000001'')'), 'PT404:not_found',
  'another member''s car is not deleted');
select is(pg_temp.err('U-ACC', 'public.delete_vehicle(null)'), 'PT404:not_found', 'no id');
-- T2, a later ride of the same driver, takes the same car: the refusal names the nearer one.
update public.trips set vehicle_id = 'a5700000-0000-4000-8000-000000000001' where id = 'a2800000-0000-4000-8000-000000000002';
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
update public.trips set vehicle_id = null where id = 'a2800000-0000-4000-8000-000000000002';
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
select ok(exists (select 1 from pg_catalog.pg_locks as l, (select private.lock_key('user', pg_temp.uid('U-DRV')) as k) as x
  where l.locktype = 'advisory' and l.pid = pg_catalog.pg_backend_pid() and l.objsubid = 1
    and ((l.classid::bigint << 32) | l.objid::bigint) = x.k), 'a delete holds the member''s lock');
update public.vehicles set archived_at = now() - interval '1 day' where id = 'a5700000-0000-4000-8000-000000000001';
select is(pg_temp.run('U-DRV', 'public.delete_vehicle(''a5700000-0000-4000-8000-000000000001'')'),
  '{"id": "a5700000-0000-4000-8000-000000000001"}'::jsonb, 'a second tap answers the same');
select is((select archived_at from public.vehicles where id = 'a5700000-0000-4000-8000-000000000001'),
  now() - interval '1 day', 'and does not restart the 12 months');
-- U-ACC: X424242 the default, then X2, X3, X4. The test's saves share one now(), so the ages are set here.
select is(pg_temp.run('U-ACC', pg_temp.save('{"plate": "X3"}')) ->> 'is_default', 'false', 'a third');
update public.vehicles set created_at = now() - interval '1 day' where plate = 'X424242';
-- An archived car, older than every other: the default never passes to it.
insert into public.vehicles (owner_id, vehicle_model_id, model_year, colour, plate, seats_max, created_at, archived_at)
select pg_temp.uid('U-ACC'), pg_temp.model_id('fixture-hatch'), 2020, 'grey', 'X9', 4, now() - interval '2 days', now();
create function pg_temp.drop_car(p_plate text) returns boolean
language sql volatile as $$
  select pg_temp.run('U-ACC', format('public.delete_vehicle(%L)',
    (select id from public.vehicles where plate = p_plate and owner_id = pg_temp.uid('U-ACC')))) ? 'id'
$$;
create function pg_temp.default_plates() returns text[]
language sql stable as $$
  select array_agg(plate order by plate) from public.vehicles
  where owner_id = pg_temp.uid('U-ACC') and is_default and archived_at is null
$$;
-- X2, younger than X424242, is the default first: a rule that moved it to the oldest would show.
select is(pg_temp.run('U-ACC', pg_temp.save(jsonb_build_object('id',
  (select id from public.vehicles where plate = 'X2' and owner_id = pg_temp.uid('U-ACC')), 'plate', 'X2', 'def', true)))
  ->> 'is_default', 'true', 'X2 the default');
select ok(pg_temp.drop_car('X3'), 'a car that is not the default is deleted');
select is(pg_temp.default_plates(), array['X2'], 'the default stays');
select is(pg_temp.run('U-ACC', pg_temp.save('{"plate": "X4"}')) ->> 'plate', 'X4', 'another car');
select ok(pg_temp.drop_car('X2'), 'the default car is deleted');
select is(pg_temp.default_plates(), array['X424242'], 'the oldest car left becomes the default, not an archived one');

-- 3. get_trip_vehicle (X1-2): the plate to the driver and a confirmed or boarded passenger, to the trip's end + 1 h.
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
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select 'a3300000-0000-4000-8000-0000000000e9', t.id, pg_temp.uid('U-REQ'), t.driver_id, 'confirmed',
  'Jounieh highway exit', t.departure_at, t.window_end_at, now(), t.edit_seq
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
select is(pg_temp.trip_car('U-REQ') -> 'plate', 'null'::jsonb, 'a seat on another trip shows no plate here');
update public.vehicle_models set category = 'compact' where slug = 't-zephyr-alias';
update public.vehicles set vehicle_model_id = pg_temp.model_id('t-zephyr-alias')
where id = 'a5700000-0000-4000-8000-000000000001';
select is(pg_temp.trip_car('U-ACC') - 'plate' - 'colour',
  '{"make": "Quillon", "model": "Moulinet", "category": "family_sedan"}'::jsonb,
  'an alias keeps its name and takes its twin''s category');
update public.vehicles set vehicle_model_id = pg_temp.model_id('fixture-hatch')
where id = 'a5700000-0000-4000-8000-000000000001';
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
update public.trips set status = 'completed', arrived_at = null, completed_at = now() - interval '30 minutes'
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.trip_car('U-ACC') ->> 'plate', 'X100001', 'no arrival: the hour runs from the completion');
update public.trips set status = 'arrived', completed_at = null, arrived_at = now() - interval '59 minutes'
where id = 'a2800000-0000-4000-8000-000000000001';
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

select * from finish();
rollback;
