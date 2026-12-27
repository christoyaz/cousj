-- B71, extra X3 (docs/design/03-domain-logic.md §4.5 step 10, T-RQ-7; x3-pricing-impact §3.3): a seat request names
-- the amount the app showed; a dearer one is refused as price_changed, so a passenger never asks at an amount they
-- did not see. Golden G2's figures (04 §7.8: 380 for one paid seat). Fictitious people.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(7);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- p_sql (one jsonb or uuid value) as p_code: its text, or 'code rule'.
create function pg_temp.run(p_code text, p_sql text) returns jsonb
language plpgsql volatile as $$
declare
  v jsonb;
  v_detail text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute 'select to_jsonb((' || p_sql || '))' into v;
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    return v;
  exception when others then
    get stacked diagnostics v_message = message_text, v_detail = pg_exception_detail;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return to_jsonb(concat_ws(' ', v_message, case when v_detail ~ '^\s*\{'
    then coalesce(v_detail::jsonb ->> 'price_minor', v_detail::jsonb ->> 'rule', v_detail::jsonb ->> 'field') end));
end;
$$;
-- U-ACC asks for a seat on T1, naming p_expected ('null' for none), under the key p_key; kept when it succeeds.
create function pg_temp.ask(p_expected text, p_key text) returns jsonb
language sql volatile as $$
  select pg_temp.run('U-ACC', format($q$public.create_ride_request(p_trip_id => 'a2800000-0000-4000-8000-000000000001',
    p_pickup_lat => 33.9708, p_pickup_lng => 35.6176, p_pickup_label => 'Jounieh highway exit',
    p_expected_price_minor => %s, p_client_request_id => %L)$q$, p_expected, p_key))
$$;
create function pg_temp.asked() returns bigint
language sql stable as $$
  select count(*) from public.ride_requests as r
  where r.trip_id = 'a2800000-0000-4000-8000-000000000001' and r.passenger_id = pg_temp.uid('U-ACC')
$$;

update public.vehicle_models set l_per_100km = 15.6810 where slug = 'fixture-hatch';
update public.fuel_prices set status = 'superseded' where status = 'approved';
update public.fx_rates set status = 'superseded' where status = 'approved' and rate_lbp_per_usd = 90000;
select svc.ingest_fuel_price('2026-09-25', 2845000, 2863000, 2771000, repeat('c', 64));
update public.trips set base_distance_m = 20300, base_duration_s = 1320,
  vehicle_id = 'a5700000-0000-4000-8000-000000000001'
where id = 'a2800000-0000-4000-8000-000000000001';
update public.trips set peak_applied = true where id = 'a2800000-0000-4000-8000-000000000001';
update public.app_settings set value = 'true' where key in ('features.pricing', 'features.vehicles');
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'confirmed';

select is(pg_temp.ask('375', 'b7100000-0000-4000-8000-000000000001') #>> '{}', 'price_changed 380',
  'a dearer amount than the one shown is refused, with the new one');
select is(pg_temp.asked(), 0::bigint, 'and no request is made');
savepoint asked;
select is(pg_temp.ask('380', 'b7100000-0000-4000-8000-000000000001') ->> 'price_seen_minor', '380',
  'the second tap, under the same key, asks at the new amount');
select is((select r.price_seen_minor from public.ride_requests as r where r.passenger_id = pg_temp.uid('U-ACC')
  and r.trip_id = 'a2800000-0000-4000-8000-000000000001'), 380::bigint, 'which is kept');
rollback to savepoint asked;
select is(pg_temp.ask('500', 'b7100000-0000-4000-8000-000000000002') ->> 'price_seen_minor', '380',
  'a cheaper amount than shown is simply used');
rollback to savepoint asked;
select is(pg_temp.ask('null', 'b7100000-0000-4000-8000-000000000003') ->> 'price_seen_minor', '380',
  'a request that names no amount is made as before');
rollback to savepoint asked;
select is(pg_temp.ask('-1', 'b7100000-0000-4000-8000-000000000004') #>> '{}', 'invalid_input min', 'never below zero');

select * from finish();
rollback;
