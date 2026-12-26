-- B27 (05 M17; 02 §6.2.2, §7.1): the pin picker's two reads. list_places(p_campus_id) is Common spots: the active
-- places that can be a point for one active campus (never a campus gate, S0-30; only those trip.pin_distance_km
-- allows from that campus, 04 E11, so a listed spot never fails the pin check). get_my_recent_pins() is Recent: at
-- most 3 of the caller's own points with their labels, newest first, derived from its own rows, no stored list, the
-- same pattern as get_my_recent_campuses (B29, B32 and B37 re-create it with their rows). Who may call them is the
-- generated matrix (supabase/tests/rpc/list_places.test.sql, get_my_recent_pins.test.sql); this file proves the
-- rules. Fictitious people and places only; everything rolls back.
begin;
-- The reference places of b15_reference_places are left out: these cases count places they set up themselves.
delete from public.places where name not like 'Fixture%';
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(39);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

create function pg_temp.campus(p_code text) returns uuid
language sql stable as $$
  select c.id from public.campuses as c where c.code = p_code
$$;

-- What a persona's call returns (rolled back), or the error's message.
create function pg_temp.run(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_message = pg_exception_detail;
      v := v_message::jsonb;
    when others then
      get stacked diagnostics v_message = message_text;
      v := to_jsonb(v_message);
  end;
  return v;
end;
$$;

create function pg_temp.places(p_code text, p_campus text) returns jsonb
language sql as $$
  select pg_temp.run(p_code, format('select public.list_places(%L::uuid)', pg_temp.campus(p_campus)))
$$;

-- The names of a list_places result, in order.
create function pg_temp.names(p_code text, p_campus text) returns text
language sql as $$
  select coalesce(string_agg(r.x ->> 'name', '|' order by r.ord), '')
  from jsonb_array_elements(pg_temp.places(p_code, p_campus)) with ordinality as r (x, ord)
$$;

create function pg_temp.pins(p_code text) returns jsonb
language sql as $$
  select pg_temp.run(p_code, 'select public.get_my_recent_pins()')
$$;

-- The labels of a get_my_recent_pins result, in order.
create function pg_temp.labels(p_code text) returns text
language sql as $$
  select coalesce(string_agg(r.x ->> 'label', '|' order by r.ord), '')
  from jsonb_array_elements(pg_temp.pins(p_code)) with ordinality as r (x, ord)
$$;

-- A trip of a driver to CST from a pin, created p_after seconds after the fixtures' rows; day p_day from today.
create function pg_temp.trip(p_driver text, p_lng float8, p_lat float8, p_label text, p_day int, p_after int,
  p_status text default 'scheduled')
returns void
language sql as $$
  insert into public.trips (occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
    latest_arrival_at, window_end_at, seats_total, status, cancelled_at, created_at)
  select (now() at time zone 'Asia/Beirut')::date + p_day, pg_temp.uid(p_driver), pg_temp.campus('CST'), 'to_campus',
    case when p_lng is null then null
      else extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography end,
    p_label, now() + make_interval(days => p_day), now() + make_interval(days => p_day, mins => 30),
    now() + make_interval(days => p_day, mins => 60), 3, p_status::public.trip_status,
    -- B36's trips_cancelled_chk: a cancelled trip carries its cancelled_at.
    case when p_status = 'cancelled' then now() end, now() + make_interval(secs => p_after)
$$;

-- A request pin (02 §6.4.1) of a passenger to CST in three days at 08:00, created p_after seconds after the
-- fixtures' rows, in the given status; a matched one needs its booking (the table's CHECK).
create function pg_temp.req(p_passenger text, p_lng float8, p_lat float8, p_label text, p_status text, p_after int,
  p_booking uuid default null)
returns void
language sql as $$
  insert into public.passenger_requests (passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
    local_time, needed_at, expires_at, status, matched_booking_id, created_at)
  select pg_temp.uid(p_passenger), pg_temp.campus('CST'), 'to_campus',
    extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography, p_label, 'arrive_by',
    (now() at time zone 'Asia/Beirut')::date + 3, time '08:00',
    ((now() at time zone 'Asia/Beirut')::date + 3 + time '08:00') at time zone 'Asia/Beirut',
    ((now() at time zone 'Asia/Beirut')::date + 3 + time '08:00') at time zone 'Asia/Beirut' - interval '15 minutes',
    p_status::public.passenger_request_status, p_booking, now() + make_interval(secs => p_after)
