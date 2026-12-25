-- B29, update_trip_series (design 03 §4.2 "Series management"): the driver changes what a weekly trip makes from now
-- on. Who may call it is the generated matrix (supabase/tests/rpc/update_trip_series.test.sql); this file proves the
-- rules. Fictitious rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(26);
set local search_path = "$user", public, extensions;
set local timezone = 'Asia/Beirut';

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.day(p_ahead int) returns date
language sql stable as $$ select (now() at time zone 'Asia/Beirut')::date + p_ahead $$;

-- Runs p_setup as the owner, p_sql as a persona, then p_probe as the owner; returns {"ok", "probe"} or
-- {state, message, detail}. Always rolled back.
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
    raise exception using errcode = 'P0099', message = 'rollback',
      detail = jsonb_build_object('ok', v, 'probe', v_probe)::text;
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
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$ select case when p ? 'ok' then 'ok' else p ->> 'message' end $$;

-- U-DRV's weekly series to CST, every day at 17:00, arriving by 17:40; one date made, three days ahead.
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
  local_departure_time, local_latest_arrival_time, seats_total, starts_on, route_distance_m, route_duration_s,
  skip_holidays)
select 'a8300000-0000-4000-8000-000000000001', pg_temp.uid('U-DRV'), c.id, 'to_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', '{1,2,3,4,5,6,7}', '17:00', '17:40', 3, pg_temp.day(0), 20300, 1320,
  false
from public.campuses as c where c.code = 'CST';
insert into public.trips (id, series_id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
  departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_distance_m,
  route_duration_s, route_version)
select 'a8300000-0000-4000-8000-000000000011', 'a8300000-0000-4000-8000-000000000001', pg_temp.day(3),
  pg_temp.uid('U-DRV'), c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', d.at,
  d.at + interval '40 minutes', d.at + interval '22 minutes', d.at + interval '70 minutes', 3, 20300, 1320, 1
from public.campuses as c, (select (pg_temp.day(3) + time '17:00') at time zone 'Asia/Beirut' as at) as d
where c.code = 'CST';

create function pg_temp.edit(p_patch text, p_seq int default 1, p_key text default null) returns text
language sql immutable as $$
  select format('select public.update_trip_series(''a8300000-0000-4000-8000-000000000001'', %s, %L::jsonb%s)', p_seq,
    p_patch, coalesce(', p_client_request_id => ' || quote_literal(p_key), ''))
$$;
create function pg_temp.template() returns text
language sql immutable as $$
  select $q$select to_jsonb(x) from (select to_char(local_departure_time, 'HH24:MI') as dep,
    to_char(local_latest_arrival_time, 'HH24:MI') as latest, seats_total as seats, notes, edit_seq as seq
    from public.trip_series where id = 'a8300000-0000-4000-8000-000000000001') as x$q$
$$;
create function pg_temp.field(p_patch text) returns text
language sql as $$ select pg_temp.call('U-DRV', pg_temp.edit(p_patch)) -> 'detail' ->> 'field' $$;

create temp table r as select pg_temp.call('U-DRV',
  pg_temp.edit('{"departure_time": "17:15", "latest_arrival_time": "17:55", "seats_total": 2, "notes": "By the bus stop"}'),
  pg_temp.template()) as v;
select is((select v -> 'probe' from r),
  '{"dep": "17:15", "latest": "17:55", "seats": 2, "notes": "By the bus stop", "seq": 2}'::jsonb,
  'the template takes the new times, seats and note');
select is((select v -> 'ok' ->> 'edit_seq' from r), '2', 'and counts the edit');
select is((select v -> 'ok' -> 'made_trip_ids' from r), '["a8300000-0000-4000-8000-000000000011"]'::jsonb,
  'naming the dates already made, still to leave');
select is(pg_temp.call('U-DRV', pg_temp.edit('{"departure_time": "17:15"}'), $q$
  select to_jsonb((departure_at at time zone 'Asia/Beirut')::time) from public.trips
  where id = 'a8300000-0000-4000-8000-000000000011'$q$) -> 'probe', '"17:00:00"'::jsonb,
  'a made date is left for update_trip');
select is(pg_temp.call('U-DRV', pg_temp.edit('{"seats_total": 3}'), pg_temp.template()) -> 'probe' ->> 'seq', '1',
  'the same values change nothing');
