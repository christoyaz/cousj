-- B30 part 1a, svc.refine_context (design 04 §2.3, E1-E9; 03 §4.4): the service read behind trip-quote's `refine`
-- mode. It answers the campus end, the settings and the holidays once and, for the trips among at most ten ids that
-- the caller's own search_trips could show, the live stops in order with their stored legs. Every other id is
-- left out in silence. No address leaves it (a stop's label is its kind). Who may execute it is the generated
-- matrix (supabase/tests/rpc/); this file proves the rules. Fictitious rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(52);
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
-- tests do (a removed pickup keeps a trip out of search, which is proven below).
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
select is((select string_agg(concat_ws(':', s ->> 'seq', s ->> 'kind', s ->> 'label'), ' ' order by (s ->> 'seq')::int)
  from a, jsonb_array_elements(r #> '{ok,trips,0,stops}') as s),
  '0:origin:origin 1:pickup:pickup 2:destination:destination',
  'the live stops in order, each labelled by its kind');
select is((select (r #> '{ok,trips}')::text !~ 'Kaslik|Zouk|Mar Roukoz|Fixture' from a), true,
  'no address, place name or label of a stop is in the trips');
select is((select s -> 'point' from a, jsonb_array_elements(r #> '{ok,trips,0,stops}') as s where s ->> 'seq' = '0'),
  '[35.6267, 33.9817]'::jsonb, 'a stop''s point as [lng, lat]');
select is((select bool_and(s.id::text = e ->> 'id' and (e ->> 'planned_eta_at')::timestamptz = s.planned_eta_at
    and (e -> 'leg_duration_s') = coalesce(to_jsonb(s.leg_duration_s), 'null'::jsonb))
  from a, jsonb_array_elements(r #> '{ok,trips,0,stops}') as e join public.trip_stops as s on s.id = (e ->> 'id')::uuid),
  true, 'each with its id, its planned time and its stored leg');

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
    'where trip_id = ''a2800000-0000-4000-8000-000000000001'' and kind = ''pickup''') )), '',
  'a trip with a removed pickup (fail closed, as search)');
select is(pg_temp.ids((select pg_temp.after_set('update public.profile_private set account_status = ''banned'' ' ||
    'where user_id = pg_temp.uid(''U-DRV'')') )), '', 'a trip whose driver is not active (E8)');

-- 4b. More of search's filters, each shown to matter (a case that cannot fail proves nothing).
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
-- The holidays around the trips' days: a day off two days after the trip is inside the window (a day before to two
-- days after), one four days after is not.
create temp table h as select pg_temp.after_set('insert into public.holidays (local_date, campus_id, name, kind) '
  || 'select d.day, null, ''Fixture window day'', ''public'' from public.trips as t cross join lateral (select '
  || '(t.departure_at at time zone ''Asia/Beirut'')::date + g.n as day from generate_series(2, 4, 2) as g (n)) as d '
  || 'where t.id = ''a2800000-0000-4000-8000-000000000001'' '
  || 'on conflict (local_date, campus_id) do update set kind = ''public''') as r;
select is((select (r #> '{ok,holidays}') @> to_jsonb(to_char((t.departure_at at time zone 'Asia/Beirut')::date + 2, 'YYYY-MM-DD'))
    from h, public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), true,
  'a day off two days after the trip is in the holidays');
select is((select (r #> '{ok,holidays}') @> to_jsonb(to_char((t.departure_at at time zone 'Asia/Beirut')::date + 4, 'YYYY-MM-DD'))
    from h, public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), false,
  'and one four days after is not');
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
select is(pg_temp.ids(pg_temp.q(p_ids => '''{}''::uuid[]')), '', 'no id, no trip');

select * from finish();
rollback;
