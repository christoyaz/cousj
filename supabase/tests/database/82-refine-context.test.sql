-- B30 part 1a, svc.refine_context (design 04 §2.3, E1-E9; 03 §4.4): the service read behind trip-quote's `refine`
-- mode. It answers the campus end, the settings and the holidays once and, for the trips among at most ten ids that
-- the caller's own search_trips could show, the live stops in order. Every other id is left out in silence. A rider's
-- stop is given as its V-9 area centre; no stored leg, route total, planned time or promise leaves it (a stop's label
-- is its kind). Who may execute it is the generated
-- matrix (supabase/tests/rpc/); this file proves the rules. Fictitious rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(71);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.cid(p_code text) returns uuid
language sql stable as $$ select c.id from public.campuses as c where c.code = p_code $$;
create function pg_temp.set(p_key text, p_value jsonb) returns void
language sql as $$ update public.app_settings set value = p_value where key = p_key $$;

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
    v := jsonb_build_object('ok', v);
    raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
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
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then 'ok'
    else concat_ws(' ', p ->> 'message', p #>> '{detail,field}', p #>> '{detail,rule}') end
$$;

-- svc.refine_context as the service for a caller, the campus (code), the direction, a pin and the ids; by default
-- U-INV, CST, to the campus, the point on the Kaslik-CST line halfway along it, and T1.
create function pg_temp.q(p_ids text default 'array[''a2800000-0000-4000-8000-000000000001'']::uuid[]',
  p_caller text default 'U-INV', p_campus text default 'CST', p_direction text default 'to_campus',
  p_lat text default '33.92353', p_lng text default '35.59512') returns jsonb
language sql as $$
  select pg_temp.call('svc', format('select svc.refine_context(%L::uuid, %L::uuid, %L, %s, %s, %s)',
    pg_temp.uid(p_caller), pg_temp.cid(p_campus), p_direction, p_lat, p_lng, p_ids))
$$;
-- p_setup (an owner statement) and then the default call, all rolled back: a state the transition rules never undo.
create function pg_temp.after_set(p_setup text, p_call text default 'select pg_temp.q()') returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_detail text;
begin
  begin
    execute p_setup;
    execute p_call into v;
    raise exception using errcode = 'P0098', message = 'rollback', detail = v::text;
  exception when sqlstate 'P0098' then
    get stacked diagnostics v_detail = pg_exception_detail;
    v := v_detail::jsonb;
  end;
  return v;
end;
$$;
-- The trip ids of an answer, in its order.
create function pg_temp.ids(p jsonb) returns text
language sql immutable as $$
  select coalesce(string_agg(right(t ->> 'trip_id', 1), ',' order by o), '')
  from jsonb_array_elements(p -> 'ok' -> 'trips') with ordinality as x (t, o)
$$;

-- The fixture trips T1 (CST, seat B1 taken) and T2 (CSM). U-CXL's removed pickup on T1 is dropped as search's own
-- tests do; what a removed pickup does to a trip is proven below.
delete from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'removed';

-- 1. The function.
select is_definer('svc', 'refine_context', array['uuid', 'uuid', 'text', 'double precision', 'double precision', 'uuid[]'],
  'refine_context is SECURITY DEFINER');
select volatility_is('svc', 'refine_context', array['uuid', 'uuid', 'text', 'double precision', 'double precision', 'uuid[]'],
  'stable', 'refine_context is STABLE (it writes nothing, not even a limit)');
select is((select p.proconfig from pg_proc as p
    where p.oid = 'svc.refine_context(uuid, uuid, text, double precision, double precision, uuid[])'::regprocedure),
  array['search_path=""'], 'refine_context pins an empty search_path');
select is((pg_temp.call('U-DRV', format('select svc.refine_context(%L::uuid, %L::uuid, ''to_campus'', 33.9, 35.5, ''{}'')',
    pg_temp.uid('U-DRV'), pg_temp.cid('CST')))) ->> 'state', '42501', 'a member cannot call it');

-- 2. The answer for a trip search would show U-INV: the context once, then the trip.
create temp table a as select pg_temp.q() as r;
select is((select pg_temp.out(r) from a), 'ok', 'the call answers');
select is((select array_agg(k order by k) from a, jsonb_object_keys(r -> 'ok') as k),
  array['campus', 'holidays', 'settings', 'trips'], 'the campus end, the holidays, the settings and the trips');
select is((select pg_temp.ids(r) from a), '1', 'T1 is in, T2 (the other campus) is not');
select is((select r #>> '{ok,campus,label}' from a), 'CST Mar Roukoz', 'the campus end');
select is((select r #> '{ok,campus,point}' from a),
  (select jsonb_build_array(st_x(c.location::geometry), st_y(c.location::geometry))
    from public.campuses as c where c.code = 'CST'), 'its point as [lng, lat]');
select is((select r #> '{ok,settings,max_detour_s}' from a), '1200'::jsonb, 'the settings carry match.max_detour_s');
select is((select array_agg(k order by k) from a, jsonb_object_keys(r #> '{ok,settings}') as k),
  array['dataset_version', 'detour_bucket_s', 'dwell_s', 'max_detour_s', 'max_snap_m', 'min_distance_m', 'simplify_tolerance_m',
    'slice_s', 'tod_factors'], 'and only what the computation reads');
select is((select r #> '{ok,settings,detour_bucket_s}' from a), '120'::jsonb, 'the bucket the member view rounds to');
select is((select jsonb_typeof(r #> '{ok,holidays}') from a), 'array', 'the holidays are a list');
select is((select array_agg(k order by k) from a, jsonb_object_keys(r #> '{ok,trips,0}') as k),
  array['departure_at', 'direction', 'latest_arrival_at', 'route_distance_m', 'route_duration_s', 'route_version',
    'stops', 'trip_id'], 'a trip carries its route and its stops, no driver and no seat count');
select is((select r #> '{ok,trips,0,route_version}' from a), '2'::jsonb, 'its route version');
select is((select (r #>> '{ok,trips,0,departure_at}')::timestamptz = t.departure_at
  from a, public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), true, 'its departure');
select is((select (r #>> '{ok,trips,0,latest_arrival_at}')::timestamptz = t.latest_arrival_at and t.latest_arrival_at <> t.planned_arrival_at
  from a, public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), true,
  'its latest arrival (the public promise, not the planned arrival over the exact stops)');
select is((select r #>> '{ok,trips,0,direction}' from a), 'to_campus', 'its direction');
select is((select e -> 'point' = jsonb_build_array(extensions.st_x(s.point::extensions.geometry), extensions.st_y(s.point::extensions.geometry))
  from a, jsonb_array_elements(r #> '{ok,trips,0,stops}') as e, public.trip_stops as s
  where e ->> 'kind' = 'destination' and s.id = (e ->> 'id')::uuid), true, 'the destination is exact (public)');
select is((select string_agg(concat_ws(':', s ->> 'seq', s ->> 'kind', s ->> 'label'), ' ' order by (s ->> 'seq')::int)
  from a, jsonb_array_elements(r #> '{ok,trips,0,stops}') as s),
  '0:origin:origin 1:pickup:pickup 2:destination:destination',
  'the live stops in order, each labelled by its kind');
select is((select (r #> '{ok,trips}')::text !~ 'Kaslik|Zouk|Mar Roukoz|Fixture' from a), true,
  'no address, place name or label of a stop is in the trips');
select is((select s -> 'point' from a, jsonb_array_elements(r #> '{ok,trips,0,stops}') as s where s ->> 'seq' = '0'),
  '[35.6267, 33.9817]'::jsonb, 'the trip''s start stays exact, as [lng, lat] (S0-100)');
select is((select s -> 'point' from a, jsonb_array_elements(r #> '{ok,trips,0,stops}') as s where s ->> 'kind' = 'pickup'),
  (select jsonb_build_array((c -> 'centre' ->> 'lng')::numeric, (c -> 'centre' ->> 'lat')::numeric)
    from jsonb_array_elements(private.stop_view('a2800000-0000-4000-8000-000000000001', 'area')) as c where c ->> 'kind' = 'pickup'),
  'a rider''s pickup is the centre of the area search shows, not its own point (08 V-9)');
-- The centre helper equals stop_view's for every kind of cell: busy and quiet, each of the four edge rules.
create function pg_temp.parity() returns text
language plpgsql as $$
declare
  v_lat numeric;
  v_lng numeric;
  v_i integer;
  v_bad integer := 0;
  v_busy integer := 0;
  v_stop uuid;
  v_view jsonb;
begin
  select s.id into v_stop from public.trip_stops as s
  where s.trip_id = 'a2800000-0000-4000-8000-000000000001' and s.kind = 'pickup';
  for v_i in 0..199 loop
    -- a spread over Lebanon: the busy boxes (Beirut, Tripoli, Saida, Jounieh) and the quiet rest
    -- Beirut, Saida, Tripoli and Jounieh boxes (busy), and the rest of the country (quiet)
    case v_i % 5
      when 0 then
        v_lat := round((33.82 + (v_i * 7 % 100) * 0.0018)::numeric, 5);
        v_lng := round((35.48 + (v_i * 13 % 100) * 0.0016)::numeric, 5);
      when 1 then
        v_lat := round((33.53 + (v_i * 7 % 100) * 0.0006)::numeric, 5);
        v_lng := round((35.35 + (v_i * 13 % 100) * 0.0006)::numeric, 5);
      when 2 then
        v_lat := round((34.38 + (v_i * 7 % 100) * 0.0009)::numeric, 5);
        v_lng := round((35.78 + (v_i * 13 % 100) * 0.0009)::numeric, 5);
      when 3 then
        v_lat := round((33.82 + (v_i * 7 % 100) * 0.0005)::numeric, 5);
        v_lng := round((35.87 + (v_i * 13 % 100) * 0.0007)::numeric, 5);
      else
        v_lat := round((33.2 + (v_i * 7 % 100) * 0.0125)::numeric, 5);
        v_lng := round((35.1 + (v_i * 13 % 100) * 0.0095)::numeric, 5);
    end case;
    update public.trip_stops set point = extensions.st_setsrid(extensions.st_makepoint(v_lng::double precision,
      v_lat::double precision), 4326)::extensions.geography where id = v_stop;
    v_view := private.stop_view('a2800000-0000-4000-8000-000000000001', 'area');
    if private.stop_area_centre(v_lat, v_lng) is distinct from jsonb_build_array(
        (v_view -> 0 -> 'centre' ->> 'lng')::numeric, (v_view -> 0 -> 'centre' ->> 'lat')::numeric) then
      v_bad := v_bad + 1;
    end if;
    if (v_view -> 0 ->> 'radius_m')::integer = 500 then v_busy := v_busy + 1; end if;
  end loop;
  return v_bad || ' differ; ' || v_busy || ' busy';
end;
$$;
create temp table par as select pg_temp.parity() as r;
select is((select split_part(r, ';', 1) from par), '0 differ', 'the area centre equals stop_view''s for 200 points');
select is((select (regexp_match(r, '(\d+) busy'))[1]::int between 100 and 190 from par), true,
  'and the 200 points cover both busy and quiet cells');
update public.trip_stops set point = 'SRID=4326;POINT(35.6106 33.9532)'
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'pickup';
select is(private.stop_area_centre(33.9532, 35.6106), private.stop_area_centre(33.9540, 35.6110),
  'two points of one cell have one centre');
select is((select bool_and(s.id::text = e ->> 'id' and e -> 'planned_eta_at' = 'null'::jsonb
    and e -> 'leg_duration_s' = 'null'::jsonb and e -> 'leg_distance_m' = 'null'::jsonb
    and e -> 'promised_at' = 'null'::jsonb)
  from a, jsonb_array_elements(r #> '{ok,trips,0,stops}') as e join public.trip_stops as s on s.id = (e ->> 'id')::uuid),
  true, 'each stop with its id and no promise, stored leg or planned time (each is measured at the exact point)');
select is((select count(*)::int from public.trip_stops as s
    where s.trip_id = 'a2800000-0000-4000-8000-000000000001' and s.promised_at is not null), 1,
  'while the fixture does hold a promise on the pickup, so the null above is the function''s doing');
select is((select r #> '{ok,trips,0}' ->> 'route_duration_s' is null and r #> '{ok,trips,0}' ->> 'route_distance_m' is null
  from a), true, 'nor the route''s stored totals');

-- 3. The order asked, and each id once.
update public.trips set campus_id = pg_temp.cid('CST') where id = 'a2800000-0000-4000-8000-000000000002';
select is(pg_temp.ids(pg_temp.q('array[''a2800000-0000-4000-8000-000000000002'', ''a2800000-0000-4000-8000-000000000001'']::uuid[]')),
  '2,1', 'two trips come in the order asked');
select is(pg_temp.ids(pg_temp.q('array[''a2800000-0000-4000-8000-000000000001'', ''a2800000-0000-4000-8000-000000000002'']::uuid[]')),
  '1,2', 'and in the other order');
select is(pg_temp.ids(pg_temp.q('array[''a2800000-0000-4000-8000-000000000001'', ''a2800000-0000-4000-8000-000000000001'']::uuid[]')),
  '1', 'an id given twice answers once');
select is(pg_temp.ids(pg_temp.q('array[''a2800000-0000-4000-8000-000000000001'', ''00000000-0000-4000-8000-000000000000'']::uuid[]')),
  '1', 'an unknown id is left out without a word');
update public.trips set campus_id = pg_temp.cid('CSM') where id = 'a2800000-0000-4000-8000-000000000002';

-- 4. What search_trips would not show the caller is left out (04 E1, E2, E5, E6, E7, E8, E9).
select is(pg_temp.ids(pg_temp.q(p_caller => 'U-DRV')), '', 'the trip''s own driver finds nothing (E8)');
select is(pg_temp.ids(pg_temp.q(p_caller => 'U-BLK')), '', 'a member the driver blocked finds nothing (E8)');
select is(pg_temp.ids(pg_temp.q(p_caller => 'U-REQ')), '', 'a member with a pending request on it finds nothing (E9)');
select is(pg_temp.ids(pg_temp.q(p_campus => 'CSM')), '', 'another campus (E2)');
select is(pg_temp.ids(pg_temp.q(p_direction => 'from_campus')), '', 'the other direction (E2)');
select is(pg_temp.ids(pg_temp.q(p_lat => '34.4', p_lng => '35.9')), '', 'a pin off the corridor (E7)');
select is(pg_temp.ids((select pg_temp.after_set('update public.trips set status = ''boarding'' ' ||
    'where id = ''a2800000-0000-4000-8000-000000000001''') )), '', 'a trip no longer scheduled (E1)');
select is(pg_temp.ids((select pg_temp.after_set('update public.trips set seats_total = 1 ' ||
    'where id = ''a2800000-0000-4000-8000-000000000001''') )), '', 'a full trip (E5)');
select is(pg_temp.ids((select pg_temp.after_set('update public.trip_stops set status = ''removed'' ' ||
    'where trip_id = ''a2800000-0000-4000-8000-000000000001'' and kind = ''pickup''; ' ||
    'update public.trips set route_status = ''stale'' where id = ''a2800000-0000-4000-8000-000000000001''') )), '1',
  'a trip with a removed pickup and a stale route stays, as search (B36)');
-- A stale line still runs through the removed rider's stop: the corridor is measured on the straight line between the
-- two ends, so a pin beside the stored line alone finds nothing.
select is(pg_temp.ids((select pg_temp.after_set('update public.trips set route_status = ''stale'', route_line = ' ||
    'extensions.st_makeline(array[home_pin::extensions.geometry, ' ||
    'extensions.st_setsrid(extensions.st_makepoint(35.72, 33.93), 4326), ' ||
    '(select c.location::extensions.geometry from public.campuses as c where c.id = campus_id)])::extensions.geography ' ||
    'where id = ''a2800000-0000-4000-8000-000000000001''', 'select pg_temp.q(p_lat => ''33.93'', p_lng => ''35.72'')') )),
  '', 'a stale trip is never found by the old line');
select is(pg_temp.ids((select pg_temp.after_set('update public.trips set route_line = ' ||
    'extensions.st_makeline(array[home_pin::extensions.geometry, ' ||
    'extensions.st_setsrid(extensions.st_makepoint(35.72, 33.93), 4326), ' ||
    '(select c.location::extensions.geometry from public.campuses as c where c.id = campus_id)])::extensions.geography ' ||
    'where id = ''a2800000-0000-4000-8000-000000000001''', 'select pg_temp.q(p_lat => ''33.93'', p_lng => ''35.72'')') )),
  '1', 'a current trip is found by its own line, not the straight one');
-- The corridor is wide here (3 km): the straight line decides, so a stored line far away changes nothing (V-9).
select is(pg_temp.ids((select pg_temp.after_set('select pg_temp.set(''match.corridor_radius_m'', ''3000''); ' ||
    'update public.trip_stops set status = ''removed'' where trip_id = ''a2800000-0000-4000-8000-000000000001'' ' ||
    'and kind = ''pickup''; update public.trips set route_status = ''stale'', ' ||
    'route_line = ''SRID=4326;LINESTRING(35.9 34.2,35.95 34.25)'' where id = ''a2800000-0000-4000-8000-000000000001''') )),
  '1', 'a stale trip is answered by the straight line, whatever the stored line');
select is((select string_agg(e ->> 'kind', ',' order by (e ->> 'seq')::int)
    from jsonb_array_elements(pg_temp.after_set('update public.trip_stops set status = ''removed'' ' ||
      'where trip_id = ''a2800000-0000-4000-8000-000000000001'' and kind = ''pickup''; ' ||
      'update public.trips set route_status = ''stale'' where id = ''a2800000-0000-4000-8000-000000000001''')
      #> '{ok,trips,0,stops}') as e),
  'origin,destination', 'and the removed stop is not sent');
-- A live rider's area still cuts the straight line of a stale trip.
select is(pg_temp.ids((select pg_temp.after_set('select pg_temp.set(''match.corridor_radius_m'', ''200''); ' ||
    'update public.trips set route_status = ''stale'' where id = ''a2800000-0000-4000-8000-000000000001''',
    'select pg_temp.q(p_lat => ''33.9817'', p_lng => ''35.6267'')') )), '1', 'a stale trip with a live rider stays');
-- The point of T1's straight line nearest its live pickup: inside that rider's area.
create temp table hidden as
  select extensions.st_y(x.g)::text as lat, extensions.st_x(x.g)::text as lng
  from (select extensions.st_closestpoint(extensions.st_makeline(t.home_pin::extensions.geometry,
      c.location::extensions.geometry), s.point::extensions.geometry) as g
    from public.trips as t join public.campuses as c on c.id = t.campus_id
    join public.trip_stops as s on s.trip_id = t.id and s.kind = 'pickup'
    where t.id = 'a2800000-0000-4000-8000-000000000001') as x;
select is(pg_temp.ids((select pg_temp.after_set('select pg_temp.set(''match.corridor_radius_m'', ''200''); ' ||
    'update public.trips set route_status = ''stale'' where id = ''a2800000-0000-4000-8000-000000000001''',
    format('select pg_temp.q(p_lat => %L, p_lng => %L)', h.lat, h.lng)) from hidden as h)), '',
  'and a pin on the rider''s hidden area does not find it');
select is(pg_temp.ids((select pg_temp.after_set('update public.profile_private set account_status = ''banned'' ' ||
    'where user_id = pg_temp.uid(''U-DRV'')') )), '', 'a trip whose driver is not active (E8)');

-- 4b. More of search's filters (E6's null route is also caught by the corridor test on a null line: a redundant guard).
select is(pg_temp.ids(pg_temp.after_set('update public.trips set departure_at = now() + interval ''5 minutes'', '
    || 'latest_arrival_at = now() + interval ''30 minutes'', planned_arrival_at = now() + interval ''20 minutes'', '
    || 'window_end_at = now() + interval ''60 minutes'' where id = ''a2800000-0000-4000-8000-000000000001''')), '',
  'a trip leaving within request.expiry_before_departure (E1)');
select is(pg_temp.ids(pg_temp.after_set('update public.trips set route_line = null, route_distance_m = null, '
    || 'route_duration_s = null where id = ''a2800000-0000-4000-8000-000000000001''')), '', 'a trip with no route (E6)');
select is(pg_temp.ids(pg_temp.after_set('update public.ride_requests set status = ''accepted'', booking_id = ''a3300000-0000-4000-8000-000000000001'' '
    || 'where id = ''a3100000-0000-4000-8000-000000000001''', 'select pg_temp.q(p_caller => ''U-REQ'')')), '',
  'an accepted request hides the trip as well (E9)');
select is(pg_temp.ids(pg_temp.after_set('update public.ride_requests set expires_at = now() - interval ''1 minute'' '
    || 'where id = ''a3100000-0000-4000-8000-000000000001''', 'select pg_temp.q(p_caller => ''U-REQ'')')), '1',
  'a pending request past its expiry no longer does (E9)');
select is(pg_temp.ids(pg_temp.after_set('insert into public.blocks (blocker_id, blocked_id) '
    || 'select pg_temp.uid(''U-INV''), pg_temp.uid(''U-DRV'')')), '', 'a driver the caller blocked (E8)');
select is(pg_temp.out(pg_temp.after_set('update public.campuses set active = false where code = ''CST''')),
  'not_found campus_id', 'a closed campus is not_found');
select is(pg_temp.ids(pg_temp.after_set('update public.trip_stops set point = null where trip_id = '
    || '''a2800000-0000-4000-8000-000000000001'' and kind = ''pickup''')), '', 'a pickup with no point (fail closed)');
-- The holidays around the trips' days (a day before to two days after, all-campus public or usj days only): a public
-- day at -1 and a usj day at +2 show; a public day at +3 (outside the window), an all-campus closure at +1 (not a
-- day off for riders) and a public day of one campus at 0 (not for every campus) do not.
create temp table h as select pg_temp.after_set('delete from public.holidays where local_date between '
  || '(select (t.departure_at at time zone ''Asia/Beirut'')::date - 1 from public.trips as t where t.id = ''a2800000-0000-4000-8000-000000000001'') '
  || 'and (select (t.departure_at at time zone ''Asia/Beirut'')::date + 3 from public.trips as t where t.id = ''a2800000-0000-4000-8000-000000000001''); '
  || 'insert into public.holidays (local_date, campus_id, name, kind) '
  || 'select (t.departure_at at time zone ''Asia/Beirut'')::date + g.n, case when g.n = 0 then pg_temp.cid(''CST'') end, '
  || '''Fixture window day'', case g.n when -1 then ''public'' when 2 then ''usj'' when 1 then ''closure'' else ''public'' end::public.holiday_kind '
  || 'from public.trips as t cross join generate_series(-1, 3, 1) as g (n) where t.id = ''a2800000-0000-4000-8000-000000000001''') as r;
select is((select r #> '{ok,holidays}' from h)::text,
  (select jsonb_build_array(to_char((t.departure_at at time zone 'Asia/Beirut')::date - 1, 'YYYY-MM-DD'),
    to_char((t.departure_at at time zone 'Asia/Beirut')::date + 2, 'YYYY-MM-DD'))::text
   from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
  'only the all-campus public or usj days from a day before to two days after the trips are in the holidays');
-- A drop-off is an area too, never an exact point (a from_campus rider's stop): the pickup relabelled for the case.
create temp table d as select pg_temp.after_set('update public.trip_stops set kind = ''dropoff'', promised_at = null '
  || 'where trip_id = ''a2800000-0000-4000-8000-000000000001'' and kind = ''pickup''') as r;
select is((select e -> 'point' from d, jsonb_array_elements(r #> '{ok,trips,0,stops}') as e where e ->> 'kind' = 'dropoff'),
  (select private.stop_area_centre(extensions.st_y(s.point::extensions.geometry)::numeric,
      extensions.st_x(s.point::extensions.geometry)::numeric)
   from public.trip_stops as s where s.trip_id = 'a2800000-0000-4000-8000-000000000001' and s.kind = 'pickup'),
  'a drop-off is its area centre as well (stop_view''s)');
select is((select e -> 'point' <> jsonb_build_array(extensions.st_x(s.point::extensions.geometry),
      extensions.st_y(s.point::extensions.geometry))
  from d, jsonb_array_elements(r #> '{ok,trips,0,stops}') as e, public.trip_stops as s
  where e ->> 'kind' = 'dropoff' and s.id = (e ->> 'id')::uuid), true, 'and never the exact stored point');
-- E1 follows the setting, not a fixed ten minutes: 12 minutes out is hidden at the default 15, shown at 5; 20 minutes
-- out is shown at the default and hidden at 30.
select is(pg_temp.ids(pg_temp.after_set('update public.trips set departure_at = now() + interval ''12 minutes'', '
    || 'latest_arrival_at = now() + interval ''40 minutes'', planned_arrival_at = now() + interval ''30 minutes'', '
    || 'window_end_at = now() + interval ''70 minutes'' where id = ''a2800000-0000-4000-8000-000000000001''')), '',
  'a trip 12 minutes out is hidden at request.expiry_before_departure = 15 (E1)');
select is(pg_temp.ids(pg_temp.after_set('update public.trips set departure_at = now() + interval ''20 minutes'', '
    || 'latest_arrival_at = now() + interval ''50 minutes'', planned_arrival_at = now() + interval ''40 minutes'', '
    || 'window_end_at = now() + interval ''80 minutes'' where id = ''a2800000-0000-4000-8000-000000000001''; '
    || 'update public.app_settings set value = ''30'' where key = ''request.expiry_before_departure''')), '',
  'and a trip 20 minutes out is hidden when the setting is 30 (E1)');
-- E7 on the cut line (search's own case, 21-search-trips): with a corridor narrower than the stop circle, a pin
-- on T1's hidden pickup finds nothing, while a pin on the visible line, at the start, still finds the trip.
select pg_temp.set('visibility.stops_before_acceptance', '"area"');
select pg_temp.set('match.corridor_radius_m', '200');
select is(pg_temp.ids(pg_temp.q(p_lat => '33.9532', p_lng => '35.6106')), '',
  'a pin on the hidden pickup is outside the corridor of the cut line (E7)');
select is(pg_temp.ids(pg_temp.q(p_lat => '33.9817', p_lng => '35.6267')), '1',
  'a pin on the visible line, at the start, finds the trip');
select pg_temp.set('match.corridor_radius_m', '3000');

-- 5. The checks, in the order of search_trips.
select is(pg_temp.out(pg_temp.q(p_caller => 'U-NEW')), 'account_inactive', 'an inactive caller');
select is(pg_temp.out(pg_temp.call('svc', format('select svc.refine_context(%L::uuid, %L::uuid, ''to_campus'', 33.9, 35.5, ''{}'')',
    pg_temp.uid('U-INV'), '00000000-0000-4000-8000-000000000000'))), 'not_found campus_id', 'a missing campus');
select is(pg_temp.out(pg_temp.q(p_direction => 'sideways')), 'invalid_input direction one_of', 'a direction');
select is(pg_temp.out(pg_temp.q(p_lat => '91')), 'invalid_input pin lat_lng', 'a pin out of range');
select is(pg_temp.out(pg_temp.q(p_ids => 'null::uuid[]')), 'invalid_input trip_ids max_10', 'no list of ids');
select is(pg_temp.out(pg_temp.q(p_ids => '(select array_agg(gen_random_uuid()) from generate_series(1, 11))')),
  'invalid_input trip_ids max_10', 'eleven ids');
select is(pg_temp.ids(pg_temp.q(p_ids => '(select array_agg(gen_random_uuid()) from generate_series(1, 9)) || ''a2800000-0000-4000-8000-000000000001''::uuid')), '1', 'exactly ten ids are allowed');
select is(pg_temp.ids(pg_temp.q(p_ids => '''{}''::uuid[]')), '', 'no id, no trip');

select * from finish();
rollback;
