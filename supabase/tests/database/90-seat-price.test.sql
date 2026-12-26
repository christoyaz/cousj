-- B70 part 1, extra X3's price of one seat (design 04 §7.1 to §7.4, §7.8; 03 §2; 08 §11): private.seat_price_for with
-- the golden cases G1 to G14 and L7, and private.peak_applies. The prices of G1 are the table of 25 Sep 2026 (04
-- §7.7.1); every other row is made up. The clock is now(), since the seeded rows are of the last reset. Everything
-- rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(66);
set local search_path = "$user", public, extensions;

create function pg_temp.pricing(p_on boolean) returns void
language sql volatile as $$
  update public.app_settings set value = to_jsonb(p_on) where key = 'features.pricing'
$$;
-- One table through the real ingest, which supersedes the last one.
create function pg_temp.table_of(p_day date, p95 bigint) returns text
language sql volatile as $$
  select svc.ingest_fuel_price(p_day, p95, p95 + 18000, p95 - 74000, repeat('c', 64)) ->> 'outcome'
$$;
create function pg_temp.price(p_n integer default 1, p_m integer default 20300, p_l numeric default 6.8796,
  p_kwh numeric default null, p_peak boolean default true, p_mode text default 'auto', p_cap bigint default null,
  p_review boolean default false, p_at timestamptz default now())
returns table (amount_minor bigint, currency char(3), fuel_price_id bigint, electricity_price_id bigint,
  fx_rate_id bigint, pricing_settings_version integer, breakdown jsonb)
language sql stable as $$
  select * from private.seat_price_for(p_m, p_l, p_kwh, p_review, p_peak, p_mode::public.price_mode, p_cap, p_n, p_at)
$$;
-- The four amounts of a golden row, for 1 to 4 paid seats, after its energy cost.
create function pg_temp.golden(p_m integer, p_l numeric, p_kwh numeric, p_peak boolean, p_mode text default 'auto',
  p_cap bigint default null) returns text
language sql stable as $$
  select concat(min(q.breakdown ->> 'energy_cost_lbp'), ': ', string_agg(q.amount_minor::text, ' ' order by n))
  from generate_series(1, 4) as n, pg_temp.price(n, p_m, p_l, p_kwh, p_peak, p_mode, p_cap) as q
$$;

-- 1. The switch: off (the seed), nothing is computed.
select is((select s.value from public.app_settings as s where s.key = 'features.pricing'), 'false'::jsonb,
  'features.pricing is off');
select results_eq('select * from pg_temp.price()',
  $$values (0::bigint, 'USD'::char(3), null::bigint, null::bigint, null::bigint, null::integer, '{}'::jsonb)$$,
  'with the switch off the price is 0, with no row read and no breakdown');
select pg_temp.pricing(true);

-- 2. No approved price: free, and it says why (04 §7.4, §7.9). The fixture's approved rows go first.
update public.fuel_prices set status = 'superseded' where status = 'approved';
update public.fx_rates set status = 'superseded' where status = 'approved' and rate_lbp_per_usd = 90000;
select is((select amount_minor || ' ' || (breakdown ->> 'unavailable') from pg_temp.price()), '0 no_fuel_price',
  'with only superseded, pending and refused fuel rows the seat is free');
select is(pg_temp.table_of('2026-09-25', 2845000), 'approved', 'the table of 25 Sep 2026 applies');

