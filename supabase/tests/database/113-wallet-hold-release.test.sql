-- B84, extra X6 (design 03 §3.9, §3.19 WH-1, WH-5, WH-8): a seat's price is set aside when the seat is booked, paid to
-- the driver after the arrival and returned when the seat is cancelled. Pretend money, demo members only. Golden G2's
-- price for two riders, 230. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(22);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.money(p_code text) returns text
language sql volatile as $$
  select coalesce(sum(a.balance_minor) filter (where a.kind = 'user_available'), 0) || '/'
    || coalesce(sum(a.balance_minor) filter (where a.kind = 'user_held'), 0)
  from wallet.wallet_accounts as a where a.owner_id = pg_temp.uid(p_code)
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
create function pg_temp.hold() returns text
language sql volatile as $$
  select coalesce((select row(h.status, h.released_minor, h.returned_minor)::text from wallet.wallet_holds as h
    where h.booking_id = pg_temp.seat()), 'none')
$$;
create function pg_temp.due(p_after interval) returns integer
language sql volatile as $$ select private.job_release_due(now() + p_after) $$;
-- The seat completed and the trip arrived, written as the arrival leaves them.
create function pg_temp.arrive(p_price bigint, p_source public.arrival_source, p_late public.late_status default null)
returns void language plpgsql volatile as $$
begin
  set local session_replication_role = replica;
  update public.trips set status = 'arrived', started_at = now(), arrived_at = now(), late_status = p_late,
    late_by_s = case when p_late is not null then 600 end
  where id = 'a2800000-0000-4000-8000-000000000001';
  update public.bookings set status = 'completed', completed_at = now(), arrival_source = p_source,
    price_final_minor = p_price
  where id = pg_temp.seat();
  set local session_replication_role = origin;
end;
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

-- Switched off: booking is as before.
savepoint off_;
select pg_temp.book();
select is(pg_temp.hold(), 'none', 'switched off, a booking holds nothing');
rollback to savepoint off_;

update public.app_settings set value = 'true'::jsonb where key = 'wallet.enabled';

select pg_temp.book();
select is(pg_temp.hold(), '(held,0,0)', 'a booking sets the price aside');
select is(pg_temp.money('U-REQ'), '1770/230', 'the locked price, out of the passenger''s balance');
select is(pg_temp.due('48 hours'), 0, 'nothing is paid while the ride is ahead');

-- A cancelled seat: everything back at the next run.
set local session_replication_role = replica;
update public.bookings set status = 'cancelled_by_driver', cancelled_at = now() where id = pg_temp.seat();
set local session_replication_role = origin;
select is(pg_temp.due('0'), 1, 'a cancelled seat is settled at once');
select is(pg_temp.hold() || ' ' || pg_temp.money('U-REQ'), '(settled,0,230) 2000/0', 'all of it goes back');

-- An arrival the driver tapped: paid an hour later, at the final price.
rollback to savepoint off_;
update public.app_settings set value = 'true'::jsonb where key = 'wallet.enabled';
select pg_temp.book();
select pg_temp.arrive(200, 'driver_tap');
select is(pg_temp.due('59 minutes'), 0, 'not before the hour');
select is(pg_temp.due('61 minutes'), 1, 'then it is');
select is(pg_temp.hold() || ' ' || pg_temp.money('U-REQ') || ' ' || pg_temp.money('U-DRV'),
  '(settled,200,30) 1800/0 2200/0', 'the driver gets the final price, the passenger the rest');
select is(pg_temp.due('61 minutes'), 0, 'once');

-- The hour is not enough without a driver's arrival, nor at all on a late trip, which the money rules decide (B85).
rollback to savepoint off_;
update public.app_settings set value = 'true'::jsonb where key = 'wallet.enabled';
select pg_temp.book();
select pg_temp.arrive(230, 'cron');
select is(pg_temp.due('23 hours'), 0, 'an automatic close waits a day');
select is(pg_temp.due('25 hours'), 1, 'and is then paid');

rollback to savepoint off_;
update public.app_settings set value = 'true'::jsonb where key = 'wallet.enabled';
select pg_temp.book();
select pg_temp.arrive(230, 'driver_tap', 'half');
select is(pg_temp.due('25 hours'), 0, 'a late arrival stays held');

