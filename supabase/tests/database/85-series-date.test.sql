-- B29 (design 02 §6.3.3, 03 §3.2, §3.8): an occurrence of a weekly series keeps its date. The job knows a date is
-- made by the trip's occurrence_date, so an occurrence that left its date would be made a second time. A new time
-- on the same date stays allowed, and a one-off trip can still change date. Fictitious rows only; everything rolls
-- back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(9);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- Days counted from today in Beirut, so the test reads the same on any run day and hour.
create function pg_temp.day(p_ahead integer) returns date
language sql stable as $$ select (now() at time zone 'Asia/Beirut')::date + p_ahead $$;
-- The fixture series S1 (U-DRV) on every weekday but that of today + 4, holidays included, as the job makes it
-- today. The one-off trips T1 and T2 take today + 1 and + 2, so today + 4 holds no trip of U-DRV, and S1 has
-- occurrences on today + 3 and + 5, both inside the publish horizon at any hour. The fixtures' one dated skip goes
-- too, so no run day falls on it.
update public.trip_series set skip_holidays = false,
    weekdays = array_remove('{1,2,3,4,5,6,7}'::smallint[], extract(isodow from pg_temp.day(4))::smallint)
  where id = 'a2900000-0000-4000-8000-000000000001';
delete from public.trip_series_exceptions where series_id = 'a2900000-0000-4000-8000-000000000001';
select private.job_materialise_series(now());
create temp table occ on commit drop as
  select t.id, t.occurrence_date as day, t.departure_at from public.trips as t
  where t.series_id = 'a2900000-0000-4000-8000-000000000001'
    and t.occurrence_date in (pg_temp.day(3), pg_temp.day(5));
create temp table free on commit drop as select pg_temp.day(4) as day;

-- Stores the edit quote for p_trip with every stop moved by p_shift, then saves the new departure with it, as the
-- driver; the outcome as "ok" or "message field rule".
create function pg_temp.move(p_trip uuid, p_shift interval) returns text
language plpgsql as $$
declare
  v_quote uuid := gen_random_uuid();
  v_departure timestamptz;
  v_latest timestamptz;
  v_seq integer;
  v_message text;
  v_detail text;
begin
  insert into private.route_quotes (id, trip_id, route_version, mode, requested_by, inputs_hash, stops, route_line,
    distance_m, duration_s, detour_m, detour_s, campus_eta_at, provider, base_distance_m, base_duration_s, shifts,
    created_at, expires_at)
  select v_quote, t.id, t.route_version, 'edit', t.driver_id, repeat('e', 64),
    (select jsonb_agg(jsonb_build_object('seq', s.seq, 'kind', s.kind, 'stop_id', s.id,
        'point', jsonb_build_array(st_x(s.point::geometry), st_y(s.point::geometry)), 'label', s.label,
        'eta_at', s.planned_eta_at + p_shift, 'leg_distance_m', s.leg_distance_m,
        'leg_duration_s', s.leg_duration_s) order by s.seq)
      from public.trip_stops as s where s.trip_id = t.id and s.status <> 'removed'),
    t.route_line, 20300, 1320, 0, 0, t.planned_arrival_at + p_shift, 'osrm', 20300, 1320, '[]', now(),
    now() + interval '10 minutes'
  from public.trips as t where t.id = p_trip;
  select t.departure_at + p_shift, t.latest_arrival_at + p_shift, t.edit_seq into v_departure, v_latest, v_seq from public.trips as t where t.id = p_trip;
  perform tests.authenticate_as('U-DRV');
  begin
    perform public.update_trip(p_trip, v_seq, jsonb_strip_nulls(jsonb_build_object('departure_at', v_departure, 'latest_arrival_at', v_latest)), 'occurrence',
      v_quote);
    v_message := 'ok';
  exception when others then
    get stacked diagnostics v_message = message_text, v_detail = pg_exception_detail;
    if v_detail ~ '^\s*\{' then
      v_message := concat_ws(' ', v_message, v_detail::jsonb ->> 'field', v_detail::jsonb ->> 'rule');
    end if;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v_message;
end;
$$;

-- The move of p_trip to the date p_day, p_extra later in the day.
create function pg_temp.to_day(p_trip uuid, p_day date, p_extra interval default '0') returns text
language sql as $$
  select pg_temp.move(p_trip, (p_day - (select t.occurrence_date from public.trips as t where t.id = p_trip))
    * interval '1 day' + p_extra)
$$;
create temp table before on commit drop as
  select count(*)::int as n from public.trips as t where t.series_id = 'a2900000-0000-4000-8000-000000000001';

select is((select count(*)::int from occ) || ' ' || (select count(*)::int from public.trips as t
    where t.driver_id = pg_temp.uid('U-DRV') and t.occurrence_date = (select day from free)), '2 0',
  'two occurrences and a free date to move to');
select is(pg_temp.to_day((select id from occ order by day desc limit 1), (select day from free)),
  'invalid_input departure_at series_date', 'an occurrence does not leave its date');
select private.job_materialise_series(now());
select is((select count(*)::int from public.trips as t where t.series_id = 'a2900000-0000-4000-8000-000000000001'),
  (select n from before), 'so the job makes no second trip for that date');
select is((select count(*)::int from public.trips as t where t.series_id = 'a2900000-0000-4000-8000-000000000001'
    and t.occurrence_date = (select day from free)), 0, 'and the free date has none');
select is(pg_temp.to_day((select id from occ order by day limit 1), (select max(day) from occ), '3 hours'),
  'invalid_input departure_at series_date', 'nor onto another occurrence''s date, with a named refusal');
select is(pg_temp.move((select id from occ order by day desc limit 1), interval '-10 minutes'), 'ok',
  'a new time on the same date is allowed');
select is((select t.occurrence_date from public.trips as t where t.id = (select id from occ order by day desc limit 1)),
  (select max(day) from occ), 'and the date is unchanged');
-- A trip whose series is gone (series_id cleared, as on deletion) can change date.
select lives_ok($$ update public.trips set series_id = null, occurrence_date = (select day from free)
    where id = (select id from occ order by day limit 1) $$, 'a trip whose series is gone can change date');
-- The fixture one-off trip T1 can change date.
select is(pg_temp.to_day('a2800000-0000-4000-8000-000000000001', (select day from free), '4 hours'), 'ok',
  'a one-off trip can change date');
select * from finish();
rollback;