-- 3. The golden values (04 §7.8), to the cent (T-PRC-01)
select is(pg_temp.golden(20300, 6.8796, null, true), '226472: 165 100 100 100', 'G1');
select is(pg_temp.golden(20300, 15.6810, null, true), '516210: 380 230 160 125', 'G2');
select is(pg_temp.golden(20300, 6.8796, null, false), '198660: 145 100 100 100', 'G3');
select is(pg_temp.golden(20300, null, 22.5, true), '220340: 160 100 100 100', 'G4: no rush-hour factor for an electric car');
select is(pg_temp.golden(3000, 15.6810, null, true), '76287: 100 65 45 30', 'G5: the ceiling wins over the minimum (T-PRC-04)');
select is(pg_temp.golden(20300, 15.6810, null, true, 'lowered', 200), '516210: 200 200 160 125', 'G6: lowered');
select is(pg_temp.golden(20300, 6.8796, null, true, 'free'), ': 0 0 0 0', 'G7: free');
-- 04's 154,862 is the unrounded 235.2146 / 50 mpg; the four decimals it prints, which vehicle_models stores, give one
-- LBP more and the same cents.
select is(pg_temp.golden(20300, 235.2146 / 50, null, true), '154862: 115 100 100 100', 'G10');
select is(pg_temp.golden(20300, 4.7043, null, true), '154863: 115 100 100 100', 'G10 with the stored figure');
select is(pg_temp.golden(85000, 6.8796, null, false), '831829: 615 370 265 205', 'G11');
select is(pg_temp.golden(85000, 15.6810, null, true), '2161472: 1610 965 690 535', 'G12');
select is(pg_temp.golden(45000, 6.8796, null, false), '440380: 325 195 140 105', 'G13');
select is(pg_temp.golden(85000, null, 22.5, true), '922609: 685 410 290 225', 'G14');

-- 4. The driver's own price only lowers (T-PRC-02), and a car waiting for its review is priced at 7.7 at most.
select is((select amount_minor from pg_temp.price(p_mode => 'lowered', p_cap => 900)), 165::bigint,
  'a cap over the computed price does not raise it');
select is((select amount_minor from pg_temp.price(p_l => 15.6810, p_review => true)),
  185::bigint, 'a thirsty car under review is priced at 7.7 L/100 km');
select is((select amount_minor from pg_temp.price(p_review => true)), 165::bigint, 'a lower figure is kept');

-- 5. The rows a price names, and what "How is this calculated?" may show
select results_eq(
  $$select q.currency::text, f.price_lbp_per_20l, q.electricity_price_id, x.rate_lbp_per_usd, q.pricing_settings_version
    from pg_temp.price() as q join public.fuel_prices as f on f.id = q.fuel_price_id
    join public.fx_rates as x on x.id = q.fx_rate_id$$,
  $$values ('USD', 2845000::bigint, null::bigint, 89500.00, 1)$$, 'a petrol price names its fuel, rate and rules rows');
select results_eq(
  $$select q.fuel_price_id, e.price_lbp_per_kwh, e.tier::text from pg_temp.price(p_l => null, p_kwh => 22.5) as q
    join public.electricity_prices as e on e.id = q.electricity_price_id$$,
  $$values (null::bigint, 48241::bigint, 'urban_below_700m')$$, 'an electric one names the tariff below 700 m');
select is((select breakdown from pg_temp.price()),
  '{"distance_m": 20300, "energy_per_100km": 6.8796, "energy_unit": "l", "peak_factor": 1.14, "fuel_grade": "ron95",
    "price_lbp_per_20l": 2845000, "effective_on": "2026-09-25", "decision_no": null, "fx_lbp_per_usd": 89500,
    "energy_cost_lbp": 226472, "passengers": 1, "driver_weight": 0.5, "raw_minor": 168, "minimum_applied": false,
    "driver_mode": "auto"}'::jsonb, 'the breakdown of G1');
select is((select breakdown from pg_temp.price(p_n => 2, p_l => null, p_kwh => 22.5)),
  '{"distance_m": 20300, "energy_per_100km": 22.5, "energy_unit": "kwh", "peak_factor": 1, "price_lbp_per_kwh": 48241,
    "effective_on": "2026-08-01", "fx_lbp_per_usd": 89500, "energy_cost_lbp": 220340, "passengers": 2,
    "driver_weight": 0.5, "raw_minor": 98, "minimum_applied": true, "driver_mode": "auto"}'::jsonb, 'and of G4 for two');
