-- B36, list_my_trips (05 M12, the M12 board): a finished drive keeps the passengers it carried. seats_booked goes
-- back down as seats are completed, so for an arrived or completed trip `passengers` counts the seats that rode
-- (completed or disputed) and seats_left uses the same count. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(6);
set local search_path = "$user", public, extensions;

create function pg_temp.counts(p_code text) returns text
language plpgsql as $$
declare v jsonb;
begin
  perform tests.authenticate_as(p_code);
  select e into v
  from jsonb_array_elements(public.list_my_trips(now() - interval '1 day', now(), 'all')) as e
  where e ->> 'trip_id' = 'a3700000-0000-4000-8000-0000000000d1';
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return concat_ws(' ', v ->> 'status', v ->> 'passengers', v ->> 'seats_left', v ->> 'seats_total');
end;
$$;

-- U-DRV's running trip, 2 h ago, with U-ACC and U-PAST on board and U-CXL's cancelled seat (never counted); ended by the server's own functions (BK-6, TR-6).
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, seats_booked, route_version, status)
select 'a3700000-0000-4000-8000-0000000000d1', ((now() - interval '2 hours') at time zone 'Asia/Beirut')::date,
  p.user_id, c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', now() - interval '2 hours',
  now() - interval '95 minutes', now() - interval '98 minutes', now() - interval '65 minutes', 3, 2, 1, 'in_progress'
from tests.personas as p, public.campuses as c where p.code = 'U-DRV' and c.code = 'CST';
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
  window_end_at, confirmed_at, edit_seq_seen)
select v.id::uuid, t.id, p.user_id, t.driver_id, 'boarded', 'Zouk Mosbeh roundabout',
  t.departure_at, t.window_end_at, t.departure_at - interval '1 day', t.edit_seq
from (values ('a3700000-0000-4000-8000-0000000000e1', 'U-ACC'),
             ('a3700000-0000-4000-8000-0000000000e2', 'U-PAST')) as v (id, code)
join tests.personas as p on p.code = v.code
join public.trips as t on t.id = 'a3700000-0000-4000-8000-0000000000d1';

insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
  window_end_at, confirmed_at, edit_seq_seen, cancelled_at, cancel_reason_code, late_cancel)
select 'a3700000-0000-4000-8000-0000000000e3', t.id, p.user_id, t.driver_id, 'cancelled_by_passenger',
  'Zouk Mosbeh roundabout', t.departure_at, t.window_end_at, t.departure_at - interval '1 day', t.edit_seq,
  now() - interval '3 hours', 'illness', true
from public.trips as t, tests.personas as p
where t.id = 'a3700000-0000-4000-8000-0000000000d1' and p.code = 'U-CXL';

select is(pg_temp.counts('U-DRV'), 'in_progress 2 1 3', 'on the way: the booked seats');
select private.complete_booking('a3700000-0000-4000-8000-0000000000e1', 'driver_tap', now());
select private.complete_booking('a3700000-0000-4000-8000-0000000000e2', 'driver_tap', now());
select private.arrive_trip('a3700000-0000-4000-8000-0000000000d1', 'driver_tap', now());
select is(pg_temp.counts('U-DRV'), 'arrived 2 1 3', 'arrived: the two who rode');
update public.trips set status = 'completed' where id = 'a3700000-0000-4000-8000-0000000000d1';
select is(pg_temp.counts('U-DRV'), 'completed 2 1 3', 'completed: the same two');
update public.bookings set status_before_dispute = status, status = 'disputed'
where id = 'a3700000-0000-4000-8000-0000000000e2';
select is(pg_temp.counts('U-DRV'), 'completed 2 1 3', 'a seat under review still counts');
update public.trips set seats_total = 1, seats_booked = 0 where id = 'a3700000-0000-4000-8000-0000000000d1';
select is(pg_temp.counts('U-DRV'), 'completed 1 0 1', 'never more than the seats of the car: the page parses');
update public.trips set seats_total = 3 where id = 'a3700000-0000-4000-8000-0000000000d1';
-- A seat recorded absent is final but for a contest, so it is written as such.
set constraints all immediate;
alter table public.bookings disable trigger user;
update public.bookings set status = 'no_show', status_before_dispute = null
where id = 'a3700000-0000-4000-8000-0000000000e2';
alter table public.bookings enable trigger user;
select is(pg_temp.counts('U-DRV'), 'completed 1 2 3', 'a seat recorded absent did not ride');

select * from finish();
rollback;
