-- B71, extra X3 (docs/design/x3-pricing-impact.md §3.2 and §4.3): the seat cost reads the car's review. A rejected car
-- gives nothing and lowers the seats already accepted; a waiting one is capped; an approved or downgraded one takes its
-- model's figure. Golden G2's figures. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(22);
set local search_path = "$user", public, extensions;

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
create function pg_temp.review(p_status public.vehicle_review_status) returns void
language sql volatile as $$
  update public.vehicles set review_status = p_status where id = 'a5700000-0000-4000-8000-000000000001'
$$;
create function pg_temp.one(p_n integer) returns text
language sql stable as $$
  select concat_ws(' ', q.amount_minor, q.breakdown ->> 'unavailable')
  from private.seat_price((pg_temp.t(p_n)).id, 1) as q
$$;

update public.vehicle_models set l_per_100km = 15.6810 where slug = 'fixture-hatch';
update public.fuel_prices set status = 'superseded' where status = 'approved';
update public.fx_rates set status = 'superseded' where status = 'approved' and rate_lbp_per_usd = 90000;
select svc.ingest_fuel_price('2026-09-25', 2845000, 2863000, 2771000, repeat('c', 64));
update public.app_settings set value = 'true' where key = 'features.pricing';

-- Trip 1 has two accepted seats; trip 2 has stopped; trip 3 is free.
select pg_temp.trip(1);
select pg_temp.trip(2);
select pg_temp.start(2);
select pg_temp.set_seat(2, 'U-PIN', 'completed');
select pg_temp.set_seat(2, 'U-INV', 'completed');
select pg_temp.set_trip(2, 'arrived');
select pg_temp.trip(3);
update public.trips set price_mode = 'free' where id = (pg_temp.t(3)).id;

select is(pg_temp.one(1), '380', 'a car with nothing to review takes its model''s figure');
select pg_temp.review('pending');
select ok(split_part(pg_temp.one(1), ' ', 1)::integer < 380, 'a waiting car is capped');
select pg_temp.review('approved');
select is(pg_temp.one(1), '380', 'an approved car is not');
select pg_temp.review('downgraded');
select is(pg_temp.one(1), '380', 'nor is a downgraded one, whose model is the lower figure already');

select is((pg_temp.seat(1, 'U-PIN')).price_locked_minor, 380::bigint, 'the accepted seat before the rejection');
select pg_temp.review('rejected');
select is(pg_temp.one(1), '0 vehicle_rejected', 'a rejected car gives nothing, and says why');
select is(pg_temp.one(3), '0', 'a free trip stays simply free');
select is((pg_temp.seat(1, 'U-PIN')).price_locked_minor || '|' || (pg_temp.seat(1, 'U-INV')).price_locked_minor,
  '0|0', 'the accepted seats follow');
select is(pg_temp.one(2), '380', 'a trip that has stopped keeps the figures of its stop');
select is((pg_temp.seat(2, 'U-PIN')).price_final_minor, 230::bigint, 'and its amounts');

-- A trip that stops on a rejected car settles at nothing.
select pg_temp.start(1);
select pg_temp.set_seat(1, 'U-PIN', 'completed');
select pg_temp.set_seat(1, 'U-INV', 'completed');
select pg_temp.set_trip(1, 'arrived');
select is((pg_temp.seat(1, 'U-PIN')).price_final_minor, 0::bigint, 'the stop of a rejected car''s trip');
select pg_temp.review('approved');
select is(pg_temp.one(1), '0 no_vehicle', 'a later approval does not price the stopped trip again');

-- A locked amount never goes back up.
select pg_temp.trip(4);
select pg_temp.review('rejected');
select pg_temp.review('approved');
select is((pg_temp.seat(4, 'U-PIN')).price_locked_minor, 0::bigint, 'a lock only goes down');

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
    then coalesce(v_detail::jsonb ->> 'rule', v_detail::jsonb ->> 'field') end));
