-- B72 part 2 (x3-pricing-impact §5 item 2, design 04 §8.1, §8.3): the money a ride saved, from the fuel or electricity
-- row, the rate and the rules in force at arrival, and the rush-hour factor the trip kept. No row: no figure, never a
-- zero. Fictitious people and figures; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(19);
set local search_path = "$user", public, extensions;

-- The golden cases (04 §8.3): 2,845,000 L.L. for 20 L, 89,500 L.L. for one US dollar.
-- (direct_m, s_p, L_cf, k, detour share m, driver L/100 km, fuel per 20 L, rate)
select is(private.impact_money(20300, 1, 6.8796, 1.14, 0, 8.0, 2845000, 89500), 253::bigint, 'I1');
select is(private.impact_money(20300, 0.5, 8.0, 1.14, 0, 8.0, 2845000, 89500), 147::bigint, 'I2');
select is(private.impact_money(20300, 1, 6.8796, 1.14, 1200, 6.8796, 2845000, 89500), 238::bigint, 'I3');
select is(private.impact_money(20300, 0, 6.8796, 1.14, 1200, 6.8796, 2845000, 89500), 0::bigint, 'I4');
select is(has_function_privilege(r, f, 'execute'), false, r || ' may not execute ' || f)
from unnest(array['anon', 'authenticated', 'service_role']) as r,
  unnest(array['private.impact_money(integer,numeric,numeric,numeric,integer,numeric,bigint,numeric)']) as f;

-- T1 arrived two days ago with B1 completed: 20.3 km on board and 1.2 km of detour.
create function pg_temp.frozen(p_peak boolean default false, p_arrived timestamptz default now() - interval '2 days')
returns setof public.impact_records
language plpgsql as $$
begin
  set local session_replication_role = replica;
  delete from public.impact_records;
  delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
  delete from public.reliability_events where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set status = 'arrived', arrived_at = p_arrived, completed_at = null,
    route_status = 'ready', base_distance_m = 20300, route_distance_m = 21500, peak_applied = p_peak
  where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trip_stops set leg_distance_m = 20300
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'destination';
  update public.bookings set status = 'completed', completed_at = now() - interval '2 days', direct_distance_m = 20300
  where id = 'a3300000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
  perform private.job_complete_trips(now());
  return query select * from public.impact_records;
end;
$$;

select results_eq($$select money_saved_minor, method_version from pg_temp.frozen()$$,
  $$values (null::bigint, 'v2')$$, 'no price or rate yet: no figure');

insert into public.pricing_settings (peak_factor, full_cost_usd_per_km, full_cost_source, reason, effective_from)
values (1.14, 0.4616, 'A test table.', 'A test version.', now() - interval '10 days');
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, reason)
select s.fuel_grade_default, 2845000, (now() - interval '10 days')::date, 'admin', 'https://prices.example.test/fuel',
  repeat('a', 64), 'approved', now() - interval '10 days', 'A test row.'
from public.pricing_settings as s order by s.version desc limit 1;
insert into public.fx_rates (rate_lbp_per_usd, effective_on, source_url, status, reason, created_at)
values (89500, (now() - interval '10 days')::date, 'https://prices.example.test/rate', 'approved', 'A test row.',
  now() - interval '10 days');

select results_eq($$select litres_avoided_ml, k, money_saved_minor from pg_temp.frozen()$$,
  $$values (716, 1.000::numeric(5,3), 113::bigint)$$, 'the fuel not bought, at the price and rate of the day');
select results_eq($$select litres_avoided_ml, co2_avoided_g, k, money_saved_minor from pg_temp.frozen(true)$$,
  $$values (816, 1916, 1.140::numeric(5,3), 129::bigint)$$, 'a rush-hour trip burns more, both ways');

-- A table and a rate decided after the arrival do not reach back.
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, reason)
select s.fuel_grade_default, 9000000, (now() - interval '3 days')::date, 'admin', 'https://prices.example.test/fuel',
  repeat('b', 64), 'approved', now() - interval '1 day', 'A test row.'
from public.pricing_settings as s order by s.version desc limit 1;
insert into public.fx_rates (rate_lbp_per_usd, effective_on, source_url, status, reason, created_at)
values (1000, (now() - interval '3 days')::date, 'https://prices.example.test/rate', 'approved', 'A test row.',
  now() - interval '1 day');
select is((select money_saved_minor from pg_temp.frozen()), 113::bigint, 'later rows are not read');

-- A table in force at arrival and replaced since still counts.
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, reason)
select s.fuel_grade_default, 5690000, (now() - interval '5 days')::date, 'admin', 'https://prices.example.test/fuel',
  repeat('c', 64), 'superseded', now() - interval '4 days', 'A test row.'
