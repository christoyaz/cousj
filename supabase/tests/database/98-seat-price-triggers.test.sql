-- B70 part 2a, extra X3 (docs/design/x3-pricing-impact.md §3): private.seat_price reads a trip and its car, and
-- triggers keep the price a passenger was shown on the request and the locked price, with the rows it came from, on
-- the booking. peak_applied is frozen on the trip when its time or pin is written. The car and figures are those of
-- golden G2 (04 §7.8: 380 230 160 125 for 1 to 4 paid seats). Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(22);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.price(p_n integer) returns bigint
language sql stable as $$
  select q.amount_minor from private.seat_price('a2800000-0000-4000-8000-000000000001', p_n) as q
$$;
-- A new pending request of a persona on T1; what the trigger kept on it. A client's own figure is given to show it is
-- never taken.
create function pg_temp.ask(p_code text) returns bigint
language sql volatile as $$
  delete from public.ride_requests where passenger_id = pg_temp.uid(p_code) and status = 'pending';
  insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, status,
    expires_at, price_seen_minor)
  select 'request', t.id, pg_temp.uid(p_code), t.driver_id, 'occurrence', 'SRID=4326;POINT(35.6176 33.9708)',
    'Jounieh highway exit', 'pending', now() + interval '1 hour', 1
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
  returning price_seen_minor
$$;
-- A booking of a persona on T1, from their pending request when they have one.
create function pg_temp.book(p_code text) returns public.bookings
language sql volatile as $$
  insert into public.bookings (trip_id, passenger_id, driver_id, ride_request_id, status, pickup_label,
    pickup_offset_s, window_start_at, window_end_at, edit_seq_seen, leg_duration_s, price_locked_minor)
  select t.id, pg_temp.uid(p_code), t.driver_id,
    (select r.id from public.ride_requests as r where r.passenger_id = pg_temp.uid(p_code) and r.status = 'pending'),
    'confirmed', 'Jounieh highway exit', 660, t.departure_at, t.window_end_at, t.edit_seq, 660, 1
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
  returning *
$$;
create function pg_temp.unbook(p_code text) returns void
language sql volatile as $$
  delete from public.bookings where passenger_id = pg_temp.uid(p_code)
$$;

update public.vehicle_models set l_per_100km = 15.6810 where slug = 'fixture-hatch';
update public.fuel_prices set status = 'superseded' where status = 'approved';
update public.fx_rates set status = 'superseded' where status = 'approved' and rate_lbp_per_usd = 90000;
select svc.ingest_fuel_price('2026-09-25', 2845000, 2863000, 2771000, repeat('c', 64));
update public.trips set base_distance_m = 20300, base_duration_s = 1320,
  vehicle_id = 'a5700000-0000-4000-8000-000000000001'
where id = 'a2800000-0000-4000-8000-000000000001';
-- Set apart: writing the duration above froze the rush hour of the fixture's own day, which moves with today.
update public.trips set peak_applied = true where id = 'a2800000-0000-4000-8000-000000000001';

-- 1. The switch off: everything kept is 0, never null, so it stays free.
select is(pg_temp.ask('U-REQ'), 0::bigint, 'flag off: a request keeps 0, not the figure given');
select is((select b.price_locked_minor from pg_temp.book('U-PIN') as b), 0::bigint, 'flag off: a booking locks 0');
select pg_temp.unbook('U-PIN');
update public.app_settings set value = 'true' where key = 'features.pricing';

-- 2. seat_price reads the trip's distance, rush hour, choice and car.
select is(pg_temp.price(1) || ' ' || pg_temp.price(2), '380 230', 'G2 for 1 and 2 paid seats');

-- 3. T1 has one confirmed seat (U-ACC): a newcomer is shown the price for two.
select is(pg_temp.ask('U-REQ'), 230::bigint, 'a request keeps the price for the roster with them in it');
select is((select b.price_locked_minor || ' ' || (b.fuel_price_id is not null) || ' ' || (b.fx_rate_id is not null) || ' '
    || (b.pricing_settings_version is not null) || ' ' || (b.electricity_price_id is null)
  from pg_temp.book('U-REQ') as b), '230 true true true true', 'the booking locks it and names its rows');
select pg_temp.unbook('U-REQ');

