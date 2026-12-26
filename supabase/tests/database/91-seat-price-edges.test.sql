-- B70 part 1, the edges of private.seat_price_for and private.peak_applies (design 04 §7.1, §7.4): which row is the
-- latest, what was already known at p_at, the Beirut date, and the boundaries. Every row here is made up and its day
-- is far ahead, so the seed's rows never win. Everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(13);
set local search_path = "$user", public, extensions;

update public.app_settings set value = 'true' where key = 'features.pricing';
-- 22:30 UTC on 30 Jun 2030 is already 1 Jul in Beirut: every newest row below is dated that day.
create function pg_temp.price(p_l numeric default 4.75, p_kwh numeric default null, p_review boolean default false,
  p_at timestamptz default '2030-06-30 22:30:00+00')
returns table (amount_minor bigint, fuel_price_id bigint, breakdown jsonb)
language sql stable as $$
  select q.amount_minor, q.fuel_price_id, q.breakdown from private.seat_price_for(20300, p_l, p_kwh, p_review, false,
    'auto', null, 1, p_at) as q
$$;
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, created_at, reason)
select 'ron95', x.price, x.day, 'admin', 'https://prices.example.test/fuel', repeat('e', 64), 'approved', now(), now(),
  'A test row.'
from (values (2845000, date '2030-07-01'), (5000000, date '2030-06-01')) as x (price, day);
insert into public.fx_rates (rate_lbp_per_usd, effective_on, source_url, status, reason, created_at)
select x.rate, x.day, 'https://prices.example.test/rate', 'approved', 'A test row.', x.made
from (values (89600, date '2030-06-30', now()), (50000, date '2030-05-01', now()),
  -- Entered after p_at: not known yet.
  (1000, date '2030-07-01', timestamptz '2030-07-02 00:00:00+00')) as x (rate, day, made);
insert into public.electricity_prices (tier, period_month, price_lbp_per_kwh, source_url, status, reason, created_at)
select 'urban_below_700m', x.month, x.price, 'https://prices.example.test/power', 'approved', 'A test row.', x.made
from (values (date '2030-07-01', 48241, now()), (date '2030-05-01', 90000, now()),
  (date '2030-06-01', 400000, timestamptz '2030-07-02 00:00:00+00')) as x (month, price, made);

-- 1. The newest row in force, by its own date, on the day it is in Beirut
select is((select breakdown ->> 'price_lbp_per_20l' from pg_temp.price()), '2845000',
  'the newest fuel table, already in force on the Beirut date');
select is((select breakdown ->> 'fx_lbp_per_usd' from pg_temp.price()), '89600.00',
  'the newest exchange rate that was entered by then');
select is((select breakdown ->> 'price_lbp_per_kwh' from pg_temp.price(null, 22.5)), '48241',
  'the newest tariff that was entered by then, for the Beirut month');
select is((select breakdown ->> 'price_lbp_per_kwh' from pg_temp.price(null, 22.5,
  p_at => '2030-06-30 20:00:00+00')), '90000',
  'an hour before midnight in Beirut: June''s tariff is not entered yet, so May''s');

-- 2. Exactly the minimum is not "the minimum applied": the raw share is 102 cents, rounded down to 100.
select is((select amount_minor || ' ' || (breakdown ->> 'raw_minor') || ' ' || (breakdown ->> 'minimum_applied')
  from pg_temp.price()), '100 102 false', 'a share that rounds to the minimum needed no minimum');

-- 3. A car whose review state is unknown is capped like one that waits for it (08 §11).
select is((select breakdown ->> 'energy_per_100km' from pg_temp.price(15.6810, p_review => null)), '7.7000',
  'an unknown review state applies the cap');

-- 4. A rush-hour window reached exactly at its start counts, and one ending exactly at its end does not.
create function pg_temp.peak(p_time text, p_seconds integer, p_at timestamptz default now()) returns boolean
language sql stable as $$
  select private.peak_applies(extensions.st_setsrid(extensions.st_makepoint(35.62, 33.98), 4326)::extensions.geography,
    (select c.id from public.campuses as c where c.code = 'CST'), p_time::timestamp at time zone 'Asia/Beirut',
    p_seconds, p_at)
$$;
update public.app_settings set value = '{"windows": [], "otherwise": 1.0}' where key = 'eta.tod_factors';
select ok(pg_temp.peak('2027-07-05 06:00', 1800), 'a drive that ends as the window starts is in it');
select ok(not pg_temp.peak('2027-07-05 09:30', 1800), 'a drive that starts as the window ends is not');

-- 5. Sunday is day 7, and a version of the rules counts from its date for rush hour too.
insert into public.pricing_settings (effective_from, peak_windows, full_cost_usd_per_km, full_cost_source, reason)
values (now() + interval '1 hour', '[{"days": [7], "start": "10:00", "end": "11:00"}]', 0.4616, 'A test table.',
  'A test version.');
select ok(not pg_temp.peak('2027-07-04 10:15', 600), 'a version of later does not set the windows yet');
select ok(pg_temp.peak('2027-07-04 10:15', 600, now() + interval '1 hour'), 'and does from its time: a Sunday window');
select ok(not pg_temp.peak('2027-07-05 10:15', 600, now() + interval '1 hour'), 'which a Monday does not meet');


-- 6. The session's time zone changes nothing: Cairo skips midnight on 30 Apr 2027.
set local time zone 'Africa/Cairo';
select ok(pg_temp.peak('2027-04-30 06:45', 1500), 'a morning drive meets the window in another session time zone');
select ok(not pg_temp.peak('2027-04-30 09:45', 1500), 'and one after the window still does not');

select * from finish();
rollback;
