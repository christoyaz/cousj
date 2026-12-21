-- B32 part 2 (design 03 §4.4 search_passenger_requests; 04 §2.6; 08 V-3 as amended by S0-96, V-5, V-6, §9.1, §14.2;
-- 02 §7.1, §12.2's RPC row; T-CAMP-5, T-ONB-1): the driver of a scheduled trip finds the open pins that match it
-- (the trip's campus, direction and day, ±30 min, inside the corridor; the passenger active, not blocked either
-- way, accepting invites, not already linked to the trip), at most 20, each as an area with the passenger's name
-- and verified, never the exact point or its label. Fictitious people and public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(58);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs a statement as a persona: {"ok": result}, or {state, message, detail}. Always rolled back.
create function pg_temp.call(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    raise exception using errcode = 'P0099', message = 'rollback', detail = jsonb_build_object('ok', v)::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- The rows of search_passenger_requests(p_trip) as p_code, or the error.
create function pg_temp.search(p_code text, p_trip uuid) returns jsonb
language sql as $$
  select pg_temp.call(p_code, format('select public.search_passenger_requests(%L)', p_trip))
$$;

-- The pin ids p_code finds on p_trip, in order.
create function pg_temp.ids(p_code text, p_trip uuid) returns text[]
language sql as $$
  select coalesce(array_agg(e ->> 'passenger_request_id' order by o), '{}')
  from jsonb_array_elements(pg_temp.search(p_code, p_trip) -> 'ok') with ordinality as x (e, o)
$$;


-- stop_view's area for T1's one live pickup (B1's) moved to p_point, then rolled back.
create function pg_temp.stop_area(p_point text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  begin
    update public.trip_stops set point = p_point::extensions.geography
    where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'pickup' and status <> 'removed';
    v := private.stop_view('a2800000-0000-4000-8000-000000000001', 'area');
    raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
  exception when sqlstate 'P0099' then
    get stacked diagnostics v = pg_exception_detail;
  end;
  return v;
end;
$$;

create temp table k (name text primary key, v uuid) on commit drop;
grant all on k to public;
insert into k values ('t1', 'a2800000-0000-4000-8000-000000000001'), ('t2', 'a2800000-0000-4000-8000-000000000002'),
  ('r1', 'a3200000-0000-4000-8000-000000000001'), ('r2', 'a3200000-0000-4000-8000-000000000002'),
  ('r3', 'a3200000-0000-4000-8000-000000000003');
create function pg_temp.k(p text) returns uuid language sql stable as $$ select v from k where name = p $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 02 §12.2: T1 (U-DRV, to CST tomorrow, promised 07:55) finds R1 and R2, never R3 (U-DRV blocked U-BLK); T2 (to CSM)
-- finds none of the three CST pins (T-CAMP-5).
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')),
  array[pg_temp.k('r1')::text, pg_temp.k('r2')::text]::text[] , 'T1 finds R1 then R2 (the same detour bucket and time: the older, then the id)');
select is(pg_temp.ids('U-DRV', pg_temp.k('t2')), '{}'::text[], 'T2 to CSM finds no CST pin (DL-18, T-CAMP-5)');

-- The row: an area, the name and verified, the needed time and the note; never the point or the label (S0-96).
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.search('U-DRV', pg_temp.k('t1')) #> '{ok,0}') as k),
  array['area', 'est_detour_s', 'invited', 'needed_at', 'note', 'passenger', 'passenger_request_id', 'time_delta_s', 'time_kind'],
  'each row carries exactly these keys: no pin, no label, no id of the person');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.search('U-DRV', pg_temp.k('t1')) #> '{ok,0,passenger}') as k),
  array['first_name', 'last_name', 'verified'], 'the passenger is the name and verified only (T-ONB-1: no role, badge or faculty)');
select is(pg_temp.search('U-DRV', pg_temp.k('t1')) #> '{ok,0,passenger}',
  '{"first_name": "Rana", "last_name": "Nassar", "verified": false}'::jsonb, 'R1 is Rana Nassar, not verified (02 §12.2)');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.search('U-DRV', pg_temp.k('t1')) #> '{ok,0,area}') as k),
  array['centre', 'locality', 'radius_m'], 'the area is a centre, a radius and a locality (V-9''s area rule)');
