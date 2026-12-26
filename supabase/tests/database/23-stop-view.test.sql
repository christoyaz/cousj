-- B30 part 1b, private.stop_view (design 08 V-9, AC-01; 02 §7.1, DM-6; 03 §4.4; BUILD-STEPS B30, the S0-92 and
-- S0-95 amendments; the 1b round 1 council; the student's Q33 of Tue 8 Dec 2026 and its council, decisions log):
-- what a member who is not in the car sees of a trip's pickups and drop-offs, under
-- visibility.stops_before_acceptance. `area` (the default): the cell a stop falls in, 0.0037° latitude by
-- 0.0045° longitude (at least 410 m a side in Lebanon) in a busy town, 0.0074° by 0.0090° (at least 820 m)
-- elsewhere, the level read from the coarse cell's middle against a fixed list of busy boxes; one area per cell
-- and kind with the count of its live stops; the centre just outside the cell, 26 m past the middle of the edge
-- md5 of the cell picks, at 6 decimals; the radius 500 m busy, 1,000 m quiet. So every pin of an area is at least
-- 26 m from its centre and never on it, the cell a searcher can work out holds a 200 m disc, the same point gives
-- the same circle on every trip, and no stop, place, setting or clock changes a size. `snapped`: the nearest
-- active place within 1 km, else a fixed grid point
-- about 500 m apart. `exact`: the point. Each with the locality of the nearest active place within 5 km, never
-- the label a passenger typed, an owner, a booking or a stop's times. Fictitious people and public corners only;
-- everything rolls back.
begin;
-- The reference places of b15_reference_places are left out: these cases count places they set up themselves.
delete from public.places where name not like 'Fixture%';
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(45);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- A point p_m metres from p_from at an azimuth in degrees, rounded to 5 decimals as a stored pin is.
create function pg_temp.pt(p_from geography, p_m float8, p_az float8) returns geography
language sql immutable as $$
  select st_setsrid(st_makepoint(round(st_x(g)::numeric, 5)::float8, round(st_y(g)::numeric, 5)::float8), 4326)::geography
  from (select st_project(p_from, p_m, radians(p_az))::geometry as g) as x
$$;
create function pg_temp.ll(p_lat numeric, p_lng numeric) returns geography
language sql immutable as $$
  select st_setsrid(st_makepoint(p_lng::float8, p_lat::float8), 4326)::geography
$$;
-- A point's level and cell (the rule under test, written out here once): the coarse cell's middle inside a busy
-- box gives the busy cell, else the coarse cell is the area's.
create function pg_temp.cell(p geography) returns text
language sql immutable as $$
  select case when exists (select 1 from (values (33.80, 34.02, 35.46, 35.66), (34.38, 34.47, 35.78, 35.87),
        (33.53, 33.59, 35.35, 35.41), (33.82, 33.87, 35.87, 35.94)) as b (lat0, lat1, lng0, lng1)
      where (floor(y / 0.0074) + 0.5) * 0.0074 between b.lat0 and b.lat1
        and (floor(x / 0.0090) + 0.5) * 0.0090 between b.lng0 and b.lng1)
    then format('b:%s:%s', floor(y / 0.0037), floor(x / 0.0045))
    else format('q:%s:%s', floor(y / 0.0074), floor(x / 0.0090)) end
  from (select st_y(p::geometry)::numeric as y, st_x(p::geometry)::numeric as x) as v
$$;

-- The pickups. Trip X: A on T1's line halfway to CST, B 1 km north of it, C 3 km south of A, 4 km from the
-- retired Mkalles meeting point, and D 300 m east of C. Trip Y: E 6 km south of A, F 150 m east of E, G 400 m
-- south of the Kaslik fixture place and H 220 m east of G.
create temp table p (code text primary key, g geography);
insert into p values ('A', 'SRID=4326;POINT(35.59512 33.92353)'::geography), ('K', 'SRID=4326;POINT(35.6267 33.9817)'::geography),
  ('M', 'SRID=4326;POINT(35.56 33.87)'::geography);
insert into p select 'B', pg_temp.pt(g, 1000, 0) from p where code = 'A';
insert into p select 'C', pg_temp.pt(g, 3000, 180) from p where code = 'A';
insert into p select 'D', pg_temp.pt(g, 300, 90) from p where code = 'C';
insert into p select 'E', pg_temp.pt(g, 6000, 180) from p where code = 'A';
insert into p select 'F', pg_temp.pt(g, 150, 90) from p where code = 'E';
insert into p select 'G', pg_temp.pt(g, 400, 180) from p where code = 'K';
insert into p select 'H', pg_temp.pt(g, 220, 90) from p where code = 'G';
-- For `snapped`: N 800 m west of the inactive Mkalles point, far from any active place; P 1.2 km south of the
-- Kaslik place; Q 950 m north of it.
insert into p select 'N', pg_temp.pt(g, 800, 270) from p where code = 'M';
insert into p select 'P', pg_temp.pt(g, 1200, 180) from p where code = 'K';
insert into p select 'Q', pg_temp.pt(g, 950, 0) from p where code = 'K';
create function pg_temp.g(p_code text) returns geography
language sql stable as $$
  select p.g from p where p.code = p_code
$$;

-- Trips to CST tomorrow by 07:55 on T1's line, X by U-PIN, Y by U-CXL, W by U-PAST and V by U-INV, and Z from
-- CST at 17:00 by U-UNR, each with its two ends; pickups (drop-offs on Z) owned by other members, each with a
-- label its passenger typed.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, window_end_at, seats_total, route_line, route_duration_s, route_version)
select v.id::uuid, (now() at time zone 'Asia/Beirut')::date + 1, pg_temp.uid(v.driver), c.id, v.dir::public.trip_direction,
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', ((now() at time zone 'Asia/Beirut')::date + 1 + v.dep) at time zone 'Asia/Beirut',
  case when v.dir = 'to_campus' then ((now() at time zone 'Asia/Beirut')::date + 1 + time '07:55') at time zone 'Asia/Beirut' end,
  ((now() at time zone 'Asia/Beirut')::date + 1 + v.dep + interval '50 minutes') at time zone 'Asia/Beirut', 4,
  st_makeline(st_setsrid(st_makepoint(35.6267, 33.9817), 4326), c.location::geometry)::geography, 1320, 1
