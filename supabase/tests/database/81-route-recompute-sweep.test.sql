-- B36 part 5b, the database side of trip-quote's recompute sweep (03 §4.3, §6 route-retry; 04 §3.3.4):
-- svc.recompute_candidates lists the future scheduled or boarding trips whose route is stale or estimated or built on
-- another OSRM dataset (soonest first, at most 20); svc.recompute_context is the trip's own read at its own departure
-- (the edit context, plus its driver and route status). Who may execute what is the generated matrix
-- (supabase/tests/rpc/). Fictitious rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(41);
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

create function pg_temp.ctx(p_trip uuid default 'a2800000-0000-4000-8000-000000000001') returns text
language sql immutable as $$ select format('select svc.recompute_context(%L::uuid)', p_trip) $$;
-- candidates(setup, limit): the ids svc.recompute_candidates answers after an owner statement, as text.
create function pg_temp.cand(p_setup text default 'select 1', p_limit integer default 20) returns text
language sql as $$
  select coalesce(pg_temp.after(p_setup, 'svc', format('select svc.recompute_candidates(%s)', p_limit)) ->> 'ok', 'error')
$$;

-- T1 (U-DRV's, tomorrow) is stale after a removal; the fixtures' other trips are ready.
update public.trips set route_status = 'stale' where id = 'a2800000-0000-4000-8000-000000000001';

-- T1's live stops as a stored recompute quote that keeps every time as it stands (as 80-route-recompute's base()).
create function pg_temp.base() returns jsonb
language sql stable as $$
  select jsonb_build_object('mode', 'recompute', 'trip_id', t.id, 'route_version', t.route_version,
    'requested_by', t.driver_id, 'inputs_hash', repeat('c', 64),
    'stops', (select jsonb_agg(jsonb_build_object('seq', s.seq, 'kind', s.kind, 'stop_id', s.id,
        'point', jsonb_build_array(round(st_x(s.point::geometry)::numeric, 5), round(st_y(s.point::geometry)::numeric, 5)),
        'label', s.label, 'eta_at', t.departure_at + case s.seq when 0 then interval '0' when 1 then interval '11 minutes' else interval '21 minutes' end)
        || case when s.seq > 0 then jsonb_build_object('leg_distance_m', 10000, 'leg_duration_s', 600) else '{}' end
        order by s.seq)
      from public.trip_stops as s where s.trip_id = t.id and s.status <> 'removed'),
    'route_line', jsonb_build_object('type', 'LineString', 'coordinates',
      jsonb_build_array(jsonb_build_array(35.6267, 33.9817), jsonb_build_array(35.5, 33.88))),
    'distance_m', 20300, 'duration_s', 1260, 'detour_m', 0, 'detour_s', 0, 'provider', 'osrm',
    'osrm_dataset_version', 'test-ds', 'campus_eta_at', t.departure_at + interval '21 minutes')
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
$$;

