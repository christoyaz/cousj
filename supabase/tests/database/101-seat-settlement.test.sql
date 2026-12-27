-- B70 part 2c, extra X3 (docs/design/x3-pricing-impact.md §3.3): what each seat cost is set when the trip stops.
-- Golden G2's figures (04 §7.8: 380 for one paid seat, 230 for two). Statuses are set as the owner, in the order
-- the arrival, the interruption and the dispute decisions write them. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(42);
set local search_path = "$user", public, extensions;

-- The two fault triggers are made once, first, and a fault is switched on and off by replacing its function: a
-- trigger made or dropped later locks its table while this test holds others, and deadlocks with a running job.
create or replace function public.cousj_test_divisor() returns trigger
language plpgsql as $$ begin return new; end; $$;
create or replace function public.cousj_test_boom() returns trigger
language plpgsql as $$ begin return new; end; $$;
create trigger cousj_test_divisor before update of final_paid_seats on public.trips
  for each row execute function public.cousj_test_divisor();
create trigger cousj_test_boom before update of price_final_minor on public.bookings
  for each row execute function public.cousj_test_boom();

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- A copy of T1 some days later, priced, with U-PIN (A) booked first, then U-INV (B), then U-ACC (C).
create function pg_temp.trip(p_n integer, p_seats integer default 2, p_distance integer default 20300) returns uuid
language plpgsql volatile as $$
declare
  v_id constant uuid := ('a2800000-0000-4000-8000-0000000001' || lpad(p_n::text, 2, '0'))::uuid;
  d constant interval := make_interval(days => 7 * p_n);
begin
  insert into public.trips (id, driver_id, campus_id, direction, home_pin, home_label, departure_at, latest_arrival_at,
    planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m, route_duration_s, route_version,
    base_distance_m, base_duration_s, vehicle_id, occurrence_date)
  select v_id, t.driver_id, t.campus_id, t.direction, t.home_pin, t.home_label, t.departure_at + d,
    t.latest_arrival_at + d, t.planned_arrival_at + d, t.window_end_at + d, 3, t.route_line, p_distance, 1320, 1, p_distance,
    1320, 'a5700000-0000-4000-8000-000000000001',
    ((t.departure_at + d) at time zone 'Asia/Beirut')::date
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set peak_applied = true where id = v_id;
  insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s,
    window_start_at, window_end_at, edit_seq_seen, leg_duration_s)
  select t.id, pg_temp.uid(s.code), t.driver_id, 'confirmed', 'Jounieh highway exit', 660, t.departure_at,
    t.window_end_at, t.edit_seq, 660
  from public.trips as t, (values (1, 'U-PIN'), (2, 'U-INV'), (3, 'U-ACC')) as s (n, code)
  where t.id = v_id and s.n <= p_seats order by s.n;
  return v_id;
end;
$$;
create function pg_temp.seat(p_n integer, p_code text) returns public.bookings
language sql stable as $$
  select b from public.bookings as b
  where b.trip_id = ('a2800000-0000-4000-8000-0000000001' || lpad(p_n::text, 2, '0'))::uuid
    and b.passenger_id = pg_temp.uid(p_code)
$$;
create function pg_temp.t(p_n integer) returns public.trips
language sql stable as $$
  select t from public.trips as t where t.id = ('a2800000-0000-4000-8000-0000000001' || lpad(p_n::text, 2, '0'))::uuid
$$;
create function pg_temp.set_seat(p_n integer, p_code text, p_status public.booking_status) returns void
language sql volatile as $$
  update public.bookings set status = p_status,
    status_before_dispute = case when p_status = 'disputed' then status end,
    cancelled_at = case when p_status in ('cancelled_by_driver', 'cancelled_by_system') then now() end
  where id = (pg_temp.seat(p_n, p_code)).id
$$;
create function pg_temp.set_trip(p_n integer, p_status public.trip_status) returns void
language sql volatile as $$
  update public.trips set status = p_status, cancelled_at = case when p_status = 'cancelled' then now() end
  where id = (pg_temp.t(p_n)).id
$$;
create function pg_temp.start(p_n integer) returns void
language sql volatile as $$
  select pg_temp.set_trip(p_n, 'boarding'); select pg_temp.set_trip(p_n, 'in_progress');