$$;

-- 1. The functions (03 §1.1).
select function_returns('public', 'list_places', array['uuid'], 'jsonb', 'list_places(uuid) returns jsonb');
select function_returns('public', 'get_my_recent_pins', array[]::text[], 'jsonb', 'get_my_recent_pins() returns jsonb');
select is((select bool_and(p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""'])
    from pg_catalog.pg_proc as p where p.oid in ('public.list_places'::regproc, 'public.get_my_recent_pins'::regproc)),
  true, 'both SECURITY DEFINER, STABLE, with an empty search_path');

-- 2. list_places: the fixtures' active Kaslik corner, never the retired one (02 §6.2.2).
select is(pg_temp.names('U-UNR', 'CST'), 'Fixture corner, Kaslik', 'the active fixture place, never the retired one');
select is((select array_agg(k order by k) from jsonb_array_elements(pg_temp.places('U-UNR', 'CST')) as r (x),
    jsonb_object_keys(r.x) as k),
  array['district', 'id', 'kind', 'locality', 'name', 'point'], 'each place: id, name, kind, locality, district, point');
select is(pg_temp.places('U-UNR', 'CST') -> 0 -> 'point', '{"lat": 33.9817, "lng": 35.6267}'::jsonb,
  'the point as lat and lng');
select is(pg_temp.names('U-SUS', 'CST'), 'Fixture corner, Kaslik', 'a suspended member reads it, as the table');
select is(pg_temp.names('U-NEW', 'CST'), 'Fixture corner, Kaslik', 'a member in first run reads it, as the table');

-- 2b. Only places that can be a point for that campus, sorted by name.
insert into public.places (name, kind, location, locality, district, campus_id)
values ('Fixture gate, CST', 'campus_gate', 'SRID=4326;POINT(35.5660 33.8650)', 'Mkalles', 'Metn', pg_temp.campus('CST')),
       ('Fixture gate, CSM', 'campus_gate', 'SRID=4326;POINT(35.5100 33.8800)', 'Beirut', 'Beirut', pg_temp.campus('CSM'));
insert into public.places (name, kind, location, locality, district)
values ('Fixture Antelias square', 'landmark', 'SRID=4326;POINT(35.5850 33.9140)', 'Antelias', 'Metn'),
       ('Fixture Abou Samra corner', 'landmark', 'SRID=4326;POINT(35.8440 34.4360)', 'Tripoli', 'Tripoli'),
       ('Fixture Beirut buoy', 'landmark', 'SRID=4326;POINT(35.0500 33.8900)', 'Beirut', 'Beirut');
insert into public.places (name, kind, location, locality, district, active)
values ('Fixture Dbayeh retired exit', 'highway_exit', 'SRID=4326;POINT(35.5900 33.9400)', 'Dbayeh', 'Metn', false);
-- From CST: Antelias 5.7 km, Kaslik 14.2, Abou Samra 68.4. From CLN: Abou Samra 4.1, Kaslik 50.2, Antelias 58.6.
-- The buoy (lng 35.05) is west of Lebanon's box though within 100 km; the retired Dbayeh exit is within range.
select is(pg_temp.names('U-UNR', 'CST'), 'Fixture Abou Samra corner|Fixture Antelias square|Fixture corner, Kaslik',
  'by name; no campus gate, its own or another''s (S0-30), nothing outside Lebanon''s box, no retired place');
update public.app_settings set value = '{"min": 1, "max": 55}' where key = 'trip.pin_distance_km';
select is(pg_temp.names('U-UNR', 'CST'), 'Fixture Antelias square|Fixture corner, Kaslik',
  'CST, 1 to 55 km: Abou Samra (68 km) is left out');
select is(pg_temp.names('U-UNR', 'CLN'), 'Fixture Abou Samra corner|Fixture corner, Kaslik',
  'CLN, 1 to 55 km: Antelias (59 km) is left out; the distance is to the campus asked for');
update public.app_settings set value = '{"min": 6, "max": 100}' where key = 'trip.pin_distance_km';
select is(pg_temp.names('U-UNR', 'CST'), 'Fixture Abou Samra corner|Fixture corner, Kaslik',
  'CST, 6 to 100 km: Antelias (5.7 km) is under the minimum');
update public.app_settings set value = '{"min": 1, "max": 100}' where key = 'trip.pin_distance_km';

-- 2c. The campus: an active one, else not_found (03 §4.2's closed-campus rule); account state (03 §1.2).
select is(pg_temp.places('U-UNR', 'FXTC'), '"not_found"'::jsonb, 'a closed campus is not_found');
select is(pg_temp.run('U-UNR', 'select public.list_places(null)'), '"not_found"'::jsonb, 'a null campus is not_found');
select is(pg_temp.run('U-UNR', $$select public.list_places('a0000000-0000-4000-8000-00000000dead')$$),
  '"not_found"'::jsonb, 'an unknown campus is not_found');
update public.profile_private set account_status = 'deleting' where user_id = pg_temp.uid('U-UNR');
select is(pg_temp.places('U-UNR', 'CST'), '"account_inactive"'::jsonb, 'a deleting account is account_inactive');
update public.profile_private set account_status = 'active' where user_id = pg_temp.uid('U-UNR');

-- 3. get_my_recent_pins: the caller's own points (02 §7.1's pattern). The fixtures: U-DRV drove T1 and T2 from the
-- Kaslik corner in one statement; U-REQ asked for RQ1 from Jounieh's highway exit.
select is(pg_temp.labels('U-DRV'), 'Kaslik', 'U-DRV: one Kaslik pin, counted once though two trips used it');
select is((select array_agg(k order by k) from jsonb_array_elements(pg_temp.pins('U-DRV')) as r (x),
    jsonb_object_keys(r.x) as k),
  array['label', 'last_used_at', 'point'], 'each pin: the label, the point and the date last used, nothing else');
select is(pg_temp.pins('U-DRV') -> 0 -> 'point', '{"lat": 33.9817, "lng": 35.6267}'::jsonb, 'the point as lat and lng');
select is((pg_temp.pins('U-DRV') -> 0 ->> 'last_used_at')::timestamptz,
  (select max(t.created_at) from public.trips as t where t.driver_id = pg_temp.uid('U-DRV')),
  'the date last used is the newest trip''s creation');
select is(pg_temp.labels('U-REQ'),
  (select rr.pickup_label from public.ride_requests as rr where rr.id = 'a3100000-0000-4000-8000-000000000001'),
  'U-REQ: the pickup of its request RQ1');
select is(pg_temp.pins('U-UNR'), '[]'::jsonb, 'U-UNR has placed no pin: an empty list');

-- 3b. Newest first, one entry per point at its latest label, at most 3, in any status; pins nulled by retention
-- are left out; an invite's pickup is not the invitee's choice (as get_my_recent_campuses).
select pg_temp.trip('U-DRV', 35.6000, 33.9500, 'Zouk Mosbeh', 10, 2, 'cancelled');
select is(pg_temp.labels('U-DRV'), 'Zouk Mosbeh|Kaslik', 'a newer pin comes first; a cancelled trip counts');
select pg_temp.trip('U-DRV', 35.6267, 33.9817, 'Kaslik corner', 11, 3);
select is(pg_temp.labels('U-DRV'), 'Kaslik corner|Zouk Mosbeh', 'a point counts once, with its latest label');
select pg_temp.trip('U-DRV', 35.5900, 33.9100, 'Antelias', 12, 4);
select pg_temp.trip('U-DRV', 35.5800, 33.8900, 'Jdeideh', 13, 5);
select is(pg_temp.labels('U-DRV'), 'Jdeideh|Antelias|Kaslik corner', 'at most three, the newest');
select pg_temp.trip('U-DRV', null, null, 'Old pin', 14, 6, 'completed');
select is(pg_temp.labels('U-DRV'), 'Jdeideh|Antelias|Kaslik corner', 'a pin nulled by retention is left out');
insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, passenger_request_id, pickup_point,
  pickup_label, expires_at, created_at)
