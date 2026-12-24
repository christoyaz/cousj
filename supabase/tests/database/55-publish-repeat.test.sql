-- B29 part P3b, publish_trip with a weekly repeat (design 03 §3.2 SE-1, §4.2 steps 3, 6 to 11 and Effects; 02
-- §6.3.1; T-SE-1): the trip_series row from the caller's publish quote, the inline materialisation of every date
-- inside the horizon (private.materialise_series), one audit row and one rate-limit hit for the series. The
-- repeat's own input checks are 49-repeat-checks (P3a); who may call publish_trip is the generated matrix; the
-- one-off rules are 19-publish-trip. Fictitious people and public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(58);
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


-- 1. The happy path, kept: every day at 12:00 from tomorrow to five days on (SE-1, 03 §4.2 Effects).
create temp table hq as select pg_temp.quote('U-DRV', 'CST') as id;
create temp table happy as select pg_temp.args(pg_temp.rep(), '{"p_client_request_id": "''c2900000-0000-4000-8000-000000000001''", "p_notes": "''Back seat free''", "p_route_quote_id": "(select id from hq)"}') as o;
create temp table published as select pg_temp.call('U-DRV', pg_temp.pub((select o from happy)), true) as r;
select is(pg_temp.out((select r from published)), 'ok', 'a weekly repeat is published');
create temp table s as select ts.* from public.trip_series as ts
where ts.id = (select (r #>> '{ok,series_id}')::uuid from published);
select is((select count(*)::int from s), 1, 'it returns the new series'' id');
select is((select jsonb_array_length(r #> '{ok,trip_ids}') from published), 5,
  'and the five occurrences made inline, every date inside the horizon (SE-1)');
select is((select (r #>> '{ok,first_departure_at}')::timestamptz from published), pg_temp.at(1, '12:00'),
  'first_departure_at is the earliest occurrence''s departure');
select is((select row(s.driver_id = pg_temp.uid('U-DRV'), s.campus_id = pg_temp.cid('CST'), s.direction, s.weekdays,
    s.local_departure_time, s.local_latest_arrival_time, s.tz, s.seats_total, s.starts_on = pg_temp.d(1),
    s.ends_on = pg_temp.d(5), s.skip_holidays, s.status, s.home_label, s.notes)::text from s),
  '(t,t,to_campus,"{1,2,3,4,5,6,7}",12:00:00,12:45:00,Asia/Beirut,3,t,t,t,active,Kaslik,"Back seat free")',
  'the series: the driver, CST, to the campus, the weekdays, the local times, 3 seats, the dates, holidays skipped');
select is((select row(s.route_distance_m, s.route_duration_s, s.route_line is not null,
    s.materialised_through = pg_temp.d(5), s.paused_until, s.ended_at, s.edit_seq)::text from s),
  '(20300,1320,t,t,,,1)', 'the quote''s base route, materialised through the last date made');
create temp table occ as select t.* from public.trips as t where t.series_id = (select id from s);
select is((select array_agg(o.occurrence_date - pg_temp.d(0) order by o.occurrence_date) from occ as o), '{1,2,3,4,5}'::int[],
  'one occurrence a date, from tomorrow to five days on');
select ok((select bool_and(o.id::text in (select jsonb_array_elements_text(r #> '{ok,trip_ids}') from published)) from occ as o),
  'the returned ids are the occurrences');
select ok((select bool_and(o.departure_at = pg_temp.at(o.occurrence_date - pg_temp.d(0), '12:00')
    and o.latest_arrival_at = pg_temp.at(o.occurrence_date - pg_temp.d(0), '12:45')
    and o.planned_arrival_at = pg_temp.at(o.occurrence_date - pg_temp.d(0), '12:22')
    and o.status = 'scheduled' and o.route_status = 'ready' and o.seats_total = 3 and o.seats_booked = 0
    and o.campus_id = pg_temp.cid('CST') and o.direction = 'to_campus' and o.notes = 'Back seat free'
    and not o.detached) from occ as o),
  'each occurrence: 12:00 Beirut, by 12:45, the 22 min drive, scheduled, a ready route, the series'' seats and note');
select is((select count(*)::int from public.trip_stops as st where st.trip_id in (select id from occ)), 10,
  'two stops each');
select is((select row(a.actor_id = pg_temp.uid('U-DRV'), a.entity,
    a.diff = jsonb_build_object('campus_id', pg_temp.cid('CST'), 'direction', 'to_campus'))::text
    from private.audit_log as a where a.action = 'trip.publish' and a.entity_id = (select id::text from s)),
  '(t,trip_series,t)', 'one trip.publish audit row for the series: the campus and the direction');
select is((select count(*)::int from private.audit_log as a where a.action = 'trip.publish'
    and a.entity_id in (select id::text from occ)), 0, 'and none for its occurrences');
select is((select count(*)::int from public.notifications as n where n.user_id = pg_temp.uid('U-DRV')
    and n.type in ('trip.materialised', 'series.holiday_skipped', 'series.conflict_skipped')), 0,
  'no notification at publish: the driver is the caller (03 §4.2 Notifications)');

-- 2. Idempotency (03 §1.4).
select is(pg_temp.call('U-DRV', pg_temp.pub((select o from happy)), true), (select r from published),
  'a replay with the same key returns the same response');
select is((select count(*)::int from public.trip_series as ts where ts.driver_id = pg_temp.uid('U-DRV')
    and ts.local_departure_time = '12:00'), 1, 'and creates no second series');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.pub((select o || jsonb_build_object('p_repeat',
    quote_literal(pg_temp.rep('{"weekdays": [1]}')::text)) from happy)))), 'idempotency_key_reused',
  'the same key with another repeat is idempotency_key_reused');

-- 3. A series counts once against limits.trips_per_day (03 §4.2 step 9).
delete from private.rate_limit_counters where subject = pg_temp.uid('U-DRV')::text;
select pg_temp.set('limits.trips_per_day', '1');
select is(pg_temp.out(pg_temp.rcall(pg_temp.rep('{"local_departure_time": "16:30", "local_latest_arrival_time": "17:15"}'),
    '{}', true)), 'ok', 'with a limit of 1, a series of five dates is published');
select is((select sum(c.hits)::int from private.rate_limit_counters as c
    where c.subject = pg_temp.uid('U-DRV')::text and c.action like 'publish_trip@%'), 1, 'it counts once');
select is(pg_temp.rtry('{"local_departure_time": "18:00", "local_latest_arrival_time": "18:45"}'), 'rate_limited',
  'so the next publish is rate_limited');
select pg_temp.set('limits.trips_per_day', '10');
delete from private.rate_limit_counters where subject = pg_temp.uid('U-DRV')::text;

-- 4. What the inline materialisation leaves out (03 §3.2): T1's date, a holiday, a date past the horizon.
create temp table conflict as select pg_temp.rcall(pg_temp.rep(jsonb_build_object('local_departure_time', '07:30',
  'local_latest_arrival_time', '07:55', 'starts_on', pg_temp.day(1), 'ends_on', pg_temp.day(1))), '{}', true) as r;
select is((select row(jsonb_array_length(r #> '{ok,trip_ids}'), r #>> '{ok,first_departure_at}')::text from conflict),
  '(0,)', 'a series whose only date meets T1 is published with no occurrence and no first departure');
select is((select array_agg(x.kind order by x.kind)::text from public.trip_series_exceptions as x
    where x.series_id = (select (r #>> '{ok,series_id}')::uuid from conflict) and x.local_date = pg_temp.d(1)),
  '{conflict_skip}', 'that date is recorded as conflict_skip');
insert into public.holidays (local_date, campus_id, name, kind) values (pg_temp.d(6), null, 'Test day off', 'usj');
create temp table holiday as select pg_temp.rcall(pg_temp.rep(jsonb_build_object('local_departure_time', '17:00',
  'local_latest_arrival_time', '17:45', 'starts_on', pg_temp.day(6), 'ends_on', pg_temp.day(6))), '{}', true) as r;
select is((select array_agg(x.kind)::text from public.trip_series_exceptions as x
    where x.series_id = (select (r #>> '{ok,series_id}')::uuid from holiday)), '{holiday_skip}',
  'a holiday is skipped by default and recorded as holiday_skip');
create temp table workday as select pg_temp.rcall(pg_temp.rep(jsonb_build_object('local_departure_time', '17:00',
  'local_latest_arrival_time', '17:45', 'starts_on', pg_temp.day(6), 'ends_on', pg_temp.day(6),
  'skip_holidays', false)), '{}', true) as r;
select is((select row(jsonb_array_length(r #> '{ok,trip_ids}'), (select ts.skip_holidays from public.trip_series as ts
    where ts.id = (r #>> '{ok,series_id}')::uuid))::text from workday), '(1,f)',
  'with skip_holidays false it is driven, and the series keeps false');
create temp table later as select pg_temp.rcall(pg_temp.rep(jsonb_build_object('local_departure_time', '18:00',
  'local_latest_arrival_time', '18:45', 'starts_on', pg_temp.day(30)), '{ends_on}'), '{}', true) as r;
select is((select row(jsonb_array_length(r #> '{ok,trip_ids}'), r #>> '{ok,first_departure_at}',
    (select ts.status from public.trip_series as ts where ts.id = (r #>> '{ok,series_id}')::uuid),
    (select ts.materialised_through from public.trip_series as ts where ts.id = (r #>> '{ok,series_id}')::uuid))::text
    from later),
  '(0,,active,)', 'a series starting in 30 days is active and makes nothing yet: the hourly job does (T-SE-1)');

-- 5. From the campus, and from an estimated quote (03 §4.2 step 7; 04 §3.3).
create temp table leaving as select pg_temp.rcall(pg_temp.rep(jsonb_build_object('local_departure_time', '21:00',
  'starts_on', pg_temp.day(1), 'ends_on', pg_temp.day(1)), '{local_latest_arrival_time}'),
  jsonb_build_object('p_direction', '''from_campus''', 'p_route_quote_id', pg_temp.qx('21:00', 'from_campus')), true) as r;
select is(pg_temp.out((select r from leaving)), 'ok', 'a series from the campus has no latest arrival');
select is((select row(t.direction, t.latest_arrival_at, t.planned_arrival_at = pg_temp.at(1, '21:22'),
    t.window_end_at = pg_temp.at(1, '21:52'))::text from public.trips as t
    where t.series_id = (select (r #>> '{ok,series_id}')::uuid from leaving)), '(from_campus,,t,t)',
  'its occurrence: no promise, the planned arrival, the window to it + 30 min');
select is((select array_agg(st.kind::text || ':' || coalesce(st.label, '') order by st.seq)::text from public.trip_stops as st
    join public.trips as t on t.id = st.trip_id
    where t.series_id = (select (r #>> '{ok,series_id}')::uuid from leaving)), '{"origin:CST Mar Roukoz",destination:Kaslik}',
  'leaving the campus: the campus first, then the driver''s end');
delete from private.rate_limit_counters where subject = pg_temp.uid('U-DRV')::text;
create temp table rough as select pg_temp.rcall(pg_temp.rep(jsonb_build_object('local_departure_time', '21:00',
  'local_latest_arrival_time', '21:45', 'starts_on', pg_temp.day(2), 'ends_on', pg_temp.day(2))),
  jsonb_build_object('p_route_quote_id', pg_temp.qx('21:00', p_provider => 'fallback', p_estimated => true)), true) as r;
select is((select row(ts.route_line is null, ts.route_duration_s, t.route_status)::text from public.trip_series as ts
    join public.trips as t on t.series_id = ts.id where ts.id = (select (r #>> '{ok,series_id}')::uuid from rough)),
  '(t,1320,estimated)', 'an estimated quote gives the series its duration, not its line, and estimated occurrences');
create temp table rough2 as select pg_temp.rcall(pg_temp.rep(jsonb_build_object('local_departure_time', '21:00',
  'local_latest_arrival_time', '21:45', 'starts_on', pg_temp.day(3), 'ends_on', pg_temp.day(3))),
  jsonb_build_object('p_route_quote_id', pg_temp.qx('21:00', p_estimated => true)), true) as r;
select is((select row(ts.route_line is null, t.route_status)::text from public.trip_series as ts
    join public.trips as t on t.series_id = ts.id where ts.id = (select (r #>> '{ok,series_id}')::uuid from rough2)),
  '(t,estimated)', 'an OSRM quote marked estimated: the same');
create temp table rough3 as select pg_temp.rcall(pg_temp.rep(jsonb_build_object('local_departure_time', '21:00',
  'local_latest_arrival_time', '21:45', 'starts_on', pg_temp.day(4), 'ends_on', pg_temp.day(4))),
  jsonb_build_object('p_route_quote_id', pg_temp.qx('21:00', p_provider => 'fallback')), true) as r;
select is((select row(ts.route_line is null, t.route_status)::text from public.trip_series as ts
    join public.trips as t on t.series_id = ts.id where ts.id = (select (r #>> '{ok,series_id}')::uuid from rough3)),
  '(t,estimated)', 'a fallback quote not marked estimated: the same');
-- 04 E6: an estimated straight line counts, so search can find the occurrence (a one-off stores its line too).
select ok((select extensions.st_orderingequals(t.route_line::extensions.geometry,
      extensions.st_makeline(o.point::extensions.geometry, d.point::extensions.geometry))
    from public.trips as t
    join public.trip_stops as o on o.trip_id = t.id and o.kind = 'origin'
    join public.trip_stops as d on d.trip_id = t.id and d.kind = 'destination'
    where t.series_id = (select (r #>> '{ok,series_id}')::uuid from rough)),
  'an estimated occurrence has the straight line from its start to its end, so search finds it');
create temp table rough4 as select pg_temp.rcall(pg_temp.rep(jsonb_build_object('local_departure_time', '21:00',
  'starts_on', pg_temp.day(5), 'ends_on', pg_temp.day(5)), '{local_latest_arrival_time}'),
  jsonb_build_object('p_direction', '''from_campus''',
    'p_route_quote_id', pg_temp.qx('21:00', 'from_campus', p_estimated => true)), true) as r;
select ok((select extensions.st_orderingequals(t.route_line::extensions.geometry,
      extensions.st_makeline(o.point::extensions.geometry, d.point::extensions.geometry))
    from public.trips as t
    join public.trip_stops as o on o.trip_id = t.id and o.kind = 'origin'
    join public.trip_stops as d on d.trip_id = t.id and d.kind = 'destination'
    where t.series_id = (select (r #>> '{ok,series_id}')::uuid from rough4)),
  'from the campus too, the line runs from the campus to the driver''s end');

-- 6. The one-off times stay out of a repeat (03 §4.2 step 6).
select is(pg_temp.rtry('{}', '{}', '{"p_departure_at": "pg_temp.at(3, ''07:30'')"}'), 'invalid_input not_with_repeat',
  'a departure_at with a repeat');
select is(pg_temp.rtry('{}', '{}', '{"p_latest_arrival_at": "pg_temp.at(3, ''08:15'')"}'), 'invalid_input not_with_repeat',
  'a latest_arrival_at with a repeat');
select is((select r #>> '{detail,field}' from (select pg_temp.rcall(pg_temp.rep(),
    '{"p_departure_at": "pg_temp.at(3, ''07:30'')"}') as r) as x), 'departure_at', 'the field is named');

-- 7. The repeat's own checks are private.check_repeat's (49-repeat-checks); here they reach the caller, named.
select is(pg_temp.out(pg_temp.rcall('[1]')), 'invalid_input object', 'a repeat that is not an object');
select is(pg_temp.rtry('{"weekdays": [8]}'), 'invalid_input weekdays', 'a weekday of 8');
select is((select r #>> '{detail,field}' from (select pg_temp.rcall(pg_temp.rep('{"every": 2}')) as r) as x),
  'repeat.every', 'an unknown key is named');
select is(pg_temp.rtry(jsonb_build_object('starts_on', pg_temp.day(-1))), 'invalid_input not_before_today',
  'a series starting yesterday (Beirut)');
create temp table slow as select pg_temp.rcall(pg_temp.rep('{"local_latest_arrival_time": "12:10"}')) as r;
select is((select r #>> '{message}' from slow), 'promise_impossible', 'a promise under the quote''s drive');
select is((select r #>> '{detail,earliest}' from slow), '12:22', 'names the earliest, from the quote''s 22 min');

-- 8. The quote is for the repeat's time of day (03 §4.2 step 3's amendment), and has a drive (fail closed).
select is(pg_temp.rtry('{}', '{}', jsonb_build_object('p_route_quote_id', pg_temp.qx('12:01'))),
  'invalid_input quote_mismatch', 'a quote for 12:01 is not for 12:00');
select is(pg_temp.rtry('{}', '{}', jsonb_build_object('p_route_quote_id', pg_temp.qx('07:30'))),
  'invalid_input quote_mismatch', 'a quote for another time of day');
select is((select r #>> '{detail,field}' from (select pg_temp.rcall(pg_temp.rep(), jsonb_build_object('p_route_quote_id',
    pg_temp.qx('07:30'))) as r) as x), 'p_route_quote_id', 'the field is named');
create temp table nostop as select pg_temp.quote('U-DRV', 'CST', p_time => null) as id;
select is(pg_temp.rtry('{}', '{}', '{"p_route_quote_id": "(select id from nostop)"}'), 'invalid_input quote_mismatch',
  'a quote whose first stop has no time fails closed');
alter table private.route_quotes alter column duration_s drop not null;
create temp table nodrive as select pg_temp.quote('U-DRV', 'CST', p_duration => null) as id;
select is(pg_temp.rtry('{}', '{}', '{"p_route_quote_id": "(select id from nodrive)"}'), 'invalid_input quote_mismatch',
  'a quote with no drive is refused, not read as 60 s');

-- 9. The steps before and after the repeat keep their order (03 §4.2); the extras, the driver and the consent.
delete from private.rate_limit_counters where subject = pg_temp.uid('U-DRV')::text;
select is(pg_temp.rtry('{"weekdays": [8]}', '{}', '{"p_seats": "5"}'), 'invalid_input seats_1_to_4',
  'the seats are checked before the repeat (step 5)');
select is(pg_temp.rtry('{"weekdays": [8]}', '{}', '{"p_route_quote_id": "gen_random_uuid()"}'), 'invalid_input quote_unknown',
  'the quote before the repeat (step 3)');
select is(pg_temp.rtry('{}', '{}', '{"p_price_mode": "''free''"}'), 'invalid_input not_available', 'X3 is still refused (step 10)');
select is(pg_temp.rtry('{}', '{}', '{"p_price_cap_minor": "100"}'), 'invalid_input not_available', 'a price cap is still refused');
select is(pg_temp.rtry('{}', '{}', '{"p_instant_booking": "true"}'), 'invalid_input not_available', 'X7 is still refused');
select is(pg_temp.rtry('{}', '{}', '{"p_vehicle_id": "gen_random_uuid()"}'), 'invalid_input not_available', 'X1 is still refused');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.pub(pg_temp.args(pg_temp.rep()))) ), 'driver_attestation_required',
  'a member without the driver attestation cannot publish a series');

-- A table CHECK the steps above did not foresee (the window widened past the table's 22:59) is invalid_input
-- (trip_series, check): the raw message would hold the row, the pin's EWKB.
select pg_temp.set('trip.local_time_window', '{"start": "05:00", "end": "23:30"}');
select is(pg_temp.rtry('{"local_departure_time": "23:00", "local_latest_arrival_time": "23:25"}'),
  'invalid_input check', 'a table fault is invalid_input check, never the row');
select is((select r #>> '{detail,field}' from (select pg_temp.rcall(pg_temp.rep(
    '{"local_departure_time": "23:00", "local_latest_arrival_time": "23:25"}')) as r) as x), 'trip_series',
  'naming the series, not the row');
select pg_temp.set('trip.local_time_window', '{"start": "05:00", "end": "22:59"}');

-- 10. The live-location consent (step 11) holds for a series too.
select is(pg_temp.out(pg_temp.call('U-DRV', 'select public.record_consent(''live_location'', ''live_location@v2'', ''withdraw'')', true)),
  'ok', 'U-DRV withdraws the live-location consent');
select is(pg_temp.rtry(), 'live_consent_required', 'a series needs the live-location consent');

select is((select count(*)::int from public.trips as t join public.trip_series as ts on ts.id = t.series_id
    where ts.driver_id <> t.driver_id or ts.campus_id <> t.campus_id or ts.direction <> t.direction), 0,
  'every occurrence carries its series'' driver, campus and direction');

select * from finish();
rollback;
