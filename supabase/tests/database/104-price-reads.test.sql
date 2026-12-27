-- B71, extra X3 (docs/design/x3-pricing-impact.md §4.1): the two member reads of a seat's cost share and the preview
-- before publishing. Golden G2's figures (04 §7.8: 380 for one paid seat, 230 for two). Fictitious people.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(56);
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
    then coalesce(v_detail::jsonb ->> 'rule', v_detail::jsonb ->> 'field') end));
end;
$$;
-- T1's row in get_trip_prices for p_code: 'state per_seat lbp locked final'.
create function pg_temp.price(p_code text) returns text
language sql volatile as $$
  select coalesce((select concat_ws(' ', r ->> 'state', r ->> 'per_seat_minor', r ->> 'per_seat_lbp',
      coalesce(r ->> 'my_locked_minor', '-'), coalesce(r ->> 'my_final_minor', '-'))
    from jsonb_array_elements(pg_temp.run(p_code,
      $q$public.get_trip_prices(array['a2800000-0000-4000-8000-000000000001']::uuid[])$q$)) as r), 'nothing')
$$;
create function pg_temp.breakdown(p_code text) returns jsonb
language sql volatile as $$
  select pg_temp.run(p_code, $q$public.get_trip_price_breakdown('a2800000-0000-4000-8000-000000000001')$q$)
$$;

select is(pg_temp.run('U-DRV', $q$public.get_trip_prices(array['a2800000-0000-4000-8000-000000000001']::uuid[])$q$),
  '[]'::jsonb, 'off: no price');
select is(pg_temp.breakdown('U-DRV'), null::jsonb, 'off: no breakdown');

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

-- The roster each caller is priced for.
select is(pg_temp.price('U-DRV') ~ '^priced 380 [0-9]+000 - -$', true, 'the driver of an empty car: one seat');
select is(split_part(pg_temp.price('U-PIN'), ' ', 2), '380', 'a member looking: themselves');
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s,
  window_start_at, window_end_at, edit_seq_seen, leg_duration_s)
select t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed', 'Jounieh highway exit', 660, t.departure_at,
  t.window_end_at, t.edit_seq, 660
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.price('U-DRV') ~ '^priced 380 ', true, 'the driver: the seats taken');
select is(pg_temp.price('U-PIN') ~ '^priced 380 [0-9]+ 380 -$', true, 'the passenger: the seats taken and their lock');
select is(split_part(pg_temp.price('U-ACC'), ' ', 2), '230', 'anyone else: one more than are seated');
select is((split_part(pg_temp.price('U-ACC'), ' ', 3))::bigint,
  (select div(230 * x.rate_lbp_per_usd, 100000) * 1000 from public.fx_rates as x where x.status = 'approved'
   order by x.effective_on desc, x.created_at desc limit 1)::bigint, 'LBP from the rate, down to 1,000');

-- The lock caps what a seat holder reads, and a rider set down stays in the divisor.
update public.bookings set price_locked_minor = 230
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-PIN') and status = 'confirmed';
select is(split_part(pg_temp.price('U-PIN'), ' ', 2), '230', 'never more than the lock');
update public.bookings set price_locked_minor = null
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-PIN') and status = 'confirmed';
select is(pg_temp.price('U-PIN'), 'free 0 0 - -', 'a seat kept with no lock stays free');
update public.bookings set price_locked_minor = 380
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-PIN') and status = 'confirmed';
savepoint two;
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s,
  window_start_at, window_end_at, edit_seq_seen, leg_duration_s)
select t.id, pg_temp.uid('U-ACC'), t.driver_id, 'confirmed', 'Zouk Mosbeh', 660, t.departure_at,
  t.window_end_at, t.edit_seq, 660
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set status = 'completed'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-PIN') and status = 'confirmed';
select is(split_part(pg_temp.price('U-DRV'), ' ', 2), '230', 'a rider set down still divides');
rollback to savepoint two;

-- Who is left out.
select is(pg_temp.run('U-ACC', $q$public.get_trip_prices(array[gen_random_uuid()])$q$), '[]'::jsonb,
  'an unknown id is left out');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is(pg_temp.price('U-ACC'), 'nothing', 'a blocked member sees no price');