select 'invite', t.id, pg_temp.uid('U-UNR'), t.driver_id, 'a3200000-0000-4000-8000-000000000001',
  'SRID=4326;POINT(35.6100 33.9600)', 'Invited pickup', now() + interval '1 hour', now() + interval '20 seconds'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
select is(pg_temp.labels('U-UNR'), '', 'an invite U-UNR received is not a pin it chose');
insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, status,
  expires_at, created_at)
select 'request', t.id, pg_temp.uid('U-REQ'), t.driver_id, 'SRID=4326;POINT(35.6050 33.9550)', 'Zouk exit',
  'withdrawn', now() + interval '1 hour', now() + interval '21 seconds'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
select is(pg_temp.labels('U-REQ') like 'Zouk exit|%', true, 'a newer request comes first, a withdrawn one too');
select is(pg_temp.labels('U-UNR') || pg_temp.labels('ADM'), '', 'another member''s pins are never the caller''s');

-- 3c. B32 part 1d: the caller's own request pins (02 §6.4.1) are points it chose too, counted with its trips'
-- and requests' (one entry per point, latest label, at most 3, newest first), in any status. Another member's pin is
-- never the caller's; a pin the 7-day retention deleted (02 §6.4.1) is gone.
-- The fixtures' pins R1 (U-INV), R2 (U-PIN) and R3 (U-BLK) are open request pins, one corner each.
select is(pg_temp.labels('U-PIN'), 'Jal el Dib roundabout', 'an open request pin is a recent point');
select is((select array_agg(k order by k) from jsonb_array_elements(pg_temp.pins('U-PIN')) as r (x),
    jsonb_object_keys(r.x) as k),
  array['label', 'last_used_at', 'point'], 'a request pin: the label, the point and the date last used, nothing else');
