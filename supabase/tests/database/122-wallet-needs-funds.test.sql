-- B84 (design 03 §3.4, §4.5): a passenger short of their share is an outcome of accept_ride_request, not an error: the
-- request stays pending, nothing is booked and the
-- other side is told. Pretend money. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(8);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- U-DRV accepts RQ1 with Q1; the outcome, or the error's message.
create function pg_temp.accept() returns text
language plpgsql as $$
declare
  v text;
begin
  perform tests.authenticate_as('U-DRV');
  begin
    v := public.accept_ride_request('a3100000-0000-4000-8000-000000000001', 'a1500000-0000-4000-8000-000000000002')
      ->> 'outcome';
  exception when others then
    get stacked diagnostics v = message_text;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.state() returns text
language sql volatile as $$
  select r.status || ' ' || (select count(*) from public.bookings as b where b.ride_request_id = r.id) || ' '
    || (select count(*) from wallet.wallet_holds as h where h.payer_id = pg_temp.uid('U-REQ'))
  from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001'
$$;
create function pg_temp.told() returns text
language sql volatile as $$
  select coalesce(string_agg(case when n.user_id = pg_temp.uid('U-REQ') then 'passenger' else 'other' end, ','
      order by n.user_id = pg_temp.uid('U-REQ') desc), 'nobody')
  from public.notifications as n where n.type = 'request.needs_funds'
$$;

update public.vehicle_models set l_per_100km = 15.6810 where slug = 'fixture-hatch';
update public.fuel_prices set status = 'superseded' where status = 'approved';
update public.fx_rates set status = 'superseded' where status = 'approved' and rate_lbp_per_usd = 90000;
select svc.ingest_fuel_price('2026-09-25', 2845000, 2863000, 2771000, repeat('c', 64));
update public.trips set base_distance_m = 20300, base_duration_s = 1320,
  vehicle_id = 'a5700000-0000-4000-8000-000000000001'
where id = 'a2800000-0000-4000-8000-000000000001';
update public.app_settings set value = 'true' where key = 'features.pricing';
update public.ride_requests set price_seen_minor = 230 where id = 'a3100000-0000-4000-8000-000000000001';
update public.profiles set is_demo = true where id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-REQ'));
-- The passenger's test money, all but one cent of it, moved away.
select private.wallet_seed(pg_temp.uid('U-REQ'));
select private.post_journal('admin_adjust', 'test:drain', 'adjustment', pg_temp.uid('U-REQ'), jsonb_build_array(
  jsonb_build_object('account', private.wallet_account(pg_temp.uid('U-REQ'), 'user_available'), 'amount', -1999),
  jsonb_build_object('account', private.wallet_account(null, 'platform_suspense'), 'amount', 1999)), pg_temp.uid('U-ADM'), 'test drain');

savepoint off;
select is(pg_temp.accept(), 'accepted', 'with paid rides off a balance says nothing');
rollback to savepoint off;
update public.app_settings set value = 'true'::jsonb where key = 'wallet.enabled';
savepoint short;
select private.post_journal('admin_adjust', 'test:refill', 'adjustment', pg_temp.uid('U-REQ'), jsonb_build_array(
  jsonb_build_object('account', private.wallet_account(pg_temp.uid('U-REQ'), 'user_available'), 'amount', 1999),
  jsonb_build_object('account', private.wallet_account(null, 'platform_suspense'), 'amount', -1999)),
  pg_temp.uid('U-ADM'), 'test refill');
select is(pg_temp.accept(), 'accepted', 'with enough for the share the accept goes through');
select is(pg_temp.state(), 'accepted 1 1', 'and the seat is booked and held');
rollback to savepoint short;
select is(pg_temp.accept(), 'insufficient_funds', 'short of the share: an outcome');
select is(pg_temp.state(), 'pending 0 0', 'the request waits; no seat, no hold');
select is(pg_temp.told(), 'passenger', 'the passenger is told; the driver, who asked, reads the outcome');
update public.profiles set is_demo = false where id = pg_temp.uid('U-DRV');
select is(pg_temp.accept(), 'accepted', 'beside a driver with no test wallet nothing is held, so nothing is short');
select is((select count(*)::integer from public.notifications where type = 'request.needs_funds'), 1,
  'and nothing more is said');

select * from finish();
rollback;
