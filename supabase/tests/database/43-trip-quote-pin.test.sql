-- B15 pin mode (03 §4.3 `pin`, 04 §3.3.1, §3.3.6, 05 M17, 08 V-8): the database side of trip-quote's pin check.
-- public.begin_trip_quote now takes the mode `pin` (the same caller, campus, direction, pin and limit checks), and
-- svc.pin_context gives the function the campus end, the label of the pin's area, route.max_snap_m and up to three
-- nearby curated places for the pin hint: active landmarks, highway exits and meeting points (never a campus gate)
-- within pin.nearby_places_radius_m of the pin and themselves 1–100 km from the chosen campus, nearest first, the
-- distance rounded to 50 m. Who may execute what is the generated matrix (supabase/tests/rpc/). Fictitious rows
-- only; everything rolls back.
begin;
-- The reference places of b15_reference_places are left out: these cases count places they set up themselves.
delete from public.places where name not like 'Fixture%';
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(32);
set local search_path = "$user", public, extensions;

create function pg_temp.cid(p_code text) returns uuid
language sql stable as $$ select c.id from public.campuses as c where c.code = p_code $$;
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- A call as a persona: {ok: answer} or {message, detail, hint}; always rolled back.
create function pg_temp.call(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
  v_hint text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    v := jsonb_build_object('ok', v);
    raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail,
        v_hint = pg_exception_hint;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end,
        'hint', nullif(v_hint, ''));
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then 'ok'
    else concat_ws(' ', p ->> 'message', p #>> '{detail,field}', p #>> '{detail,rule}') end
$$;
create function pg_temp.b(p_campus uuid, p_mode text default 'pin', p_direction text default 'to_campus',
  p_lat float8 default 33.92353, p_lng float8 default 35.59512) returns text
language sql stable as $$
  select format('select public.begin_trip_quote(%L::text, %L::uuid, %L::text, %L::double precision, '
    || '%L::double precision)', p_mode, p_campus, p_direction, p_lat, p_lng)
$$;
-- svc.pin_context as the service, at a point given as a geography.
create function pg_temp.ctx(p_campus uuid, p_pin extensions.geography) returns jsonb
language sql as $$
  select pg_temp.call('svc', format('select svc.pin_context(%L::uuid, %L::double precision, %L::double precision)',
    p_campus, extensions.st_y(p_pin::extensions.geometry), extensions.st_x(p_pin::extensions.geometry)))
$$;
-- A point p_m metres from p_from at the azimuth p_deg (0 = north).
create function pg_temp.at(p_from extensions.geography, p_m float8, p_deg float8 default 0)
returns extensions.geography
language sql immutable as $$ select extensions.st_project(p_from, p_m, radians(p_deg)) $$;
create function pg_temp.campus_at(p_code text) returns extensions.geography
language sql stable as $$ select c.location from public.campuses as c where c.code = p_code $$;
create function pg_temp.place(p_name text, p_kind public.place_kind, p_at extensions.geography,
  p_active boolean default true, p_campus uuid default null) returns void
language sql as $$
  insert into public.places (name, kind, location, locality, district, campus_id, active)
  values (p_name, p_kind, p_at, 'Fixture ' || p_name, 'Metn', p_campus, p_active)
$$;
create function pg_temp.names(p jsonb) returns text
language sql immutable as $$
  select coalesce(string_agg((e ->> 'name') || '@' || (e ->> 'distance_m'), ', ' order by o), '')
  from jsonb_array_elements(p #> '{ok,places}') with ordinality as t (e, o)
$$;

-- 1. The setting (04 §3.3.6, §9), a staff setting.
select is((select s.value from public.app_settings as s where s.key = 'pin.nearby_places_radius_m'), '1500'::jsonb,
  'pin.nearby_places_radius_m holds 04 §9''s 1,500 m');
select is((select s.visibility::text from public.app_settings as s where s.key = 'pin.nearby_places_radius_m'),
  'staff', 'a staff setting');

-- 2. begin_trip_quote takes the mode pin, with every other check as before.
select is(pg_temp.call('U-PIN', pg_temp.b(pg_temp.cid('CST'))),
  jsonb_build_object('ok', jsonb_build_object('requested_by', pg_temp.uid('U-PIN'))),
  'a passenger checking a pickup pin gets its own id');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.b(pg_temp.cid('CST'), p_direction => 'from_campus'))), 'ok',
  'from a campus too');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.b(pg_temp.cid('CST'), p_mode => 'publish'))), 'ok',
  'publish still passes');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.b(pg_temp.cid('CST'), p_mode => 'refine'))),
  'invalid_input mode one_of', 'a mode other than publish or pin is refused');