select is((pg_temp.pins('U-PIN') -> 0 ->> 'last_used_at')::timestamptz,
  (select pr.created_at from public.passenger_requests as pr where pr.passenger_id = pg_temp.uid('U-PIN')),
  'the date last used is the pin''s creation');
select pg_temp.req('U-PIN', 35.5900, 33.9300, 'Cancelled pin', 'cancelled', 31);
select pg_temp.req('U-PIN', 35.5800, 33.9400, 'Expired pin', 'expired', 32);
select is(pg_temp.labels('U-PIN'), 'Expired pin|Cancelled pin|Jal el Dib roundabout',
  'a cancelled or expired request pin counts too, newest first');
select pg_temp.req('U-ACC', 35.6001, 33.9501, 'Matched pin', 'matched', 33, 'a3300000-0000-4000-8000-000000000001');
select is(split_part(pg_temp.labels('U-ACC'), '|', 1), 'Matched pin', 'a matched request pin counts too');
select is(pg_temp.labels('U-INV'), 'Zouk Mikael highway bridge', 'U-INV sees its own request pin only, never U-PIN''s');
select is(pg_temp.labels('U-UNR') || pg_temp.labels('ADM'), '', 'a member who placed no pin sees none of the others'' request pins');
select pg_temp.req('U-DRV', 35.5900, 33.9100, 'Antelias bus stop', 'open', 40);
select is(pg_temp.labels('U-DRV'), 'Antelias bus stop|Jdeideh|Kaslik corner',
  'a trip''s pin and a request pin at one point count once, with the latest label');
select pg_temp.req('U-DRV', 35.5850, 33.9300, 'Dbayeh', 'open', 41);
select is(pg_temp.labels('U-DRV'), 'Dbayeh|Antelias bus stop|Jdeideh', 'at most three across its trips and its request pins');
delete from public.passenger_requests where pin_label = 'Dbayeh';
select is(pg_temp.labels('U-DRV'), 'Antelias bus stop|Jdeideh|Kaslik corner', 'a request pin the retention deleted is gone');

select * from finish();
rollback;
