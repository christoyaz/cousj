-- B70 part 2, extra X3 (docs/design/x3-pricing-impact.md §3.3, 03 §3.6 step 4): a weekly seat that is locked higher
-- than the week before is free to cancel until departure, and its passenger is told. The bookings are written as
-- the renewal writes them. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(17);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- A copy of T1 p_n weeks later with U-ACC's standing seat on it (SB1), or a one-off seat of U-PIN.
create function pg_temp.week(p_n integer, p_weekly boolean default true, p_at timestamptz default null) returns void
language plpgsql volatile as $$
declare
  v_id constant uuid := ('a2800000-0000-4000-8000-0000000002' || lpad(p_n::text, 2, '0'))::uuid;
  d constant interval := make_interval(days => 7 * p_n);
begin
  insert into public.trips (id, driver_id, campus_id, direction, home_pin, home_label, departure_at, latest_arrival_at,
    planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m, route_duration_s, route_version,
    base_distance_m, base_duration_s, vehicle_id, occurrence_date)
  select v_id, t.driver_id, t.campus_id, t.direction, t.home_pin, t.home_label, t.departure_at + d,
    t.latest_arrival_at + d, t.planned_arrival_at + d, t.window_end_at + d, 3, t.route_line, 20300, 1320, 1, 20300,
    1320, 'a5700000-0000-4000-8000-000000000001', ((t.departure_at + d) at time zone 'Asia/Beirut')::date
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
  insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s,
    window_start_at, window_end_at, edit_seq_seen, leg_duration_s, series_booking_id, confirmed_at)
  select t.id, pg_temp.uid(case when p_weekly then 'U-ACC' else 'U-PIN' end), t.driver_id, 'confirmed', 'Zouk Mosbeh',
    660, t.departure_at, t.window_end_at, t.edit_seq, 660,
    case when p_weekly then 'a3700000-0000-4000-8000-000000000001'::uuid end, coalesce(p_at, now())
  from public.trips as t where t.id = v_id;
end;
$$;
create function pg_temp.seat(p_n integer) returns public.bookings
language sql stable as $$
  select b from public.bookings as b
  where b.trip_id = ('a2800000-0000-4000-8000-0000000002' || lpad(p_n::text, 2, '0'))::uuid
$$;
create function pg_temp.free_to_departure(p_n integer) returns boolean
language sql stable as $$
  select (pg_temp.seat(p_n)).free_cancel_until is not distinct from t.departure_at from public.trips as t
  where t.id = (pg_temp.seat(p_n)).trip_id
$$;
create function pg_temp.told() returns integer
language sql stable as $$
  select count(*)::integer from public.notifications as n where n.type = 'booking.renewed_price_up'
$$;

update public.vehicle_models set l_per_100km = 6.8796 where slug = 'fixture-hatch';
update public.fuel_prices set status = 'superseded' where status = 'approved';
update public.fx_rates set status = 'superseded' where status = 'approved' and rate_lbp_per_usd = 90000;
select svc.ingest_fuel_price('2026-09-25', 2845000, 2863000, 2771000, repeat('c', 64));
update public.app_settings set value = 'true' where key = 'features.pricing';

-- The weeks run into the reference holidays (a holiday week has no rush hour), which would change the figure.
delete from public.holidays;
select pg_temp.week(1);
select is(pg_temp.told() || ' ' || pg_temp.free_to_departure(1), '0 false', 'the first week has nothing before it');
select pg_temp.week(2);
select is(pg_temp.told() || ' ' || pg_temp.free_to_departure(2), '0 false', 'the same figure: nothing');
update public.vehicle_models set l_per_100km = 15.6810 where slug = 'fixture-hatch';
select pg_temp.week(6);
select ok((pg_temp.seat(6)).price_locked_minor > (pg_temp.seat(2)).price_locked_minor, 'a dearer week');
select is(pg_temp.told(), 1, 'the passenger is told once');
select ok(pg_temp.free_to_departure(6), 'and may cancel free until departure');
select is((select n.user_id::text || ' ' || (n.ctx ->> 'booking_id') from public.notifications as n
  where n.type = 'booking.renewed_price_up'), pg_temp.uid('U-ACC') || ' ' || (pg_temp.seat(6)).id,
  'it goes to the passenger and names the seat');
select ok((select n.ctx::text !~ 'minor|price_|amount' from public.notifications as n
  where n.type = 'booking.renewed_price_up'), 'with no amount');
select pg_temp.week(7);
select is(pg_temp.told() || ' ' || pg_temp.free_to_departure(7), '1 false', 'the same dear figure again: nothing');
-- Week 3 is written after week 6: what it is compared with is read by departure, so week 2.
select pg_temp.week(3);
select is(pg_temp.told() || ' ' || pg_temp.free_to_departure(3), '2 true', 'dearer than the week before it');
update public.vehicle_models set l_per_100km = 6.8796 where slug = 'fixture-hatch';
select pg_temp.week(4);
select is(pg_temp.told() || ' ' || pg_temp.free_to_departure(4), '2 false', 'a cheaper week: nothing');
update public.vehicle_models set l_per_100km = 15.6810 where slug = 'fixture-hatch';
select pg_temp.week(5, false);
select is(pg_temp.told() || ' ' || pg_temp.free_to_departure(5), '2 false', 'a seat of no weekly booking: nothing');
-- The renewal writes a seat at its own instant, maybe while the passenger is the caller.
update public.vehicle_models set l_per_100km = 25 where slug = 'fixture-hatch';
insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-ACC'), 'ExponentPushToken[b70renewal]', 'android', '1.0.0');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('U-ACC'))::text, true);
select pg_temp.week(8, true, now() + interval '1 day');
select is(current_setting('request.jwt.claims'), json_build_object('sub', pg_temp.uid('U-ACC'))::text,
  'the caller''s claims are kept');
select set_config('request.jwt.claims', '', true);
select is(pg_temp.told(), 3, 'told whoever the caller is');
select is((select o.not_before from private.notification_outbox as o
  join public.notifications as n on n.id = o.notification_id
  where n.ctx ->> 'booking_id' = (pg_temp.seat(8)).id::text), (pg_temp.seat(8)).confirmed_at,
  'and pushed no earlier than the seat is confirmed');
select pg_temp.week(9, true, now() - interval '1 year');
select ok((pg_temp.seat(9)).fuel_price_id is null, 'priced at its own instant, when no fuel price was in force');
select is((select private.push_catalogue('booking.renewed_price_up') ->> 'priority'), 'high', 'it is pushed');
select ok(not has_function_privilege('authenticated', 'private.previous_week_lock(uuid, uuid)', 'execute'),
  'no client reads another week');
select * from finish();
rollback;