select is(pg_temp.out(pg_temp.call('U-NEW', pg_temp.b(pg_temp.cid('CST')))), 'account_inactive',
  'the caller is checked first');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.b(pg_temp.cid('FXTC')))), 'not_found campus_id',
  'a closed campus is not_found');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.b(pg_temp.cid('CST'), p_direction => null))),
  'invalid_input direction one_of', 'the direction is required');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.b(pg_temp.cid('CST'), p_lat => 33.8656, p_lng => 35.5637))),
  'pin_out_of_area pin too_close', 'E11 holds in pin mode');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.b(pg_temp.cid('CST'), p_lat => 48.85, p_lng => 2.35))),
  'pin_out_of_area pin outside_lebanon', 'outside Lebanon too');

-- 3. svc.pin_context: the function.
select function_returns('svc', 'pin_context', array['uuid', 'double precision', 'double precision'], 'jsonb',
  'pin_context returns jsonb');
select is_definer('svc', 'pin_context', array['uuid', 'double precision', 'double precision'],
  'pin_context is SECURITY DEFINER');
select volatility_is('svc', 'pin_context', array['uuid', 'double precision', 'double precision'], 'stable',
  'pin_context is STABLE (it writes nothing)');
select is(
  (select p.proconfig from pg_proc as p
   where p.oid = 'svc.pin_context(uuid, double precision, double precision)'::regprocedure),
  array['search_path=""'], 'pin_context pins an empty search_path');

-- 4. The nearby places. The pin is 7 km north of CST; the fixture Kaslik corner is farther than 1.5 km.
create temporary table pin_at on commit drop as select pg_temp.at(pg_temp.campus_at('CST'), 7000) as g;
-- Inserted farthest first, so only the order by distance puts them nearest first; One at 330 m shows the rounding
-- is to the nearest 50 m (350), not down.
select pg_temp.place('Four', 'landmark', pg_temp.at((select g from pin_at), 1200, 0));
select pg_temp.place('Three', 'highway_exit', pg_temp.at((select g from pin_at), 1010, 270));
select pg_temp.place('Two', 'meeting_point', pg_temp.at((select g from pin_at), 520, 180));
select pg_temp.place('One', 'landmark', pg_temp.at((select g from pin_at), 330, 90));
select pg_temp.place('Far', 'landmark', pg_temp.at((select g from pin_at), 1600, 0));
select pg_temp.place('Closed', 'landmark', pg_temp.at((select g from pin_at), 100, 0), false);
select pg_temp.place('Gate', 'campus_gate', pg_temp.at((select g from pin_at), 50, 0), true, pg_temp.cid('CST'));

select is(pg_temp.names(pg_temp.ctx(pg_temp.cid('CST'), (select g from pin_at))), 'One@350, Two@500, Three@1000',
  'at most three, nearest first, the distance rounded to 50 m; no gate, no closed place, none past the radius');