-- 4. The lock is the lower of what was seen and today's.
select pg_temp.ask('U-REQ');
update public.ride_requests set price_seen_minor = 200 where passenger_id = pg_temp.uid('U-REQ') and status = 'pending';
select is((select b.price_locked_minor from pg_temp.book('U-REQ') as b), 200::bigint, 'seen lower than today: seen');
select pg_temp.unbook('U-REQ');
update public.ride_requests set price_seen_minor = 400 where passenger_id = pg_temp.uid('U-REQ') and status = 'pending';
select is((select b.price_locked_minor from pg_temp.book('U-REQ') as b), 230::bigint, 'today lower than seen: today');
select pg_temp.unbook('U-REQ');
update public.ride_requests set price_seen_minor = null where passenger_id = pg_temp.uid('U-REQ') and status = 'pending';
select is((select b.price_locked_minor from pg_temp.book('U-REQ') as b), 0::bigint,
  'a request from before the column was shown no price: free');
select pg_temp.unbook('U-REQ');
select is((select b.price_locked_minor from pg_temp.book('U-PIN') as b), 230::bigint,
  'a booking with no request (a weekly renewal) locks today''s price');
select pg_temp.unbook('U-PIN');

-- 5. The driver's choice.
update public.trips set price_mode = 'free' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.ask('U-REQ'), 0::bigint, 'a free trip');
update public.trips set price_mode = 'lowered', price_cap_minor = 200
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.ask('U-REQ'), 200::bigint, 'a lowered price');
select throws_ok($$update public.trips set price_mode = 'auto' where id = 'a2800000-0000-4000-8000-000000000001'$$,
  '23514', null, 'a cap without the lowered mode is refused');
update public.trips set price_mode = 'auto', price_cap_minor = null where id = 'a2800000-0000-4000-8000-000000000001';

-- 6. No car: free. A category's default model is priced as a car that waits for its review (at 7.7 at most).
update public.vehicle_models set is_category_default = false where category = 'small_city';
update public.vehicle_models set is_category_default = true where slug = 'fixture-hatch';
select is(pg_temp.price(1), (select q.amount_minor from private.seat_price_for(20300, 15.6810, null, true, true,
  'auto', null, 1) as q), 'a category default is capped like a car under review');
update public.trips set vehicle_id = null where id = 'a2800000-0000-4000-8000-000000000001';
select is((select q.amount_minor || ' ' || (q.breakdown ->> 'unavailable')
  from private.seat_price('a2800000-0000-4000-8000-000000000001', 1) as q), '0 no_vehicle', 'no car: free, and why');
select is((select count(*) from private.seat_price('a2800000-0000-4000-8000-0000000000ff', 1)), 0::bigint,
  'an unknown trip has no price');

-- 7. peak_applied is frozen when the time or the pin is written: next Monday 07:30 is rush hour, Sunday is not.
create function pg_temp.at_day(p_isodow integer) returns boolean
language sql volatile as $$
  update public.trips as t
  set departure_at = x.at, latest_arrival_at = x.at + interval '25 minutes',
    planned_arrival_at = x.at + interval '22 minutes', window_end_at = x.at + interval '55 minutes'
  from (select (d.day + time '07:30') at time zone 'Asia/Beirut' as at
        from (select (now() at time zone 'Asia/Beirut')::date + 7 as base) as b,
          lateral (select b.base + ((p_isodow - extract(isodow from b.base)::integer + 7) % 7) as day) as d) as x
  where t.id = 'a2800000-0000-4000-8000-000000000001'
  returning t.peak_applied
$$;
delete from public.holidays;
select is(pg_temp.at_day(7), false, 'Sunday: no rush hour');
select is(pg_temp.at_day(1), true, 'Monday 07:30: rush hour');
update public.trips set peak_applied = false, notes = 'x' where id = 'a2800000-0000-4000-8000-000000000001';
select is((select peak_applied from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), false,
  'another column''s change leaves it');

-- update_trip lists the time and the pin in every edit, a notes-only one too: the same values freeze nothing again.
update public.trips set departure_at = departure_at, home_pin = home_pin, base_duration_s = base_duration_s,
  notes = 'y'
where id = 'a2800000-0000-4000-8000-000000000001';
select is((select peak_applied from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), false,
  'the same time, pin and drive written again leave it');

-- 8. No client calls the price, and none reads the trip's choice or the request's figure from the table.
select ok(not has_function_privilege('authenticated', 'private.seat_price(uuid, integer, timestamptz, uuid)', 'execute')
  and not has_function_privilege('service_role', 'private.seat_price(uuid, integer, timestamptz, uuid)', 'execute'),
  'seat_price is the database''s own');
select ok(not has_column_privilege('authenticated', 'public.trips', 'price_mode', 'select')
  and not has_column_privilege('authenticated', 'public.trips', 'peak_applied', 'select'),
  'the trip''s price columns are not granted');
select ok(not has_column_privilege('authenticated', 'public.ride_requests', 'price_seen_minor', 'select'),
  'nor the figure a request was shown');

select * from finish();
rollback;
