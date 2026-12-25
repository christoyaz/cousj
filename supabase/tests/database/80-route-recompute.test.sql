-- B36 part 5a, the database side of trip-quote's recompute mode (03 §3.7 "Removing a stop", §4.3, DL-2, DL-3; 04 §3.3.4):
-- a stop removal leaves the trip's route 'stale'; the service stores a recompute quote of the trip's live stops
-- (svc.store_recompute_quote, the same shape rules as an edit quote, for a scheduled or boarding trip) and applies it
-- (svc.apply_route_recompute): only on an unchanged route version (T-ST-6), only while the quote lives, never moving a
-- pickup earlier than its promise (DL-2), and never moving one later than its promise by more than
-- route.shift_notify_threshold_s (DL-3: that one is left to the driver's own edit). Who may execute what is the
-- generated matrix (supabase/tests/rpc/). Fictitious rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(53);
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

-- T1 is U-DRV's scheduled trip: origin, B1's pickup (promised 11 min after departure) and CST; route version 2.
-- base(): a recompute quote of its live stops that keeps every time as it stands (p_pick moves the pickup, p_dest the end).
create function pg_temp.base(p_pick interval default interval '11 minutes', p_dest interval default interval '21 minutes')
returns jsonb
language sql stable as $$
  select jsonb_build_object('mode', 'recompute', 'trip_id', t.id, 'route_version', t.route_version,
    'requested_by', t.driver_id, 'inputs_hash', repeat('c', 64),
    'stops', (select jsonb_agg(jsonb_build_object('seq', s.seq, 'kind', s.kind, 'stop_id', s.id,
        'point', jsonb_build_array(round(st_x(s.point::geometry)::numeric, 5), round(st_y(s.point::geometry)::numeric, 5)),
        'label', s.label, 'eta_at', t.departure_at + case s.seq when 0 then interval '0' when 1 then p_pick else p_dest end)
        || case when s.seq > 0 then jsonb_build_object('leg_distance_m', 10000, 'leg_duration_s', 600) else '{}' end
        order by s.seq)
      from public.trip_stops as s where s.trip_id = t.id and s.status <> 'removed'),
    'route_line', jsonb_build_object('type', 'LineString', 'coordinates',
      jsonb_build_array(jsonb_build_array(35.6267, 33.9817), jsonb_build_array(35.5, 33.88))),
    'distance_m', 20300, 'duration_s', 1260, 'detour_m', 0, 'detour_s', 0, 'provider', 'osrm',
    'osrm_dataset_version', 'test-ds', 'campus_eta_at', t.departure_at + p_dest)
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
$$;
do $$ begin perform set_config('t.q', pg_temp.base()::text, true);
  perform set_config('t.acc', pg_temp.uid('U-ACC')::text, true); end $$;
-- store(expr, setup): svc.store_recompute_quote of an expression over `@q`, as the service role, rolled back.
create function pg_temp.store(p_expr text, p_setup text default 'select 1') returns text
language sql as $$
  select pg_temp.out(pg_temp.after(p_setup, 'svc',
    format('select svc.store_recompute_quote(%s)', replace(p_expr, '@q', 'current_setting(''t.q'')::jsonb'))))
$$;
-- apply(setup, expr, between): stores the quote (expr over `@q`, after the owner statement `setup`) as the service
-- role, runs `between` (an owner statement), applies it, and answers {answer, trip, stops} as the apply left them.
create function pg_temp.apply(p_setup text default 'select 1', p_expr text default '@q', p_between text default 'select 1')
returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_detail text;
  v_id uuid;
  c_trip constant uuid := 'a2800000-0000-4000-8000-000000000001';
begin
  begin
    execute p_setup;
    perform tests.authenticate_as('svc');
    execute format('select (svc.store_recompute_quote(%s) ->> ''quote_id'')::uuid',
      replace(p_expr, '@q', 'current_setting(''t.q'')::jsonb')) into v_id;
    perform pg_catalog.set_config('role', 'postgres', true);
    execute p_between;
    perform tests.authenticate_as('svc');
    execute format('select svc.apply_route_recompute(%L::uuid, %L::uuid)', c_trip, v_id) into v;
    perform pg_catalog.set_config('role', 'postgres', true);
    v := jsonb_build_object('answer', v,
      'trip', (select jsonb_build_object('route_version', t.route_version, 'status', t.route_status::text,
        'distance', t.route_distance_m, 'duration', t.route_duration_s, 'edit_seq', t.edit_seq,
        'window_min', extract(epoch from t.window_end_at - t.departure_at) / 60, 'line_pts', extensions.st_npoints(t.route_line::extensions.geometry),
        'arrival_eq_last', t.planned_arrival_at = (select max(s.planned_eta_at) from public.trip_stops as s
          where s.trip_id = t.id and s.status <> 'removed'), 'dataset', t.osrm_dataset_version)
        from public.trips as t where t.id = c_trip),
      'stops', (select jsonb_agg(jsonb_build_object('seq', s.seq, 'eta_min', extract(epoch from s.planned_eta_at - t.departure_at) / 60,
          'promised_min', extract(epoch from s.promised_at - t.departure_at) / 60, 'leg_s', s.leg_duration_s) order by s.seq)
        from public.trip_stops as s join public.trips as t on t.id = s.trip_id
        where s.trip_id = c_trip and s.status <> 'removed'));
    raise exception using errcode = 'P0098', message = 'rollback', detail = v::text;
  exception when sqlstate 'P0098' then
    get stacked diagnostics v_detail = pg_exception_detail;
    v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_detail = message_text;
      v := jsonb_build_object('error', v_detail);
  end;
  return v;
end;
$$;
-- The trip's pickup, as a promise: 11 minutes after departure (B1), and the route as the fixture left it.

insert into public.holidays (local_date, name, kind) values ('2030-03-05', 'Test day', 'public');
-- The fixture's removed pickup (U-CXL's) is how a removal looks; the route is stale until a recompute is applied.
update public.trips set route_status = 'stale' where id = 'a2800000-0000-4000-8000-000000000001';