select is(pg_temp.call('U-DRV', pg_temp.edit('{"notes": "x"}'), $q$
  select to_jsonb(count(*)) from private.audit_log
  where action = 'trip.edit' and entity_id = 'a8300000-0000-4000-8000-000000000001'$q$) -> 'probe', '1'::jsonb,
  'the edit is audited');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.edit('{"seats_total": 2}', 9))), 'version_conflict',
  'an edit made elsewhere since');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.edit('{"seats_total": 2}'))), 'driver_attestation_required',
  'a member who does not drive');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.edit('{"seats_total": 2}'), p_setup => $q$
  update public.trip_series set status = 'ended', ended_at = now()
  where id = 'a8300000-0000-4000-8000-000000000001'$q$)), 'invalid_state', 'an ended series');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.edit('{"seats_total": 2}'), p_setup => $q$
  update public.trip_series set status = 'paused' where id = 'a8300000-0000-4000-8000-000000000001'$q$)), 'ok',
  'a paused series takes the edit');
select is(pg_temp.field('{}'), 'patch', 'an empty patch');
select is(pg_temp.field('{"pin": {"lat": 33.9, "lng": 35.6}}'), 'patch', 'the pin is not editable yet');
select is(pg_temp.field('{"departure_time": "04:00"}'), 'repeat.local_departure_time', 'outside the day window');
select is(pg_temp.field('{"departure_time": "5pm"}'), 'repeat.local_departure_time', 'not a time');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.edit('{"latest_arrival_time": "17:10"}'))), 'promise_impossible',
  'a promise shorter than the drive');
select is(pg_temp.field('{"latest_arrival_time": null}'), 'repeat.local_latest_arrival_time',
  'a trip to campus keeps a promise');
select is(pg_temp.field('{"seats_total": 5}'), 'seats_total', 'five seats');
select is(pg_temp.field('{"seats_total": "2"}'), 'seats_total', 'seats as text');
select is(pg_temp.field(jsonb_build_object('notes', repeat('a', 301))::text), 'notes', 'a long note');
select is(pg_temp.field('{"notes": 4}'), 'notes', 'a note that is not text');
select is(pg_temp.call('U-DRV', pg_temp.edit('{"notes": null}'), pg_temp.template(), $q$
  update public.trip_series set notes = 'Old' where id = 'a8300000-0000-4000-8000-000000000001'$q$)
  -> 'probe' -> 'notes', 'null'::jsonb, 'a null note clears it');
select ok((select v -> 'ok' -> 'a' = v -> 'ok' -> 'b' and v -> 'ok' -> 'a' ->> 'edit_seq' = '2' from (
  select pg_temp.call('U-DRV', format('select jsonb_build_object(''a'', (%s), ''b'', (%s))',
    pg_temp.edit('{"seats_total": 2}', 1, 'a8300000-0000-4000-8000-0000000000e1'),
    pg_temp.edit('{"seats_total": 2}', 1, 'a8300000-0000-4000-8000-0000000000e1'))) as v) as x),
  'a retry answers the same and edits once');
select is(pg_temp.out(pg_temp.call('U-DRV', format('select jsonb_build_object(''a'', (%s), ''b'', (%s))',
  pg_temp.edit('{"seats_total": 2}', 1, 'a8300000-0000-4000-8000-0000000000e2'),
  pg_temp.edit('{"seats_total": 1}', 1, 'a8300000-0000-4000-8000-0000000000e2')))), 'idempotency_key_reused',
  'the same key for another change');

select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.edit('{"seats_total": 2}'), p_setup => format(
  $q$insert into public.attestations (user_id, kind, text_version, valid_until)
     values (%L, 'driver_licence_insurance', 'driver_licence_insurance@v1', now() + interval '1 year')$q$,
  pg_temp.uid('U-ACC')))), 'not_found', 'another driver''s series');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.edit('{"seats_total": 2}'), p_setup => format(
  $q$insert into private.rate_limit_counters (action, subject, window_start, hits)
     values ('update_trip@86400', 'a8300000-0000-4000-8000-000000000001', date_trunc('day', now(), 'Asia/Beirut'),
       10)$q$))), 'rate_limited', 'a series takes limits.trip_edits_per_day changes a day, counted on the series');
-- What the edit is for: the dates made next take the new time; the one already made keeps its own.
create function pg_temp.made_times() returns jsonb
language plpgsql as $$
begin
  perform private.materialise_series('a8300000-0000-4000-8000-000000000001', now());
  return (select to_jsonb(array_agg(distinct x.at order by x.at)) from (
    select to_char(departure_at at time zone 'Asia/Beirut', 'HH24:MI') as at from public.trips
    where series_id = 'a8300000-0000-4000-8000-000000000001') as x);
end;
$$;
select is(pg_temp.call('U-DRV', pg_temp.edit('{"departure_time": "17:15", "latest_arrival_time": "17:55"}'),
  'select pg_temp.made_times()') -> 'probe', '["17:00", "17:15"]'::jsonb, 'new dates take the new time');

select * from finish();
rollback;
