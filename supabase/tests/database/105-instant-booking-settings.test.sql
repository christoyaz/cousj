-- B90 part 1, extra X7 (review-log X7-1): the instant booking choice of a trip and of a weekly trip. publish_trip takes
-- it once features.instant_booking is on, and the driver changes it later with set_instant_booking. Off, only the
-- default passes. Fictitious people; everything rolls back. The helpers are 99-seat-price-publish's.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(24);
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


-- A one-off publish of U-DRV's at noon tomorrow; p_instant is publish_trip's argument as SQL.
create function pg_temp.go(p_instant text, p_keep boolean default false) returns jsonb
language sql as $$
  select pg_temp.call('U-DRV', pg_temp.pub(jsonb_build_object('p_departure_at', 'pg_temp.at(1, ''12:00'')',
    'p_latest_arrival_at', 'pg_temp.at(1, ''12:45'')', 'p_route_quote_id', 'pg_temp.quote(''U-DRV'', ''CST'')',
    'p_instant_booking', p_instant)), p_keep)
$$;

create function pg_temp.flag(p jsonb) returns boolean
language sql as $$
  select t.instant_booking from public.trips as t where t.id = (p #>> '{ok,trip_ids,0}')::uuid
$$;

-- set_instant_booking as a persona; a null id is left out of the call's target.
create function pg_temp.sib(p_code text, p_trip uuid, p_series uuid, p_on boolean) returns text
language sql as $$
  select pg_temp.out(pg_temp.call(p_code, format(
    'select public.set_instant_booking(p_trip_id => %L, p_series_id => %L, p_instant => %L)', p_trip, p_series, p_on),
    true))
$$;

select col_default_is('public', 'trips', 'instant_booking', 'false', 'a trip is not instant unless asked');
select col_default_is('public', 'trip_series', 'instant_booking', 'false', 'nor is a weekly trip');
select ok(not has_function_privilege('anon', 'public.set_instant_booking(boolean,uuid,uuid)', 'execute'),
  'anon may not change it');

-- 1. The switch off.
select is(pg_temp.out(pg_temp.go('true')), 'invalid_input not_available', 'off: publish refuses it');
create temp table plain as select pg_temp.go('null', true) as r;
select is(pg_temp.flag((select r from plain)), false, 'the default is stored as off');
select is(pg_temp.sib('U-DRV', (select (r #>> '{ok,trip_ids,0}')::uuid from plain), null, true),
  'invalid_input not_available', 'off: not turned on');
select is(pg_temp.sib('U-DRV', (select (r #>> '{ok,trip_ids,0}')::uuid from plain), null, false), 'ok',
  'off: turning it off still works');
delete from public.trips where id = (select (r #>> '{ok,trip_ids,0}')::uuid from plain);

update public.app_settings set value = 'true' where key = 'features.instant_booking';
-- U-ACC drives too, so that what refuses it below is the ownership and not the missing attestation.
insert into public.attestations
select (jsonb_populate_record(a, jsonb_build_object('id', gen_random_uuid(), 'user_id', pg_temp.uid('U-ACC')))).*
from public.attestations as a where a.user_id = pg_temp.uid('U-DRV') and a.kind = 'driver_licence_insurance';

-- 2. On: publish keeps the choice.
create temp table inst as select pg_temp.go('true', true) as r;
select is(pg_temp.flag((select r from inst)), true, 'publish keeps it');
create temp table trip as select (r #>> '{ok,trip_ids,0}')::uuid as id from inst;

-- 3. The driver changes it later.
select is(pg_temp.sib('U-DRV', (select id from trip), null, false), 'ok', 'turned off');
select is((select t.instant_booking from public.trips as t where t.id = (select id from trip)), false, 'stored off');
select is(pg_temp.sib('U-DRV', (select id from trip), null, true), 'ok', 'turned on again');
update public.attestations set withdrawn_at = now()
where user_id = pg_temp.uid('U-DRV') and kind = 'driver_licence_insurance';
select is(pg_temp.sib('U-DRV', (select id from trip), null, false), 'ok', 'off again with the attestation withdrawn');
update public.attestations set withdrawn_at = null
where user_id = pg_temp.uid('U-DRV') and kind = 'driver_licence_insurance';
select is(pg_temp.sib('U-ACC', (select id from trip), null, false), 'not_found', 'another member''s trip');
select is(pg_temp.sib('U-DRV', (select id from trip), null, null), 'invalid_input required', 'a choice is needed');
select is(pg_temp.sib('U-DRV', null, null, true), 'invalid_input one_of', 'neither a trip nor a weekly trip');
select is(pg_temp.sib('U-DRV', (select id from trip), gen_random_uuid(), true), 'invalid_input one_of', 'not both');
update public.trips set status = 'cancelled', cancelled_at = now() where id = (select id from trip);
select is(pg_temp.sib('U-DRV', (select id from trip), null, false), 'invalid_state', 'only a scheduled trip');
delete from public.trips where id = (select id from trip);

-- 4. A weekly trip: the series keeps the choice, every date made from it takes it, and a later change holds for the
-- dates made after it.
create temp table week as select pg_temp.rcall(pg_temp.rep(), '{"p_instant_booking": "true"}', true) as r;
create temp table series as select (r #>> '{ok,series_id}')::uuid as id from week;
select is((select s.instant_booking from public.trip_series as s where s.id = (select id from series)), true,
  'the series keeps it');
select ok((select bool_and(t.instant_booking) from public.trips as t where t.series_id = (select id from series)),
  'and every date made from it');
select is(pg_temp.sib('U-DRV', null, (select id from series), false), 'ok', 'the weekly trip is turned off');
select is((select s.instant_booking from public.trip_series as s where s.id = (select id from series)), false,
  'stored off');
select ok((select bool_and(t.instant_booking) from public.trips as t where t.series_id = (select id from series)),
  'the dates already made keep their own');
select is(pg_temp.sib('U-ACC', null, (select id from series), true), 'not_found', 'another member''s weekly trip');
delete from public.trips where series_id = (select id from series);
update public.trip_series set materialised_through = null where id = (select id from series);
select private.materialise_series((select id from series), now());
select ok((select count(*) > 0 and not bool_or(t.instant_booking) from public.trips as t
  where t.series_id = (select id from series)), 'the dates made after the change take it');

select * from finish();
rollback;
