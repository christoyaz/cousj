-- B36 / lane 4 finding (2 Jan 2027): "How is this calculated?" named the driver's car (make, model, year) to any active
-- member who could see a scheduled trip. The approved privacy sentence says only people linked to the trip see it,
-- the rule get_trip_vehicle already keeps. Fictitious people.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(13);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- p_sql (one jsonb or uuid value) as p_code: its text, or 'code rule'.
create function pg_temp.run(p_code text, p_sql text) returns jsonb
language plpgsql volatile as $$
declare
  v jsonb;
  v_detail text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute 'select to_jsonb((' || p_sql || '))' into v;
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    return v;
  exception when others then
    get stacked diagnostics v_message = message_text, v_detail = pg_exception_detail;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return to_jsonb(concat_ws(' ', v_message, case when v_detail ~ '^\s*\{'
    then coalesce(v_detail::jsonb ->> 'rule', v_detail::jsonb ->> 'field') end));
end;
$$;
-- T1's row in get_trip_prices for p_code: 'state per_seat lbp locked final'.
create function pg_temp.price(p_code text) returns text
language sql volatile as $$
  select coalesce((select concat_ws(' ', r ->> 'state', r ->> 'per_seat_minor', r ->> 'per_seat_lbp',
      coalesce(r ->> 'my_locked_minor', '-'), coalesce(r ->> 'my_final_minor', '-'))
    from jsonb_array_elements(pg_temp.run(p_code,
      $q$public.get_trip_prices(array['a2800000-0000-4000-8000-000000000001']::uuid[])$q$)) as r), 'nothing')
$$;
create function pg_temp.breakdown(p_code text) returns jsonb
language sql volatile as $$
  select pg_temp.run(p_code, $q$public.get_trip_price_breakdown('a2800000-0000-4000-8000-000000000001')$q$)
$$;


update public.vehicle_models set l_per_100km = 15.6810 where slug = 'fixture-hatch';
update public.fuel_prices set status = 'superseded' where status = 'approved';
update public.fx_rates set status = 'superseded' where status = 'approved' and rate_lbp_per_usd = 90000;
select svc.ingest_fuel_price('2026-09-25', 2845000, 2863000, 2771000, repeat('c', 64));
update public.trips set base_distance_m = 20300, base_duration_s = 1320,
  vehicle_id = 'a5700000-0000-4000-8000-000000000001'
where id = 'a2800000-0000-4000-8000-000000000001';
update public.app_settings set value = 'true' where key in ('features.pricing', 'features.vehicles');
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'confirmed';

-- The driver reads their own car.
select is(pg_temp.breakdown('U-DRV') #>> '{car,make}', (select m.make from public.vehicles as v
  join public.vehicle_models as m on m.id = v.vehicle_model_id where v.id = 'a5700000-0000-4000-8000-000000000001'),
  'the driver reads their own car');
-- A member who only looks at the scheduled trip (no seat, no request) gets the figures but no car.
select is(pg_temp.breakdown('U-PIN') ->> 'per_seat_minor' is not null, true, 'an unlinked member still reads the amount');
select is(pg_temp.breakdown('U-PIN') ->> 'car', null, 'an unlinked member is not told the car');
-- The working names the car too (its consumption to four decimals is one model's in the public vehicle list).
select is(pg_temp.breakdown('U-PIN') -> 'breakdown' ?| array['energy_per_100km', 'distance_m', 'energy_cost_lbp', 'raw_minor'],
  false, 'nor the working that gives it away');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.breakdown('U-PIN') -> 'breakdown') as k
  where k not in ('driver_mode', 'passengers', 'unavailable')), null, 'only the roster and the reason are left');
-- The fuel row says whether the car runs on electricity (an electricity row only for a kWh car): linked people only.
select is(pg_temp.breakdown('U-PIN') ->> 'fuel', null, 'nor the fuel row that says how the car runs');
select isnt(pg_temp.breakdown('U-DRV') ->> 'fuel', null, 'the driver reads the fuel row');
-- A member with a pending request on the trip is linked.
select isnt(pg_temp.breakdown('U-REQ') ->> 'car', null, 'a member with a pending request reads the car');
select is(pg_temp.breakdown('U-PIN')::text !~* (select m.make || '|' || m.model from public.vehicles as v
  join public.vehicle_models as m on m.id = v.vehicle_model_id where v.id = 'a5700000-0000-4000-8000-000000000001'),
  true, 'nor its make or model anywhere in the answer');
-- A passenger with a seat reads it.
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s,
  window_start_at, window_end_at, edit_seq_seen, leg_duration_s)
select t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed', 'Jounieh highway exit', 660, t.departure_at,
  t.window_end_at, t.edit_seq, 660
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.breakdown('U-PIN') #>> '{car,year}', (select v.model_year::text from public.vehicles as v
  where v.id = 'a5700000-0000-4000-8000-000000000001'), 'a passenger with a seat reads the car');
select isnt(pg_temp.breakdown('U-PIN') #>> '{breakdown,energy_per_100km}', null, 'and the working');
-- A seat cancelled today keeps the link for 24 hours (rls_trip_linked), then it is gone.
select isnt(pg_temp.breakdown('U-ACC') ->> 'car', null, 'a seat cancelled today still reads it');
update public.bookings set cancelled_at = now() - interval '25 hours'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-ACC');
select is(pg_temp.breakdown('U-ACC') ->> 'car' is null and pg_temp.breakdown('U-ACC') ->> 'per_seat_minor' is not null,
  true, 'a day after the cancellation it does not, and the call still answers');
select * from finish();
rollback;