-- 1. recompute_context.
select is(jsonb_array_length(pg_temp.call('svc', pg_temp.ctx()) -> 'ok' -> 'stops'), 3, 'the context lists the live stops');
select is(pg_temp.call('svc', pg_temp.ctx()) -> 'ok' -> 'stops' -> 0 ->> 'kind', 'origin', 'in order, the origin first');
select is(pg_temp.call('svc', pg_temp.ctx()) -> 'ok' -> 'stops' -> 1 ->> 'promised_at',
  (select to_char(promised_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"+00:00"') from public.trip_stops
    where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'pickup' and status = 'pending'),
  'a pickup comes with its promise');
select is(pg_temp.call('svc', pg_temp.ctx()) -> 'ok' ->> 'driver_id', pg_temp.uid('U-DRV')::text, 'with the trip''s driver');
select is(pg_temp.call('svc', pg_temp.ctx()) -> 'ok' ->> 'route_status', 'stale', 'and its route status');
select is((pg_temp.call('svc', pg_temp.ctx()) -> 'ok' ->> 'departure_at')::timestamptz,
  (select departure_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), 'at the trip''s own departure');
select is(jsonb_typeof(pg_temp.call('svc', pg_temp.ctx()) -> 'ok' -> 'settings' -> 'tod_factors'), 'object', 'the settings come with it');
select is(jsonb_typeof(pg_temp.call('svc', pg_temp.ctx()) -> 'ok' -> 'holidays'), 'array', 'the holidays come with it');
select is(pg_temp.after($$update public.trips set departure_at = '2030-03-05T05:30:00Z', window_end_at = '2030-03-05T07:00:00Z',
    latest_arrival_at = '2030-03-05T06:10:00Z' where id = 'a2800000-0000-4000-8000-000000000001';
  insert into public.holidays (local_date, name, kind) values ('2030-03-05', 'Test day', 'public')$$,
  'svc', pg_temp.ctx()) -> 'ok' -> 'holidays', '["2030-03-05"]'::jsonb,
  'the holidays are read around the trip''s own departure');
select is(pg_temp.out(pg_temp.after(
  $$update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001'$$, 'svc', pg_temp.ctx())), 'ok', 'a boarding trip has a context');
select is(pg_temp.out(pg_temp.after(
  $$update public.trips set status = 'in_progress' where id = 'a2800000-0000-4000-8000-000000000001'$$, 'svc', pg_temp.ctx())), 'invalid_state trip in_progress',
  'a trip under way has none');
select is(pg_temp.out(pg_temp.call('svc', pg_temp.ctx('a2800000-0000-4000-8000-0000000000ff'))), 'not_found trip_id', 'a missing trip is not_found');

-- 2. recompute_candidates.
select is(pg_temp.cand()::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]) , true, 'a stale trip is a candidate');
select is(pg_temp.cand($$update public.trips set route_status = 'ready' where id = 'a2800000-0000-4000-8000-000000000001'$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), false,
  'a ready one is not');
select is(pg_temp.cand($$update public.trips set route_status = 'estimated' where id = 'a2800000-0000-4000-8000-000000000001'$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), true,
  'an estimated one is');
select is(pg_temp.cand($$update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001'$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), true,
  'a boarding trip is');
select is(pg_temp.cand($$update public.trips set status = 'in_progress' where id = 'a2800000-0000-4000-8000-000000000001'$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), false,
  'a trip under way is not');
select is(pg_temp.cand($$update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001'$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), false,
  'nor a cancelled one');
select is(pg_temp.cand($$update public.trips set departure_at = now() - interval '1 hour', latest_arrival_at = now() - interval '20 minutes', planned_arrival_at = now() - interval '30 minutes' where id = 'a2800000-0000-4000-8000-000000000001'$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), false,
  'nor one that has left');
-- The dataset rule: a trip built on another dataset than the setting's, unless the setting is unset.
select is(pg_temp.cand($$update public.trips set route_status = 'ready', osrm_dataset_version = 'ds-1' where id = 'a2800000-0000-4000-8000-000000000001';
  update public.app_settings set value = '"ds-2"'::jsonb where key = 'route.osrm_dataset_version'$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), true,
  'a route built on an older dataset is');
select is(pg_temp.cand($$update public.trips set route_status = 'ready', osrm_dataset_version = 'ds-2' where id = 'a2800000-0000-4000-8000-000000000001';
  update public.app_settings set value = '"ds-2"'::jsonb where key = 'route.osrm_dataset_version'$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), false,
  'one on the current dataset is not');
select is(pg_temp.cand($$update public.trips set route_status = 'ready', osrm_dataset_version = 'ds-1' where id = 'a2800000-0000-4000-8000-000000000001'$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), false,
  'and with no dataset set (unset) the dataset is no reason');
-- A trip with no dataset on record (NULL, as a route made while the setting was unset is stored) is built on another
-- dataset than a set one: `is distinct from` and not `<>`, which would never name it.
select is(pg_temp.cand($$update public.trips set route_status = 'ready', osrm_dataset_version = null where id = 'a2800000-0000-4000-8000-000000000001';
  update public.app_settings set value = '"ds-2"'::jsonb where key = 'route.osrm_dataset_version'$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), true,
  'a route with no dataset on record is on another dataset than a set one');
-- Soonest first, and the limit.
select is(pg_temp.cand($$update public.trips set route_status = 'stale', departure_at = departure_at + interval '10 days', latest_arrival_at = latest_arrival_at + interval '10 days', planned_arrival_at = planned_arrival_at + interval '10 days', window_end_at = window_end_at + interval '10 days' where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set route_status = 'stale' where id = 'a2800000-0000-4000-8000-000000000002'$$)::jsonb ->> 0,
  'a2800000-0000-4000-8000-000000000002', 'the soonest comes first');
select is(jsonb_array_length(pg_temp.cand($$update public.trips set route_status = 'stale' where id in ('a2800000-0000-4000-8000-000000000001', 'a2800000-0000-4000-8000-000000000002')$$, 1)::jsonb), 1,
  'at most the limit');
select is(jsonb_array_length(pg_temp.cand($$update public.trips set route_status = 'stale' where id in ('a2800000-0000-4000-8000-000000000001', 'a2800000-0000-4000-8000-000000000002')$$, 0)::jsonb), 1,
  'a limit below one is one');

-- The back-off: a recompute quote already stored for the trip's current route version (and not applied: an applied one
-- moves the version) is no reason to ask again for half an hour; a moved version, or an edit quote, is not that.
select is(pg_temp.cand($$select svc.store_recompute_quote(pg_temp.base())$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), false,
  'a trip with a recompute quote of its current route version waits');
select is(pg_temp.cand($$select svc.store_recompute_quote(pg_temp.base());
  update public.trips set route_version = route_version + 1 where id = 'a2800000-0000-4000-8000-000000000001'$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), true,
  'a quote of an older route version does not hold it back');
-- The back-off is per trip: T1's quote holds T1 back and no other trip (T2 is given the same route version).
select is(pg_temp.cand($$select svc.store_recompute_quote(pg_temp.base());
  update public.trips set route_status = 'stale',
    route_version = (select x.route_version from public.trips as x where x.id = 'a2800000-0000-4000-8000-000000000001')
  where id = 'a2800000-0000-4000-8000-000000000002'$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000002'::text]), true,
  'one trip''s recompute quote does not hold another trip back');
select is(pg_temp.cand($$select svc.store_edit_quote(pg_temp.base() || '{"mode": "edit"}'::jsonb)$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), true,
  'nor does an edit quote');

-- An estimated trip's quote that is only a straight-line fallback is no reason to wait: the apply drops it
-- (estimate_over_estimate) and OSRM's return changes the answer, so the retry job must ask again at once (04 §3.7).
select is(pg_temp.cand($$update public.trips set route_status = 'estimated' where id = 'a2800000-0000-4000-8000-000000000001';
  select svc.store_recompute_quote(pg_temp.base() || '{"provider": "fallback", "estimated": true}'::jsonb)$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), true,
  'an estimated trip whose stored quote is a straight-line fallback is still a candidate');
select is(pg_temp.cand($$update public.trips set route_status = 'estimated' where id = 'a2800000-0000-4000-8000-000000000001';
  select svc.store_recompute_quote(pg_temp.base())$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), false,
  'but an estimated trip whose stored quote is a real route still waits');
-- The same holds for a stale trip, and for each of the two marks alone: the back-off is for a real route, so a quote that
-- is estimated, or whose provider is the fallback, never holds a trip back (the apply drops it and the sweep asks again).
select is(pg_temp.cand($$select svc.store_recompute_quote(pg_temp.base() || '{"provider": "fallback", "estimated": true}'::jsonb)$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), true,
  'a stale trip whose stored quote is a straight-line fallback is still a candidate');
select is(pg_temp.cand($$select svc.store_recompute_quote(pg_temp.base() || '{"estimated": true}'::jsonb)$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), true,
  'a quote marked estimated does not hold a trip back, whatever its provider');
select is(pg_temp.cand($$select svc.store_recompute_quote(pg_temp.base() || '{"provider": "fallback"}'::jsonb)$$)::jsonb @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), true,
  'a quote from the fallback provider does not hold a trip back, whatever its mark');

select is(pg_temp.cand($$update public.trips set route_status = 'stale' where id in ('a2800000-0000-4000-8000-000000000001', 'a2800000-0000-4000-8000-000000000002')$$, 1)::jsonb ->> 0,
  'a2800000-0000-4000-8000-000000000001', 'with a limit of one the soonest trip is the one that comes back');
-- The cap of 20 holds whatever the limit asked: 24 more stale trips on later days, the limit 1000 still gives 20.
select is(jsonb_array_length(pg_temp.cand($$do $d$
  declare
    v_cols text;
  begin
    -- every column but the generated ones (is_full)
    select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position) into v_cols
    from information_schema.columns as c
    where c.table_schema = 'public' and c.table_name = 'trips' and c.is_generated = 'NEVER';
    execute 'insert into public.trips (' || v_cols || ') select ' || v_cols || ' from (select (jsonb_populate_record(null::public.trips,
      to_jsonb(t) || jsonb_build_object(''id'', gen_random_uuid(), ''route_status'', ''stale'',
      ''departure_at'', t.departure_at + (i + 20) * interval ''1 day'', ''window_end_at'', t.window_end_at + (i + 20) * interval ''1 day'',
      ''latest_arrival_at'', t.latest_arrival_at + (i + 20) * interval ''1 day'',
      ''planned_arrival_at'', t.planned_arrival_at + (i + 20) * interval ''1 day''))).*
      from public.trips as t, generate_series(1, 24) as i where t.id = ''a2800000-0000-4000-8000-000000000001'') as x';
  end $d$
$$, 1000)::jsonb), 20,
  'at most 20 come back whatever the limit (24 stale trips, limit 1000)');
-- The job's read takes the clock (jobs take p_now): the same list at now(), none for a clock after the trips left, and
-- a stale trip is only a candidate before it leaves; the quote's age is measured from the clock too.
select is(private.recompute_candidates(now(), 20), svc.recompute_candidates(20),
  'the svc read is the private one at now()');
select is(private.recompute_candidates(now() + interval '100 days', 20), '[]'::jsonb,
  'at a clock after every trip left there is nothing to recompute');
do $$ begin perform svc.store_recompute_quote(pg_temp.base()); end $$;
select is(private.recompute_candidates(now() + interval '29 minutes', 20) @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), false,
  'the quote still holds the trip back 29 minutes later');
select is(private.recompute_candidates(now() + interval '31 minutes', 20) @> to_jsonb(array['a2800000-0000-4000-8000-000000000001'::text]), true,
  'and 31 minutes later it is a candidate again (the quote is older than 30 minutes at that clock)');

select * from finish();
rollback;