select is(pg_temp.breakdown('U-ACC') #>> '{}', 'not_found trip_id', 'nor a breakdown');
delete from public.blocks where blocker_id = pg_temp.uid('U-DRV');
select is(pg_temp.run('U-ACC', $q$public.get_trip_prices(array_fill(gen_random_uuid(), array[51]))$q$) #>> '{}',
  'invalid_input max', 'at most 50 ids');
select is(pg_temp.run('U-ACC', $q$public.get_trip_prices(null::uuid[])$q$) #>> '{}', 'invalid_input required',
  'the ids are required');

-- The breakdown.
select is(pg_temp.breakdown('U-ACC') ->> 'per_seat_minor', '230', 'the breakdown agrees');
select is(pg_temp.breakdown('U-ACC') #>> '{breakdown,passengers}', '2', 'for the same roster');
select is(pg_temp.breakdown('U-ACC') #>> '{car,source}', (select m.consumption_source::text
  from public.vehicle_models as m where m.slug = 'fixture-hatch'), 'where the car figure comes from');
select ok(pg_temp.breakdown('U-ACC') #>> '{fuel,source}' is not null, 'and the fuel price');
select ok(pg_temp.breakdown('U-ACC')::text !~ 'ceiling|full_cost', 'never the ceiling');
savepoint barred;
update public.profile_private set account_status = 'banned' where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.breakdown('U-PIN') ->> 'car', null, 'a barred driver''s car is not named');
rollback to savepoint barred;
update public.fuel_prices set status = 'superseded' where status = 'approved';
select svc.ingest_fuel_price('2026-10-02', 4100000, 4120000, 4000000, repeat('d', 64));
select is(pg_temp.breakdown('U-PIN') ->> 'per_seat_minor', '380', 'a seat holder reads the rows of their booking');
select ok((pg_temp.breakdown('U-ACC') ->> 'per_seat_minor')::bigint > 230, 'anyone else reads today''s');

-- Who else is left out: a trip no longer to be joined, a barred driver's, a seat or a request that is over.
savepoint outside;
update public.trips set status = 'boarding', boarding_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.price('U-ACC'), 'nothing', 'a trip that is boarding is not looked at');
rollback to savepoint outside;
update public.trips set departure_at = now() - interval '1 minute', latest_arrival_at = now() + interval '1 hour',
  planned_arrival_at = now() + interval '30 minutes', window_end_at = now() + interval '90 minutes'
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.price('U-ACC'), 'nothing', 'nor one whose departure has passed');
rollback to savepoint outside;
update public.profile_private set account_status = 'banned' where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.price('U-ACC'), 'nothing', 'nor a barred driver''s');
rollback to savepoint outside;
update public.trips set status = 'boarding', boarding_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-PIN') and status = 'confirmed';
select is(pg_temp.price('U-PIN'), 'nothing', 'a cancelled seat opens nothing');
rollback to savepoint outside;
-- A request: what its sender was shown, while it is live.
update public.ride_requests set price_seen_minor = 205, expires_at = now() + interval '1 hour', status = 'pending'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-REQ');
select is(split_part(pg_temp.price('U-REQ'), ' ', 2), '205', 'and is never shown more than that');
update public.ride_requests set price_seen_minor = 100000
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-REQ');
select is(split_part(pg_temp.price('U-REQ'), ' ', 2), split_part(pg_temp.price('U-ACC'), ' ', 2),
  'but reads today''s amount once it is lower');
update public.ride_requests set price_seen_minor = null
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-REQ');
select is(split_part(pg_temp.price('U-REQ'), ' ', 2), '0', 'a request with no amount kept stays free');
update public.ride_requests set price_seen_minor = 205
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-REQ');
update public.trips set status = 'boarding', boarding_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
select is((select split_part(pg_temp.price('U-REQ'), ' ', 4)), '205', 'a live request reads the amount it was shown');
update public.ride_requests set expires_at = now() - interval '1 minute'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-REQ');
select is(pg_temp.price('U-REQ'), 'nothing', 'an expired one does not');
update public.ride_requests set expires_at = now() + interval '1 hour', status = 'withdrawn'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-REQ');
select is(pg_temp.price('U-REQ'), 'nothing', 'nor a withdrawn one');
rollback to savepoint outside;
update public.bookings set status = 'driver_no_show'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and passenger_id = pg_temp.uid('U-PIN') and status = 'confirmed';
select is(split_part(pg_temp.price('U-PIN'), ' ', 2), '0', 'no driver, nothing to share');
rollback to savepoint outside;
-- The frozen divisor, whatever the seats say now.
update public.trips set final_paid_seats = 2, settle_l_per_100km = 15.6810
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.breakdown('U-DRV') #>> '{breakdown,passengers}', '2', 'a frozen divisor wins');
rollback to savepoint outside;
-- A car changed since the trip stopped, or deleted once it is over, is not named.
update public.trips set final_paid_seats = 1, settle_l_per_100km = 9.0000
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.breakdown('U-PIN') ->> 'car', null, 'a car whose figure changed is not named');
rollback to savepoint outside;
update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
update public.vehicles set archived_at = now(), is_default = false where id = 'a5700000-0000-4000-8000-000000000001';
select is(pg_temp.breakdown('U-PIN') ->> 'car', null, 'nor a deleted one');
rollback to savepoint outside;

-- A stopped trip: the frozen divisor, and the settled seat.
update public.trips set status = 'boarding', boarding_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
update public.trips set status = 'in_progress', started_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set status = 'completed'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'confirmed';
update public.trips set status = 'arrived', arrived_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
select is((select concat_ws(' ', r ->> 'per_seat_minor', r ->> 'my_locked_minor', r ->> 'my_final_minor')
  from jsonb_array_elements(pg_temp.run('U-PIN',
    $q$public.get_trip_prices(array['a2800000-0000-4000-8000-000000000001']::uuid[])$q$)) as r), '380 380 380',
  'a settled seat shows its final amount');
