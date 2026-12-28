-- B84 (design 03 §3.20 `wallet.hold_created`): the passenger is told in the app when their share is set aside; the
-- driver is not, and nothing is said when no money moved. Pretend money. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(5);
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
create function pg_temp.told() returns text
language sql volatile as $$
  select coalesce(string_agg(case when n.user_id = pg_temp.uid('U-REQ') then 'passenger' else 'other' end || ' '
      || (n.ctx ->> 'trip_id' = 'a2800000-0000-4000-8000-000000000001')::text, ','), 'nobody')
  from public.notifications as n where n.type = 'wallet.hold_created'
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

savepoint off;
select pg_temp.book();
select is(pg_temp.told(), 'nobody', 'with paid rides off nothing is said');
rollback to savepoint off;
update public.app_settings set value = 'true'::jsonb where key = 'wallet.enabled';
select pg_temp.book();
select is(pg_temp.told(), 'passenger true', 'the passenger alone is told, with the trip');
select ok((select n.ctx ?& array['campus_id', 'direction', 'departure_at'] from public.notifications as n
  where n.type = 'wallet.hold_created'), 'the row can name the trip');
rollback to savepoint off;
update public.app_settings set value = 'true'::jsonb where key = 'wallet.enabled';
update public.profiles set is_demo = false where id = pg_temp.uid('U-DRV');
select lives_ok($$ select pg_temp.book() $$, 'a seat beside a driver with no test wallet is booked');
select is(pg_temp.told(), 'nobody', 'and nothing is held, so nothing is said');

select * from finish();
rollback;
