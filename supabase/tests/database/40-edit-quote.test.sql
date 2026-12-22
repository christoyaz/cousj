-- B36 part 3c, the database side of the trip-quote Edge Function's edit mode (03 §3.7, §3.8, §4.3; 04 §3.3):
-- the driver's quote for moving a scheduled trip's departure. public.begin_edit_quote is the member's own call, made
-- by the function with the member's token (the trip's driver only, the trip scheduled, the 30-a-minute limit shared
-- with publish quotes); svc.edit_quote_context is the function's read with the service key (the trip's live stops,
-- the campus end, the settings and the holidays around the new departure); svc.store_edit_quote stores the quote
-- (the trip's live stops, in order, each at its own point). The last tests walk a stored quote through update_trip,
-- the call that spends it. Who may execute what is the generated matrix (supabase/tests/rpc/). Fictitious rows only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(50);
set local search_path = "$user", public, extensions;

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
    else concat_ws(' ', p ->> 'message', p #>> '{detail,field}', p #>> '{detail,rule}', p #>> '{detail,state}') end
$$;
-- p_sql as p_code after p_setup (an owner statement), all rolled back.
create function pg_temp.after(p_setup text, p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_detail text;
begin
  begin
    execute p_setup;
    v := pg_temp.call(p_code, p_sql);
    raise exception using errcode = 'P0098', message = 'rollback', detail = v::text;
  exception when sqlstate 'P0098' then
    get stacked diagnostics v_detail = pg_exception_detail;
    v := v_detail::jsonb;
  end;
  return v;
end;
$$;

-- T1 is U-DRV's scheduled trip (origin, B1's pickup, CST). b() is begin_edit_quote's call, ctx() the context's.
create function pg_temp.b(p_trip uuid default 'a2800000-0000-4000-8000-000000000001') returns text
language sql immutable as $$ select format('select public.begin_edit_quote(%L::uuid)', p_trip) $$;
create function pg_temp.ctx(p_trip uuid default 'a2800000-0000-4000-8000-000000000001',
  p_at text default '2030-01-07T05:00:00Z') returns text
language sql immutable as $$ select format('select svc.edit_quote_context(%L::uuid, %L::timestamptz)', p_trip, p_at) $$;

-- The base quote for T1, its departure moved by p_shift, as an owner reads the trip: its live stops in order, each
-- at its own point (the origin at the trip's pin) and 10 and 20 minutes apart. Mutated as text below.
create function pg_temp.base(p_shift interval default interval '-10 minutes') returns jsonb
language sql stable as $$
  select jsonb_build_object('mode', 'edit', 'trip_id', t.id, 'route_version', t.route_version,
    'requested_by', t.driver_id, 'inputs_hash', repeat('e', 64),
    'stops', (select jsonb_agg(jsonb_build_object('seq', s.seq, 'kind', s.kind, 'stop_id', s.id,
        'point', jsonb_build_array(round(st_x(s.point::geometry)::numeric, 5), round(st_y(s.point::geometry)::numeric, 5)),
        'label', s.label, 'eta_at', t.departure_at + p_shift + s.seq * interval '10 minutes')
        || case when s.seq > 0 then jsonb_build_object('leg_distance_m', 10000, 'leg_duration_s', 600) else '{}' end
        order by s.seq)
      from public.trip_stops as s where s.trip_id = t.id and s.status <> 'removed'),
    'route_line', jsonb_build_object('type', 'LineString', 'coordinates',
      jsonb_build_array(jsonb_build_array(35.6267, 33.9817), jsonb_build_array(35.5, 33.88))),
    'distance_m', 20300, 'duration_s', 1320, 'detour_m', 0, 'detour_s', 0, 'provider', 'osrm',
    'campus_eta_at', t.departure_at + p_shift + interval '20 minutes')
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
$$;
do $$ begin perform set_config('t.q', pg_temp.base()::text, true);
  perform set_config('t.acc', pg_temp.uid('U-ACC')::text, true); end $$;
-- store(expr): svc.store_edit_quote of an expression over `@q` (the base quote), as the service role, rolled back.
create function pg_temp.store(p_expr text, p_setup text default 'select 1') returns text
language sql as $$
  select pg_temp.out(pg_temp.after(p_setup, 'svc',
    format('select svc.store_edit_quote(%s)', replace(p_expr, '@q', 'current_setting(''t.q'')::jsonb'))))
$$;

insert into public.holidays (local_date, name, kind) values ('2030-03-05', 'Test day', 'public');

-- 1. begin_edit_quote: the trip's driver, the trip scheduled, the limit.
select is(pg_temp.call('U-DRV', pg_temp.b()) -> 'ok' ->> 'requested_by', pg_temp.uid('U-DRV')::text,
  'begin_edit_quote answers the caller');
select is(pg_temp.call('U-DRV', pg_temp.b()) -> 'ok' ->> 'trip_id', 'a2800000-0000-4000-8000-000000000001',
  'begin_edit_quote answers the trip');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.b())), 'not_found trip_id',
  'a member who is not the trip''s driver gets not_found');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.b('a2800000-0000-4000-8000-0000000000ff'))), 'not_found trip_id',
  'a missing trip is not_found');
