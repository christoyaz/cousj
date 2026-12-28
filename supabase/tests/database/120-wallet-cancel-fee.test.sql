-- B84 (design 03 §2, §4.6; 05 M31): the most a late cancel can take is told before the member cancels, when money
-- is held for the seat, and the settlement never takes more. The trip and car of 114: the seat beside one other rider is
-- held at 200, so the fee is 100.
-- Pretend money. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(9);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.as_member(p_code text) returns void
language sql volatile as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_code), 'role', 'authenticated')::text, true)
$$;
-- U-REQ accepts onto T1 from the pending request RQ1, as accept_ride_request books it.
create function pg_temp.book() returns void
language sql volatile as $$
  insert into public.bookings (trip_id, passenger_id, driver_id, ride_request_id, status, pickup_label, pickup_offset_s,
    window_start_at, window_end_at, edit_seq_seen, leg_duration_s)
  select t.id, pg_temp.uid('U-REQ'), t.driver_id, 'a3100000-0000-4000-8000-000000000001', 'confirmed',
    'Jounieh highway exit', 660, t.departure_at, t.window_end_at, t.edit_seq, 660
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
$$;
create function pg_temp.seat() returns uuid
language sql stable as $$
  select b.id from public.bookings as b where b.ride_request_id = 'a3100000-0000-4000-8000-000000000001'
$$;
create function pg_temp.terms() returns text
language sql volatile as $$
  select concat_ws('/', t ->> 'reason', coalesce(t ->> 'fee_minor', '-'))
  from (select public.get_cancel_terms(p_booking_id => pg_temp.seat()) as t) as x
$$;
-- Moves the trip so that it leaves this long from now, its promise and window with it.
create function pg_temp.leave_in(p_ahead interval) returns void
language sql volatile as $$
  update public.trips as t set departure_at = now() + p_ahead,
    latest_arrival_at = now() + p_ahead + (t.latest_arrival_at - t.departure_at),
    window_end_at = now() + p_ahead + (t.window_end_at - t.departure_at)
  where t.id = 'a2800000-0000-4000-8000-000000000001'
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
update public.ride_requests set price_seen_minor = 230 where id = 'a3100000-0000-4000-8000-000000000001';
update public.profiles set is_demo = true where id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-REQ'));

select pg_temp.leave_in('1 hour');
select pg_temp.book();
-- Booked yesterday, so the grace after booking is over.
update public.bookings set confirmed_at = now() - interval '1 day' where id = pg_temp.seat();

select pg_temp.as_member('U-REQ');
select is(pg_temp.terms(), 'late/-', 'with nothing held there is no fee');
update public.app_settings set value = 'true'::jsonb where key in ('features.wallet', 'wallet.enabled');
select private.wallet_hold(pg_temp.seat());
select is(pg_temp.terms(), 'late/100', 'half of the $2.00 held');
select pg_temp.as_member('U-DRV');
select is(pg_temp.terms() ~ '/-$', true, 'the driver is told no fee');
select pg_temp.as_member('U-REQ');
savepoint booked;
select lives_ok($$ select public.cancel_booking(pg_temp.seat(), 'occurrence', true) $$, 'the passenger cancels late');
select private.job_release_due(now() + interval '3 days');
select is((select released_minor from wallet.wallet_holds where booking_id = pg_temp.seat()), 100::bigint,
  'with the same riders, the settlement takes that amount');
rollback to savepoint booked;
-- The sheet is read with more riders aboard, who leave before the passenger confirms: each share is dearer then,
-- but never past what was shown.
set local session_replication_role = replica;
update public.bookings set status = 'confirmed', cancelled_at = null, confirmed_at = now() - interval '2 days'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and id <> pg_temp.seat();
set local session_replication_role = origin;
create temporary table shown as
  select (public.get_cancel_terms(p_booking_id => pg_temp.seat()) ->> 'fee_minor')::bigint as fee;
set local session_replication_role = replica;
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() - interval '1 minute'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and id <> pg_temp.seat();
set local session_replication_role = origin;
select lives_ok($$ select public.cancel_booking(pg_temp.seat(), 'occurrence', true) $$, 'cancels after the roster shrank');
select private.job_release_due(now() + interval '3 days');
select is((select h.released_minor <= shown.fee from wallet.wallet_holds as h, shown
  where h.booking_id = pg_temp.seat()), true, 'no more than the fee shown is taken');
rollback to savepoint booked;
set local session_replication_role = replica;
update public.bookings set price_locked_minor = 0 where id = pg_temp.seat();
set local session_replication_role = origin;
select is(pg_temp.terms(), 'late/0', 'a price that fell to nothing leaves no fee');
rollback to savepoint booked;
select pg_temp.leave_in('3 days');
select is(pg_temp.terms(), 'window/-', 'in time, no fee');

select * from finish();
rollback;
