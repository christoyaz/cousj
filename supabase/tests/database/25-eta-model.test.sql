-- B15 part 3a, the ETA model in SQL (design 04 §3.4): the settings rows it reads, private.tod_factor's day class and
-- windows, private.plan_stop_times's refusals, and that every tunable is read rather than built in. The golden
-- cases of 04 §3.8 are the generated supabase/tests/golden/eta_golden.test.sql; who may execute the three
-- functions is the generated matrix (supabase/tests/rpc/). Fictitious rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(60);
set local search_path = "$user", public, extensions;

-- The error of a statement as 'SQLSTATE message detail', or 'ok'; it always rolls back.
create function pg_temp.error_of(p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    execute p_sql;
    raise exception using errcode = 'P0099', message = 'rollback';
  exception
    when sqlstate 'P0099' then return 'ok';
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      return v_state || ' ' || v_message || ' ' || coalesce(v_detail, '');
  end;
end;
$$;
create function pg_temp.campus(p_code text) returns uuid
language sql stable as $$ select c.id from public.campuses as c where c.code = p_code $$;
-- plan_stop_times for one leg to the destination, as text in Beirut time
create function pg_temp.one_leg(p_at timestamptz, p_s integer) returns text
language sql stable as $$
  select to_char((private.plan_stop_times(to_jsonb(array[p_s]), p_at, array['destination'], array[null::timestamptz]))[1]
    at time zone 'Asia/Beirut', 'YYYY-MM-DD HH24:MI:SS')
$$;

delete from public.holidays;

-- 1. The settings rows (04 §3.4, §9): seeds an admin edits in the console, staff only, Core.
select is((select value from public.app_settings where key = 'eta.long_leg_slice_s'), '900'::jsonb,
  'eta.long_leg_slice_s is 900 s');
select is((select value -> 'otherwise' from public.app_settings where key = 'eta.tod_factors'), '1.05'::jsonb,
  'eta.tod_factors: the hours no window covers (Sundays, holidays, nights) take 1.05');
select is((select jsonb_array_length(value -> 'windows') from public.app_settings where key = 'eta.tod_factors'), 10,
  'eta.tod_factors: the nine Mon-Fri windows and Saturday 10:00-20:00 of 04 §3.4');
select is((select array_agg(visibility::text || ' ' || phase || ' ' || editable::text order by key)
  from public.app_settings where key in ('eta.tod_factors', 'eta.long_leg_slice_s')),
  array['staff Core true', 'staff Core true'],
  'both are editable staff settings of the Core phase (eta.tod_factors since its shape rules, B45 part 2c)');
select is(left(pg_temp.error_of($$update public.app_settings set value = '"fast"' where key = 'eta.tod_factors'$$), 5),
  '23514',
  'eta.tod_factors must be an object (its value_schema)');

-- 2. The day class and the windows (Asia/Beirut, whatever the session zone).
set local timezone = 'America/Los_Angeles';
select is(private.tod_factor('2026-10-06 07:20+03'), 1.80, 'Tue 07:20: 1.80, read in Beirut time');
select is(private.tod_factor('2026-10-06 06:30+03'), 1.40, 'a window starts at its start');
select is(private.tod_factor('2026-10-06 06:29:59+03'), 1.10, 'and ends just before its end');
select is(private.tod_factor('2026-10-06 23:00+03'), 1.05, 'Mon-Fri from 23:00: no window, the otherwise factor');
select is(private.tod_factor('2026-10-10 21:30Z'), 1.05, '21:30 UTC on a Saturday is 00:30 on Sunday in Beirut');
select is(private.tod_factor('2026-10-26 05:25Z'), 1.80, '05:25 UTC on Mon 26 Oct 2026 is 07:25 in Beirut (UTC+2)');
insert into public.holidays (local_date, name, kind) values ('2026-10-08', 'A public holiday', 'public');
select is(private.tod_factor('2026-10-08 07:20+03'), 1.05, 'an all-campus public holiday counts as a Sunday');
update public.holidays set kind = 'usj' where local_date = '2026-10-08';
select is(private.tod_factor('2026-10-08 07:20+03'), 1.05, 'so does an all-campus USJ holiday (04 §3.4)');
update public.holidays set kind = 'closure' where local_date = '2026-10-08';
select is(private.tod_factor('2026-10-08 07:20+03'), 1.80, 'a closure leaves the roads as they are: a weekday');
update public.holidays set kind = 'public', campus_id = pg_temp.campus('CST') where local_date = '2026-10-08';
select is(private.tod_factor('2026-10-08 07:20+03'), 1.80, 'a holiday of one campus does not change the traffic');
select is(private.tod_factor('2026-10-07 07:20+03'), 1.80, 'nor does a holiday the next day');
delete from public.holidays;
select is(private.tod_factor(null), null::numeric, 'no instant, no factor');

-- 3. Every tunable is read, not built in.
update public.app_settings set value = jsonb_set(value, '{windows,2,factor}', '2.00') where key = 'eta.tod_factors';
select is(pg_temp.one_leg('2026-10-06 07:20+03', 1200), '2026-10-06 08:00:00', 'a changed factor changes the ETA');
update public.app_settings set value = jsonb_set(value, '{otherwise}', '1.50') where key = 'eta.tod_factors';
select is(pg_temp.one_leg('2026-10-11 07:20+03', 1200), '2026-10-11 07:50:00', 'and so does the otherwise factor');
update public.app_settings set value = '1800' where key = 'eta.long_leg_slice_s';
update public.app_settings set value = jsonb_set(value, '{windows,2,factor}', '1.80') where key = 'eta.tod_factors';
select is(pg_temp.one_leg('2026-10-06 06:30+03', 3900), '2026-10-06 08:01:00',
  'a slice of 1,800 s leaves a 3,900 s leg whole (ETA-7 without slices)');
update public.app_settings set value = '900' where key = 'eta.long_leg_slice_s';
update public.app_settings set value = '0' where key = 'trip.pickup_dwell_s';
select is(private.plan_stop_times('[480, 840]', '2026-10-06 07:20+03', array['pickup', 'destination'], array[null, null]::timestamptz[]),
  array['2026-10-06 07:34:24+03', '2026-10-06 07:59:36+03']::timestamptz[], 'the dwell is read (0 s here: ETA-2 a minute earlier)');
update public.app_settings set value = '60' where key = 'trip.pickup_dwell_s';
update public.app_settings set value = '{"windows": [], "otherwise": "fast"}' where key = 'eta.tod_factors';
select is(pg_temp.error_of($$select private.tod_factor('2026-10-06 07:20+03')$$),
  'PT409 invalid_state {"setting" : "eta.tod_factors"}', 'a factor table it cannot read fails closed');
update public.app_settings set value = '{"windows": [{"days": [2], "start": "07:00", "end": "08:00", "factor": null}], "otherwise": 1.05}'
  where key = 'eta.tod_factors';
select is(pg_temp.error_of($$select private.tod_factor('2026-10-06 07:20+03')$$),
  'PT409 invalid_state {"setting" : "eta.tod_factors"}', 'so does a window without a factor');
update public.app_settings set value = '{"windows": [{"days": [2], "start": "07:00", "end": "08:00", "factor": 9}], "otherwise": 1.05}'
  where key = 'eta.tod_factors';
select is(pg_temp.error_of($$select private.tod_factor('2026-10-06 07:20+03')$$),
  'PT409 invalid_state {"setting" : "eta.tod_factors"}', 'or a factor outside 1.00-3.00 (06 §9)');
-- A window both models cannot read the same way fails closed, wherever it is in the table (review round 1): the
-- bounds are "HH:MM", an end may be "24:00", start before end; days are 1-7 (06 §9).
create function pg_temp.table_with(p_window text) returns text language sql as $f$
  select pg_temp.error_of(format(
    $q$update public.app_settings set value = %L where key = 'eta.tod_factors'; select private.tod_factor('2026-10-06 07:20+03')$q$,
    '{"windows": [{"days": [2], "start": "07:00", "end": "08:30", "factor": 1.80}, ' || p_window || '], "otherwise": 1.05}'))
$f$;
select is(pg_temp.table_with('{"days": [6], "start": "07:00:00", "end": "08:00", "factor": 1.2}'),
  'PT409 invalid_state {"setting" : "eta.tod_factors"}', 'a start with seconds');
select is(pg_temp.table_with('{"days": [6], "start": "07:00", "end": "8:00", "factor": 1.2}'),
  'PT409 invalid_state {"setting" : "eta.tod_factors"}', 'an end without its leading zero');
select is(pg_temp.table_with('null'), 'PT409 invalid_state {"setting" : "eta.tod_factors"}', 'a window that is not an object');
select is(pg_temp.table_with('{"days": ["6"], "start": "07:00", "end": "08:00", "factor": 1.2}'),
  'PT409 invalid_state {"setting" : "eta.tod_factors"}', 'a day that is not a number');
select is(pg_temp.table_with('{"days": [8], "start": "07:00", "end": "08:00", "factor": 1.2}'),
  'PT409 invalid_state {"setting" : "eta.tod_factors"}', 'a day outside 1-7');
select is(pg_temp.table_with('{"days": [6], "start": "08:00", "end": "07:00", "factor": 1.2}'),
  'PT409 invalid_state {"setting" : "eta.tod_factors"}', 'a start after its end');
select is(pg_temp.table_with('{"days": [6], "start": "07:00", "end": "08:00", "factor": 3.5}'),
  'PT409 invalid_state {"setting" : "eta.tod_factors"}', 'a bad factor in a window the instant does not reach');
select is(pg_temp.table_with('{"days": [6], "start": "07:00", "end": "08:00", "factor": 1.004999999999}'),
  'PT409 invalid_state {"setting" : "eta.tod_factors"}', 'a factor with more than two decimals (06 §9; review round 2)');
select is(pg_temp.error_of($q$update public.app_settings set value = '{"windows": [], "otherwise": 1.0049999999999997}'
    where key = 'eta.tod_factors'; select private.tod_factor('2026-10-06 07:20+03')$q$),
  'PT409 invalid_state {"setting" : "eta.tod_factors"}', 'and so does an otherwise factor');
-- A factor is read as JSON reads it, the nearest double (the TypeScript twin gets it from JSON.parse), so the two
-- models give one answer on digits a double cannot hold (targeted check after review round 2).
select is(pg_temp.error_of($q$update public.app_settings set value = '{"windows": [], "otherwise": 2.9999999999999996}'
    where key = 'eta.tod_factors'; select private.tod_factor('2026-10-06 07:20+03')$q$),
  'PT409 invalid_state {"setting" : "eta.tod_factors"}', 'a double that is not two decimals is refused');
update public.app_settings
  set value = '{"windows": [{"days": [2], "start": "07:00", "end": "08:30", "factor": 1.8000000000000001}], "otherwise": 1.05}'
  where key = 'eta.tod_factors';
select is(private.tod_factor('2026-10-06 07:20+03'), 1.80, '1.8000000000000001 is the double 1.8, as JSON.parse reads it');
update public.app_settings set value = '{"windows": [], "otherwise": 3.0000000000000001}' where key = 'eta.tod_factors';
select is(private.tod_factor('2026-10-06 07:20+03'), 3.00, 'and 3.0000000000000001 is 3');
set local extra_float_digits = 0;
select is(private.tod_factor('2026-10-06 07:20+03'), 3.00, 'whatever the session prints a double with');
reset extra_float_digits;
update public.app_settings
  set value = '{"windows": [{"days": [2.0000000000000001], "start": "07:00", "end": "08:30", "factor": 1.80}], "otherwise": 1.05}'
  where key = 'eta.tod_factors';
select is(private.tod_factor('2026-10-06 07:20+03'), 1.80, 'a day is read the same way (2.0000000000000001 is Tuesday)');
update public.app_settings set value = '{"windows": [{"days": [2], "start": "23:00", "end": "24:00", "factor": 1.30}]}'
  where key = 'eta.tod_factors';
select is(pg_temp.error_of($$select private.tod_factor('2026-10-06 07:20+03')$$),
  'PT409 invalid_state {"setting" : "eta.tod_factors"}', 'a table without its otherwise factor');
update public.app_settings
  set value = '{"windows": [{"days": [2], "start": "23:00", "end": "24:00", "factor": 1.30}], "otherwise": 1.05}'
  where key = 'eta.tod_factors';
select is(private.tod_factor('2026-10-06 23:59:59+03'), 1.30, 'an end of "24:00" runs to midnight');

-- 4. plan_stop_times refuses what is not a trip (03 §1.3 invalid_input).
select is(pg_temp.error_of($$select private.plan_stop_times('[]', now(), array[]::text[], array[]::timestamptz[])$$),
  'PT400 invalid_input {"field" : "legs", "rule" : "required"}', 'no leg');
select is(pg_temp.error_of($$select private.plan_stop_times('{"a": 1}', now(), array['destination'], array[null::timestamptz])$$),
  'PT400 invalid_input {"field" : "legs", "rule" : "required"}', 'legs not an array');
select is(pg_temp.error_of($$select private.plan_stop_times('[60]', now(), array['pickup', 'destination'], array[null::timestamptz])$$),
  'PT400 invalid_input {"field" : "kinds", "rule" : "one_per_leg"}', 'a kind per leg');
select is(pg_temp.error_of($$select private.plan_stop_times('[60]', now(), array['destination'], array[]::timestamptz[])$$),
  'PT400 invalid_input {"field" : "promised", "rule" : "one_per_leg"}', 'a promise (or null) per leg');
select is(pg_temp.error_of($$select private.plan_stop_times('[600, 600]', now(), array['pickup', 'destination'],
    '[0:1]={"2026-10-06 09:00+03",NULL}'::timestamptz[])$$),
  'PT400 invalid_input {"field" : "promised", "rule" : "one_per_leg"}', 'promises that do not start at 1 (review round 2)');
select is(pg_temp.error_of($$select private.plan_stop_times('[600, 600]', now(), array['pickup', 'destination'],
    array[['2026-10-06 09:00+03'::timestamptz, null]])$$),
  'PT400 invalid_input {"field" : "promised", "rule" : "one_per_leg"}', 'promises in two dimensions');
select is(pg_temp.error_of($$select private.plan_stop_times('[600]', now(), '[0:0]={destination}'::text[],
    array[null::timestamptz])$$),
  'PT400 invalid_input {"field" : "kinds", "rule" : "one_per_leg"}', 'kinds that do not start at 1');
select is(pg_temp.error_of($$select private.plan_stop_times('[600, 600]', now(), array[['pickup', 'destination']],
    array[null, null]::timestamptz[])$$),
  'PT400 invalid_input {"field" : "kinds", "rule" : "one_per_leg"}', 'kinds in two dimensions');
select is(pg_temp.error_of($$select private.plan_stop_times('[-1]', now(), array['destination'], array[null::timestamptz])$$),
  'PT400 invalid_input {"field" : "legs", "rule" : "seconds"}', 'a negative leg');
select is(pg_temp.error_of($$select private.plan_stop_times('[1.5]', now(), array['destination'], array[null::timestamptz])$$),
  'PT400 invalid_input {"field" : "legs", "rule" : "seconds"}', 'a leg that is not whole seconds');
select is(pg_temp.error_of($$select private.plan_stop_times('["60"]', now(), array['destination'], array[null::timestamptz])$$),
  'PT400 invalid_input {"field" : "legs", "rule" : "seconds"}', 'a leg that is not a number');
select is(pg_temp.error_of($$select private.plan_stop_times('[86401]', now(), array['destination'], array[null::timestamptz])$$),
  'PT400 invalid_input {"field" : "legs", "rule" : "seconds"}', 'a leg longer than a day (86,400 s)');
update public.app_settings
  set value = '{"windows": [{"days": [2], "start": "07:00", "end": "08:30", "factor": 1.80}], "otherwise": 1.05}'
  where key = 'eta.tod_factors';
select is(private.plan_stop_times('[1200.0]', '2026-10-06 07:20+03', array['destination'], array[null::timestamptz]),
  array['2026-10-06 07:56+03']::timestamptz[], 'a whole leg written with a decimal point is read as whole seconds (ETA-1)');
select is(private.plan_stop_times('[1200.0000000000001]', '2026-10-06 07:20+03', array['destination'], array[null::timestamptz]),
  array['2026-10-06 07:56+03']::timestamptz[], 'and so is a leg JSON reads as 1,200 s, as the twin does');
select is(private.plan_stop_times('[1e-400]', '2026-10-06 07:20+03', array['destination'], array[null::timestamptz]),
  array['2026-10-06 07:20+03']::timestamptz[], 'a leg that underflows is 0 s, as JSON reads it');
select is(pg_temp.error_of($$select private.eta_factor_hundredths('1e-400')$$), 'ok', 'a factor that underflows raises nothing');
select is(private.eta_factor_hundredths('1e-400'), null::integer, 'and is no factor (invalid_state in tod_factor)');
select is(pg_temp.error_of($$select private.plan_stop_times('[60]', now(), array['origin'], array[null::timestamptz])$$),
  'PT400 invalid_input {"field" : "kinds", "rule" : "stop_kind"}', 'the origin is not a stop after a leg');
select is(pg_temp.error_of($$select private.plan_stop_times('[60]', now(), array['destination'], array[now()])$$),
  'PT400 invalid_input {"field" : "promised", "rule" : "pickup_only"}', 'only a pickup carries a promise (02 trip_stops)');
select is(pg_temp.error_of($$select private.plan_stop_times('[60]', null, array['destination'], array[null::timestamptz])$$),
  'PT400 invalid_input {"field" : "departure_at", "rule" : "required"}', 'a departure is required');

select * from finish();
rollback;