select ok(not (select breakdown ->> 'minimum_applied' from pg_temp.price(p_n => 2, p_m => 3000, p_l => 15.681))::boolean,
  'where the hidden ceiling lowers a seat, the minimum is not said to apply');
select ok((select q.breakdown::text !~ 'ceiling|full_cost|cap' from pg_temp.price(p_n => 4, p_m => 3000, p_l => 15.681)
  as q), 'and nothing names the ceiling');

-- 6. Only an approved, decided row of a past or present day prices a trip (T-PRC-03). Each row below would win.
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, reason)
select x.grade::public.fuel_grade, 9000000, x.day::date, 'admin', 'https://prices.example.test/fuel', repeat('d', 64),
  x.status::public.price_status, x.decided, 'A test row.'
from (values ('ron95', '2026-10-01', 'superseded', now()), ('ron95', '2026-10-02', 'rejected', now()),
  ('ron95', '2026-10-03', 'pending', null), ('ron95', '2026-10-04', 'approved', now() + interval '1 hour'),
  ('ron98', '2026-10-05', 'approved', now())) as x (grade, day, status, decided);
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, reason)
values ('ron95', 9000000, (now() at time zone 'Asia/Beirut')::date + 1, 'admin', 'https://prices.example.test/fuel',
  repeat('d', 64), 'approved', now(), 'A test row.');
insert into public.electricity_prices (tier, period_month, price_lbp_per_kwh, source_url, status, reason)
select x.tier::public.electricity_tier, x.month, 400000, 'https://prices.example.test/power',
  x.status::public.price_status, 'A test row.'
from (values ('urban_below_700m', date '2026-09-01', 'superseded'), ('urban_below_700m', '2026-09-01', 'rejected'),
  ('urban_below_700m', '2026-09-01', 'pending'), ('rural_above_700m', '2026-09-01', 'approved'),
  ('urban_below_700m', (date_trunc('month', now()) + interval '2 months')::date, 'approved')) as x (tier, month, status);
insert into public.fx_rates (rate_lbp_per_usd, effective_on, source_url, status, reason)
select 1000, x.day, 'https://prices.example.test/rate', x.status::public.price_status, 'A test row.'
from (values (date '2026-10-01', 'superseded'), ('2026-10-01', 'rejected'), ('2026-10-01', 'pending'),
  ((now() at time zone 'Asia/Beirut')::date + 1, 'approved')) as x (day, status);
select is(pg_temp.golden(20300, 6.8796, null, true), '226472: 165 100 100 100',
  'no superseded, refused, waiting or future row is read, nor another grade');