$$;
-- "A|B": each seat's final price, '-' for none.
create function pg_temp.finals(p_n integer) returns text
language sql stable as $$
  select coalesce((pg_temp.seat(p_n, 'U-PIN')).price_final_minor::text, '-') || '|'
    || coalesce((pg_temp.seat(p_n, 'U-INV')).price_final_minor::text, '-')
$$;

update public.vehicle_models set l_per_100km = 15.6810 where slug = 'fixture-hatch';
update public.fuel_prices set status = 'superseded' where status = 'approved';
update public.fx_rates set status = 'superseded' where status = 'approved' and rate_lbp_per_usd = 90000;
select svc.ingest_fuel_price('2026-09-25', 2845000, 2863000, 2771000, repeat('c', 64));
update public.app_settings set value = 'true' where key = 'features.pricing';

-- Both ride: two share the cost.
select pg_temp.trip(1);
select is((pg_temp.seat(1, 'U-PIN')).price_locked_minor || '|' || (pg_temp.seat(1, 'U-INV')).price_locked_minor,
  '380|230', 'the locks: one rider, then two');
select pg_temp.start(1);
select pg_temp.set_seat(1, 'U-PIN', 'completed');
select pg_temp.set_seat(1, 'U-INV', 'completed');
select pg_temp.set_trip(1, 'arrived');
select is(pg_temp.finals(1), '230|230', 'arrival: each pays the price of two');
select is((pg_temp.t(1)).final_paid_seats || '|' || (pg_temp.t(1)).settle_l_per_100km, '2|15.6810',
  'the divisor and the car figure are kept');

-- One rides, one is disputed at arrival: the disputed seat is in the divisor.
select pg_temp.trip(2);
select pg_temp.start(2);
select pg_temp.set_seat(2, 'U-PIN', 'completed');
select pg_temp.set_seat(2, 'U-INV', 'disputed');
select pg_temp.set_trip(2, 'arrived');
select is(pg_temp.finals(2), '230|-', 'a disputed seat waits, and still shares');
-- The driver changes the car, then drops it, before the decision.
update public.trips set vehicle_id = null where id = (pg_temp.t(2)).id;
select pg_temp.set_seat(2, 'U-INV', 'completed');
select is(pg_temp.finals(2), '230|230', 'decided as ridden: the figures of the stop, not the car now');

select pg_temp.trip(3);
select pg_temp.start(3);
select pg_temp.set_seat(3, 'U-PIN', 'completed');
select pg_temp.set_seat(3, 'U-INV', 'disputed');
select pg_temp.set_trip(3, 'arrived');
select pg_temp.set_seat(3, 'U-INV', 'driver_no_show');
select is(pg_temp.finals(3), '230|-', 'decided as not ridden: the other keeps the price of two');
select pg_temp.set_seat(3, 'U-INV', 'disputed');
select pg_temp.set_seat(3, 'U-INV', 'no_show');
select is(pg_temp.finals(3), '230|230', 'a passenger no-show pays');

-- A contest after arrival.
select pg_temp.set_seat(1, 'U-PIN', 'disputed');
select is(pg_temp.finals(1), '230|230', 'an open contest leaves the amount');
select pg_temp.set_seat(1, 'U-PIN', 'completed');
select is(pg_temp.finals(1), '230|230', 'kept when the seat was ridden');
select pg_temp.set_seat(1, 'U-PIN', 'disputed');
select pg_temp.set_seat(1, 'U-PIN', 'cancelled_by_system');
select is(pg_temp.finals(1), '-|230', 'cleared when it was not, and the other seat does not move');

-- A rider alone, disputed, decided as ridden.
select pg_temp.trip(4, 1);
select pg_temp.start(4);
select pg_temp.set_seat(4, 'U-PIN', 'disputed');
select pg_temp.set_trip(4, 'arrived');
select pg_temp.set_seat(4, 'U-PIN', 'completed');
select is((pg_temp.seat(4, 'U-PIN')).price_final_minor, 380::bigint, 'alone: the price of one');

