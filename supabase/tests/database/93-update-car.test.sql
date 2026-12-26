-- B57, review-log X1-7 (design 03 §3.8): update_trip and update_trip_series take the caller's own car once
-- features.vehicles is on; a trip changes its car only while scheduled. Off, the car is refused as before.
-- Fictitious people and plates; everything rolls back. The helpers are 91-publish-car's.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(16);
set local search_path = "$user", public, extensions;

-- The reference holidays could fall inside the week these tests publish; each test names its own.
delete from public.holidays;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

create function pg_temp.cid(p_code text) returns uuid
language sql stable as $$
  select c.id from public.campuses as c where c.code = p_code
$$;

-- Today's Beirut date plus p_days, as the date and as the repeat's text.
create function pg_temp.d(p_days int) returns date
language sql stable as $$
  select (now() at time zone 'Asia/Beirut')::date + p_days
$$;

create function pg_temp.day(p_days int) returns text
language sql stable as $$
  select to_char(pg_temp.d(p_days), 'YYYY-MM-DD')
$$;

-- The instant of a Beirut wall-clock time p_days from today (03 §1.5).
create function pg_temp.at(p_days int, p_time time) returns timestamptz
language sql stable as $$
  select (pg_temp.d(p_days) + p_time) at time zone 'Asia/Beirut'
$$;

-- A publish quote of p_code, as 19-publish-trip writes one (22 min, 20.3 km by default).
create function pg_temp.quote(p_code text, p_campus text, p_direction text default 'to_campus',
  p_duration int default 1320, p_provider text default 'osrm', p_estimated boolean default false,
  p_time time default '12:00') returns uuid
language plpgsql as $$
declare
  v uuid;
  v_home jsonb := jsonb_build_object('point', jsonb_build_array(35.6267, 33.9817), 'label', 'Kaslik');
  v_campus jsonb;
  v_line geography;
begin
  select jsonb_build_object('point', jsonb_build_array(st_x(c.location::geometry), st_y(c.location::geometry)),
      'label', c.short_name),
    st_makeline(st_setsrid(st_makepoint(35.6267, 33.9817), 4326), c.location::geometry)::geography
  into v_campus, v_line from public.campuses as c where c.code = p_campus;
  insert into private.route_quotes (mode, requested_by, inputs_hash, stops, route_line, distance_m, duration_s,
    detour_m, detour_s, provider, estimated, base_distance_m, base_duration_s, expires_at)
  values ('publish', pg_temp.uid(p_code), repeat('c', 64), jsonb_build_array(
      (case when p_direction = 'to_campus' then v_home else v_campus end)
        || jsonb_build_object('seq', 0, 'kind', 'origin', 'eta_at', pg_temp.at(1, p_time)),
      (case when p_direction = 'to_campus' then v_campus else v_home end)
        || jsonb_build_object('seq', 1, 'kind', 'destination', 'eta_at', pg_temp.at(1, p_time) + make_interval(secs => p_duration))),
    v_line, 20300, p_duration, 0, 0, p_provider, p_estimated, 20300, p_duration, now() + interval '10 minutes')
  returning id into v;
  return v;
end;
$$;

-- The call of publish_trip, as 19-publish-trip builds it: each argument a SQL expression evaluated here as the
-- owner. The default: U-DRV's Q0 to CST, 3 seats, no one-off time.
create function pg_temp.pub(p_over jsonb default '{}') returns text
language plpgsql as $$
declare
  c_types constant jsonb := '{"p_direction": "text", "p_campus_id": "uuid", "p_pin_lat": "float8",
    "p_pin_lng": "float8", "p_pin_label": "text", "p_departure_at": "timestamptz", "p_latest_arrival_at": "timestamptz",
    "p_repeat": "jsonb", "p_seats": "smallint", "p_notes": "text", "p_price_mode": "text", "p_price_cap_minor": "bigint",
    "p_vehicle_id": "uuid", "p_instant_booking": "boolean", "p_route_quote_id": "uuid", "p_client_request_id": "uuid"}';
  v_args jsonb := jsonb_build_object('p_direction', '''to_campus''', 'p_campus_id', 'pg_temp.cid(''CST'')',
    'p_pin_lat', '33.9817', 'p_pin_lng', '35.6267', 'p_seats', '3',
    'p_route_quote_id', '''a1500000-0000-4000-8000-000000000001''') || p_over;
  v_key text;
  v_lit text;
  v_parts text[] := '{}';