select ok((select bool_and(st_distance(
             st_setsrid(st_makepoint((e #>> '{area,centre,lng}')::float8, (e #>> '{area,centre,lat}')::float8), 4326)::geography,
             p.pin) between 26 and (e #>> '{area,radius_m}')::int)
           from jsonb_array_elements(pg_temp.search('U-DRV', pg_temp.k('t1')) -> 'ok') as e
           join public.passenger_requests as p on p.id = (e ->> 'passenger_request_id')::uuid),
  'each pin lies inside its area, never on its centre (at least 26 m off)');
select ok(position('35.5951' in (pg_temp.search('U-DRV', pg_temp.k('t1')))::text) = 0
  and position('Jal el Dib roundabout' in (pg_temp.search('U-DRV', pg_temp.k('t1')))::text) = 0,
  'R2''s exact coordinate and its label appear nowhere in the answer');
select is((pg_temp.search('U-DRV', pg_temp.k('t1')) #>> '{ok,0,time_delta_s}')::int, 300,
  'the time fit: R1 needs 08:00, T1 promises 07:55');
-- R1 moved about 610 m off T1's line, inside the corridor: two buckets against R2's one, so R2 now ranks first.
update public.passenger_requests set pin = 'SRID=4326;POINT(35.6150 33.9468)' where id = pg_temp.k('r1');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r2')::text, pg_temp.k('r1')::text],
  'the larger detour ranks after');
select ok((select (e ->> 'est_detour_s')::int > 0 and (e ->> 'est_detour_s')::int % 120 = 0
           from jsonb_array_elements(pg_temp.search('U-DRV', pg_temp.k('t1')) -> 'ok') as e
           where e ->> 'passenger_request_id' = pg_temp.k('r1')::text),
  'the cheap detour is given in whole match.detour_bucket_s buckets, not to the second');
update public.passenger_requests set pin = 'SRID=4326;POINT(35.6078 33.9468)' where id = pg_temp.k('r1');

-- ---------------------------------------------------------------------------------------------------------------
-- Who may call it: the trip's driver only. Anyone else is not_found, as an unknown trip; an inactive member
-- account_inactive.
select is(pg_temp.search('U-ACC', pg_temp.k('t1')) ->> 'message', 'not_found', 'a passenger of T1 gets not_found');
select is(pg_temp.search('U-PIN', pg_temp.k('t1')) ->> 'message', 'not_found', 'a pin owner gets not_found');
select is(pg_temp.search('U-DRV', gen_random_uuid()) ->> 'message', 'not_found', 'an unknown trip is not_found');
select is(pg_temp.search('U-SUS', pg_temp.k('t1')) ->> 'message', 'account_inactive', 'a suspended member: account_inactive');

-- ---------------------------------------------------------------------------------------------------------------
-- The filters, one at a time, each on R2 (U-PIN).
-- accept_invites off (08 §9.1): its pins are not shown at all.
update public.profile_private set accept_invites = false where user_id = pg_temp.uid('U-PIN');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text], '"Drivers may invite me" off hides the pin');
update public.profile_private set accept_invites = true where user_id = pg_temp.uid('U-PIN');
-- A block the other way (U-PIN blocks U-DRV) hides it too (V-5).
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-PIN'), pg_temp.uid('U-DRV'));
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text], 'a block by the passenger hides the pin (V-5)');
delete from public.blocks where blocker_id = pg_temp.uid('U-PIN') and blocked_id = pg_temp.uid('U-DRV');
-- A suspended passenger's pin is not shown (V-6).
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '3 days'
where user_id = pg_temp.uid('U-PIN');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text], 'a suspended passenger''s pin is hidden (V-6)');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-PIN');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text, pg_temp.k('r2')::text],
  'and all three restored, R2 is back');
-- The time fit: 08:30 is 35 min after the 07:55 promise.
update public.passenger_requests set local_time = '08:31', needed_at = needed_at + interval '31 minutes',
  expires_at = expires_at + interval '31 minutes' where id = pg_temp.k('r2');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text], 'a pin needed 36 min after the promise is out');
update public.passenger_requests set local_time = '08:25', needed_at = needed_at - interval '6 minutes',
  expires_at = expires_at - interval '6 minutes' where id = pg_temp.k('r2');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text, pg_temp.k('r2')::text],
  'and one needed exactly 30 min after it is in (the bound is inclusive)');
update public.passenger_requests set local_time = '08:00', needed_at = needed_at - interval '25 minutes',
  expires_at = expires_at - interval '25 minutes' where id = pg_temp.k('r2');