-- A seat the divisor never counted: a driver no-show at arrival, contested and decided as ridden.
select pg_temp.trip(5);
select pg_temp.start(5);
select pg_temp.set_seat(5, 'U-PIN', 'completed');
select pg_temp.set_seat(5, 'U-INV', 'driver_no_show');
select pg_temp.set_trip(5, 'arrived');
select is(pg_temp.finals(5), '380|-', 'the one rider pays the price of one');
select pg_temp.set_seat(5, 'U-INV', 'disputed');
select pg_temp.set_seat(5, 'U-INV', 'completed');
-- Energy cost 576.8 cents, 380 taken: 196.8 left, rounded down to the 5-cent step.
select is((pg_temp.seat(5, 'U-INV')).price_final_minor, 195::bigint,
  'the late seat takes at most what the energy cost leaves');
select is((pg_temp.t(5)).final_paid_seats, 1::smallint, 'the divisor does not move');

-- Nobody counted at arrival, then one contests: the divisor is set then, on the kept car figures.
select pg_temp.trip(6);
select pg_temp.start(6);
select pg_temp.set_seat(6, 'U-PIN', 'driver_no_show');
select pg_temp.set_seat(6, 'U-INV', 'driver_no_show');
select pg_temp.set_trip(6, 'arrived');
select is((pg_temp.t(6)).final_paid_seats || '|' || (pg_temp.t(6)).settle_l_per_100km, '0|15.6810',
  'a zero divisor still keeps the car figure');
update public.trips set vehicle_id = null where id = (pg_temp.t(6)).id;
select pg_temp.set_seat(6, 'U-PIN', 'disputed');
select pg_temp.set_seat(6, 'U-PIN', 'completed');
select is((pg_temp.t(6)).final_paid_seats || '|' || pg_temp.finals(6), '1|380|-', 'set at the decision');

-- A decision before the trip stops settles nothing: the arrival does.
select pg_temp.trip(7);
select pg_temp.start(7);
select pg_temp.set_seat(7, 'U-PIN', 'disputed');
select pg_temp.set_seat(7, 'U-PIN', 'completed');
select is(pg_temp.finals(7) || '|' || coalesce((pg_temp.t(7)).final_paid_seats::text, '-'), '-|-|-',
  'nothing before the trip stops');

-- An interruption: cancelled is written first, the seats after it, and it settles at commit.
select pg_temp.trip(8);
select pg_temp.start(8);
select pg_temp.set_seat(8, 'U-PIN', 'completed');
select pg_temp.set_trip(8, 'cancelled');
select pg_temp.set_seat(8, 'U-INV', 'disputed');
select is(pg_temp.finals(8), '-|-', 'not before the seats are left as they end');
set constraints all immediate;
set constraints all deferred;
select is(pg_temp.finals(8), '230|-', 'a breakdown: the disputed seat shares');
select pg_temp.trip(9);
select pg_temp.start(9);
select pg_temp.set_seat(9, 'U-PIN', 'completed');
select pg_temp.set_trip(9, 'cancelled');
select pg_temp.set_seat(9, 'U-INV', 'cancelled_by_driver');
set constraints all immediate;
set constraints all deferred;
select is(pg_temp.finals(9), '380|-', 'another reason: the cancelled seat does not share');

-- A fault in one seat never blocks the arrival or the other seat.
create or replace function public.cousj_test_boom() returns trigger
language plpgsql as $$
begin
  if new.passenger_id = (select p.user_id from tests.personas as p where p.code = 'U-INV') then
    raise exception 'boom';
  end if;
  return new;
end;
$$;
select pg_temp.trip(10);
select pg_temp.start(10);
select pg_temp.set_seat(10, 'U-PIN', 'completed');
select pg_temp.set_seat(10, 'U-INV', 'completed');
delete from public.notifications where type = 'staff.settlement_failed';
select pg_temp.set_trip(10, 'arrived');
select is((pg_temp.t(10)).status::text || '|' || pg_temp.finals(10), 'arrived|230|-', 'the trip arrives');
select is((select count(*)::integer from public.notifications as n where n.type = 'staff.settlement_failed'), 1,
  'one alert to the one admin');
select is((select n.ctx ->> 'booking_id' from public.notifications as n where n.type = 'staff.settlement_failed'),
  (pg_temp.seat(10, 'U-INV')).id::text, 'it names the seat');
create or replace function public.cousj_test_boom() returns trigger
language plpgsql as $$ begin return new; end; $$;

