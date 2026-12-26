-- B30 and B47: the time of public.search_trips against design 04 §2.8 (p95 at most 50 ms with 2,000 scheduled
-- occurrences in the 7-day horizon), and the plan it uses. LOCAL database only, everything rolls back:
--   psql "postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres" -X -f load/data/search-p95.sql
-- Set -v shape=one to put all the trips on one campus (the worst case); the default spreads them over every open one.
-- Fictitious personas and straight lines only. It times the database function alone: no HTTP, no token check, no
-- detour refinement (that is search-trips and trip-quote).
\set ON_ERROR_STOP on
\if :{?shape}
\else
  \set shape spread
\endif
-- A database reached over the network may be a real one, whatever app.env says.
select :'HOST' in ('127.0.0.1', 'localhost', '::1') as local_host \gset
\if :local_host
\else
  \echo refused: connect to the local stack on 127.0.0.1
  \quit
\endif
\set cousj_fixtures true
begin;
do $guard$
begin
  if lower(btrim(coalesce(current_setting('app.env', true), ''))) not in ('', 'local', 'ci') then
    raise exception 'refused: this measurement is for the local stack';
  end if;
end
$guard$;
\ir ../../supabase/tests/fixtures/personas.sql
select set_config('cousj.shape', :'shape', true) as shape;