select is(pg_temp.out(pg_temp.after($$update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001'$$,
  'U-DRV', pg_temp.b())), 'invalid_state trip boarding', 'only a scheduled trip has a departure to move');
select is(pg_temp.out(pg_temp.call('U-SUS', pg_temp.b())), 'account_inactive', 'a suspended driver is refused');
select is(pg_temp.out(pg_temp.after(
  format($$update public.app_settings set value = '1'::jsonb where key = 'limits.quotes_per_min';
    select private.rl_hit('trip_quote', %L, 1, interval '1 minute')$$, pg_temp.uid('U-DRV')::text),
  'U-DRV', pg_temp.b())), 'rate_limited', 'the limit is the one publish quotes count');

-- 2. edit_quote_context: the trip, its live stops, the campus end and the settings.
select is(jsonb_array_length(pg_temp.call('svc', pg_temp.ctx()) -> 'ok' -> 'stops'), 3, 'the context lists the live stops');
select is(pg_temp.call('svc', pg_temp.ctx()) -> 'ok' -> 'stops' -> 0 ->> 'kind', 'origin', 'in order, the origin first');
select is(pg_temp.call('svc', pg_temp.ctx()) -> 'ok' ->> 'direction', 'to_campus', 'with the trip''s direction');
select ok(pg_temp.call('svc', pg_temp.ctx()) -> 'ok' ? 'route_version', 'and its route version');
select ok(not (pg_temp.call('svc', pg_temp.ctx()) -> 'ok' ? 'home_label'), 'the driver''s label stays the trip''s own');
select is(jsonb_typeof(pg_temp.call('svc', pg_temp.ctx()) -> 'ok' -> 'settings' -> 'tod_factors'), 'object',
  'the settings come with it');
select is(pg_temp.call('svc', pg_temp.ctx()) -> 'ok' -> 'holidays', '[]'::jsonb,
  'no holiday near the trip''s own departure');
select is(pg_temp.call('svc', pg_temp.ctx(p_at => '2030-03-05T05:00:00Z')) -> 'ok' -> 'holidays', '["2030-03-05"]'::jsonb,
  'the holidays are read around the departure asked for, not the trip''s own');
select is(pg_temp.out(pg_temp.call('svc', pg_temp.ctx('a2800000-0000-4000-8000-0000000000ff'))), 'not_found trip_id',
  'a missing trip is not_found');
select is(pg_temp.out(pg_temp.after($$update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001'$$,
  'svc', pg_temp.ctx())), 'invalid_state trip boarding', 'a trip no longer scheduled is invalid_state');
select is(pg_temp.out(pg_temp.call('svc', format('select svc.edit_quote_context(%L::uuid, null)',
  'a2800000-0000-4000-8000-000000000001'))), 'invalid_input departure_at required', 'a departure is needed');

-- 3. store_edit_quote: the shape, the trip, its stops.
select is(pg_temp.store('@q'), 'ok', 'a quote for the trip''s live stops is stored');
select is(pg_temp.out(pg_temp.after('select 1', 'svc', 'select svc.store_edit_quote(null)')), 'invalid_input quote object',
  'a quote that is not an object is refused');
select is(pg_temp.store($$@q || '{"mode": "insert"}'$$), 'invalid_input mode edit', 'the mode is edit');
select is(pg_temp.store($$@q || '{"price_minor": 5}'$$), 'invalid_input price_minor unknown_key', 'no unknown key');
select is(pg_temp.store($$@q || '{"route_version": 1}'$$), 'invalid_input route_version stale',
  'a stale route version is never stored');
select is(pg_temp.store($$@q || jsonb_build_object('requested_by', current_setting('t.acc'))$$), 'invalid_input requested_by trip_driver',
  'the requester is the trip''s driver');
