-- B47, multi-campus hardening (design 03 T-CAMP-6; 09 B47). T-CAMP-6: a pin's distance is measured to the trip's own
-- campus, so a pin near Tripoli is accepted for CLN and refused for CLS (more than 100 km away). And the plan: with
-- every campus seeded and each holding trips both ways, search_trips reads them through trips_search_idx
-- (campus_id, direction, departure_at). Fictitious people and public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(6);
set local search_path = "$user", public, extensions;

-- Runs a statement as a persona: {"ok": result}, or {state, message, detail, hint}. p_keep false (the default)
-- always rolls the call back, so a check leaves no rate-limit hit behind.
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

-- The outcome of a call as one word: 'ok', or the error's code and its detail's rule when it has one.
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then 'ok'
    else concat_ws(' ', p ->> 'message', p #>> '{detail,field}', p #>> '{detail,rule}') end
$$;

-- A search from a pin for a campus (by code), to campus, p_days from today at 08:00 Beirut.
create function pg_temp.q(p_campus text, p_days int, p_lat float8, p_lng float8) returns text
language sql stable as $$
  select format('select public.search_trips(%L::text, %L::uuid, %L::double precision, %L::double precision, '
    || '%L::date, %L::time)', 'to_campus', (select c.id from public.campuses as c where c.code = p_campus), p_lat, p_lng,
    (now() at time zone 'Asia/Beirut')::date + p_days, '08:00')
$$;

-- T-CAMP-6: one pin in Tripoli, two campuses.
select is((select count(*)::int from public.campuses as c where c.code in ('CLN', 'CLS') and c.active), 2,
  'CLN and CLS are both open');
select ok((select st_distance(c.location, 'SRID=4326;POINT(35.834 34.4367)'::geography) > 100000
    from public.campuses as c where c.code = 'CLS'), 'the Tripoli pin is more than 100 km from CLS');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.q('CLN', 1, 34.4367, 35.834))), 'ok',
  'a pin near Tripoli is accepted for CLN (T-CAMP-6)');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.q('CLS', 1, 34.4367, 35.834))), 'pin_out_of_area pin too_far',
  'and refused for CLS (T-CAMP-6)');

-- The plan. 150 trips for each open campus and direction, five minutes apart from 3 days out: all on one line past
-- the pin, so the corridor alone rules none out and only the campus, the direction and the time narrow them.
insert into public.trips (occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, window_end_at, seats_total, route_line, route_duration_s, route_version)
select (x.dep at time zone 'Asia/Beirut')::date,
  (select p.user_id from tests.personas as p where p.code = 'U-DRV'), x.campus_id, x.direction,
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', x.dep,
  case when x.direction = 'to_campus' then x.dep + interval '20 minutes' end, x.dep + interval '1 minute', 3,
  'SRID=4326;LINESTRING(35.6267 33.9817, 35.5635 33.8654)', 1320, 1
from (select c.id as campus_id, d.direction,
    (((now() at time zone 'Asia/Beirut')::date + 3) at time zone 'Asia/Beirut')
      + (row_number() over (order by g.n, c.code, d.direction)) * interval '5 minutes' as dep
  from public.campuses as c
  cross join unnest(array['to_campus', 'from_campus']::public.trip_direction[]) as d (direction)
  cross join generate_series(1, 150) as g (n)
  where c.active) as x;
analyze public.trips;

create temp table scans as
  select pg_stat_get_xact_numscans('public.trips_search_idx'::regclass) as n;
select ok(jsonb_array_length(pg_temp.call('U-ACC', pg_temp.q('CST', 4, 33.92353, 35.59512)) -> 'ok') > 0,
  'with every campus seeded, the search finds trips');
select ok(pg_stat_get_xact_numscans('public.trips_search_idx'::regclass) > (select n from scans),
  'and reads them through trips_search_idx (T-CAMP-1 proves what the campus filter keeps)');

select * from finish();
rollback;