select is(
  (select jsonb_object_agg(k, jsonb_typeof(pg_temp.ctx(pg_temp.cid('CST'), (select g from pin_at)) #> array['ok', 'places', '0', k]))
   from unnest(array['place_id', 'name', 'point', 'distance_m']) as k),
  '{"place_id": "string", "name": "string", "point": "array", "distance_m": "number"}'::jsonb,
  'each place carries its id, name, point and distance, nothing else');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(pg_temp.ctx(pg_temp.cid('CST'), (select g from pin_at)) #> '{ok,places,0}') as k),
  array['distance_m', 'name', 'place_id', 'point'], 'and only those keys');
select is(
  (pg_temp.ctx(pg_temp.cid('CST'), (select g from pin_at)) #> '{ok,places,0,point}'),
  (select jsonb_build_array(extensions.st_x(pl.location::extensions.geometry), extensions.st_y(pl.location::extensions.geometry))
   from public.places as pl where pl.name = 'One'),
  'a place''s point is [lng, lat], as the campus end');
update public.app_settings set value = '600' where key = 'pin.nearby_places_radius_m';
select is(pg_temp.names(pg_temp.ctx(pg_temp.cid('CST'), (select g from pin_at))), 'One@350, Two@500',
  'the radius is pin.nearby_places_radius_m, read on every call');
update public.app_settings set value = '1500' where key = 'pin.nearby_places_radius_m';

-- 5. A place must itself be 1–100 km from the chosen campus (E11 for that campus, 04 §3.3.6).
create temporary table near_at on commit drop as select pg_temp.at(pg_temp.campus_at('CSH'), 1300, 45) as g;
select pg_temp.place('TooClose', 'landmark', pg_temp.at(pg_temp.campus_at('CSH'), 500, 45));
select pg_temp.place('JustOut', 'landmark', pg_temp.at(pg_temp.campus_at('CSH'), 1800, 45));
select is(pg_temp.names(pg_temp.ctx(pg_temp.cid('CSH'), (select g from near_at))), 'JustOut@500',
  'a place under 1 km from the chosen campus is not offered');
update public.app_settings set value = '{"min": 1, "max": 1.5}' where key = 'trip.pin_distance_km';
select is(pg_temp.names(pg_temp.ctx(pg_temp.cid('CSH'), (select g from near_at))), '',
  'nor one past trip.pin_distance_km''s max (lowered here so a place 1.8 km out is past it)');
update public.app_settings set value = '{"min": 1, "max": 100}' where key = 'trip.pin_distance_km';

-- 6. The rest of the answer.
select is(pg_temp.ctx(pg_temp.cid('CST'), (select g from pin_at)) #>> '{ok,place_label}', 'Fixture One',
  'the label: the locality of the nearest active place within 5 km (as quote_context)');
select is(pg_temp.ctx(pg_temp.cid('CST'), pg_temp.at(pg_temp.campus_at('CST'), 60000, 60)) #>> '{ok,place_label}',
  'Lebanon', 'else the district within 20 km, else Lebanon');
select is(pg_temp.ctx(pg_temp.cid('CST'), (select g from pin_at)) #> '{ok,campus}',
  (select jsonb_build_object('point', jsonb_build_array(extensions.st_x(c.location::extensions.geometry),
     extensions.st_y(c.location::extensions.geometry)), 'label', c.short_name)
   from public.campuses as c where c.code = 'CST'),
  'the campus end: its point and short name');
select is(pg_temp.ctx(pg_temp.cid('CST'), (select g from pin_at)) #> '{ok,settings}', '{"max_snap_m": 500}'::jsonb,
  'the one setting the check needs');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(pg_temp.ctx(pg_temp.cid('CST'), (select g from pin_at)) -> 'ok') as k),
  array['campus', 'place_label', 'places', 'settings'], 'nothing else: never another member''s pin');
select is(pg_temp.ctx(pg_temp.cid('CST'), pg_temp.at(pg_temp.campus_at('CST'), 60000, 60)) #> '{ok,places}', '[]'::jsonb,
  'no place qualifies: an empty list');

-- 7. Its refusals.
select is(pg_temp.out(pg_temp.call('svc', 'select svc.pin_context(null, 33.9, 35.6)')), 'not_found campus_id',
  'a null campus is not_found');
select is(pg_temp.out(pg_temp.call('svc', format('select svc.pin_context(%L, 33.9, 35.6)', pg_temp.cid('FXTC')))),
  'not_found campus_id', 'a closed campus is not_found');
select is(pg_temp.out(pg_temp.call('svc', format('select svc.pin_context(%L, 91, 35.6)', pg_temp.cid('CST')))),
  'invalid_input pin lat_lng', 'a latitude out of range');
select is(pg_temp.out(pg_temp.call('svc', format('select svc.pin_context(%L, ''NaN'', 35.6)', pg_temp.cid('CST')))),
  'invalid_input pin lat_lng', 'a NaN latitude');

select * from finish();
rollback;