end;
$$;
create temp table quote (id uuid);
with q as (
  insert into private.route_quotes (mode, requested_by, inputs_hash, stops, route_line, distance_m, duration_s,
    detour_m, detour_s, provider, estimated, base_distance_m, base_duration_s, expires_at)
  select 'publish', pg_temp.uid('U-DRV'), repeat('c', 64), jsonb_build_array(
      jsonb_build_object('point', jsonb_build_array(35.6267, 33.9817), 'seq', 0),
      jsonb_build_object('point', jsonb_build_array(st_x(c.location::geometry), st_y(c.location::geometry)), 'seq', 1)),
    st_makeline(st_setsrid(st_makepoint(35.6267, 33.9817), 4326), c.location::geometry)::geography,
    20300, 1320, 0, 0, 'osrm', false, 20300, 1320, now() + interval '10 minutes'
  from public.campuses as c join public.trips as t on t.campus_id = c.id
  where t.id = 'a2800000-0000-4000-8000-000000000001'
  returning id
) insert into quote select id from q;
grant select on quote to authenticated;
create function pg_temp.preview(p_code text, p_vehicle uuid, p_at timestamptz) returns jsonb
language sql volatile as $$
  select pg_temp.run(p_code, format('public.preview_seat_share(%L, %L, %L)', (select id from quote), p_vehicle, p_at))
$$;
create function pg_temp.asked(p_code text) returns text
language sql volatile as $$
  select concat_ws(' ', r #>> '{breakdown,unavailable}', case when r ->> 'car' is null then 'no-car' else 'car' end,
    case when r::text like '%rejected%' then 'says-rejected' end)
  from pg_temp.run(p_code, format('public.get_trip_price_breakdown(%L)', (pg_temp.t(4)).id)) as r
$$;

select pg_temp.review('rejected');
update public.app_settings set value = 'true' where key = 'features.vehicles';
-- Only the driver is told why: the review never leaves its owner (design review log X1-2).
select is(pg_temp.asked('U-DRV'), 'vehicle_rejected car says-rejected', 'the driver is told');
select is(pg_temp.asked('U-PIN'), 'not_available car', 'a rider with a seat is not');
-- A member who only looks at the trip reads no car at all (B36, 2 Jan 2027: only people linked to the trip do).
select is(pg_temp.asked('U-ACC'), 'not_available no-car', 'nor is a member looking at the trip');

-- The preview is the caller's own car.
select is(pg_temp.preview('U-DRV', 'a5700000-0000-4000-8000-000000000001', now() + interval '1 day')
  #>> '{breakdown,unavailable}', 'vehicle_rejected', 'the preview of a rejected car');
select pg_temp.review('not_required');
select ok((pg_temp.preview('U-DRV', 'a5700000-0000-4000-8000-000000000001', now() + interval '1 day')
  ->> 'per_seat_minor')::integer > 0, 'and of one with nothing to review');
select pg_temp.review('rejected');

-- Publishing with a rejected car: only free.
select pg_temp.review('rejected');
select throws_ok($$ select private.publish_price_mode('auto', null, 'a5700000-0000-4000-8000-000000000001') $$,
  'PT403', 'vehicle_required', 'a shared cost needs a car that was not rejected');
select is(private.publish_price_mode('free', null, 'a5700000-0000-4000-8000-000000000001')::text, 'free',
  'a free trip does not');
select pg_temp.review('pending');
select is(private.publish_price_mode('auto', null, 'a5700000-0000-4000-8000-000000000001')::text, 'auto',
  'a waiting car may be published');

-- A default model that never went through the review is still capped.
select pg_temp.review('not_required');
update public.vehicle_models set is_category_default = false where is_category_default and category = 'small_city';
update public.vehicle_models set is_category_default = true where slug = 'fixture-hatch';
select ok(split_part(pg_temp.one(4), ' ', 1)::integer < 380, 'fail safe for a car the review never saw');

select * from finish();
rollback;