-- 1. svc.store_recompute_quote: the same shape rules as an edit quote, for a scheduled or boarding trip.
select is(pg_temp.store('@q'), 'ok', 'a recompute quote of the trip''s live stops is stored');
select is(pg_temp.store($$@q || '{"mode": "edit"}'$$), 'invalid_input mode recompute', 'the mode is recompute');
select is(pg_temp.store($$@q || '{"price_minor": 5}'$$), 'invalid_input price_minor unknown_key', 'no unknown key');
select is(pg_temp.store($$@q || '{"route_version": 1}'$$), 'invalid_input route_version stale', 'a stale route version is never stored');
select is(pg_temp.store($$@q || jsonb_build_object('requested_by', current_setting('t.acc'))$$), 'invalid_input requested_by trip_driver',
  'the requester is the trip''s driver');
select is(pg_temp.store($$@q #- '{stops,1}'$$), 'invalid_input stops existing_stops', 'every live stop is in it');
select is(pg_temp.store($$jsonb_set(@q, '{stops,1,point}', '[35.7, 33.9]')$$), 'invalid_input stops stop_point', 'each stop is at its own point');
select is(pg_temp.store($$@q #- '{stops,1,leg_duration_s}'$$), 'invalid_input stops leg', 'every leg after the origin is given');
select is(pg_temp.store($$@q || '{"provider": "mapbox"}'$$), 'invalid_input provider osrm_or_fallback', 'no traffic provider is stored');
select is(pg_temp.store($$@q || '{"campus_eta_at": "2000-01-01T00:00:00Z"}'$$), 'invalid_input campus_eta_at last_stop',
  'the campus time is the last stop''s');
select is(pg_temp.store('@q', $$update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001'$$), 'ok',
  'a boarding trip is recomputed too');
select is(pg_temp.store('@q', $$update public.trips set status = 'in_progress' where id = 'a2800000-0000-4000-8000-000000000001'$$),
  'invalid_state trip in_progress', 'a trip under way is not');
select is(pg_temp.store('@q', $$update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001'$$),
  'invalid_state trip cancelled', 'nor a cancelled one');
select is((select count(*)::int from private.route_quotes where mode = 'recompute'), 0, 'nothing was stored by the refused ones');

-- 2. svc.apply_route_recompute: the route, the times, the status.
select is(pg_temp.apply() #>> '{answer,applied}', 'true', 'an unchanged route version applies');
select is(pg_temp.apply() #>> '{trip,route_version}', '3', 'the route version moves on by one');
select is(pg_temp.apply() #>> '{trip,status}', 'ready', 'a stale route is ready again');
select is((pg_temp.apply() #>> '{trip,distance}') || ' ' || (pg_temp.apply() #>> '{trip,duration}'), '20300 1260',
  'the trip takes the quote''s distance and duration');
select is(pg_temp.apply() #>> '{trip,arrival_eq_last}', 'true', 'the planned arrival is the last stop''s time');
select is(pg_temp.apply() #>> '{trip,edit_seq}', '1', 'it is not an edit: edit_seq does not move');
select is(pg_temp.apply() #>> '{trip,dataset}', 'test-ds', 'the dataset version is the quote''s');
select is(pg_temp.apply($$select 1$$, $$@q || '{"provider": "fallback", "estimated": true}'$$) #>> '{trip,status}', 'estimated',
  'a straight-line quote leaves the route estimated');
select is((select jsonb_agg(jsonb_build_object('seq', x -> 'seq', 'eta', round((x ->> 'eta_min')::numeric), 'leg', x -> 'leg_s',
    'promised', round((x ->> 'promised_min')::numeric)) order by (x ->> 'seq')::int)
  from jsonb_array_elements(pg_temp.apply() -> 'stops') as x),
  '[{"seq": 0, "eta": 0, "leg": null, "promised": null}, {"seq": 1, "eta": 11, "leg": 600, "promised": 11}, {"seq": 2, "eta": 21, "leg": 600, "promised": null}]'::jsonb,
  'the stops take the quote''s times and legs, and the pickup keeps its promise');

-- DL-2 and DL-3 at the pickup (promised 11 minutes after departure; the threshold is 300 s).
create function pg_temp.moved(p_pick_min integer) returns text
language sql immutable as $$
  select format('select set_config(''t.q'', pg_temp.base(make_interval(mins => %s), make_interval(mins => %s + 10))::text, true)',
    p_pick_min, p_pick_min) $$;
select is(pg_temp.apply(pg_temp.moved(9)) #>> '{answer,reason}', 'pickup_earlier', 'a pickup is never planned before its promise (DL-2)');
select is(pg_temp.apply(pg_temp.moved(9)) #>> '{trip,route_version}', '2', 'and the trip stays as it was');
select is(round((pg_temp.apply(pg_temp.moved(14)) #>> '{stops,1,eta_min}')::numeric)::text, '14', 'a pickup up to the threshold later is planned later');
select is(round((pg_temp.apply(pg_temp.moved(14)) #>> '{stops,1,promised_min}')::numeric)::text, '11', 'and keeps the promise it was given');
select is(pg_temp.apply(pg_temp.moved(16)) #>> '{answer,applied}', 'true', 'a pickup exactly at the threshold is applied');
select is(pg_temp.apply(pg_temp.moved(17)) #>> '{answer,reason}', 'promise_later',
  'a pickup more than the threshold past its promise is left to the driver''s edit (DL-3)');

-- Not applied: a moved route, an old quote, a trip no longer open, other stops.
select is(pg_temp.apply($$select 1$$, '@q', $$update public.trips set route_version = route_version + 1 where id = 'a2800000-0000-4000-8000-000000000001'$$)
  #>> '{answer,reason}', 'stale', 'a route version that moved since the quote is dropped (T-ST-6)');
select is(pg_temp.apply($$select 1$$, '@q', $$update public.trips set route_version = route_version + 1 where id = 'a2800000-0000-4000-8000-000000000001'$$)
  #>> '{trip,status}', 'stale', 'and the trip stays stale for the next try');
select is(pg_temp.apply($$select 1$$, '@q', $$update private.route_quotes set expires_at = now() - interval '1 second' where mode = 'recompute'$$)
  #>> '{error}', 'forbidden', 'a stored quote cannot be edited, so none can be made to look old');
select is(pg_temp.apply($$select 1$$, '@q', $$set local session_replication_role = replica;
  update private.route_quotes set created_at = now() - interval '11 minutes', expires_at = now() - interval '1 minute' where mode = 'recompute';
  set local session_replication_role = origin$$) #>> '{answer,reason}', 'expired', 'a quote past its expiry is dropped');
select is(pg_temp.apply($$select 1$$, '@q', $$update public.trips set status = 'in_progress' where id = 'a2800000-0000-4000-8000-000000000001'$$)
  #>> '{answer,reason}', 'trip_not_open', 'a trip under way is left alone');
select is(pg_temp.apply($$select 1$$, '@q', $$update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001'$$)
  #>> '{answer,reason}', 'trip_not_open', 'and a cancelled one');
select is(pg_temp.apply($$select 1$$, '@q', $$update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001'$$)
  #>> '{answer,applied}', 'true', 'a boarding trip is applied');
select is(pg_temp.apply($$select 1$$, '@q', $$update public.trip_stops set status = 'removed' where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'pickup' and status <> 'removed'$$)
  #>> '{answer,reason}', 'stops', 'stops that are no longer the live ones (no route version bump) are not applied');

-- An estimate does not replace an estimate; a real answer replaces either. The origin is the departure.
select is(pg_temp.apply($$update public.trips set route_status = 'estimated' where id = 'a2800000-0000-4000-8000-000000000001'$$,
  '@q || ''{"provider": "fallback"}''::jsonb') #>> '{answer,reason}', 'estimate_over_estimate',
  'an estimate is not applied over an estimate');
select is(pg_temp.apply($$update public.trips set route_status = 'estimated' where id = 'a2800000-0000-4000-8000-000000000001'$$)
  #>> '{trip,status}', 'ready', 'a real answer is applied over an estimate and the route is ready again');
select is(pg_temp.apply($$select set_config('t.q', jsonb_set(pg_temp.base(), '{stops,0,eta_at}',
    to_jsonb((select t.departure_at + interval '1 minute' from public.trips as t
      where t.id = 'a2800000-0000-4000-8000-000000000001'))::jsonb)::text, true)$$) #>> '{answer,reason}', 'origin',
  'a quote whose origin is not the departure is not applied');

select is(pg_temp.apply($$select set_config('t.q', jsonb_set(pg_temp.base(), '{stops,0,eta_at}',
    to_jsonb((select t.departure_at + interval '200 milliseconds' from public.trips as t
      where t.id = 'a2800000-0000-4000-8000-000000000001'))::jsonb)::text, true)$$) #>> '{answer,applied}', 'true',
  'an origin within a second of the departure is applied (milliseconds are cut on the way)');

-- Unknown quotes and trips (a quote applied once leaves the route version one higher, so it answers stale next time).
select is(pg_temp.out(pg_temp.call('svc', format('select svc.apply_route_recompute(%L::uuid, %L::uuid)',
  'a2800000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000000'))), 'not_found quote_id', 'an unknown quote is not_found');
select is(pg_temp.out(pg_temp.call('svc', format('select svc.apply_route_recompute(%L::uuid, %L::uuid)',
  '00000000-0000-4000-8000-000000000000', '00000000-0000-4000-8000-000000000000'))), 'not_found trip_id', 'an unknown trip is not_found');
select is(pg_temp.out(pg_temp.after(
  $$select set_config('t.eid', (select (svc.store_edit_quote(pg_temp.base() || '{"mode": "edit"}') ->> 'quote_id')) , true)$$,
  'svc', format('select svc.apply_route_recompute(%L::uuid, current_setting(''t.eid'')::uuid)', 'a2800000-0000-4000-8000-000000000001'))),
  'not_found quote_id', 'an edit quote is not a recompute quote');
select is(pg_temp.out(pg_temp.after(
  $$select set_config('t.rid', (select (svc.store_recompute_quote(pg_temp.base()) ->> 'quote_id')) , true)$$,
  'svc', format('select svc.apply_route_recompute(%L::uuid, current_setting(''t.rid'')::uuid)', 'a2800000-0000-4000-8000-000000000002'))),
  'not_found quote_id', 'nor is another trip''s quote');
-- (A trip from a campus has no campus time: nocampus() is the quote without it.)
create function pg_temp.nocampus() returns text language sql immutable as $$ select '@q || ''{"campus_eta_at": null}''::jsonb' $$;
-- The window (02: it ends 30 minutes after the promise, or after the planned arrival with none), the line, the stops
-- that are done, and the driver's other trips (DL-18). T1 is to_campus with a promise; from_campus has none.
create function pg_temp.from_campus() returns text
language sql immutable as $$
  select $s$update public.trips set direction = 'from_campus', latest_arrival_at = null where id = 'a2800000-0000-4000-8000-000000000001';
    update public.trip_stops set kind = 'dropoff', promised_at = null where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'pickup';
    select set_config('t.q', pg_temp.base()::text, true)$s$ $$;
select is(round((pg_temp.apply() #>> '{trip,window_min}')::numeric)::text, '55', 'a trip to a campus keeps its window: the promise sets it');
select is(round((pg_temp.apply(pg_temp.from_campus(), pg_temp.nocampus()) #>> '{trip,window_min}')::numeric)::text, '51',
  'a trip from a campus ends its window 30 minutes after the new planned arrival (21 + 30)');
select is(pg_temp.apply() #>> '{trip,line_pts}', '2', 'the trip takes the quote''s route line');
select is((select jsonb_agg(round((x ->> 'eta_min')::numeric) order by (x ->> 'seq')::int)
  from jsonb_array_elements(pg_temp.apply($$update public.trip_stops set status = 'done' where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'pickup' and status = 'pending'$$,
    $$@q$$, $$select 1$$) -> 'stops') as x), '[0, 11, 21]'::jsonb,
  'a stop that is done keeps its time (only pending stops are re-timed)');
-- A window that grows must not reach another trip of the driver: one the driver drives, or a seat the driver holds.
create function pg_temp.long() returns text
language sql immutable as $$ select 'select set_config(''t.q'', pg_temp.base(interval ''11 minutes'', interval ''24 hours 30 minutes'')::text, true)' $$;
select is(pg_temp.apply(pg_temp.from_campus() || '; ' || pg_temp.long(), pg_temp.nocampus()) #>> '{answer,reason}', 'overlap',
  'a window that would run into the driver''s next trip is left as it was');
select is(pg_temp.apply(pg_temp.from_campus() || '; ' || pg_temp.long(), pg_temp.nocampus()) #>> '{trip,route_version}', '2', 'and the route stays stale for the driver');
select is(pg_temp.apply($x$
  set local session_replication_role = replica;
  update public.trips set driver_id = (select user_id from tests.personas where code = 'U-ACC') where id = 'a2800000-0000-4000-8000-000000000001';
  update public.bookings set passenger_id = (select user_id from tests.personas where code = 'U-ACC'), status = 'confirmed', cancelled_at = null,
    cancel_reason_code = null where id = 'a3300000-0000-4000-8000-000000000003';
  set local session_replication_role = origin$x$ || '; ' || pg_temp.from_campus() || '; ' || pg_temp.long(), pg_temp.nocampus()) #>> '{answer,reason}', 'overlap',
  'and so is a window that would run into a seat the driver holds on another trip');
select is(pg_temp.apply($$select 1$$, '@q', $$select 1$$) #>> '{answer,route_version}', '3', 'the answer carries the new route version');

select * from finish();
rollback;
