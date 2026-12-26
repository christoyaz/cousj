-- B70 part 2b, extra X3 (docs/design/x3-pricing-impact.md §3.2, §3.3): private.seat_price with a booking prices from
-- the rows that booking names, and an edit that changes a price input lowers each live seat's lock, never raises it.
-- The figures are golden G2's (04 §7.8: 380 for 1 paid seat, 230 for 2). Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(15);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- U-PIN's booking on T1, with no request, as a weekly renewal makes it.
create function pg_temp.book() returns void
language sql volatile as $$
  insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s,
    window_start_at, window_end_at, edit_seq_seen, leg_duration_s)
  select t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed', 'Jounieh highway exit', 660, t.departure_at,
    t.window_end_at, t.edit_seq, 660
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
$$;
create function pg_temp.seat() returns uuid
language sql stable as $$
  select b.id from public.bookings as b
  where b.trip_id = 'a2800000-0000-4000-8000-000000000001' and b.passenger_id = pg_temp.uid('U-PIN')
$$;
create function pg_temp.locked() returns bigint
language sql stable as $$ select b.price_locked_minor from public.bookings as b where b.id = pg_temp.seat() $$;
create function pg_temp.price(p_booking uuid) returns bigint
language sql stable as $$
  select q.amount_minor from private.seat_price('a2800000-0000-4000-8000-000000000001', 1, now(), p_booking) as q
$$;

update public.vehicle_models set l_per_100km = 15.6810 where slug = 'fixture-hatch';
update public.fuel_prices set status = 'superseded' where status = 'approved';
update public.fx_rates set status = 'superseded' where status = 'approved' and rate_lbp_per_usd = 90000;
select svc.ingest_fuel_price('2026-09-25', 2845000, 2863000, 2771000, repeat('c', 64));
update public.trips set base_distance_m = 20300, base_duration_s = 1320,
  vehicle_id = 'a5700000-0000-4000-8000-000000000001'
where id = 'a2800000-0000-4000-8000-000000000001';
update public.trips set peak_applied = true where id = 'a2800000-0000-4000-8000-000000000001';
update public.app_settings set value = 'true' where key = 'features.pricing';
select pg_temp.book();

select is(pg_temp.locked(), 230::bigint, 'the seat is locked at the price for two');

-- A new table at a tenth of the price supersedes the one the booking names.
update public.fuel_prices set status = 'superseded' where status = 'approved';
select svc.ingest_fuel_price('2026-10-02', 1500000, 1510000, 1480000, repeat('d', 64));
-- A fall that large is held for review: approved here, as an admin would.
update public.fuel_prices set status = 'approved', decided_at = now() where effective_on = '2026-10-02';
select ok(pg_temp.price(null) between 1 and 229, 'today''s table is far cheaper');
select is(pg_temp.price(pg_temp.seat()), 380::bigint, 'the seat is priced from its own rows, superseded or not');

insert into public.fx_rates (rate_lbp_per_usd, effective_on, source_url, status, reason)
values (200000, (now() at time zone 'Asia/Beirut')::date, 'https://prices.example.test/rate', 'approved', 'A test row.');
insert into public.pricing_settings (min_seat_minor, full_cost_usd_per_km, full_cost_source, reason)
values (500, 0.4616, 'A test table.', 'A test version.');
select is(pg_temp.price(pg_temp.seat()), 380::bigint, 'nor does a newer rate or rule move the booking''s price');

update public.trips set notes = 'At the gate' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.locked(), 230::bigint, 'an edit of no price input leaves the lock');
update public.trips set peak_applied = false where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.locked(), 230::bigint, 'a newer, cheaper table is not passed on by an edit');
update public.trips set price_mode = 'lowered', price_cap_minor = 200
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.locked(), 200::bigint, 'the driver lowers the price: the lock follows');
update public.trips set price_mode = 'auto', price_cap_minor = null where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.locked(), 200::bigint, 'and never rises again');

update public.trips set price_mode = 'free' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.locked(), 0::bigint, 'the driver makes it free: every live seat is free');

update public.trips set price_mode = 'auto' where id = 'a2800000-0000-4000-8000-000000000001';
delete from public.bookings where id = pg_temp.seat();
select pg_temp.book();

-- The car becomes electric: the booking names no tariff, so the one in force when the seat was confirmed is read, a
-- superseded one included, and not a later one.
insert into public.electricity_prices (tier, period_month, price_lbp_per_kwh, source_url, status, reason, created_at)
select s.electricity_tier_default, date '2026-09-01', 40000, 'https://prices.example.test/power', 'approved',
  'A test row.', now() - interval '1 day'
from public.pricing_settings as s order by s.version limit 1;
update public.electricity_prices set status = 'superseded' where status = 'approved';
insert into public.electricity_prices (tier, period_month, price_lbp_per_kwh, source_url, status, reason, created_at)
select s.electricity_tier_default, date '2026-10-01', 10000, 'https://prices.example.test/power', 'approved',
  'A test row.', now() + interval '1 day'
from public.pricing_settings as s order by s.version limit 1;
update public.vehicle_models set powertrain = 'bev', fuel_grade = null, l_per_100km = null, kwh_per_100km = 22.5
where slug = 'fixture-hatch';
create temp table ev as select q.* from private.seat_price('a2800000-0000-4000-8000-000000000001', 1, now(),
  pg_temp.seat()) as q;
select is((select breakdown ->> 'price_lbp_per_kwh' from ev), '40000', 'the tariff of the day the seat was confirmed');
update public.bookings set electricity_price_id = (select e.id from public.electricity_prices as e
  where e.price_lbp_per_kwh = 10000) where id = pg_temp.seat();
select is((select q.breakdown ->> 'price_lbp_per_kwh' from private.seat_price('a2800000-0000-4000-8000-000000000001', 1,
  now(), pg_temp.seat()) as q), '10000', 'a tariff the booking names is the one read');

-- The other price inputs of a live trip.
create temp table before_road as select pg_temp.locked() as lock;
update public.trips set base_distance_m = 2000 where id = 'a2800000-0000-4000-8000-000000000001';
select ok(pg_temp.locked() < (select lock from before_road), 'a shorter road lowers the lock');
update public.trips set vehicle_id = null where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.locked(), 0::bigint, 'a trip left with no car is priced again');

update public.vehicle_models set powertrain = 'ice', fuel_grade = 'ron95', kwh_per_100km = null, l_per_100km = 15.6810
where slug = 'fixture-hatch';
update public.trips set vehicle_id = 'a5700000-0000-4000-8000-000000000001', base_distance_m = 20300
where id = 'a2800000-0000-4000-8000-000000000001';
delete from public.bookings where id = pg_temp.seat();
select pg_temp.book();
create temp table kept as select pg_temp.locked() as lock;
update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
update public.trips set price_mode = 'free' where id = 'a2800000-0000-4000-8000-000000000001';
select ok((select lock from kept) > 0 and pg_temp.locked() = (select lock from kept),
  'a trip that is over keeps its amounts');

select ok(not has_function_privilege('authenticated', 'private.seat_price(uuid, integer, timestamptz, uuid)', 'execute'),
  'no client calls it');
select * from finish();
rollback;