update public.fuel_prices set status = 'superseded' where status = 'approved';
select svc.ingest_fuel_price('2026-10-09', 4500000, 4520000, 4400000, repeat('e', 64));
select is(split_part(pg_temp.price('U-DRV'), ' ', 2), '380', 'the driver''s figure for a finished trip does not drift');

-- The preview before publishing.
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
select is(pg_temp.preview('U-DRV', 'a5700000-0000-4000-8000-000000000001', now() + interval '1 day')
  #>> '{breakdown,passengers}', '1', 'the preview is for one rider');
select is(pg_temp.preview('U-DRV', 'a5700000-0000-4000-8000-000000000001', now() + interval '1 day') ->> 'state',
  'priced', 'and priced');
select is(pg_temp.preview('U-DRV', null, now() + interval '1 day') ->> 'state', 'unavailable', 'no car, no figure');
select is(pg_temp.preview('U-ACC', null, now() + interval '1 day') #>> '{}', 'invalid_input quote_unknown',
  'only the caller''s quote');
select is(pg_temp.preview('U-DRV', null, null) #>> '{}', 'invalid_input required', 'a departure is needed');
select is(pg_temp.preview('U-DRV', null, 'infinity') #>> '{}', 'invalid_input out_of_range', 'no endless departure');
select is(pg_temp.preview('U-DRV', null, '-infinity') #>> '{}', 'invalid_input out_of_range', 'either way');
select is(pg_temp.preview('U-DRV', null, now() + interval '2 years') #>> '{}', 'invalid_input out_of_range',
  'nor years ahead');

-- Peak follows the departure and the direction: a weekday morning to campus, against noon.
-- No holiday takes the peak away from the Tuesday picked.
delete from public.holidays;
create function pg_temp.at_beirut(p_time time) returns timestamptz
language sql stable as $$
  select (min(d)::date + p_time) at time zone 'Asia/Beirut'
  from generate_series(current_date + 7, current_date + 13, interval '1 day') as d where extract(isodow from d) = 2
$$;
select ok((pg_temp.preview('U-DRV', 'a5700000-0000-4000-8000-000000000001', pg_temp.at_beirut('07:30'))
    ->> 'per_seat_minor')::bigint
  > (pg_temp.preview('U-DRV', 'a5700000-0000-4000-8000-000000000001', pg_temp.at_beirut('12:00'))
    ->> 'per_seat_minor')::bigint, 'the morning rush costs more than noon');
insert into public.vehicles (owner_id, vehicle_model_id, model_year, colour, plate)
select pg_temp.uid('U-ACC'), v.vehicle_model_id, v.model_year, v.colour, 'X90901'
from public.vehicles as v where v.id = 'a5700000-0000-4000-8000-000000000001';
select is(pg_temp.preview('U-DRV', (select v.id from public.vehicles as v where v.plate = 'X90901'),
  now() + interval '1 day') #>> '{}', 'invalid_input not_found', 'another member''s car is refused');
savepoint quotes;
with q as (
  insert into private.route_quotes (mode, requested_by, inputs_hash, stops, route_line, distance_m, duration_s,
    detour_m, detour_s, provider, estimated, base_distance_m, base_duration_s, expires_at, created_at)
  select 'publish', requested_by, inputs_hash, stops, route_line, distance_m, duration_s, detour_m, detour_s,
    provider, estimated, base_distance_m, base_duration_s, now() - interval '1 minute', now() - interval '1 hour'
  from private.route_quotes where id = (select id from quote)
  returning id
) update quote set id = (select id from q);
select is(pg_temp.preview('U-DRV', null, now() + interval '1 day') #>> '{}', 'quote_expired p_route_quote_id',
  'an expired quote is refused');
rollback to savepoint quotes;

-- The rate limits (x3 §4.1).
update public.app_settings set value = '1' where key like 'limits.price\_%';
delete from private.rate_limit_counters;
select is(pg_temp.price('U-PIN') <> 'nothing', true, 'the first read');
select is(pg_temp.run('U-PIN', $q$public.get_trip_prices(array[gen_random_uuid()])$q$) #>> '{}', 'rate_limited',
  'the next is limited');

select pg_temp.breakdown('U-PIN') is not null as first;
select is(pg_temp.breakdown('U-PIN') #>> '{}', 'rate_limited', 'the breakdown is limited');
select pg_temp.preview('U-DRV', null, now() + interval '1 day') is not null as first;
select is(pg_temp.preview('U-DRV', null, now() + interval '1 day') #>> '{}', 'rate_limited', 'the preview is limited');

select ok(has_function_privilege('authenticated', 'public.get_trip_prices(uuid[])', 'execute')
  and not has_function_privilege('anon', 'public.get_trip_prices(uuid[])', 'execute'), 'members only');
select * from finish();
rollback;