-- One fictitious driver per trip (a driver's trips may not overlap).
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', ('95ad0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  'authenticated', 'authenticated', 'p95-' || n || '@load.test', now(), '{}', '{}', now(), now(), '', '', '', ''
from generate_series(1, 2016) as n;
insert into public.profiles (id, first_name, last_name, badge, is_demo, home_campus_id, verified_at)
select ('95ad0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'Load', 'Driver ' || n, 'student', false,
  (select id from public.campuses where code = 'CST'), now() - interval '20 days'
from generate_series(1, 2016) as n;
insert into public.profile_private (user_id, account_status, badge_source, onboarded_at)
select ('95ad0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'active', 'idp_role', now() - interval '25 days'
from generate_series(1, 2016) as n;

-- 2,016 trips: 336 a day on each of the next 6 days (the last day of the search horizon), half each way. Each starts 4 to 15 km from its campus on one of 16 bearings.
create temporary table plan on commit drop as
with campus as (
  select c.id, c.location::geometry as at, row_number() over (order by c.code) - 1 as k, count(*) over () as total
  from public.campuses as c
  where c.active and (current_setting('cousj.shape') = 'spread' or c.code = 'CST')
)
select g.n, c.id as campus_id, s.direction, d.day_no,
  st_project(c.at::geography, 4000 + (n * 733 % 11000), radians((n % 16) * 22.5))::geometry as home,
  c.at as campus_at,
  (((now() at time zone 'Asia/Beirut')::date + d.day_no)
    + case when s.direction = 'to_campus' then time '06:30' + ((n * 7) % 150) * interval '1 minute'
      else time '12:00' + ((n * 13) % 360) * interval '1 minute' end) at time zone 'Asia/Beirut' as dep
from generate_series(1, 2016) as g (n)
cross join lateral (select (g.n - 1) % 6 + 1 as day_no) as d
cross join lateral (select (array['to_campus', 'from_campus']::public.trip_direction[])[(g.n - 1) / 6 % 2 + 1] as direction) as s
join campus as c on c.k = (g.n - 1) / 12 % c.total;

insert into public.trips (occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, window_end_at, seats_total, route_line, route_duration_s, route_version)
select (p.dep at time zone 'Asia/Beirut')::date,
  ('95ad0000-0000-4000-8000-' || lpad(p.n::text, 12, '0'))::uuid, p.campus_id, p.direction,
  p.home::geography, 'Fictitious corner', p.dep,
  case when p.direction = 'to_campus' then p.dep + interval '20 minutes' end, p.dep + interval '1 minute', 3,
  case when p.direction = 'to_campus' then st_makeline(p.home, p.campus_at)
    else st_makeline(p.campus_at, p.home) end::geography, 1200, 1
from plan as p;
-- Each trip's two ends, and two confirmed riders with their stops on the way, so the search does the same work on
-- them as on a trip with seats taken.
create temporary table rider on commit drop as
select ('96ad0000-0000-4000-8000-' || lpad((t.n * 2 - 2 + s.seat)::text, 12, '0'))::uuid as passenger_id,
  gen_random_uuid() as booking_id, t.id as trip_id, t.driver_id, t.departure_at, s.seat, s.along,
  case when t.direction = 'to_campus' then 'pickup' else 'dropoff' end as kind
from (select x.*, right(x.driver_id::text, 12)::int as n from public.trips as x
    where x.home_label = 'Fictitious corner') as t
cross join (values (1, 0.35), (2, 0.65)) as s (seat, along);
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', r.passenger_id, 'authenticated', 'authenticated',
  'p95r-' || r.passenger_id || '@load.test', now(), '{}', '{}', now(), now(), '', '', '', ''
from rider as r;
insert into public.profiles (id, first_name, last_name, badge, is_demo, home_campus_id)
select r.passenger_id, 'Load', 'Rider', 'student', false, (select id from public.campuses where code = 'CST')
from rider as r;
insert into public.bookings (id, trip_id, passenger_id, driver_id, pickup_label, window_start_at, window_end_at,
  edit_seq_seen)
select r.booking_id, r.trip_id, r.passenger_id, r.driver_id, 'Fictitious corner', r.departure_at,
  r.departure_at + interval '1 minute', 0
from rider as r;
insert into public.trip_stops (trip_id, seq, kind, booking_id, owner_id, point, label)
select r.trip_id, r.seat, r.kind::public.stop_kind, r.booking_id, r.passenger_id,
  st_lineinterpolatepoint(t.route_line::geometry, r.along)::geography, 'Fictitious corner'
from rider as r
join public.trips as t on t.id = r.trip_id;
insert into public.trip_stops (trip_id, seq, kind, point, label)
select t.id, v.seq, v.kind::public.stop_kind, st_lineinterpolatepoint(t.route_line::geometry, v.along)::geography,
  'Fictitious corner'
from public.trips as t
cross join (values (0, 'origin', 0.0), (5, 'destination', 1.0)) as v (seq, kind, along)
where t.home_label = 'Fictitious corner';
update public.trips set seats_booked = 2 where home_label = 'Fictitious corner';
analyze public.bookings;
analyze public.trips;
analyze public.trip_stops;

select current_setting('cousj.shape') as shape, count(*) as trips, count(distinct campus_id) as campuses
from public.trips where home_label = 'Fictitious corner';

-- 600 searches as a signed-in member, each from the middle of a planned trip's line, so every one has a match.
create temporary table timing (ms double precision, found int) on commit drop;
do $measure$
declare
  r record;
  v_started timestamptz;
  v jsonb;
begin
  for r in
    select p.campus_id, p.direction, p.day_no,
      st_lineinterpolatepoint(st_makeline(p.home, p.campus_at), 0.3) as pin,
      (p.dep at time zone 'Asia/Beirut') as local_dep
    from plan as p
    order by md5(p.home::text || p.dep::text)
    limit 600
  loop
    perform pg_catalog.set_config('role', 'none', true);
    delete from private.rate_limit_counters;
    perform tests.authenticate_as('U-ACC');
    v_started := clock_timestamp();
    v := to_jsonb(public.search_trips(r.direction::text, r.campus_id, st_y(r.pin), st_x(r.pin), r.local_dep::date,
      date_trunc('minute', r.local_dep)::time));
    perform pg_catalog.set_config('role', 'none', true);
    insert into timing values (extract(epoch from clock_timestamp() - v_started) * 1000,
      jsonb_array_length(v));
  end loop;
end
$measure$;
reset role;

select count(*) as searches,
  round(percentile_cont(0.5) within group (order by ms)::numeric, 1) as p50_ms,
  round(percentile_cont(0.95) within group (order by ms)::numeric, 1) as p95_ms,
  round(max(ms)::numeric, 1) as max_ms,
  min(found) as fewest_rows, round(avg(found), 1) as mean_rows, max(found) as most_rows,
  case when percentile_cont(0.95) within group (order by ms) <= 50 then 'met' else 'NOT MET' end as target_50_ms
from timing;

-- The plan of one search, nested statements included.
load 'auto_explain';
set local auto_explain.log_min_duration = 0;
set local auto_explain.log_analyze = on;
set local auto_explain.log_buffers = on;
set local auto_explain.log_nested_statements = on;
set local client_min_messages = log;
delete from private.rate_limit_counters;
do $explain$
declare
  r record;
begin
  select p.campus_id, p.direction, st_lineinterpolatepoint(st_makeline(p.home, p.campus_at), 0.3) as pin,
    (p.dep at time zone 'Asia/Beirut') as local_dep
  into r from plan as p where p.direction = 'to_campus' order by md5(p.home::text || p.dep::text) limit 1;
  perform tests.authenticate_as('U-ACC');
  perform public.search_trips(r.direction::text, r.campus_id, st_y(r.pin), st_x(r.pin), r.local_dep::date,
    date_trunc('minute', r.local_dep)::time);
  perform pg_catalog.set_config('role', 'none', true);
end
$explain$;
rollback;