-- Golden G5 (04 §7.8: a 3,000 m trip, 100, 65 and 45; ceiling 138, energy cost 85). A rode, B waits for a decision,
-- C was a driver no-show and contests: B's share is held back, whichever is decided first.
create function pg_temp.final(p_n integer, p_code text) returns bigint
language sql stable as $$ select (pg_temp.seat(p_n, p_code)).price_final_minor $$;
create function pg_temp.total(p_n integer) returns bigint
language sql stable as $$
  select sum(b.price_final_minor)::bigint from public.bookings as b where b.trip_id = (pg_temp.t(p_n)).id
$$;
create function pg_temp.g5(p_n integer) returns void
language sql volatile as $$
  select pg_temp.trip(p_n, 3, 3000);
  select pg_temp.start(p_n);
  select pg_temp.set_seat(p_n, 'U-PIN', 'completed');
  select pg_temp.set_seat(p_n, 'U-INV', 'disputed');
  select pg_temp.set_seat(p_n, 'U-ACC', 'driver_no_show');
  select pg_temp.set_trip(p_n, 'arrived');
$$;
select pg_temp.g5(12);
select pg_temp.set_seat(12, 'U-ACC', 'disputed');
select pg_temp.set_seat(12, 'U-ACC', 'completed');
select is(pg_temp.final(12, 'U-ACC'), 0::bigint, 'G5: nothing is left while another seat still has its share to come');
select pg_temp.set_seat(12, 'U-INV', 'completed');
select is(pg_temp.total(12), 130::bigint, 'G5: the total stays under the ceiling');
select pg_temp.g5(13);
select pg_temp.set_seat(13, 'U-INV', 'completed');
select pg_temp.set_seat(13, 'U-ACC', 'disputed');
select pg_temp.set_seat(13, 'U-ACC', 'completed');
select is(pg_temp.total(13), 130::bigint, 'G5: the same in the other order');
-- A counted seat cleared, its room taken, then contested again.
select pg_temp.g5(14);
select pg_temp.set_seat(14, 'U-INV', 'driver_no_show');
select pg_temp.set_seat(14, 'U-ACC', 'disputed');
select pg_temp.set_seat(14, 'U-ACC', 'completed');
select pg_temp.set_seat(14, 'U-INV', 'disputed');
select pg_temp.set_seat(14, 'U-INV', 'no_show');
select is(pg_temp.final(14, 'U-INV') || '|' || pg_temp.total(14), '20|130',
  'the bound holds for a counted seat too: only what is left');

-- Golden G1 (04 §7.8: 165 and 100; ceiling 937, energy cost about 253).
update public.vehicle_models set l_per_100km = 6.8796 where slug = 'fixture-hatch';
select pg_temp.trip(15);
select pg_temp.start(15);
select pg_temp.set_seat(15, 'U-PIN', 'completed');
select pg_temp.set_seat(15, 'U-INV', 'disputed');
select pg_temp.set_trip(15, 'arrived');
select pg_temp.set_seat(15, 'U-INV', 'completed');
select is(pg_temp.finals(15), '100|100', 'G1: one ridden and one disputed both pay the price of two');
select pg_temp.trip(16);
select pg_temp.start(16);
select pg_temp.set_seat(16, 'U-PIN', 'completed');
select pg_temp.set_seat(16, 'U-INV', 'driver_no_show');
select pg_temp.set_trip(16, 'arrived');
select pg_temp.set_seat(16, 'U-INV', 'disputed');
select pg_temp.set_seat(16, 'U-INV', 'completed');
select is(pg_temp.finals(16), '165|85', 'G1: the seat never counted gets what the energy cost leaves');

-- An admin who decides is alerted too: private.emit would skip the acting member.
select pg_temp.trip(17);
select pg_temp.start(17);
select pg_temp.set_seat(17, 'U-PIN', 'completed');
select pg_temp.set_seat(17, 'U-INV', 'disputed');
select pg_temp.set_trip(17, 'arrived');
create or replace function public.cousj_test_boom() returns trigger
language plpgsql as $$
begin
  if new.passenger_id = (select p.user_id from tests.personas as p where p.code = 'U-INV') then
    raise exception 'boom';
  end if;
  return new;
end;
$$;
delete from public.notifications where type = 'staff.settlement_failed';
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('ADM'))::text, true);
select pg_temp.set_seat(17, 'U-INV', 'completed');
select is((select count(*)::integer from public.notifications as n where n.type = 'staff.settlement_failed'), 1,
  'the deciding admin gets the alert');