from (values ('c3100000-0000-4000-8000-000000000001', 'U-PIN', time '07:30', 'to_campus'),
             ('c3100000-0000-4000-8000-000000000002', 'U-CXL', time '07:31', 'to_campus'),
             ('c3100000-0000-4000-8000-000000000003', 'U-PAST', time '07:32', 'to_campus'),
             ('c3100000-0000-4000-8000-000000000004', 'U-INV', time '07:33', 'to_campus'),
             ('c3100000-0000-4000-8000-000000000005', 'U-UNR', time '17:00', 'from_campus')) as v (id, driver, dep, dir)
join public.campuses as c on c.code = 'CST';
-- Since B33 a pickup or drop-off names its own booking (02 §6.3.4, trip_stops_booking_chk), which stop_view never
-- reads: each fixture stop gets one, written as the owner, cancelled so that no two windows of a rider clash.
create function pg_temp.bk(p_trip uuid, p_owner uuid) returns uuid
language sql as $$
  insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
    edit_seq_seen, cancelled_at)
  select t.id, p_owner, t.driver_id, 'cancelled_by_passenger', 'Fixture', t.departure_at, t.window_end_at, 1, now()
  from public.trips as t where t.id = p_trip
  returning id
$$;
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, booking_id)
select t.id, 0, 'origin'::public.stop_kind, case when t.direction = 'to_campus' then t.driver_id end,
  case when t.direction = 'to_campus' then t.home_pin else c.location end, 'End', null::uuid
from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id::text like 'c3100000-%'
union all
select t.id, 5, 'destination', case when t.direction = 'from_campus' then t.driver_id end,
  case when t.direction = 'from_campus' then t.home_pin else c.location end, 'End', null
