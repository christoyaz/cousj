-- B57, review-log X1-7 (design 03 §4.2 step 10): publish_trip takes the caller's own car once features.vehicles
-- is on, on a one-off trip and on a weekly repeat, whose trips carry the series' car. Off, the car is refused as
-- before. Fictitious people and plates; everything rolls back. The helpers are 55-publish-repeat's.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(21);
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

create function pg_temp.one(p_car int, p_keep boolean default false) returns jsonb
language sql as $$
  select pg_temp.call('U-DRV', pg_temp.pub(jsonb_build_object('p_departure_at', 'pg_temp.at(1, ''12:00'')', 'p_latest_arrival_at', 'pg_temp.at(1, ''12:45'')',
    'p_route_quote_id', 'pg_temp.quote(''U-DRV'', ''CST'')',
    'p_vehicle_id', quote_literal('c5700000-0000-4000-8000-00000000000' || p_car))), p_keep)
$$;
create function pg_temp.weekly(p_car int, p_keep boolean default false) returns jsonb
language sql as $$
  select pg_temp.rcall(pg_temp.rep(), jsonb_build_object('p_vehicle_id',
    quote_literal('c5700000-0000-4000-8000-00000000000' || p_car)), p_keep)
$$;

-- 1. Off: the car is refused, as before the extra.
select is(pg_temp.out(pg_temp.one(1)), 'invalid_input not_available', 'off: a one-off trip takes no car');
select is(pg_temp.out(pg_temp.weekly(1)), 'invalid_input not_available', 'off: a repeat takes no car');
select is(pg_temp.one(1) #>> '{detail,field}', 'vehicle_id', 'the refusal names the car''s field');

update public.app_settings set value = 'true' where key = 'features.vehicles';

-- 2. On: only the caller's own car that is still in use.
select is(pg_temp.out(pg_temp.one(2)), 'invalid_input not_found', 'an archived car is refused');
select is(pg_temp.out(pg_temp.one(3)), 'invalid_input not_found', 'another member''s car is refused');
select is(pg_temp.out(pg_temp.one(9)), 'invalid_input not_found', 'a car that does not exist is refused alike');
select is(pg_temp.out(pg_temp.weekly(3)), 'invalid_input not_found', 'a repeat refuses another''s car too');

select is(pg_temp.one(3) #>> '{detail,field}', 'vehicle_id', 'a refused car names its field');

-- The same request key with another car is another request.
select pg_temp.car('c5700000-0000-4000-8000-000000000005', 'U-DRV', 'X575');
create function pg_temp.keyed(p_car int, p_keep boolean default false) returns jsonb
language sql as $$
  select pg_temp.call('U-DRV', pg_temp.pub(jsonb_build_object('p_departure_at', 'pg_temp.at(1, ''12:00'')',
    'p_latest_arrival_at', 'pg_temp.at(1, ''12:45'')', 'p_route_quote_id', 'pg_temp.quote(''U-DRV'', ''CST'')',
    'p_client_request_id', '''a5700000-0000-4000-8000-000000000001''',
    'p_vehicle_id', quote_literal('c5700000-0000-4000-8000-00000000000' || p_car))), p_keep)
$$;
create temp table keyed as select pg_temp.keyed(1, true) as r;
select is(pg_temp.out(pg_temp.keyed(5)), 'idempotency_key_reused', 'a retry with another car is refused');
delete from public.trips where id = (select (r #>> '{ok,trip_ids,0}')::uuid from keyed);

create temp table one as select pg_temp.one(1, true) as r;
select is(pg_temp.out((select r from one)), 'ok', 'a one-off trip is published with the caller''s car');
select is((select t.vehicle_id from public.trips as t where t.id = (select (r #>> '{ok,trip_ids,0}')::uuid from one)),
  'c5700000-0000-4000-8000-000000000001'::uuid, 'the trip holds the car');

delete from public.trips where id = (select (r #>> '{ok,trip_ids,0}')::uuid from one);
create temp table many as select pg_temp.weekly(1, true) as r;
select is(pg_temp.out((select r from many)), 'ok', 'a repeat is published with the caller''s car');
select is((select s.vehicle_id from public.trip_series as s where s.id = (select (r #>> '{ok,series_id}')::uuid from many)),
  'c5700000-0000-4000-8000-000000000001'::uuid, 'the series holds the car');
select is((select array_agg(distinct t.vehicle_id) from public.trips as t
  where t.series_id = (select (r #>> '{ok,series_id}')::uuid from many)),
  array['c5700000-0000-4000-8000-000000000001'::uuid], 'every trip made from the series holds it');

-- A later occurrence, made by the daily job's own function and not by the publish.
create temp table gone as
  select t.id, t.occurrence_date from public.trips as t
  where t.series_id = (select (r #>> '{ok,series_id}')::uuid from many) order by t.departure_at desc limit 1;
delete from public.trips where id = (select id from gone);
select private.materialise_series((select (r #>> '{ok,series_id}')::uuid from many), now());
select is((select t.vehicle_id from public.trips as t
  where t.series_id = (select (r #>> '{ok,series_id}')::uuid from many)
    and t.occurrence_date = (select occurrence_date from gone)),
  'c5700000-0000-4000-8000-000000000001'::uuid, 'a trip the job makes later holds the car');

-- 3. A car on a coming ride keeps its plate and its model for that ride; the rest of it may change.
create function pg_temp.edit(p_plate text, p_model bigint default null, p_colour text default 'grey') returns text
language sql as $$
  select pg_temp.out(pg_temp.call('U-DRV', format(
    'select public.upsert_vehicle(p_id => %L, p_vehicle_model_id => %s, p_model_year => %s, p_colour => %L, p_plate => %L)',
    v.id, coalesce(p_model, v.vehicle_model_id), v.model_year, p_colour, p_plate), true))
  from public.vehicles as v where v.id = 'c5700000-0000-4000-8000-000000000001'
$$;
select is(pg_temp.edit('X999'), 'vehicle_in_use identity', 'its plate cannot change');
select is(pg_temp.edit('X571', (select m.id from public.vehicle_models as m, public.vehicles as v
  where v.id = 'c5700000-0000-4000-8000-000000000001' and m.is_category_default and m.active
    and m.id <> v.vehicle_model_id and v.model_year between m.model_year_from and m.model_year_to
  order by m.id limit 1)), 'vehicle_in_use identity', 'nor its model');
select is(pg_temp.edit('X571', null, 'blue'), 'ok', 'its colour can');
update public.trip_series set status = 'ended', ended_at = now() where vehicle_id = 'c5700000-0000-4000-8000-000000000001';
select is(pg_temp.edit('X999'), 'vehicle_in_use identity', 'a ride already made still holds it');
update public.trips set status = 'cancelled', cancelled_at = now(), cancel_reason_code = 'schedule_change'
where vehicle_id = 'c5700000-0000-4000-8000-000000000001';
select is(pg_temp.edit('X999'), 'ok', 'once no ride is coming, it can');

-- 4. A deleted member's cars, and so their plates, go with the profile.
select pg_temp.car('c5700000-0000-4000-8000-000000000004', 'U-NEW', 'X574');
delete from public.profiles where id = pg_temp.uid('U-NEW');
select is((select count(*)::int from public.vehicles where plate = 'X574'), 0, 'the car goes with its owner');

select * from finish();
rollback;