-- A balance too low refuses the booking itself.
rollback to savepoint off_;
update public.app_settings set value = 'true'::jsonb where key = 'wallet.enabled';
select private.wallet_seed(pg_temp.uid('U-REQ'));
select private.post_journal('admin_adjust', 'test:spend', 'adjustment', gen_random_uuid(), jsonb_build_array(
  jsonb_build_object('account', private.wallet_account(pg_temp.uid('U-REQ'), 'user_available'), 'amount', -1900),
  jsonb_build_object('account', private.wallet_account(null, 'platform_writeoff'), 'amount', 1900)), null, 'test');
select throws_ok('select pg_temp.book()', 'PT402', 'insufficient_funds', 'too little money refuses the seat');
select is((select count(*)::integer from public.bookings where ride_request_id = 'a3100000-0000-4000-8000-000000000001'),
  0, 'and no booking is left');

-- A driver's clean arrival that only reached the server late (03 §3.9: that flag is for information) still pays at
-- the hour.
rollback to savepoint off_;
update public.app_settings set value = 'true'::jsonb where key = 'wallet.enabled';
select pg_temp.book();
select pg_temp.arrive(230, 'driver_tap');
set local session_replication_role = replica;
insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, flags)
select t.id, pg_temp.seat(), 'arrived', 'driver_tap', t.driver_id, gen_random_uuid(),
  '{offline_late}'::public.arrival_flag[]
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select is(pg_temp.due('61 minutes'), 1, 'a late-arriving message delays nothing');

-- A hold settled by somebody else while a run is at work (the kill switch) is left alone: no second notice. Simulated
-- by settling the other seat's hold as soon as the first one settles.
rollback to savepoint off_;
update public.app_settings set value = 'true'::jsonb where key = 'wallet.enabled';
update public.profiles set is_demo = true where id = pg_temp.uid('U-PIN');
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, status,
  expires_at, price_seen_minor)
select 'a3100000-0000-4000-8000-0000000000f1', r.kind, r.trip_id, pg_temp.uid('U-PIN'), r.driver_id, r.scope,
  r.pickup_point, r.pickup_label, r.status, r.expires_at, 230
from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001';
select pg_temp.book();
insert into public.bookings (trip_id, passenger_id, driver_id, ride_request_id, status, pickup_label, pickup_offset_s,
  window_start_at, window_end_at, edit_seq_seen, leg_duration_s)
select t.id, pg_temp.uid('U-PIN'), t.driver_id, 'a3100000-0000-4000-8000-0000000000f1', 'confirmed',
  'Jounieh highway exit', 660, t.departure_at, t.window_end_at, t.edit_seq, 660
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = replica;
update public.bookings set status = 'cancelled_by_driver', cancelled_at = now()
where ride_request_id in ('a3100000-0000-4000-8000-000000000001', 'a3100000-0000-4000-8000-0000000000f1');
set local session_replication_role = origin;
create function pg_temp.other_settles() returns trigger language plpgsql as $$
begin
  if pg_catalog.pg_trigger_depth() = 1 then
    perform private.wallet_settle(h.id, 0, null) from wallet.wallet_holds as h
    where h.status <> 'settled' and h.id <> new.id;
  end if;
  return null;
end;
$$;
create trigger wallet_holds_other after update on wallet.wallet_holds
  for each row execute function pg_temp.other_settles();
select is(pg_temp.due('0'), 1, 'only the hold the run settled itself counts');
select is((select count(*)::integer from public.notifications as n where n.type = 'wallet.refunded'), 1,
  'and only that passenger hears of a refund from it');
drop trigger wallet_holds_other on wallet.wallet_holds;

-- A run that finds nothing still records itself, or the health check would call the job stale.
rollback to savepoint off_;
create temporary table runs as select count(*) as n from private.job_runs as r where r.job = 'release-due';
select is(pg_temp.due('0'), 0, 'nothing to do');
select is((select count(*) from private.job_runs as r where r.job = 'release-due' and r.error is null)
  - (select n from runs), 1::bigint, 'and the run is on record');

select results_eq($$select j.schedule, j.active from cron.job as j where j.jobname = 'release-due'$$,
  $$values ('* * * * *', true)$$, 'the job runs every minute');
select is((select count(*)::integer from private.wallet_invariant_breaks()), 0, 'the books agree');

select * from finish();
rollback;