-- The direction: a from-campus pin is never offered to a to-campus trip.
update public.passenger_requests set direction = 'from_campus', time_kind = 'depart_at' where id = pg_temp.k('r2');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text], 'another direction is out');
update public.passenger_requests set direction = 'to_campus', time_kind = 'arrive_by' where id = pg_temp.k('r2');
-- The day: the same time a day later is another day.
update public.passenger_requests set local_date = local_date + 1, needed_at = needed_at + interval '1 day',
  expires_at = expires_at + interval '1 day' where id = pg_temp.k('r2');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text], 'another day (and so another time) is out');
update public.passenger_requests set local_date = local_date - 1, needed_at = needed_at - interval '1 day',
  expires_at = expires_at - interval '1 day' where id = pg_temp.k('r2');
-- The corridor: 3 km from T1's line (Broummana, inland).
update public.passenger_requests set pin = 'SRID=4326;POINT(35.6400 33.8850)' where id = pg_temp.k('r2');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text], 'a pin outside the 3 km corridor is out');
update public.passenger_requests set pin = 'SRID=4326;POINT(35.5951 33.9235)' where id = pg_temp.k('r2');
-- Closed or expired pins are out.
update public.passenger_requests set status = 'cancelled' where id = pg_temp.k('r2');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text], 'a cancelled pin is out');
update public.passenger_requests set status = 'open' where id = pg_temp.k('r2');
update public.passenger_requests set expires_at = now() - interval '1 second' where id = pg_temp.k('r2');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text], 'a pin past its expiry, before the tick, is out');
update public.passenger_requests set expires_at = needed_at - interval '15 minutes' where id = pg_temp.k('r2');
-- A passenger already linked to the trip (a pending request) is out: U-PIN asks T1 for a seat.
insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, status, expires_at)
select 'request', t.id, pg_temp.uid('U-PIN'), t.driver_id, 'occurrence', 'SRID=4326;POINT(35.5951 33.9235)',
  'Jal el Dib roundabout', 'pending', least(t.departure_at - interval '15 minutes', now() + interval '12 hours')
from public.trips as t where t.id = pg_temp.k('t1');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text], 'a passenger with a pending request on the trip is out');
delete from public.ride_requests where passenger_id = pg_temp.uid('U-PIN') and trip_id = pg_temp.k('t1');

-- ---------------------------------------------------------------------------------------------------------------
-- Round 1: the filters the first set left untested, each with a pin that passes every other filter.
-- The campus: a CSM pin on T1's line, the same day and time, is never offered to T1 (to CST; DL-18, T-CAMP-5).
insert into public.passenger_requests (passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, expires_at)
select pg_temp.uid('U-UNR'), c.id, 'to_campus', p.pin, 'Jal el Dib roundabout', 'arrive_by', p.local_date, p.local_time,
  p.needed_at, p.expires_at
from public.passenger_requests as p join public.campuses as c on c.code = 'CSM' where p.id = pg_temp.k('r2');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text, pg_temp.k('r2')::text],
  'a pin for another campus on the trip''s own line is never offered');
-- The same pin for CST is (U-UNR), so the campus filter alone kept it out.
update public.passenger_requests set campus_id = (select id from public.campuses where code = 'CST')
where passenger_id = pg_temp.uid('U-UNR');
select is(array_length(pg_temp.ids('U-DRV', pg_temp.k('t1')), 1), 3, 'and the same pin for CST is offered');
delete from public.passenger_requests where passenger_id = pg_temp.uid('U-UNR');
-- The driver's own pin on its own line.
insert into public.passenger_requests (passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, expires_at)
select pg_temp.uid('U-DRV'), p.campus_id, p.direction, p.pin, p.pin_label, p.time_kind, p.local_date, p.local_time,
  p.needed_at, p.expires_at
from public.passenger_requests as p where p.id = pg_temp.k('r2');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text, pg_temp.k('r2')::text],
  'the driver''s own pin is never offered to itself');
delete from public.passenger_requests where passenger_id = pg_temp.uid('U-DRV');
-- A passenger already riding: U-PIN with a confirmed seat on T1, then an accepted request on it.
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  edit_seq_seen)
select t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed', 'Jal el Dib roundabout', t.departure_at, t.window_end_at, 1
from public.trips as t where t.id = pg_temp.k('t1');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text], 'a passenger with a live seat on the trip is out');
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
where passenger_id = pg_temp.uid('U-PIN') and trip_id = pg_temp.k('t1');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text, pg_temp.k('r2')::text],
  'a cancelled seat links nothing');
insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, status,
  expires_at, booking_id, decided_at)
