-- B36 pin edit, part 1 (design 03 §3.8, §4.3; 04 §3.3.2 step 6, §3.3.3; 05 M30): an edit quote that moves the driver's
-- pin. svc.store_edit_quote lets the driver's end of the trip (the start to a campus) sit anywhere, and only in edit
-- mode, when the quote also carries the base route of the new pin (base_distance_m, base_duration_s); a quote without
-- a moved end carries none. update_trip then writes the quote's base route onto the trip with the pin (04 §3.3.3), and
-- refuses a pin move whose quote has none; an edit of the departure alone leaves the trip's base route as it was.
-- Fictitious rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(16);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- As 38-trip-edits: setup as the owner, p_sql as the persona, the probe as the owner; always rolled back.
create function pg_temp.call(p_code text, p_sql text, p_probe text default 'select null::jsonb',
  p_setup text default null) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_probe jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    if p_setup is not null then
      execute p_setup;
    end if;
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    execute p_probe into v_probe;
    v := jsonb_build_object('ok', v, 'probe', v_probe);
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

-- T1's departure moved by p_shift, as an ISO text for a patch.
create function pg_temp.dep(p_shift interval) returns text
language sql stable as $$
  select to_jsonb(t.departure_at + p_shift) #>> '{}' from public.trips as t
  where t.id = 'a2800000-0000-4000-8000-000000000001'
$$;

-- The SQL that stores Q (an edit quote) for T1 with its departure moved by p_shift: T1's live stops in order, the
-- origin at p_pin, every ETA moved by p_shift and the campus's by p_late more, B1's pickup shifted by p_shift
-- (later only), 10 minutes valid (already expired with p_expired). p_by, p_version and p_drop_stop make it wrong.
create function pg_temp.quote(p_shift interval default interval '0', p_pin text default 'POINT(35.6267 33.9817)',
  p_late interval default interval '0', p_by text default 'U-DRV', p_version integer default null,
  p_expired boolean default false, p_drop_stop boolean default false) returns text
language sql stable as $$
  select format($q$
    insert into private.route_quotes (id, trip_id, route_version, mode, requested_by, inputs_hash, stops, route_line,
      distance_m, duration_s, detour_m, detour_s, campus_eta_at, provider, base_distance_m, base_duration_s, shifts,
      created_at, expires_at)
    select 'a3900000-0000-4000-8000-000000000001', t.id, coalesce(%L::integer, t.route_version), 'edit', %L,
      repeat('e', 64),
      (select jsonb_agg(jsonb_build_object('seq', s.seq, 'kind', s.kind, 'stop_id', s.id,
          'point', case when s.kind = 'origin' then jsonb_build_array(round(st_x(%L::geometry)::numeric, 5),
              round(st_y(%L::geometry)::numeric, 5))
            else jsonb_build_array(st_x(s.point::geometry), st_y(s.point::geometry)) end,
          'label', s.label,
          'eta_at', s.planned_eta_at + %L::interval + case when s.kind = 'destination' then %L::interval else '0' end,
          'leg_distance_m', s.leg_distance_m, 'leg_duration_s', s.leg_duration_s) order by s.seq)
        from public.trip_stops as s where s.trip_id = t.id and s.status <> 'removed'
          and not (%L and s.kind = 'pickup')),
      t.route_line, 20900, 1440, 0, 0, t.planned_arrival_at + %L::interval + %L::interval, 'osrm', 20300, 1320,
      case when %L::interval > interval '0' then (select jsonb_agg(jsonb_build_object('stop_id', s.id,
          'shift_s', extract(epoch from %L::interval)::integer)) from public.trip_stops as s
        where s.trip_id = t.id and s.kind = 'pickup' and s.status <> 'removed') else '[]' end,
      now() - case when %L then interval '20 minutes' else interval '0' end,
      now() + case when %L then interval '-10 minutes' else interval '10 minutes' end
    from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'$q$,
    p_version, pg_temp.uid(p_by), 'SRID=4326;' || p_pin, 'SRID=4326;' || p_pin, p_shift, p_late, p_drop_stop,
    p_shift, p_late, p_shift, p_shift, p_expired, p_expired)
$$;

-- update_trip on T1 at edit_seq 1 with the patch and Q; the outcome as "code rule-or-field".
create function pg_temp.upd(p_patch text, p_setup text default null, p_ack boolean default false,
  p_quote text default 'a3900000-0000-4000-8000-000000000001', p_code text default 'U-DRV') returns text