select is(pg_temp.golden(20300, null, 22.5, true), '220340: 160 100 100 100', 'nor such a tariff, nor another tier');
-- Tomorrow's rate has had its test: after 23:00 in Beirut the "an hour from now" of test 35 is already tomorrow.
-- (Tomorrow's fuel price is superseded in section 7.)
update public.fx_rates set status = 'superseded' where status = 'approved' and rate_lbp_per_usd = 1000;

-- 7. A new table reprices what is not locked (G8, G9); the old table is not read again, even for an earlier time.
update public.fuel_prices set status = 'superseded' where status = 'approved' and price_lbp_per_20l = 9000000;
select is((select breakdown ->> 'unavailable' from pg_temp.price(p_at => now() - interval '1 second')),
  'no_fuel_price', 'a price is not read before it was decided');
select is(pg_temp.table_of('2026-09-27', 2900000), 'approved', 'a dearer table applies');
select is(pg_temp.golden(20300, 6.8796, null, true), '230851: 170 100 100 100', 'G8');
select is(pg_temp.table_of('2026-09-28', 2700000), 'approved', 'and a cheaper one');
select is(pg_temp.golden(20300, 6.8796, null, true), '214930: 160 100 100 100', 'G9');

-- 8. A new version of the rules: in force from its date, and its frozen fuel price
create function pg_temp.version(p_over jsonb) returns void
language plpgsql volatile as $$
begin
  insert into public.pricing_settings (effective_from, driver_weight, min_seat_minor, frozen_fuel_price_id,
    full_cost_usd_per_km, full_cost_source, reason)
  values (coalesce((p_over ->> 'from')::timestamptz, now()), coalesce((p_over ->> 'w')::numeric, 0.5),
    coalesce((p_over ->> 'm')::bigint, 100), (p_over ->> 'frozen')::bigint, 0.4616, 'A test table.', 'A test version.');
end;
$$;
select pg_temp.version(jsonb_build_object('w', 1, 'from', now() + interval '1 hour'));
select is((select amount_minor from pg_temp.price()), 160::bigint, 'a version of later is not in force');
select is((select amount_minor from pg_temp.price(p_at => now() + interval '1 hour')), 120::bigint, 'and is from its time');
select pg_temp.version('{"m": 200}');
select is((select amount_minor from pg_temp.price()), 200::bigint, 'the highest version in force counts');
select pg_temp.version(jsonb_build_object('frozen', (select f.id from public.fuel_prices as f
  where f.grade = 'ron95' and f.price_lbp_per_20l = 2700000)));
select is((select amount_minor from pg_temp.price()), 160::bigint, 'a frozen price that is approved is used');
select is(pg_temp.table_of('2026-09-29', 2900000), 'approved', 'a table comes during the freeze');
select is((select f.status::text from public.fuel_prices as f where f.id = (select s.frozen_fuel_price_id
  from public.pricing_settings as s order by s.version desc limit 1)), 'superseded', 'which supersedes the frozen row');
select is((select amount_minor from pg_temp.price()), 160::bigint, 'the freeze keeps its value (04 §7.4, 08 PR-3)');
-- A freeze on a row that was never approved gives no price, neither that row's nor the latest one's.
select pg_temp.version(jsonb_build_object('frozen', (select min(f.id) from public.fuel_prices as f
  where f.grade = 'ron95' and f.status = 'rejected' and f.price_lbp_per_20l = 9000000)));
select is((select amount_minor || ' ' || (breakdown ->> 'unavailable') from pg_temp.price()), '0 no_fuel_price',
  'a frozen row that was refused never prices');
select pg_temp.version(jsonb_build_object('frozen', (select min(f.id) from public.fuel_prices as f
  where f.grade = 'ron95' and f.status = 'pending' and f.price_lbp_per_20l = 9000000)));
select is((select amount_minor || ' ' || (breakdown ->> 'unavailable') from pg_temp.price()), '0 no_fuel_price',
  'nor does a frozen row that still waits');
select pg_temp.version('{}');
select is((select amount_minor from pg_temp.price()), 170::bigint, 'a version without a freeze reads the new table');

-- 9. Two properties over many costs (04 §7.1, §7.10)
select is((select count(*)::integer from (
    select l, n, q.amount_minor * n as total, lag(q.amount_minor * n) over (partition by l order by n) as before
    from (select 0.07 + 0.1 * i as l from generate_series(0, 281) as i) as c, generate_series(1, 4) as n,
      pg_temp.price(n, 100000, c.l, null, false) as q) as t where t.total is null or t.total < t.before), 0,
  'from about 10,000 to 4,000,000 LBP the driver never gets less when a passenger joins');
select is((select count(*)::integer from generate_series(50, 12000, 50) as d, generate_series(1, 4) as n,
    pg_temp.price(n, d, 15.6810) as q
  where q.amount_minor is null or q.amount_minor * n > d * 0.04616 or q.amount_minor % 5 <> 0 or q.amount_minor < 0), 0,
  'on short trips no total passes the full cost, and each seat is a multiple of 5 cents');
select is((select amount_minor from pg_temp.price(p_m => 0)), 0::bigint, 'a trip of no distance costs nothing');

-- 10. What is missing or wrong
update public.electricity_prices set status = 'superseded' where status = 'approved';
select is((select amount_minor || ' ' || (breakdown ->> 'unavailable') from pg_temp.price(p_l => null, p_kwh => 22.5)),
  '0 no_electricity_price', 'L7: no tariff, no price for an electric car');
select is((select amount_minor from pg_temp.price()), 170::bigint, 'which a petrol car does not need');
update public.fx_rates set status = 'superseded' where status = 'approved';
select is((select amount_minor || ' ' || (breakdown ->> 'unavailable') from pg_temp.price()), '0 no_fx_rate',
  'without an exchange rate the seat is free');
select is((select amount_minor || ' ' || (breakdown ->> 'unavailable') from pg_temp.price(p_m => null)), '0 no_distance',
  'and so it is without a distance');
select throws_ok(format('select * from pg_temp.price(%s)', x.args), 'PT400', 'invalid_input', x.what)
from (values ('p_n => 0', 'no paid seat'), ('p_n => null', 'an unknown number of seats'),
  ('p_kwh => 22.5', 'a car with both figures'), ('p_l => 0', 'a car that uses nothing'),
  ($$p_l => 'NaN'$$, 'a figure that is no number'), ($$p_mode => 'lowered'$$, 'a lowered price without its cap'),
  ('p_cap => 100', 'a cap on an automatic price'), ('p_m => -1', 'a negative distance'),
  ($$p_mode => 'lowered', p_cap => -1$$, 'a negative cap')) as x (args, what);
-- A free trip needs no car, and a car without any figure only makes the seat free.
select is((select amount_minor || ' ' || (breakdown ->> 'driver_mode') || ' ' || (breakdown ? 'unavailable')
  from pg_temp.price(p_l => null, p_mode => 'free')), '0 free false', 'a free trip asks nothing of the car');
select is((select amount_minor || ' ' || (breakdown ->> 'unavailable') from pg_temp.price(p_l => null)),
  '0 no_vehicle', 'no consumption figure at all: the seat is free and says why');

-- 11. Rush hour (04 §7.1). Kaslik exit is in the region; Mon 5 Jul 2027 is a summer-time Monday and no holiday.
create function pg_temp.peak(p_time text, p_minutes integer default 25, p_lng double precision default 35.62)
returns boolean language sql stable as $$
  select private.peak_applies(extensions.st_setsrid(extensions.st_makepoint(p_lng, 33.98), 4326)::extensions.geography,
    (select c.id from public.campuses as c where c.code = 'CST'), p_time::timestamp at time zone 'Asia/Beirut',
    p_minutes * 60)
$$;
update public.app_settings set value = '{"windows": [], "otherwise": 1.5}' where key = 'eta.tod_factors';
insert into public.pricing_settings (peak_region, full_cost_usd_per_km, full_cost_source, reason)
select s.peak_region, 0.4616, 'A test table.', 'A test version.' from public.pricing_settings as s where s.version = 1;
select is((select string_agg(pg_temp.peak(t)::text, ' ' order by n) from unnest(array['2027-07-05 07:30',
    '2027-07-05 05:52', '2027-07-05 05:53', '2027-07-05 09:29', '2027-07-05 09:30', '2027-07-05 15:30', '2027-07-05 19:00',
    '2027-07-03 07:30']) with ordinality as x (t, n)), 'true false true true false true false false',
  'a window counts from its start (reached at 1.5 times 25 minutes) to its end, Monday to Friday');
select ok(not pg_temp.peak('2027-07-05 07:30', 25, 35.85), 'a home pin outside the region has no rush hour');
insert into public.holidays (local_date, campus_id, name, kind)
values ('2027-07-05', null, 'A test holiday', 'public');
select ok(not pg_temp.peak('2027-07-05 07:30'), 'nor has a holiday');
select ok(pg_temp.peak('2027-07-05 23:59', 400), 'a drive over midnight meets the next day''s window');
select throws_ok($$select pg_temp.peak('2027-07-06 07:30', -1)$$, 'PT400', 'invalid_input', 'a negative duration');

select * from finish();
rollback;