from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id::text like 'c3100000-%'
union all
select ('c3100000-0000-4000-8000-00000000000' || s.trip)::uuid, s.seq, s.kind::public.stop_kind, pg_temp.uid(s.owner),
  pg_temp.g(s.code), 'Fixture typed label ' || s.code,
  pg_temp.bk(('c3100000-0000-4000-8000-00000000000' || s.trip)::uuid, pg_temp.uid(s.owner))
from (values ('1', 1, 'pickup', 'U-REQ', 'A'), ('1', 2, 'pickup', 'U-INV', 'B'), ('1', 3, 'pickup', 'U-UNR', 'C'),
             ('1', 4, 'pickup', 'U-PAST', 'D'), ('2', 1, 'pickup', 'U-REQ', 'E'), ('2', 2, 'pickup', 'U-INV', 'F'),
             ('2', 3, 'pickup', 'U-UNR', 'G'), ('2', 4, 'pickup', 'U-PAST', 'H'), ('3', 1, 'pickup', 'U-REQ', 'A'),
             ('4', 1, 'pickup', 'U-BLK', 'A'), ('4', 2, 'pickup', 'U-REQ', 'N'), ('4', 3, 'pickup', 'U-REQ', 'P'),
             ('4', 4, 'pickup', 'U-REQ', 'Q'), ('5', 1, 'dropoff', 'U-REQ', 'A'), ('5', 2, 'dropoff', 'U-INV', 'C'))
  as s (trip, seq, kind, owner, code);

create function pg_temp.sv(p_n int, p_mode text default 'area') returns jsonb
language sql stable as $$
  select private.stop_view(('c3100000-0000-4000-8000-00000000000' || p_n)::uuid, p_mode)