from public.pricing_settings as s order by s.version desc limit 1;
select is((select money_saved_minor from pg_temp.frozen()), 227::bigint, 'the table of the day of arrival');

-- A passenger whose own car is electric: no petrol claim, the electricity not used.
set session_replication_role = replica;
insert into public.vehicle_models (slug, make, model, model_year_from, model_year_to, powertrain, category,
  consumption_source, source_cycle, kwh_per_100km, co2_g_per_km, dataset_version, licence_note)
values ('fixture-electric', 'Fixture', 'Electric', 2015, 2030, 'bev', 'small_city', 'category', 'category', 22.5, 0,
  'fixture', 'Fictitious test row.');
insert into public.vehicles (owner_id, vehicle_model_id, model_year, colour, plate, is_default)
select p.user_id, m.id, 2020, 'white', 'X700007', true
from tests.personas as p, public.vehicle_models as m where p.code = 'U-ACC' and m.slug = 'fixture-electric';
set session_replication_role = origin;
select results_eq($$select l_cf_per_100km, litres_avoided_ml, co2_avoided_g, money_saved_minor
    from pg_temp.frozen()$$,
  $$values (null::numeric(7,4), 0, 0, null::bigint)$$, 'no electricity price: no figure');
insert into public.electricity_prices (tier, period_month, price_lbp_per_kwh, source_url, status, reason, created_at)
select s.electricity_tier_default, date_trunc('month', now() - interval '40 days')::date, 20000,
  'https://prices.example.test/power', 'approved', 'A test row.', now() - interval '10 days'
from public.pricing_settings as s order by s.version desc limit 1;
select is((select money_saved_minor from pg_temp.frozen()), 51::bigint, 'half the electricity of 20.3 km');

insert into public.electricity_prices (tier, period_month, price_lbp_per_kwh, source_url, status, reason, created_at)
select s.electricity_tier_default, date_trunc('month', now() - interval '2 days')::date, 40000,
  'https://prices.example.test/power', 'superseded', 'A test row.', now() - interval '9 days'
from public.pricing_settings as s order by s.version desc limit 1;
select is((select money_saved_minor from pg_temp.frozen()), 102::bigint, 'a replaced electricity price still counts');
set session_replication_role = replica;
delete from public.vehicles where plate = 'X700007';
set session_replication_role = origin;

-- Half past midnight in Beirut is the day before in UTC: the table of the Beirut day counts.
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, reason)
select s.fuel_grade_default, 8535000, (now() at time zone 'Asia/Beirut')::date - 3, 'ipt',
  'https://prices.example.test/fuel', repeat('d', 64), 'superseded', now() - interval '6 days', 'A test row.'
from public.pricing_settings as s order by s.version desc limit 1;
select is((select money_saved_minor from pg_temp.frozen(false,
    ((now() at time zone 'Asia/Beirut')::date - 3 + time '00:30') at time zone 'Asia/Beirut')),
  341::bigint, 'the day of arrival is the day in Beirut');

insert into public.fx_rates (rate_lbp_per_usd, effective_on, source_url, status, reason, created_at)
values (179000, (now() - interval '6 days')::date, 'https://prices.example.test/rate', 'superseded', 'A test row.',
  now() - interval '6 days');
-- The table in force two days ago is the 8,535,000 one above: 0.716 L at 426,750 a litre.
select is((select money_saved_minor from pg_temp.frozen()), 170::bigint, 'a replaced rate still counts');

-- A fuel price frozen by the rules of the day, and rules that start after the arrival.
insert into public.pricing_settings (peak_factor, frozen_fuel_price_id, full_cost_usd_per_km, full_cost_source, reason,
  effective_from)
select 1.2, f.id, 0.4616, 'A test table.', 'A test version.', now() - interval '8 days'
-- The fixtures' rows carry the same made-up hash: the amount names this test's own.
from public.fuel_prices as f where f.raw_sha256 = repeat('a', 64) and f.price_lbp_per_20l = 2845000;
select results_eq($$select k, money_saved_minor from pg_temp.frozen(true)$$, $$values (1.200::numeric(5,3), 68::bigint)$$,
  'the frozen table and the factor of the day');
insert into public.pricing_settings (peak_factor, full_cost_usd_per_km, full_cost_source, reason, effective_from)
values (1.3, 0.4616, 'A test table.', 'A test version.', now() - interval '1 day');
select results_eq($$select k, money_saved_minor from pg_temp.frozen(true)$$, $$values (1.200::numeric(5,3), 68::bigint)$$,
  'later rules are not read');

select * from finish();
rollback;