select is((select auth.uid()), pg_temp.uid('ADM'), 'and is still the one acting afterwards');
select set_config('request.jwt.claims', '', true);
create or replace function public.cousj_test_boom() returns trigger
language plpgsql as $$ begin return new; end; $$;

-- A dispute decided after an interruption.
update public.vehicle_models set l_per_100km = 15.6810 where slug = 'fixture-hatch';
select pg_temp.trip(19);
select pg_temp.start(19);
select pg_temp.set_seat(19, 'U-PIN', 'completed');
select pg_temp.set_trip(19, 'cancelled');
select pg_temp.set_seat(19, 'U-INV', 'disputed');
set constraints all immediate;
set constraints all deferred;
select pg_temp.set_seat(19, 'U-INV', 'completed');
select is(pg_temp.finals(19), '230|230', 'interrupted: the on-board seat settles at its decision');

-- A newer table between the stop and the decision: the booking's rows are read, and a kept amount stays.
select pg_temp.trip(18);
select pg_temp.start(18);
select pg_temp.set_seat(18, 'U-PIN', 'no_show');
select pg_temp.set_seat(18, 'U-INV', 'disputed');
select pg_temp.set_trip(18, 'arrived');
select is(pg_temp.finals(18), '230|-', 'a passenger no-show at arrival shares the cost and pays');
update public.fuel_prices set status = 'superseded' where status = 'approved';
select svc.ingest_fuel_price('2026-10-02', 2000000, 2012000, 1950000, repeat('d', 64));
update public.fuel_prices set status = 'approved', decided_at = now() where effective_on = '2026-10-02';
select pg_temp.set_seat(18, 'U-INV', 'completed');
select is(pg_temp.finals(18), '230|230', 'settled from the rows of the booking, not the newer table');
update public.app_settings set value = 'false' where key = 'features.pricing';
select pg_temp.set_seat(18, 'U-PIN', 'disputed');
select pg_temp.set_seat(18, 'U-PIN', 'no_show');
select is(pg_temp.finals(18), '230|230', 'a kept amount is not priced again');
update public.app_settings set value = 'true' where key = 'features.pricing';

-- A fault while the divisor is set never stops the arrival.
create or replace function public.cousj_test_divisor() returns trigger
language plpgsql as $$
begin
  raise exception 'boom';
end;
$$;
select pg_temp.trip(20);
select pg_temp.start(20);
select pg_temp.set_seat(20, 'U-PIN', 'completed');
select pg_temp.set_seat(20, 'U-INV', 'completed');
delete from public.notifications where type = 'staff.settlement_failed';
select pg_temp.set_trip(20, 'arrived');
select is((pg_temp.t(20)).status::text || '|' || pg_temp.finals(20), 'arrived|-|-', 'a divisor fault: the trip arrives');
select is((select count(*)::integer from public.notifications as n where n.type = 'staff.settlement_failed'), 2,
  'and each finished seat is alerted');
create or replace function public.cousj_test_divisor() returns trigger
language plpgsql as $$ begin return new; end; $$;

-- With pricing off every amount is zero, and nothing is raised.
update public.app_settings set value = 'false' where key = 'features.pricing';
select pg_temp.trip(11);
select pg_temp.start(11);
select pg_temp.set_seat(11, 'U-PIN', 'completed');
select pg_temp.set_seat(11, 'U-INV', 'completed');
select pg_temp.set_trip(11, 'arrived');
select is(pg_temp.finals(11), '0|0', 'switched off: free');

select ok(not has_table_privilege('authenticated', 'public.trips', 'select')
  and not has_column_privilege('authenticated', 'public.trips', 'settle_l_per_100km', 'select'),
  'no member reads the car figures kept on a trip');
select ok(has_column_privilege('authenticated', 'public.bookings', 'price_final_minor', 'select'),
  'the amount is read with the booking');
select ok(not has_function_privilege('authenticated', 'private.settle_trip_prices(uuid)', 'execute'),
  'no client settles');
select ok(not has_function_privilege('service_role', 'private.settle_trip_prices(uuid)', 'execute'),
  'nor the service role');
select * from finish();
rollback;