select is(pg_temp.store($$@q #- '{stops,1}'$$), 'invalid_input stops existing_stops', 'every live stop is in it');
select is(pg_temp.store($$jsonb_set(@q, '{stops,0,kind}', '"pickup"')$$), 'invalid_input stops kind', 'the origin is first');
select is(pg_temp.store($$jsonb_set(@q, '{stops,1,point}', '[35.7, 33.9]')$$), 'invalid_input stops stop_point',
  'each stop is at its own point');
select is(pg_temp.store($$jsonb_set(@q, '{stops,2,eta_at}', '"2020-01-01T00:00:00Z"')$$), 'invalid_input stops eta_at',
  'times do not go back');
select is(pg_temp.store($$jsonb_set(@q, '{stops,1,eta_at}', '"2030-01-07T05:00:00"')$$), 'invalid_input stops eta_at',
  'a time needs its offset');
select is(pg_temp.store($$@q #- '{stops,1,leg_duration_s}'$$), 'invalid_input stops leg', 'every leg after the origin is given');
select is(pg_temp.store($$jsonb_set(@q, '{route_line,coordinates}', '[[35.6, 33.9]]')$$), 'invalid_input route_line linestring',
  'the route line has two points at least');
select is(pg_temp.store('@q', $$update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001'$$),
  'invalid_state trip boarding', 'a trip no longer scheduled is refused');

select is(pg_temp.store($$@q || '{"inputs_hash": "abc"}'$$), 'invalid_input inputs_hash sha256_hex', 'the hash is a sha-256');
select is(pg_temp.store($$@q || '{"provider": "mapbox"}'$$), 'invalid_input provider osrm_or_fallback', 'no traffic provider is stored');
select is(pg_temp.store($$@q || '{"distance_m": -1}'$$), 'invalid_input distance_m non_negative_integer', 'distances are whole and not negative');
select is(pg_temp.store($$@q || '{"duration_s": "1320"}'$$), 'invalid_input duration_s non_negative_integer', 'a duration is a number');
select is(pg_temp.store($$@q || '{"detour_m": 1.5}'$$), 'invalid_input detour_m non_negative_integer', 'a detour is whole');
select is(pg_temp.store($$@q || '{"estimated": "yes"}'$$), 'invalid_input estimated boolean', 'a flag is a boolean');
select is(pg_temp.store($$@q || '{"osrm_dataset_version": "a b"}'$$), 'invalid_input osrm_dataset_version text_64',
  'a dataset version is a short token');
select is(pg_temp.store($$@q || '{"campus_eta_at": "2030-01-07 05:00"}'$$), 'invalid_input campus_eta_at timestamp',
  'the campus time needs its offset');
select is(pg_temp.store($$@q || '{"campus_eta_at": "2000-01-01T00:00:00Z"}'$$), 'invalid_input campus_eta_at last_stop',
  'the campus time is the last stop''s: the late-risk check reads it');
select is(pg_temp.store($$@q || '{"campus_eta_at": null}'$$), 'invalid_input campus_eta_at last_stop',
  'and a trip to a campus has one');
select is(pg_temp.store($$jsonb_set(@q, '{stops,1,x}', '1')$$), 'invalid_input stops keys', 'a stop has its own keys only');
select is(pg_temp.store($$jsonb_set(@q, '{stops,1,label}', '""')$$), 'invalid_input stops label', 'a stop has a label');
select is(pg_temp.store($$jsonb_set(@q, '{stops,1,point}', '[181, 33.9]')$$), 'invalid_input stops lng_lat', 'a point is a longitude and a latitude');
select is(pg_temp.store($$jsonb_set(@q, '{stops,0,leg_distance_m}', '5')$$), 'invalid_input stops leg', 'the origin has no leg');
select is(pg_temp.store($$jsonb_set(@q, '{route_line,crs}', '{"type": "name"}')$$), 'invalid_input route_line linestring',
  'a route line carries only its type and coordinates');

-- A trip from a campus: the drop-offs are the passenger stops, and it has no campus arrival to store.
select is(pg_temp.out(pg_temp.after(
  $$update public.trips set direction = 'from_campus', latest_arrival_at = null where id = 'a2800000-0000-4000-8000-000000000001';
    update public.trip_stops set kind = 'dropoff', promised_at = null where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'pickup';
    select set_config('t.q', (pg_temp.base() - 'campus_eta_at')::text, true)$$,
  'svc', $$select svc.store_edit_quote(current_setting('t.q')::jsonb)$$)), 'ok',
  'a trip from a campus is stored with its drop-offs and no campus time');
select is(pg_temp.out(pg_temp.after(
  $$update public.trips set direction = 'from_campus', latest_arrival_at = null where id = 'a2800000-0000-4000-8000-000000000001';
    update public.trip_stops set kind = 'dropoff', promised_at = null where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'pickup';
    select set_config('t.q', pg_temp.base()::text, true)$$,
  'svc', $$select svc.store_edit_quote(current_setting('t.q')::jsonb)$$)), 'invalid_input campus_eta_at last_stop',
  'and a campus time on it is refused');

-- 4. The quote is spent by update_trip: stored by the service, then the driver moves the departure with it.
select is(pg_temp.out(pg_temp.after(
  $$select set_config('t.id', (svc.store_edit_quote(current_setting('t.q')::jsonb) ->> 'quote_id'), true)$$,
  'U-DRV', format($$select public.update_trip('a2800000-0000-4000-8000-000000000001', 1,
    jsonb_build_object('departure_at', (select departure_at - interval '10 minutes' from public.trips
      where id = 'a2800000-0000-4000-8000-000000000001')), 'occurrence', current_setting('t.id')::uuid, false)$$))),
  'ok', 'update_trip takes the stored edit quote');

select * from finish();
rollback;
