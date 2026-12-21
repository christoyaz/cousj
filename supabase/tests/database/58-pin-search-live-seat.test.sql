-- B32 part 3a follow-up (design 03 §4.4 search_passenger_requests with §4.5 step 8, DL-18; 08 §9.2, V-3): the pin search
-- does not list a pin whose owner already holds a live seat (confirmed or boarded) for the same need: the same
-- direction on the same Beirut date, any campus, or a trip whose window meets this one's. Otherwise create_invite
-- answers such a pin with not_found and the driver learns that the member rides that day. A cancelled seat, another
-- day, or a return trip clear of the window do not hide the pin. Coordinator decision, 18 Dec 2026. Fictitious people
-- and public corners only; everything rolls back.
-- covers: public.search_passenger_requests
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(10);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- The pin ids U-DRV finds on T1 (as the driver, rolled back).
create function pg_temp.ids() returns text[]
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as('U-DRV');
  select public.search_passenger_requests('a2800000-0000-4000-8000-000000000001') into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return coalesce((select array_agg(e ->> 'passenger_request_id' order by e ->> 'passenger_request_id')
                   from jsonb_array_elements(v) as x (e)), '{}');
end;
$$;

-- A seat for U-PIN (a booking as personas.sql writes one) on a copy of T1 run by U-ACC (made once), shifted by
-- p_shift, the other way when p_back; returns the booking id.
create function pg_temp.seat(p_id uuid, p_shift interval, p_back boolean default false, p_status text default 'confirmed')
returns uuid
language plpgsql as $$
declare
  v_cols text := (select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position)
    from information_schema.columns as c where c.table_schema = 'public' and c.table_name = 'trips'
      and c.is_generated = 'NEVER');
  v_booking uuid := gen_random_uuid();
begin
  delete from tt;
  insert into tt select * from public.trips where id = 'a2800000-0000-4000-8000-000000000001' and p_id not in (select id from public.trips);
  update tt set id = p_id, driver_id = pg_temp.uid('U-ACC'), seats_booked = 0, route_version = 1, edit_seq = 1,
    departure_at = departure_at + p_shift, window_end_at = window_end_at + p_shift,
    planned_arrival_at = planned_arrival_at + p_shift,
    latest_arrival_at = case when p_back then null else latest_arrival_at + p_shift end,
    direction = case when p_back then 'from_campus' else direction end::public.trip_direction,
    occurrence_date = ((departure_at + p_shift) at time zone 'Asia/Beirut')::date;
  execute format('insert into public.trips (%s) select %s from tt', v_cols, v_cols);
  insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
    confirmed_at, edit_seq_seen, boarded_at, cancelled_at)
  select v_booking, t.id, pg_temp.uid('U-PIN'), t.driver_id, p_status::public.booking_status, 'Jal el Dib roundabout',
    t.departure_at, t.window_end_at, now(), t.edit_seq, case when p_status = 'boarded' then now() end,
    case when p_status like 'cancelled%' then now() end
  from public.trips as t where t.id = p_id;
  return v_booking;
end;
$$;

create temp table tt on commit drop as select * from public.trips where false;
grant all on tt to public;
create temp table k (name text primary key, v uuid) on commit drop;
grant all on k to public;
insert into k values ('r1', 'a3200000-0000-4000-8000-000000000001'), ('r2', 'a3200000-0000-4000-8000-000000000002');
create function pg_temp.k(p text) returns uuid language sql stable as $$ select v from k where name = p $$;

select ok(pg_temp.k('r2')::text = any (pg_temp.ids()) and pg_temp.k('r1')::text = any (pg_temp.ids()),
  'baseline: U-PIN''s pin R2 and U-INV''s R1 are listed on T1');

-- The same direction on the same Beirut date, any trip: a confirmed seat hides the pin; the other pin stays.
insert into k select 'b1', pg_temp.seat('a2800000-0000-4000-8000-0000000000e1', interval '5 hours');
select ok(not (pg_temp.k('r2')::text = any (pg_temp.ids())), 'a confirmed seat the same day and direction: R2 is not listed');
select ok(pg_temp.k('r1')::text = any (pg_temp.ids()), 'and R1, whose owner has no seat, still is');
delete from public.bookings where id = pg_temp.k('b1');
insert into k select 'b1b', pg_temp.seat('a2800000-0000-4000-8000-0000000000e1', interval '5 hours', false, 'boarded');
select ok(not (pg_temp.k('r2')::text = any (pg_temp.ids())), 'a boarded seat hides it too');
delete from public.bookings where id = pg_temp.k('b1b');
insert into k select 'b1c', pg_temp.seat('a2800000-0000-4000-8000-0000000000e1', interval '5 hours', false, 'cancelled_by_passenger');
select ok(pg_temp.k('r2')::text = any (pg_temp.ids()), 'a cancelled seat does not: R2 is listed again');
delete from public.bookings where id = pg_temp.k('b1c');

-- Another day, the same direction: no hiding.
insert into k select 'b2', pg_temp.seat('a2800000-0000-4000-8000-0000000000e2', interval '1 day');
select ok(pg_temp.k('r2')::text = any (pg_temp.ids()), 'a seat the next day: R2 is listed');
delete from public.bookings where id = pg_temp.k('b2');

-- The return trip: another direction, the same day, clear of T1's window: no hiding (a round trip is allowed).
insert into k select 'b3', pg_temp.seat('a2800000-0000-4000-8000-0000000000e3', interval '10 hours', true);
select ok(pg_temp.k('r2')::text = any (pg_temp.ids()), 'a return trip the same day, clear of the window: R2 is listed');
delete from public.bookings where id = pg_temp.k('b3');

-- The window branch: another direction, the same day, overlapping T1's window: hidden.
insert into k select 'b4', pg_temp.seat('a2800000-0000-4000-8000-0000000000e4', interval '10 minutes', true);
select ok(not (pg_temp.k('r2')::text = any (pg_temp.ids())), 'a return seat whose window meets T1''s: R2 is not listed');
delete from public.bookings where id = pg_temp.k('b4');
insert into k select 'b4b', pg_temp.seat('a2800000-0000-4000-8000-0000000000e4', interval '10 minutes', true, 'boarded');
select ok(not (pg_temp.k('r2')::text = any (pg_temp.ids())), 'boarded, the same');
delete from public.bookings where id = pg_temp.k('b4b');

-- A seat of the pin's owner on T1 itself still hides it (the older rule).
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed', 'Jal el Dib roundabout', t.departure_at, t.window_end_at,
  now(), t.edit_seq
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select ok(not (pg_temp.k('r2')::text = any (pg_temp.ids())), 'a seat on T1 itself: R2 is not listed (as before)');

select * from finish();
rollback;