select 'request', t.id, pg_temp.uid('U-PIN'), t.driver_id, 'occurrence', 'SRID=4326;POINT(35.5951 33.9235)',
  'Jal el Dib roundabout', 'accepted', least(t.departure_at - interval '15 minutes', now() + interval '12 hours'),
  (select b.id from public.bookings as b where b.passenger_id = pg_temp.uid('U-PIN') and b.trip_id = t.id), now()
from public.trips as t where t.id = pg_temp.k('t1');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text], 'an accepted request on the trip is out');
delete from public.ride_requests where passenger_id = pg_temp.uid('U-PIN') and trip_id = pg_temp.k('t1');
delete from public.bookings where passenger_id = pg_temp.uid('U-PIN') and trip_id = pg_temp.k('t1');

-- The area: the same circle stop_view gives a stop at the same point (V-9), in a busy cell (R2, Jal el Dib) and a
-- quiet one (a CLS corner near Saida, outside the Saida box), with the radii 500 and 1000.
select is(private.point_area('SRID=4326;POINT(35.5951 33.9235)') - 'locality',
  (select jsonb_build_object('centre', e -> 'centre', 'radius_m', e -> 'radius_m')
   from jsonb_array_elements(pg_temp.stop_area('SRID=4326;POINT(35.5951 33.9235)')) as e),
  'a busy point''s area is stop_view''s circle');
select is((private.point_area('SRID=4326;POINT(35.5951 33.9235)') ->> 'radius_m')::int, 500, 'a busy cell''s radius is 500 m');
select is(private.point_area('SRID=4326;POINT(35.4500 33.6500)') - 'locality',
  (select jsonb_build_object('centre', e -> 'centre', 'radius_m', e -> 'radius_m')
   from jsonb_array_elements(pg_temp.stop_area('SRID=4326;POINT(35.4500 33.6500)')) as e),
  'a quiet point''s area is stop_view''s circle');
select is((private.point_area('SRID=4326;POINT(35.4500 33.6500)') ->> 'radius_m')::int, 1000, 'a quiet cell''s radius is 1,000 m');


-- Round 2: the order's last two keys. R2 posted an hour earlier ranks first at an equal bucket and time; at an equal
-- created_at the smaller id goes first, here a pin inserted after R1 and R2 with an id below theirs.
update public.passenger_requests set created_at = created_at - interval '1 hour' where id = pg_temp.k('r2');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r2')::text, pg_temp.k('r1')::text],
  'at an equal bucket and time, the older pin first');
update public.passenger_requests set created_at = created_at + interval '1 hour' where id = pg_temp.k('r2');
insert into public.passenger_requests (id, passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, expires_at, created_at)
select 'a3200000-0000-4000-8000-000000000000', pg_temp.uid('U-UNR'), p.campus_id, p.direction, p.pin, p.pin_label,
  p.time_kind, p.local_date, p.local_time, p.needed_at, p.expires_at, p.created_at
from public.passenger_requests as p where p.id = pg_temp.k('r2');
select is((pg_temp.ids('U-DRV', pg_temp.k('t1')))[1], 'a3200000-0000-4000-8000-000000000000',
  'at an equal created_at too, the smaller id first');
delete from public.passenger_requests where id = 'a3200000-0000-4000-8000-000000000000';

-- From a campus the time fit reads the departure: U-DRV's trip from CST tomorrow at 17:30, back along T1's line, and
-- U-UNR's pin at R2's corner, leave at 17:45.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m, route_duration_s, route_version)
select 'a2800000-0000-4000-8000-0000000000f1', t.occurrence_date, t.driver_id, t.campus_id, 'from_campus', t.home_pin,
  t.home_label, (t.occurrence_date + time '17:30') at time zone 'Asia/Beirut',
  (t.occurrence_date + time '17:52') at time zone 'Asia/Beirut', (t.occurrence_date + time '18:30') at time zone 'Asia/Beirut',
  3, t.route_line, t.route_distance_m, t.route_duration_s, 1
from public.trips as t where t.id = pg_temp.k('t1');
insert into public.passenger_requests (passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, expires_at)
select pg_temp.uid('U-UNR'), p.campus_id, 'from_campus', p.pin, p.pin_label, 'depart_at', p.local_date, time '17:45',
  (p.local_date + time '17:45') at time zone 'Asia/Beirut', (p.local_date + time '17:30') at time zone 'Asia/Beirut'