$$;
create function pg_temp.c(p jsonb) returns geography
language sql immutable as $$
  select st_setsrid(st_makepoint((p #>> '{centre,lng}')::float8, (p #>> '{centre,lat}')::float8), 4326)::geography
$$;
-- W's one pickup moved to a point; W's area.
create function pg_temp.w_at(p geography) returns jsonb
language sql as $$
  update public.trip_stops set point = p where trip_id = 'c3100000-0000-4000-8000-000000000003' and seq = 1;
  select private.stop_view('c3100000-0000-4000-8000-000000000003', 'area') -> 0;
$$;
create temp table x as select pg_temp.sv(1) as v;
create temp table y as select pg_temp.sv(2) as v;

-- 1. The function (02 §5.1: owner only, the generated matrix checks the grants).
select is((select p.proconfig from pg_catalog.pg_proc as p where p.oid = 'private.stop_view'::regproc),
  array['search_path=""'], 'stop_view has an empty search_path');
select is(private.stop_view('c3000000-0000-4000-8000-0000000000ff', 'area'), '[]'::jsonb, 'a trip with no pickup: no area');
select throws_ok($$select private.stop_view('c3100000-0000-4000-8000-000000000001', 'hidden')$$, 'PT400', 'invalid_input',
  'an unknown mode is refused');

-- 2. `area`: the shape; 500 m in the Beirut box; each real point inside, at least 26 m from the centre (Q33: never
-- the pin).
select is((select array_agg(k order by k) from jsonb_object_keys((select v -> 0 from x)) as k),
  array['centre', 'count', 'kind', 'locality', 'radius_m'], 'an area is its kind, centre, radius, count and locality only');
select is((select array_agg(distinct (e ->> 'radius_m')::int) from jsonb_array_elements((select v from x) || (select v from y)) as e),
  array[500], 'every radius in the Beirut busy box is 500 m');
select is((select jsonb_agg(e -> 'count') from jsonb_array_elements((select v from x)) as e), '[1, 1, 2]'::jsonb,
  'X''s four pickups: A and B alone, C and D (300 m apart, one 410 m cell) one area with a count of 2');
select is((select bool_and(st_distance(pg_temp.c(e), pg_temp.g(m.code)) between 26 and 500)
    from x, jsonb_array_elements(x.v) with ordinality as a (e, n), (values (1, 'A'), (2, 'B'), (3, 'C'), (3, 'D')) as m (n, code)
    where a.n = m.n), true, 'each real point is 26 to 500 m from its centre');
select is((select count(*)::int from jsonb_array_elements((select v from x) || (select v from y)) as e
    where ((e #>> '{centre,lat}')::numeric * 1000000) % 10 <> 5 and ((e #>> '{centre,lng}')::numeric * 1000000) % 10 <> 5), 0,
  'every centre has a 6th decimal of 5 in one number, so it is never a stored (5-decimal) pin');
select is(pg_temp.sv(1), (select v from x), 'the same trip twice gives the same circles');

-- 3. The cell decides (round 1, flaws 1 and 2): the circle depends on the cell only.
create temp table cell as
  select floor(33.92353 / 0.0037) * 0.0037 as lat0, floor(35.59512 / 0.0045) * 0.0045 as lng0;
select is((select pg_temp.w_at(pg_temp.pt(pg_temp.ll(lat0, lng0), 1.5, 45)) from cell),
  (select pg_temp.w_at(pg_temp.pt(pg_temp.ll(lat0 + 0.0037, lng0 + 0.0045), 1.5, 225)) from cell),
  'two points at opposite corners of one cell, just inside, give the same area');
select is((select pg_temp.w_at(pg_temp.ll(lat0, lng0 + 0.001)) from cell),
  (select pg_temp.w_at(pg_temp.ll(lat0 + 0.001, lng0 + 0.001)) from cell),
  'a point on the cell''s lower grid line falls in that cell (the floor)');
select is((select pg_temp.w_at(pg_temp.g('A'))), (select v -> 0 from x),
  'A on another trip, with another rider and another stop id, gives X''s area for A');
select is((select v -> 0 from (select pg_temp.sv(4) as v) as z), (select v -> 0 from x),
  'and on a third trip whose other pickups lie elsewhere');
delete from public.trip_stops where trip_id = 'c3100000-0000-4000-8000-000000000003' and seq = 1;
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, booking_id)
values ('c3100000-0000-4000-8000-000000000003', 1, 'pickup', pg_temp.uid('U-ACC'), pg_temp.g('A'), 'Another typed label',
  pg_temp.bk('c3100000-0000-4000-8000-000000000003', pg_temp.uid('U-ACC')));
select is(pg_temp.sv(3) -> 0, (select v -> 0 from x), 'deleted and written again, by another rider, the same area');

-- The flaw-1 regression: another stop at 0, 50, 150, 300 or 600 m east of A, or 20 m west, never moves A's area;
-- one in A's cell only raises its count. A's cell starts about 11 m west of A and ends about 400 m east of it, so
-- 20 m west and 600 m east are other cells: nothing merges across cells (round 2).
create function pg_temp.neighbour(p_m float8, p_az float8 default 90) returns text
language plpgsql as $$
declare
  v_before jsonb := pg_temp.sv(3) -> 0;
  v_after jsonb;
begin
  insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, booking_id)
  values ('c3100000-0000-4000-8000-000000000003', 2, 'pickup', pg_temp.uid('U-BLK'), pg_temp.pt(pg_temp.g('A'), p_m, p_az), 'n',
    pg_temp.bk('c3100000-0000-4000-8000-000000000003', pg_temp.uid('U-BLK')));
  select e into v_after from jsonb_array_elements(pg_temp.sv(3)) as e
  where e -> 'centre' = v_before -> 'centre' and e -> 'radius_m' = v_before -> 'radius_m';
  delete from public.trip_stops where trip_id = 'c3100000-0000-4000-8000-000000000003' and seq = 2;
  return coalesce(v_after ->> 'count', 'moved');
end;
$$;
select is(array[pg_temp.neighbour(0), pg_temp.neighbour(50), pg_temp.neighbour(150), pg_temp.neighbour(300), pg_temp.neighbour(600),
    pg_temp.neighbour(20, 270)], array['2', '2', '2', '2', '1', '1'],
  'a stop added 0 to 300 m east (A''s cell) only counts; 600 m east or 20 m west (other cells) changes nothing');
select is(pg_temp.sv(3) -> 0, (select v -> 0 from x), 'and once it is gone, A''s area is as before');

-- 4. Containment and the gap (round 1; Q33): 8 × 8 points across one cell, all four corners and edges included
-- (the last row and column 0.00001° inside), in busy cells at 33.9 and 33.55 N and quiet cells at 33.05, 34.1 and
-- 34.7 N: each stays in that cell, is at least 26 m from its centre and inside its radius.
create function pg_temp.sweep() returns text
language plpgsql as $$
declare
  v jsonb;
  v_pt geography;
  v_n int := 0;
  v_out int := 0;
  v_near int := 0;
  v_far int := 0;
  v_dp numeric;
  v_dl numeric;
  v_lat0 numeric;
  v_lng0 numeric;
  v_level text;
  v_key text;
begin
  for v_lat0, v_lng0, v_level in select * from (values (33.9, 35.5, 'b'), (33.55, 35.38, 'b'), (33.05, 35.3, 'q'),
      (34.1, 35.7, 'q'), (34.7, 36.1, 'q')) as w (lat, lng, lvl) loop
    v_dp := case v_level when 'b' then 0.0037 else 0.0074 end;
    v_dl := case v_level when 'b' then 0.0045 else 0.0090 end;
    v_lat0 := floor(v_lat0 / v_dp) * v_dp;
    v_lng0 := floor(v_lng0 / v_dl) * v_dl;
    v_key := pg_temp.cell(pg_temp.ll(v_lat0 + v_dp / 2, v_lng0 + v_dl / 2));
    if left(v_key, 1) <> v_level then
      return 'the sweep cell at ' || v_lat0 || ' is ' || v_key || ', not ' || v_level;
    end if;
    for a in 0 .. 7 loop
      for b in 0 .. 7 loop
        v_pt := pg_temp.ll(least(round(v_lat0 + v_dp * a / 7.0, 5), v_lat0 + v_dp - 0.00001),
          least(round(v_lng0 + v_dl * b / 7.0, 5), v_lng0 + v_dl - 0.00001));
        if pg_temp.cell(v_pt) <> v_key then v_out := v_out + 1; end if;
        v := pg_temp.w_at(v_pt);
        v_n := v_n + 1;
        if st_distance(pg_temp.c(v), v_pt) < 26 then v_near := v_near + 1; end if;
        if st_distance(pg_temp.c(v), v_pt) > (v ->> 'radius_m')::int then v_far := v_far + 1; end if;
      end loop;
    end loop;
  end loop;
  return v_n || ' points, ' || v_out || ' outside the cell, ' || v_near || ' under 26 m, ' || v_far || ' outside the radius';
end;
$$;
select is(pg_temp.sweep(), '320 points, 0 outside the cell, 0 under 26 m, 0 outside the radius',
  'every point of a busy or quiet cell is inside its circle and at least 26 m from its centre');
select cmp_ok((select st_distance(pg_temp.c(pg_temp.w_at(q)), q)
    from (select pg_temp.ll(round((x.v #>> '{0,centre,lat}')::numeric, 5), round((x.v #>> '{0,centre,lng}')::numeric, 5)) as q
      from x) as z), '>=', 26::float8,
  'a pin set on A''s shown centre (to 5 decimals) gets a circle whose centre is at least 26 m away');
-- A's busy cell (9168, 7910) pinned: md5('b:9168:7910') starts 0x..., byte % 4 = 2, the east edge, so the centre is
-- ((9168 + 0.5) × 0.0037, (7910 + 1) × 0.0045 + 0.000285).
select is((select v #> '{0,centre}' from x), '{"lat": 33.92345, "lng": 35.599785}'::jsonb,
  'A''s centre: cell b:9168:7910, the east edge md5 picks, 26 m past it');
select cmp_ok((select count(distinct (pg_temp.w_at(pg_temp.ll(round(lat0 + 0.0037 * k + 0.001, 5), round(lng0 + 0.001, 5))) -> 'centre'
      ->> 'lng')::numeric = round(lng0 + 0.00225, 5))::int
    from cell, generate_series(0, 9) as k), '>', 1,
  'ten cells in a row have their centres on more than one side');

-- 4b. Busy or quiet (Q33: larger in quiet areas), by the coarse cell's middle against the fixed boxes only.
select is((select string_agg(t.town || ' ' || (pg_temp.w_at(pg_temp.ll(t.lat, t.lng)) ->> 'radius_m'), ', ' order by t.n)
    from (values (1, 'Saida', 33.56300, 35.37100), (2, 'Tripoli', 34.43600, 35.83400), (3, 'Zahle', 33.84700, 35.90200),
      (4, 'Jbeil', 34.12360, 35.65110), (5, 'Bcharre', 34.25100, 36.01100)) as t (n, town, lat, lng)),
  'Saida 500, Tripoli 500, Zahle 500, Jbeil 1000, Bcharre 1000', 'the three other busy towns get 500 m; Jbeil and Bcharre, quiet, 1,000 m');
select is(array[pg_temp.w_at(pg_temp.ll(34.01700, 35.60000)) ->> 'radius_m', pg_temp.w_at(pg_temp.ll(34.01900, 35.60000)) ->> 'radius_m'],
  array['500', '1000'],
  'inside the Beirut box, 34.019 N is quiet: its coarse cell''s middle (34.0215) is outside the box, so a box edge never splits a cell');
select is((select count(distinct pg_temp.w_at(pg_temp.ll(round(q.lat + 0.0037 * (k / 2), 5), round(q.lng + 0.0045 * (k % 2), 5))) -> 'centre')::int
    from (select (floor(34.1236 / 0.0074) * 0.0074 + 0.001) as lat, (floor(35.6511 / 0.0090) * 0.0090 + 0.001) as lng) as q,
      generate_series(0, 3) as k), 1, 'four points in one quiet cell, in its four busy-sized quarters, share one circle');
select is((select bool_and(st_distance(pg_temp.c(pg_temp.w_at(pg_temp.pt(m.c, r.d, r.az))), pg_temp.c(pg_temp.w_at(m.c))) = 0)
    from (select pg_temp.ll((floor(33.92353 / 0.0037) + 0.5) * 0.0037, (floor(35.59512 / 0.0045) + 0.5) * 0.0045) as c, 199 as d
      union all select pg_temp.ll((floor(34.1236 / 0.0074) + 0.5) * 0.0074, (floor(35.6511 / 0.0090) + 0.5) * 0.0090), 399) as m (c, d),
      lateral (select m.d as d, az from generate_series(0, 345, 15) as az) as r),
  true, 'a 199 m ring round a busy cell''s middle, and a 399 m ring round a quiet one''s, each stay in one area');
select is((select p.prosrc !~* '(now\(|clock_timestamp|statement_timestamp|transaction_timestamp|random\(|private\.setting|current_setting|profiles|ride_requests|bookings)'
    from pg_catalog.pg_proc as p where p.oid = 'private.stop_view'::regproc), true,
  'stop_view reads no clock, random number, setting or member table: a size never changes at run time');

-- 5. Kinds and counts: a pickup and a drop-off in one cell are two areas; a drop-off is an area like a pickup.
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, booking_id)
values ('c3100000-0000-4000-8000-000000000003', 2, 'dropoff', pg_temp.uid('U-BLK'), pg_temp.g('A'), 'n',
  pg_temp.bk('c3100000-0000-4000-8000-000000000003', pg_temp.uid('U-BLK')));
select is((select string_agg((e ->> 'kind') || ' ' || (e ->> 'count'), ',') from jsonb_array_elements(pg_temp.sv(3)) as e),
  'pickup 1,dropoff 1', 'a pickup and a drop-off in one cell give two areas');
select is((select (e -> 'centre') = (select v #> '{0,centre}' from x) from jsonb_array_elements(pg_temp.sv(3)) as e
    where e ->> 'kind' = 'dropoff'), true, 'on the same circle');
delete from public.trip_stops where trip_id = 'c3100000-0000-4000-8000-000000000003' and seq = 2;
select is((select string_agg(e ->> 'kind', ',') from jsonb_array_elements(pg_temp.sv(5)) as e), 'dropoff,dropoff',
  'a trip from the campus: its two drop-offs as areas');
select is((pg_temp.sv(5) -> 0) - 'kind', (select (v -> 0) - 'kind' from x), 'A as a drop-off is on A''s circle');

-- 6. The locality: the nearest active place within 5 km of the centre, never the label a passenger typed.
select is((select string_agg(distinct w.t, ',' order by w.t) from (select coalesce(e ->> 'locality', 'none') || ' '
    || case when (e #>> '{centre,lat}')::numeric > 33.95 then 'north' else 'south' end as t
    from jsonb_array_elements((select v from y)) as e) as w), 'Kaslik north,none south',
  'G and H near the Kaslik corner say Kaslik; E and F, far from any active place, have none');
select is((select v -> 2 -> 'locality' from x), 'null'::jsonb,
  'C, 4 km from the retired Mkalles meeting point, gets no locality from it (an inactive place is never used)');

-- 7. Nothing else (02 DM-6, 08 V-4): no owner, booking, label or times, in any mode.
select is((select count(*)::int from (values ('area'), ('snapped'), ('exact')) as m (mode),
    lateral (select private.stop_view(t.id, m.mode) as v from public.trips as t where t.id::text like 'c3100000-%') as r
    where r.v::text ~ '(owner|booking|label|eta|promised|leg_|seq|"id")'
      or position('typed label' in r.v::text) > 0
      or exists (select 1 from tests.personas as pe where pe.user_id is not null and position(pe.user_id::text in r.v::text) > 0)), 0,
  'no mode returns an owner, a booking, a label, a time, a seq or an id');

-- 8. `snapped` (S0-92): the nearest active place within 1 km, else the grid point (0.0045° of latitude, 0.0054°
-- of longitude, about 500 m each way), with the locality of the nearest active place within 5 km of it.
create function pg_temp.grid(p_code text) returns jsonb
language sql stable as $$
  select jsonb_build_object('lat', round(round(st_y(g::geometry)::numeric / 0.0045) * 0.0045, 5),
    'lng', round(round(st_x(g::geometry)::numeric / 0.0054) * 0.0054, 5)) from p where code = p_code
$$;
create temp table sv4 as select pg_temp.sv(4, 'snapped') as v;
select is((select array_agg(k order by k) from jsonb_object_keys((select v -> 0 from sv4)) as k),
  array['kind', 'locality', 'point'], 'a snapped stop is its kind, point and locality only');
select is((select v -> 0 from sv4), jsonb_build_object('kind', 'pickup', 'point', pg_temp.grid('A'), 'locality', null),
  'A, with no active place within 1 km, goes to its grid point; nothing within 5 km, no locality');
select is((select v -> 1 from sv4), jsonb_build_object('kind', 'pickup', 'point', pg_temp.grid('N'), 'locality', null),
  'N, 800 m from the inactive Mkalles point, goes to its grid point (an inactive place is never used)');
select is((select v -> 2 from sv4), jsonb_build_object('kind', 'pickup', 'point', pg_temp.grid('P'), 'locality', 'Kaslik'),
  'P, 1.2 km from the Kaslik corner, is past the 1 km bound: its grid point, near Kaslik');
select is((select v -> 3 from sv4), '{"kind": "pickup", "point": {"lat": 33.9817, "lng": 35.6267}, "locality": "Kaslik"}'::jsonb,
  'Q, 950 m from it, snaps to the corner');
select is((select count(*)::int from jsonb_array_elements((select v from sv4) || pg_temp.sv(1, 'snapped')) as e, p
    where p.code not in ('K', 'M') and (e #>> '{point,lng}')::float8 = st_x(p.g::geometry)
      and (e #>> '{point,lat}')::float8 = st_y(p.g::geometry)), 0, 'no snapped point is a real one');

-- 9. `exact`: the real point, its kind and its locality.
select is(pg_temp.sv(2, 'exact') -> 2,
  jsonb_build_object('kind', 'pickup', 'point', jsonb_build_object('lat', st_y(pg_temp.g('G')::geometry), 'lng',
    st_x(pg_temp.g('G')::geometry)), 'locality', 'Kaslik'), 'exact: G''s own point, near Kaslik');

-- 10. Through search_trips (03 §4.4). B30 part 1b put X's pickups between its two ends in the mode the setting
-- names. B33 part 2b's interim hid such a trip from search; since part 2d (doc item 19 (f)) it is found again, its
-- line cut inside every circle (21-search-trips), and its pickups are the views proved above, whoever searches. Once
-- its pickups are gone (deleted inside a rolled-back block), its two ends are.
create function pg_temp.stops(p_mode text, p_code text default 'U-ACC') returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  update public.app_settings set value = to_jsonb(p_mode) where key = 'visibility.stops_before_acceptance';
  perform tests.authenticate_as(p_code);
  select coalesce(jsonb_agg(r.x -> 'stops'), '[]') into v
  from jsonb_array_elements(public.search_trips('to_campus', (select c.id from public.campuses as c where c.code = 'CST'),
    33.92353, 35.59512, (now() at time zone 'Asia/Beirut')::date + 1, time '08:00')) as r (x)
  where r.x ->> 'trip_id' = 'c3100000-0000-4000-8000-000000000001';
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
-- X's stops in search with its pickups deleted first (then put back: the block raises and catches).
create function pg_temp.ends_only() returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  begin
    delete from public.trip_stops where trip_id = 'c3100000-0000-4000-8000-000000000001' and kind = 'pickup';
    v := pg_temp.stops('area');
    raise exception using errcode = 'P0097', message = 'undo', detail = v::text;
  exception
    when sqlstate 'P0097' then
      get stacked diagnostics v = pg_exception_detail;
  end;
  return v;
end;
$$;
select is(jsonb_path_query_array(pg_temp.stops('area') -> 0, '$[*] ? (@.kind == "pickup")'),
  private.stop_view('c3100000-0000-4000-8000-000000000001', 'area'), 'X, with four pickups, is in search, its pickups as stop_view''s areas (19 (f))');
select is(jsonb_path_query_array(pg_temp.stops('area', 'U-REQ') -> 0, '$[*] ? (@.kind == "pickup")'),
  private.stop_view('c3100000-0000-4000-8000-000000000001', 'area'), 'whoever searches');
select is(jsonb_path_query_array(pg_temp.stops('snapped') -> 0, '$[*] ? (@.kind == "pickup")'),
  private.stop_view('c3100000-0000-4000-8000-000000000001', 'snapped'), 'snapped when the setting says snapped');
select is(jsonb_path_query_array(pg_temp.stops('exact') -> 0, '$[*] ? (@.kind == "pickup")'),
  private.stop_view('c3100000-0000-4000-8000-000000000001', 'exact'), 'and exact when it says exact (21-search-trips proves the line is cut in every mode)');
select is((select string_agg(e ->> 'kind', ',' order by o) from jsonb_array_elements(pg_temp.ends_only() -> 0)
    with ordinality as s (e, o)), 'origin,destination', 'with its pickups gone, X is found again, with its two ends');

-- 11. A removed stop is left out, and leaves the others as they were (removed is final, so this comes last).
update public.trip_stops set status = 'removed' where trip_id = 'c3100000-0000-4000-8000-000000000001' and seq = 3;
select is(pg_temp.sv(1), jsonb_build_array((select v -> 0 from x), (select v -> 1 from x), (select jsonb_set(v -> 2, '{count}', '1') from x)),
  'C removed: A and B''s areas unchanged, and C and D''s area, the same circle, counts D alone');

select * from finish();
rollback;