begin
  for v_key in select k from jsonb_object_keys(v_args) as k order by k loop
    execute format('select quote_nullable((%s)::%s)', v_args ->> v_key, c_types ->> v_key) into v_lit;
    v_parts := v_parts || format('%s => %s::%s', v_key, v_lit, c_types ->> v_key);
  end loop;
  return 'select public.publish_trip(' || array_to_string(v_parts, ', ') || ')';
end;
$$;

-- Runs a statement as a persona: {"ok": result}, or {state, message, detail, hint}; rolled back unless p_keep.
create function pg_temp.call(p_code text, p_sql text, p_keep boolean default false) returns jsonb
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
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
    end if;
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
    else concat_ws(' ', p ->> 'message', p #>> '{detail,rule}') end
$$;

-- The repeat: every day at 12:00, at CST by 12:45, from tomorrow to five days on; p_over replaces keys,
-- p_drop removes them.
create function pg_temp.rep(p_over jsonb default '{}', p_drop text[] default '{}') returns jsonb
language sql stable as $$
  select (jsonb_build_object('weekdays', '[1, 2, 3, 4, 5, 6, 7]'::jsonb, 'local_departure_time', '12:00',
    'local_latest_arrival_time', '12:45', 'starts_on', pg_temp.day(1), 'ends_on', pg_temp.day(5)) || p_over) - p_drop
$$;

-- The SQL of a publish quote whose first stop leaves at p_time (Beirut, tomorrow), as publish_trip's argument.
create function pg_temp.qx(p_time text, p_direction text default 'to_campus', p_provider text default 'osrm',
  p_estimated boolean default false, p_duration int default 1320) returns text
language sql immutable as $$
  select format('pg_temp.quote(''U-DRV'', ''CST'', %L, %s, %L, %L::boolean, %L)', p_direction, p_duration, p_provider,
    p_estimated, p_time)
$$;

-- publish_trip's arguments for a repeat (no one-off time), plus p_args.
create function pg_temp.args(p_rep jsonb, p_args jsonb default '{}') returns jsonb
language sql immutable as $$
  select jsonb_build_object('p_repeat', quote_literal(p_rep::text), 'p_departure_at', 'null',
    'p_latest_arrival_at', 'null', 'p_route_quote_id', pg_temp.qx(p_rep ->> 'local_departure_time')) || p_args
$$;

create function pg_temp.rcall(p_rep jsonb, p_args jsonb default '{}', p_keep boolean default false) returns jsonb
language sql as $$
  select pg_temp.call('U-DRV', pg_temp.pub(pg_temp.args(p_rep, p_args)), p_keep)
$$;

create function pg_temp.rtry(p_over jsonb default '{}', p_drop text[] default '{}', p_args jsonb default '{}') returns text
language sql as $$
  select pg_temp.out(pg_temp.rcall(pg_temp.rep(p_over, p_drop), p_args))
$$;

create function pg_temp.set(p_key text, p_value jsonb) returns void
language sql as $$
  update public.app_settings set value = p_value where key = p_key
$$;


-- A car of p_code's, as upsert_vehicle stores one.
create function pg_temp.car(p_id uuid, p_code text, p_plate text, p_archived boolean default false) returns void
language sql as $$
  insert into public.vehicles (id, owner_id, vehicle_model_id, model_year, colour, plate, seats_max, archived_at)
  select p_id, pg_temp.uid(p_code), m.id, m.model_year_to, 'grey', p_plate, 4, case when p_archived then now() end
  from public.vehicle_models as m where m.is_category_default order by m.slug limit 1
$$;
select pg_temp.car('c5700000-0000-4000-8000-000000000001', 'U-DRV', 'X571');
select pg_temp.car('c5700000-0000-4000-8000-000000000002', 'U-DRV', 'X572', true);
select pg_temp.car('c5700000-0000-4000-8000-000000000003', 'U-ACC', 'X573');

select pg_temp.car('c5700000-0000-4000-8000-000000000005', 'U-DRV', 'X575');
update public.app_settings set value = 'true' where key = 'features.vehicles';

create temp table one as select pg_temp.call('U-DRV', pg_temp.pub(jsonb_build_object(
  'p_departure_at', 'pg_temp.at(1, ''12:00'')', 'p_latest_arrival_at', 'pg_temp.at(1, ''12:45'')',
  'p_route_quote_id', 'pg_temp.quote(''U-DRV'', ''CST'')',
  'p_vehicle_id', quote_literal('c5700000-0000-4000-8000-000000000001'))), true) as r;
create function pg_temp.trip() returns uuid language sql stable as $$
  select (r #>> '{ok,trip_ids,0}')::uuid from one
$$;
create function pg_temp.edit(p_car jsonb, p_keep boolean default false) returns jsonb
language sql as $$
  select pg_temp.call('U-DRV', format('select public.update_trip(%L, %s, %L::jsonb)', t.id, t.edit_seq,
    jsonb_build_object('vehicle_id', p_car)), p_keep)
  from public.trips as t where t.id = pg_temp.trip()
$$;
create function pg_temp.id(p_car int) returns jsonb language sql immutable as $$
  select to_jsonb('c5700000-0000-4000-8000-00000000000' || p_car)
$$;

update public.app_settings set value = 'false' where key = 'features.vehicles';
select is(pg_temp.out(pg_temp.edit(pg_temp.id(5))), 'invalid_input not_available', 'off: an edit takes no car');
update public.app_settings set value = 'true' where key = 'features.vehicles';

select is(pg_temp.out(pg_temp.edit(pg_temp.id(2))), 'invalid_input not_found', 'an archived car is refused');
select is(pg_temp.out(pg_temp.edit(pg_temp.id(3))), 'invalid_input not_found', 'another member''s car is refused');
select is(pg_temp.out(pg_temp.edit('"not-a-car"')), 'invalid_input not_found', 'text that is no id is refused alike');
select is(pg_temp.out(pg_temp.edit('7')), 'invalid_input not_found', 'a number is refused alike');
select is(pg_temp.out(pg_temp.edit(pg_temp.id(1))), 'invalid_input no_change', 'the same car changes nothing');

select is(pg_temp.out(pg_temp.edit(pg_temp.id(5), true)), 'ok', 'a scheduled trip takes another of the caller''s cars');
select is((select t.vehicle_id from public.trips as t where t.id = pg_temp.trip()),
  'c5700000-0000-4000-8000-000000000005'::uuid, 'the trip holds the new car');
select is((select c.fields -> 'vehicle_id' from public.trip_changes as c where c.trip_id = pg_temp.trip()),
  jsonb_build_array(pg_temp.id(1), pg_temp.id(5)), 'the change is kept for the riders');
select is(pg_temp.out(pg_temp.edit('null')), 'ok', 'a trip may be left without a car');

set session_replication_role = replica;
update public.trips set status = 'boarding' where id = pg_temp.trip();
set session_replication_role = origin;
select is(pg_temp.edit(pg_temp.id(1)) #>> '{message}', 'invalid_state', 'the car stays once boarding has begun');

-- The weekly template: later dates take the new car; the dates already made are edited one at a time.
create temp table weekly as select pg_temp.rcall(pg_temp.rep(), jsonb_build_object('p_vehicle_id',
  quote_literal('c5700000-0000-4000-8000-000000000001')), true) as r;
create function pg_temp.series() returns uuid language sql stable as $$
  select (r #>> '{ok,series_id}')::uuid from weekly
$$;
create function pg_temp.sedit(p_car jsonb, p_keep boolean default false) returns jsonb
language sql as $$
  select pg_temp.call('U-DRV', format('select public.update_trip_series(%L, %s, %L::jsonb)', s.id, s.edit_seq,
    jsonb_build_object('vehicle_id', p_car)), p_keep)
  from public.trip_series as s where s.id = pg_temp.series()
$$;
update public.app_settings set value = 'false' where key = 'features.vehicles';
select is(pg_temp.out(pg_temp.sedit(pg_temp.id(5))), 'invalid_input not_available', 'off: the series takes no car');
update public.app_settings set value = 'true' where key = 'features.vehicles';
select is(pg_temp.out(pg_temp.sedit(pg_temp.id(3))), 'invalid_input not_found', 'the series refuses another''s car');
select is(pg_temp.out(pg_temp.sedit(pg_temp.id(5), true)), 'ok', 'the series takes another car');
select is((select s.vehicle_id from public.trip_series as s where s.id = pg_temp.series()),
  'c5700000-0000-4000-8000-000000000005'::uuid, 'the template holds it');
select is((select count(distinct t.vehicle_id)::int from public.trips as t where t.series_id = pg_temp.series()
  and t.vehicle_id = 'c5700000-0000-4000-8000-000000000001'), 1, 'the made dates keep theirs until edited');

select * from finish();
rollback;
