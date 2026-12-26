-- B70 part 2c, extra X3 (docs/design/x3-pricing-impact.md §3.3): what each seat cost is set when the trip stops.
-- Golden G2's figures (04 §7.8: 380 for one paid seat, 230 for two). Statuses are set as the owner, in the order
-- the arrival, the interruption and the dispute decisions write them. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(28);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- A copy of T1 some days later, priced, with U-PIN (A) booked first and U-INV (B) second when p_seats is 2.
create function pg_temp.trip(p_n integer, p_seats integer default 2) returns uuid
language plpgsql volatile as $$
declare
  v_id constant uuid := ('a2800000-0000-4000-8000-0000000001' || lpad(p_n::text, 2, '0'))::uuid;
  d constant interval := make_interval(days => 7 * p_n);
begin
  insert into public.trips (id, driver_id, campus_id, direction, home_pin, home_label, departure_at, latest_arrival_at,
    planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m, route_duration_s, route_version,
    base_distance_m, base_duration_s, vehicle_id, occurrence_date)
  select v_id, t.driver_id, t.campus_id, t.direction, t.home_pin, t.home_label, t.departure_at + d,
    t.latest_arrival_at + d, t.planned_arrival_at + d, t.window_end_at + d, 3, t.route_line, 20300, 1320, 1, 20300,
    1320, 'a5700000-0000-4000-8000-000000000001',
    ((t.departure_at + d) at time zone 'Asia/Beirut')::date
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set peak_applied = true where id = v_id;
  insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s,
    window_start_at, window_end_at, edit_seq_seen, leg_duration_s)
  select t.id, pg_temp.uid(s.code), t.driver_id, 'confirmed', 'Jounieh highway exit', 660, t.departure_at,
    t.window_end_at, t.edit_seq, 660
  from public.trips as t, (values (1, 'U-PIN'), (2, 'U-INV')) as s (n, code)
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
create function public.cousj_test_boom() returns trigger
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
create trigger cousj_test_boom before update of price_final_minor on public.bookings
  for each row execute function public.cousj_test_boom();
select pg_temp.set_seat(10, 'U-PIN', 'completed');
select pg_temp.set_seat(10, 'U-INV', 'completed');
delete from public.notifications where type = 'staff.settlement_failed';
select pg_temp.set_trip(10, 'arrived');
select is((pg_temp.t(10)).status::text || '|' || pg_temp.finals(10), 'arrived|230|-', 'the trip arrives');
select is((select count(*)::integer from public.notifications as n where n.type = 'staff.settlement_failed'), 1,
  'one alert to the one admin');
select is((select n.ctx ->> 'booking_id' from public.notifications as n where n.type = 'staff.settlement_failed'),
  (pg_temp.seat(10, 'U-INV')).id::text, 'it names the seat');
drop trigger cousj_test_boom on public.bookings;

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