from public.passenger_requests as p where p.id = pg_temp.k('r2');
select is((pg_temp.search('U-DRV', 'a2800000-0000-4000-8000-0000000000f1') #>> '{ok,0,time_delta_s}')::int, 900,
  'a from-campus trip finds a from-campus pin, its time fit against the departure (17:45 − 17:30)');
delete from public.passenger_requests where passenger_id = pg_temp.uid('U-UNR');

-- The cut-off itself, on T1: the invite cut-off moved to just before now still finds R1 and R2, to just after it finds
-- none (trip.publish_min_lead raised first: the registry keeps it above the cut-off).
update public.app_settings set value = '100000' where key = 'trip.publish_min_lead';
update public.app_settings set value = to_jsonb(floor(extract(epoch from (select departure_at from public.trips
  where id = pg_temp.k('t1')) - now()) / 60)::int) where key = 'request.expiry_before_departure';
select is(array_length(pg_temp.ids('U-DRV', pg_temp.k('t1')), 1), 2, 'with the cut-off still ahead, R1 and R2');
update public.app_settings set value = to_jsonb(ceil(extract(epoch from (select departure_at from public.trips
  where id = pg_temp.k('t1')) - now()) / 60)::int) where key = 'request.expiry_before_departure';
select is(pg_temp.search('U-DRV', pg_temp.k('t1')) -> 'ok', '[]'::jsonb, 'once it has passed, no pin at all (DL-11)');
update public.app_settings set value = '15' where key = 'request.expiry_before_departure';

-- ---------------------------------------------------------------------------------------------------------------
-- Round 3 (critique): the row cap, the early side of the window, the corridor between 1 and 3 km, the row's content.
-- The cap: match.max_results bounds the answer, and the nearest pins are the ones kept.
select is(jsonb_array_length(pg_temp.search('U-DRV', pg_temp.k('t1')) -> 'ok'), 2, 'two pins are on offer before the cap');
update public.app_settings set value = '1' where key = 'match.max_results';
select is(jsonb_array_length(pg_temp.search('U-DRV', pg_temp.k('t1')) -> 'ok'), 1, 'match.max_results = 1 gives one row');
-- and it is the nearest one: R1 pushed to a larger detour bucket, R2 alone is kept.
update public.passenger_requests set pin = 'SRID=4326;POINT(35.6150 33.9468)' where id = pg_temp.k('r1');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r2')::text], 'at the cap the pin with the smaller detour is the one kept');
update public.passenger_requests set pin = 'SRID=4326;POINT(35.6078 33.9468)' where id = pg_temp.k('r1');
update public.app_settings set value = '20' where key = 'match.max_results';
-- The early side of the window: T1 promises 07:55; 07:25 is exactly 30 min before it (in), 07:24 is 31 (out).
update public.passenger_requests set local_time = '07:25', needed_at = needed_at - interval '35 minutes',
  expires_at = expires_at - interval '35 minutes' where id = pg_temp.k('r2');
select ok(pg_temp.k('r2')::text = any (pg_temp.ids('U-DRV', pg_temp.k('t1'))), 'a pin needed exactly 30 min before the promise is in');
select is((select (e ->> 'time_delta_s')::int from jsonb_array_elements(pg_temp.search('U-DRV', pg_temp.k('t1')) -> 'ok') as e
           where e ->> 'passenger_request_id' = pg_temp.k('r2')::text), -1800, 'an early pin has a negative time_delta_s');
-- Within one bucket the smaller |time delta| goes first, even against an older pin: R2 (-30 min, an hour older) after R1 (+5 min).
update public.passenger_requests set created_at = created_at - interval '1 hour' where id = pg_temp.k('r2');
select is(pg_temp.ids('U-DRV', pg_temp.k('t1')), array[pg_temp.k('r1')::text, pg_temp.k('r2')::text],
  'in one bucket the pin nearer in time goes first, before the older one');
update public.passenger_requests set created_at = created_at + interval '1 hour' where id = pg_temp.k('r2');
update public.passenger_requests set local_time = '07:24', needed_at = needed_at - interval '1 minute',
  expires_at = expires_at - interval '1 minute' where id = pg_temp.k('r2');
select ok(not (pg_temp.k('r2')::text = any (pg_temp.ids('U-DRV', pg_temp.k('t1')))), 'and one needed 31 min before it is out');
update public.passenger_requests set local_time = '08:00', needed_at = needed_at + interval '36 minutes',
  expires_at = expires_at + interval '36 minutes' where id = pg_temp.k('r2');
-- The corridor between the pin radius and its edge: about 2.3 km off T1's line is in, so the radius is the
-- setting's 3 km and not a smaller constant.
update public.passenger_requests set pin = 'SRID=4326;POINT(35.6350 33.9468)' where id = pg_temp.k('r2');
select ok((select st_distance(t.route_line, p.pin) between 2000 and 2900 from public.trips as t, public.passenger_requests as p
           where t.id = pg_temp.k('t1') and p.id = pg_temp.k('r2')), 'the test pin lies 2 to 2.9 km from T1''s line');
select ok(pg_temp.k('r2')::text = any (pg_temp.ids('U-DRV', pg_temp.k('t1'))), 'a pin about 2.3 km from the line is inside the 3 km corridor');
update public.passenger_requests set pin = 'SRID=4326;POINT(35.5951 33.9235)' where id = pg_temp.k('r2');
-- The row's content: the kind, the needed time and the note, and verified when the passenger is.
update public.passenger_requests set note = 'Two bags' where id = pg_temp.k('r2');
update public.profiles set verified_at = now() where id = pg_temp.uid('U-PIN');
select is((select e - 'area' - 'est_detour_s' from jsonb_array_elements(pg_temp.search('U-DRV', pg_temp.k('t1')) -> 'ok') as e
           where e ->> 'passenger_request_id' = pg_temp.k('r2')::text),
  (select jsonb_build_object('passenger_request_id', p.id,
     'passenger', jsonb_build_object('first_name', pr.first_name, 'last_name', pr.last_name, 'verified', true),
     'time_kind', p.time_kind, 'needed_at', p.needed_at, 'note', 'Two bags', 'time_delta_s', 300, 'invited', false)
   from public.passenger_requests as p join public.profiles as pr on pr.id = p.passenger_id where p.id = pg_temp.k('r2')),
  'R2''s row: the name and verified true, the kind, the needed time, the note, the 5 min delta and invited false');
update public.profiles set verified_at = null where id = pg_temp.uid('U-PIN');
update public.passenger_requests set note = null where id = pg_temp.k('r2');

-- ---------------------------------------------------------------------------------------------------------------
-- The trip: scheduled, before the invite cut-off. A cancelled trip is invalid_state; past the cut-off, nothing.
update public.trips set departure_at = now() + interval '10 minutes', latest_arrival_at = now() + interval '35 minutes',
  planned_arrival_at = now() + interval '32 minutes', window_end_at = now() + interval '65 minutes'
where id = pg_temp.k('t2');
select is(pg_temp.search('U-DRV', pg_temp.k('t2')) -> 'ok', '[]'::jsonb, 'within 15 min of departure no pin is offered (DL-11)');
update public.trips set status = 'cancelled', cancelled_at = now() where id = pg_temp.k('t2');
select is(pg_temp.search('U-DRV', pg_temp.k('t2')) ->> 'message', 'invalid_state', 'a cancelled trip is invalid_state');

-- The two limits of 08 §14.2 (limits.pin_search_per_10min, lowered to 2 here).
update public.app_settings set value = '2' where key = 'limits.pin_search_per_10min';
create temp table rl on commit drop as select 1 as x;
select pg_temp.call('U-DRV', 'select public.search_passenger_requests(''a2800000-0000-4000-8000-000000000001'')') from rl;
select is((select count(*)::int from public.app_settings where key in ('limits.pin_search_per_10min', 'limits.pin_search_per_day')), 2,
  'both limits are settings (08 §14.2)');
do $$
begin
  perform tests.authenticate_as('U-DRV');
  perform public.search_passenger_requests('a2800000-0000-4000-8000-000000000001');
  perform public.search_passenger_requests('a2800000-0000-4000-8000-000000000001');
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
end;
$$;
select is(pg_temp.search('U-DRV', pg_temp.k('t1')) ->> 'message', 'rate_limited', 'the third search in 10 minutes is rate_limited');
-- The daily limit alone: the 10-minute one raised, the day's set to the two searches already counted.
update public.app_settings set value = '1000' where key = 'limits.pin_search_per_10min';
select is(pg_temp.search('U-DRV', pg_temp.k('t1')) ->> 'message', null, 'with the 10-minute limit raised, the third passes');
update public.app_settings set value = '2' where key = 'limits.pin_search_per_day';
select is(pg_temp.search('U-DRV', pg_temp.k('t1')) ->> 'message', 'rate_limited', 'and the day''s limit stops it on its own');

select * from finish();
rollback;