language sql as $$
  select case when r ? 'ok' then 'ok'
    else concat_ws(' ', r ->> 'message', coalesce(r -> 'detail' ->> 'rule', r -> 'detail' ->> 'field')) end
  from pg_temp.call(p_code, format(
    'select public.update_trip(%L, 1, %L, %L, %L, %L)', 'a2800000-0000-4000-8000-000000000001', p_patch, 'occurrence',
    p_quote, p_ack), 'select null::jsonb', p_setup) as r
$$;

-- A call as a persona: {ok: answer} or {message, detail, hint}; always rolled back.
create function pg_temp.scall(p_code text, p_sql text) returns jsonb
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
create function pg_temp.sout(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then 'ok'
    else concat_ws(' ', p ->> 'message', p #>> '{detail,field}', p #>> '{detail,rule}', p #>> '{detail,state}') end
$$;
-- p_sql as p_code after p_setup (an owner statement), all rolled back.
create function pg_temp.safter(p_setup text, p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_detail text;
begin
  begin
    execute p_setup;
    v := pg_temp.scall(p_code, p_sql);
    raise exception using errcode = 'P0098', message = 'rollback', detail = v::text;
  exception when sqlstate 'P0098' then
    get stacked diagnostics v_detail = pg_exception_detail;
    v := v_detail::jsonb;
  end;
  return v;
end;
$$;

-- T1 is U-DRV's scheduled trip (origin, B1's pickup, CST). b() is begin_edit_quote's call, ctx() the context's.

-- The base quote for T1, its departure moved by p_shift, as an owner reads the trip: its live stops in order, each
-- at its own point (the origin at the trip's pin) and 10 and 20 minutes apart. Mutated as text below.
create function pg_temp.sbase(p_shift interval default interval '-10 minutes') returns jsonb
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

do $$ begin perform set_config('t.q', pg_temp.sbase()::text, true); end $$;
create function pg_temp.sstore(p_expr text, p_setup text default 'select 1') returns text
language sql as $$
  select pg_temp.sout(pg_temp.safter(p_setup, 'svc',
    format('select svc.store_edit_quote(%s)', replace(p_expr, '@q', 'current_setting(''t.q'')::jsonb'))))
$$;
-- The same for a recompute quote of the same shape.
create function pg_temp.rstore(p_expr text) returns text
language sql as $$
  select pg_temp.sout(pg_temp.scall('svc',
    format('select svc.store_recompute_quote(%s)',
      replace(p_expr, '@q', '(current_setting(''t.q'')::jsonb || ''{"mode": "recompute"}''::jsonb)'))))
$$;

-- 1. The store: the driver's end may move in an edit quote, with the base route of the new pin.
select is(pg_temp.sstore($$jsonb_set(@q, '{stops,0,point}', '[35.6267, 33.9844]') || '{"base_distance_m": 20300, "base_duration_s": 1320}'$$),
  'ok', 'an edit quote with a moved start and the base route of the new pin is stored');
select is((pg_temp.call('svc', $s$select svc.store_edit_quote(jsonb_set(current_setting('t.q')::jsonb, '{stops,0,point}',
    '[35.6267, 33.9844]') || '{"base_distance_m": 20300, "base_duration_s": 1320}')$s$,
  $p$select to_jsonb(q) - 'stops' - 'route_line' - 'shifts' from private.route_quotes as q order by q.created_at desc limit 1$p$)
  -> 'probe' ->> 'base_distance_m')::integer, 20300, 'the stored quote keeps the base distance');
select is(pg_temp.sstore($$jsonb_set(@q, '{stops,0,point}', '[35.6267, 33.9844]')$$),
  'invalid_input base_distance_m required', 'a moved start without the base route is refused');
select is(pg_temp.sstore($$jsonb_set(@q, '{stops,0,point}', '[35.6267, 33.9844]') || '{"base_distance_m": 20300}'$$),
  'invalid_input base_duration_s required', 'with only one of the two it is refused too');
select is(pg_temp.sstore($$@q || '{"base_distance_m": 20300, "base_duration_s": 1320}'$$),
  'invalid_input base_distance_m unexpected', 'a quote whose start did not move carries no base route');
select is(pg_temp.sstore($$jsonb_set(@q, '{stops,0,point}', '[35.6267, 33.9844]') || '{"base_distance_m": -1, "base_duration_s": 1320}'$$),
  'invalid_input base_distance_m non_negative_integer', 'the base distance is a whole number of metres');
select is(pg_temp.sstore($$jsonb_set(@q, '{stops,2,point}', '[35.52, 33.88]') || '{"base_distance_m": 20300, "base_duration_s": 1320}'$$),
  'invalid_input stops stop_point', 'the campus end does not move');
select is(pg_temp.sstore($$jsonb_set(@q, '{stops,1,point}', '[35.7, 33.9]') || '{"base_distance_m": 20300, "base_duration_s": 1320}'$$),
  'invalid_input stops stop_point', 'a passenger''s stop does not move');
select is(pg_temp.rstore($$jsonb_set(@q, '{stops,0,point}', '[35.6267, 33.9844]')$$),
  'invalid_input stops stop_point', 'a recompute quote keeps every stop where it is');
select is(pg_temp.rstore($$@q || '{"base_distance_m": 20300, "base_duration_s": 1320}'$$),
  'invalid_input base_distance_m unknown_key', 'and carries no base route');

-- A trip from a campus: the driver's end is the LAST stop (the home drop-off), and the first stop is the campus.
create function pg_temp.fstore(p_expr text) returns text
language sql as $$
  select pg_temp.sout(pg_temp.safter(
    $s$update public.trips set direction = 'from_campus', latest_arrival_at = null where id = 'a2800000-0000-4000-8000-000000000001';
       update public.trip_stops set kind = 'dropoff', promised_at = null where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'pickup';
       select set_config('t.f', (pg_temp.sbase() - 'campus_eta_at')::text, true)$s$,
    'svc', format('select svc.store_edit_quote(%s)', replace(p_expr, '@q', 'current_setting(''t.f'')::jsonb'))))
$$;
select is(pg_temp.fstore($$jsonb_set(@q, '{stops,2,point}', '[35.52, 33.88]') || '{"base_distance_m": 20300, "base_duration_s": 1320}'$$),
  'ok', 'from a campus the last stop is the driver''s end and may move with the base route');
select is(pg_temp.fstore($$jsonb_set(@q, '{stops,0,point}', '[35.6267, 33.9844]') || '{"base_distance_m": 20300, "base_duration_s": 1320}'$$),
  'invalid_input stops stop_point', 'from a campus the first stop, the campus, does not move');
select is(pg_temp.fstore($$jsonb_set(@q, '{stops,2,point}', '[35.52, 33.88]')$$),
  'invalid_input base_distance_m required', 'and a moved last stop without the base route is refused');

-- 2. update_trip: the pin and the base route go on the trip together.
create temp table pinned as
select pg_temp.call('U-DRV', $s$select public.update_trip('a2800000-0000-4000-8000-000000000001', 1,
    '{"pin": {"lat": 33.98440, "lng": 35.62670, "label": "Kaslik, by the church"}}', 'occurrence',
    'a3900000-0000-4000-8000-000000000001')$s$,
  $p$select jsonb_build_object('d', t.base_distance_m, 's', t.base_duration_s)
    from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'$p$,
  $q$update public.trips set base_distance_m = 15000, base_duration_s = 900
      where id = 'a2800000-0000-4000-8000-000000000001';$q$
    || pg_temp.quote(p_pin => 'POINT(35.6267 33.9844)')) as r;
select is((select r -> 'probe' from pinned), '{"d": 20300, "s": 1320}'::jsonb,
  'a moved pin writes the quote''s base route onto the trip');
select is(pg_temp.upd('{"pin": {"lat": 33.98440, "lng": 35.62670, "label": "Kaslik"}}',
    replace(pg_temp.quote(p_pin => 'POINT(35.6267 33.9844)'), $r$'osrm', 20300, 1320$r$, $r$'osrm', 20300, null$r$)),
  'invalid_input quote_mismatch', 'a pin move whose quote has no base route is refused');
create temp table timed as
select pg_temp.call('U-DRV', format($s$select public.update_trip('a2800000-0000-4000-8000-000000000001', 1,
    '{"departure_at": "%s"}', 'occurrence', 'a3900000-0000-4000-8000-000000000001')$s$, pg_temp.dep('-10 minutes')),
  $p$select jsonb_build_object('d', t.base_distance_m, 's', t.base_duration_s)
    from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'$p$,
  $q$update public.trips set base_distance_m = 15000, base_duration_s = 900
      where id = 'a2800000-0000-4000-8000-000000000001';$q$
    || pg_temp.quote('-10 minutes')) as r;
select is((select r -> 'probe' from timed), '{"d": 15000, "s": 900}'::jsonb,
  'a new departure alone leaves the trip''s base route as it was');

select * from finish();
rollback;
