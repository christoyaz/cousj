-- B45 part 2c (06 §9.9, §9.10, §10, §11): admin_settings_history, the shape rules of the four object keys and the
-- production-only refusals. Who may execute what is the generated matrix (supabase/tests/rpc/). Fictitious personas only;
-- rolled back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(100);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- One statement as a persona: its result as jsonb, or {state, message, hint, detail} when it raises; the owner again after.
create function pg_temp.run_as(p_code text, p_sql text, p_aal1 boolean default false) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_hint text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code, false, p_aal1);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_hint = pg_exception_hint,
      v_detail = pg_exception_detail;
    v := jsonb_build_object('state', v_state, 'message', v_message, 'hint', nullif(v_hint, ''),
      'detail', case when v_detail ~ '^[{]' then v_detail::jsonb end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- A save of one key as ADM at the stored version: the rule of the refusal, or "saved N" with the new version.
create function pg_temp.try(p_key text, p_value text) returns text
language plpgsql as $$
declare
  r jsonb;
  v_version integer;
begin
  select s.version into v_version from public.app_settings as s where s.key = p_key; -- read as the owner: staff rows are hidden from members
  r := pg_temp.run_as('ADM', format(
    'select public.admin_update_settings(jsonb_build_array(jsonb_build_object(''key'', %L, ''value'', %L::jsonb, ''expected_version'', %s)), %L)',
    p_key, p_value, v_version, 'matrix check of the settings rules'));
  return case when jsonb_typeof(r) = 'array' then 'saved ' || (r -> 0 ->> 'version')
    else coalesce(r -> 'detail' ->> 'rule', r ->> 'message') end;
end;
$$;

create function pg_temp.hist(p_key text) returns jsonb
language sql as $$
  select pg_temp.run_as('ADM', format('select public.admin_settings_history(%L)', p_key))
$$;

-- A one-window table with the seed's otherwise factor.
create function pg_temp.tod(p_windows text, p_otherwise text default '1.05') returns text
language sql as $$
  select pg_temp.try('eta.tod_factors', format('{"windows": %s, "otherwise": %s}', p_windows, p_otherwise))
$$;

-- 1. The four object keys are editable again, at the version they had.
select is(
  (select array_agg(s.key order by s.key) from public.app_settings as s
   where s.editable and s.key in ('eta.tod_factors', 'notify.quiet_hours', 'trip.local_time_window', 'trip.pin_distance_km')),
  array['eta.tod_factors', 'notify.quiet_hours', 'trip.local_time_window', 'trip.pin_distance_km'],
  'the four object keys are editable (their shape rules exist)');
select is(
  (select array_agg(s.version order by s.key) from public.app_settings as s
   where s.key in ('eta.tod_factors', 'notify.quiet_hours', 'trip.local_time_window', 'trip.pin_distance_km')),
  array[1, 1, 1, 1], 'and the flip did not move a version');

-- 2. eta.tod_factors (06 §9.10): shape.
select is(pg_temp.try('eta.tod_factors', '"fast"'), 'value_schema', 'a table that is not an object is refused by its schema');
select is(pg_temp.try('eta.tod_factors', '{"windows": []}'), 'shape', 'a table without otherwise is refused');
select is(pg_temp.try('eta.tod_factors', '{"windows": [], "otherwise": 1.05, "extra": 1}'), 'shape', 'an extra field is refused');
select is(pg_temp.try('eta.tod_factors', '{"windows": {}, "otherwise": 1.05}'), 'shape', 'windows must be a list');
select is(pg_temp.tod('[7]'), 'shape', 'a window that is not an object is refused');
select is(pg_temp.tod('[{"days":[1],"start":"07:00","end":"08:00"}]'), 'shape', 'a window without a factor is refused');
select is(pg_temp.tod('[{"days":[1],"start":"07:00","end":"08:00","factor":1.5,"x":1}]'), 'shape', 'a window with an extra field is refused');
select is(pg_temp.tod('[{"days":"1","start":"07:00","end":"08:00","factor":1.5}]'), 'shape', 'days must be a list');
-- the factors
select is(pg_temp.tod('[]', '3.01'), 'factor', 'an otherwise factor over 3.00 is refused');
select is(pg_temp.tod('[]', '0.99'), 'factor', 'an otherwise factor under 1.00 is refused');
select is(pg_temp.tod('[]', '1.055'), 'factor', 'a factor with three decimals is refused');
select is(pg_temp.tod('[]', '"1.2"'), 'factor', 'a factor that is a string is refused');
select is(pg_temp.tod('[{"days":[1],"start":"07:00","end":"08:00","factor":3.5}]'), 'factor', 'a window factor over 3.00 is refused');
-- the days
select is(pg_temp.tod('[{"days":[],"start":"07:00","end":"08:00","factor":1.5}]'), 'days', 'a window with no day is refused');
select is(pg_temp.tod('[{"days":[8],"start":"07:00","end":"08:00","factor":1.5}]'), 'days', 'day 8 is refused');
select is(pg_temp.tod('[{"days":[0],"start":"07:00","end":"08:00","factor":1.5}]'), 'days', 'day 0 is refused');
select is(pg_temp.tod('[{"days":[1.5],"start":"07:00","end":"08:00","factor":1.5}]'), 'days', 'a fractional day is refused');
select is(pg_temp.tod('[{"days":["1"],"start":"07:00","end":"08:00","factor":1.5}]'), 'days', 'a day that is a string is refused');
select is(pg_temp.tod('[{"days":[1,1],"start":"07:00","end":"08:00","factor":1.5}]'), 'days', 'a day named twice is refused');
-- the hours
select is(pg_temp.tod('[{"days":[1],"start":"7:00","end":"08:00","factor":1.5}]'), 'time', 'a start without its leading zero is refused');
select is(pg_temp.tod('[{"days":[1],"start":"07:00","end":"08:00:00","factor":1.5}]'), 'time', 'an end with seconds is refused');
select is(pg_temp.tod('[{"days":[1],"start":"24:00","end":"24:00","factor":1.5}]'), 'time', '24:00 is an end only');
select is(pg_temp.tod('[{"days":[1],"start":"09:00","end":"08:00","factor":1.5}]'), 'start_before_end', 'a start after its end is refused');
select is(pg_temp.tod('[{"days":[1],"start":"08:00","end":"08:00","factor":1.5}]'), 'start_before_end', 'an empty window is refused');
select is(pg_temp.tod('[{"days":[1,1.0000000000000000001],"start":"07:00","end":"08:00","factor":1.5}]'), 'days',
  'a day named twice is refused as the reader reads it (nearest double)');
-- overlap
select is(pg_temp.tod('[{"days":[1,2],"start":"07:00","end":"09:00","factor":1.5},{"days":[2,3],"start":"08:00","end":"10:00","factor":1.4}]'),
  'overlap', 'two windows sharing a day and an hour are refused');
select is(pg_temp.tod('[{"days":[1],"start":"00:00","end":"24:00","factor":1.5},{"days":[1],"start":"23:00","end":"23:30","factor":1.4}]'),
  'overlap', 'a window inside a whole-day one is refused');
select is(
  pg_temp.tod(format('[%s]', (select string_agg('{"days":[1],"start":"00:00","end":"01:00","factor":1.5}', ',') from generate_series(1, 25)))),
  'max_windows', 'more than 24 windows are refused (before the overlap check)');
-- the good ones
select is(pg_temp.tod('[{"days":[1],"start":"07:00","end":"08:00","factor":1.5},{"days":[1.0000000000000000001],"start":"07:00","end":"08:00","factor":2.9}]'),
  'overlap', 'two windows on one day written two ways overlap (the reader would take the first)');
select is(pg_temp.tod('[{"days":[1,2],"start":"07:00","end":"09:00","factor":1.5},{"days":[1,2],"start":"09:00","end":"24:00","factor":1.2},{"days":[3],"start":"08:00","end":"10:00","factor":1.4}]', '1.00'),
  'saved 2', 'adjacent windows, other days at the same hours, an end of 24:00 and an otherwise of 1.00 save');
select is(pg_temp.tod('[]', '3.00'), 'saved 3', 'an empty list with an otherwise of 3.00 saves');
select is(
  pg_temp.tod(format('[%s]', (select string_agg(format('{"days":[1],"start":"%s:00","end":"%s:30","factor":1.5}', lpad(g::text, 2, '0'), lpad(g::text, 2, '0')), ',')
    from generate_series(0, 23) as g))),
  'saved 4', 'exactly 24 windows save');
select is(pg_temp.run_as('ADM', $$select public.admin_update_settings('[{"key":"eta.tod_factors","value":{"windows":[],"otherwise":1.05},"expected_version":4}]', 'matrix check of the settings rules')$$) -> 0 ->> 'version',
  '5', 'a table saved here is read by the reader: the version moved');
select is(private.tod_factor('2026-10-06 07:20+03'), 1.05::numeric, 'private.tod_factor reads the saved table');

-- 3. trip.local_time_window.
select is(pg_temp.try('trip.local_time_window', '{}'), 'shape', 'an empty window is refused (it would switch the readers'' guard off)');
select is(pg_temp.try('trip.local_time_window', '{"start":"05:00"}'), 'shape', 'a window without its end is refused');
select is(pg_temp.try('trip.local_time_window', '{"start":"05:00","end":"22:59","x":1}'), 'shape', 'an extra field is refused');
select is(pg_temp.try('trip.local_time_window', '{"start":5,"end":"22:59"}'), 'time', 'a start that is a number is refused');
select is(pg_temp.try('trip.local_time_window', '{"start":"5:00","end":"22:59"}'), 'time', 'a start without its leading zero is refused');
select is(pg_temp.try('trip.local_time_window', '{"start":"05:00","end":"24:00"}'), 'time', '24:00 is not a time of day here (the readers cast it to time)');
select is(pg_temp.try('trip.local_time_window', '{"start":"22:00","end":"06:00"}'), 'start_before_end', 'a start after its end is refused');
select is(pg_temp.try('trip.local_time_window', '{"start":"06:00","end":"23:30"}'), 'within_0500_2259',
  'a window wider than 05:00-22:59 is refused (the series and pin CHECKs hard-wire it)');
select is(pg_temp.try('trip.local_time_window', '{"start":"04:59","end":"20:00"}'), 'within_0500_2259', 'a start before 05:00 is refused');
select is(pg_temp.try('trip.local_time_window', '{"start":"06:00","end":"23:00"}'), 'within_0500_2259', 'an end after 22:59 is refused');
select is(pg_temp.try('trip.local_time_window', '{"start":"06:00","end":"21:30"}'), 'saved 2', 'a narrower window saves');
select is(pg_temp.try('trip.local_time_window', '{"start":"05:00","end":"22:59"}'), 'saved 3', 'and the full one again');

-- 4. notify.quiet_hours: an end before the start wraps midnight.
select is(pg_temp.try('notify.quiet_hours', '{}'), 'shape', 'empty quiet hours are refused');
select is(pg_temp.try('notify.quiet_hours', '{"start":"22:00","end":"07:00"}'), 'shape', 'quiet hours without low_priority_only are refused');
select is(pg_temp.try('notify.quiet_hours', '{"start":"22:00","end":"07:00","low_priority_only":"yes"}'), 'shape', 'low_priority_only must be a boolean');
select is(pg_temp.try('notify.quiet_hours', '{"start":"22:00","end":"7am","low_priority_only":true}'), 'time', 'an end that is not HH:MM is refused');
select is(pg_temp.try('notify.quiet_hours', '{"start":"22:00","end":"22:00","low_priority_only":true}'), 'start_differs_from_end', 'equal times are refused (no quiet period)');
select is(pg_temp.try('notify.quiet_hours', '{"start":"23:00","end":"06:30","low_priority_only":false}'), 'low_priority_only_true',
  'low_priority_only = false is refused (no reader honours it)');
select is(pg_temp.try('notify.quiet_hours', '{"start":"23:00","end":"06:30","low_priority_only":true}'), 'saved 2', 'a window across midnight saves');
select is(pg_temp.try('notify.quiet_hours', '{"start":"01:00","end":"05:00","low_priority_only":true}'), 'saved 3', 'a window inside one day saves');

-- 5. trip.pin_distance_km.
select is(pg_temp.try('trip.pin_distance_km', '{}'), 'shape', 'an empty distance is refused');
select is(pg_temp.try('trip.pin_distance_km', '{"min":"1","max":100}'), 'shape', 'a bound that is a string is refused');
select is(pg_temp.try('trip.pin_distance_km', '{"min":1,"max":100,"x":1}'), 'shape', 'an extra field is refused');
select is(pg_temp.try('trip.pin_distance_km', '{"min":50,"max":50}'), 'range', 'min equal to max is refused');
select is(pg_temp.try('trip.pin_distance_km', '{"min":0,"max":50}'), 'range', 'a minimum under 1 km is refused (03 §1.6)');
select is(pg_temp.try('trip.pin_distance_km', '{"min":1,"max":100.01}'), 'range', 'a maximum over 100 km is refused');
select is(pg_temp.try('trip.pin_distance_km', '{"min":1,"max":50.123}'), 'range', 'three decimals are refused');
select is(pg_temp.try('trip.pin_distance_km', '{"min":2,"max":100}'), 'saved 2', 'the widest range of the design saves');
select is(pg_temp.try('trip.pin_distance_km', '{"min":1.5,"max":40.25}'), 'saved 3', 'two decimals save');


-- 6. The production-only refusals (06 §9.10): app.env is the database setting deploy.sh writes (01 §8).
select is(pg_temp.try('profile', '"demo"'), 'saved 2', 'profile = demo saves outside production (no app.env set)');
select is(pg_temp.try('profile', '"standard"'), 'saved 3', 'and back');
select set_config('app.env', 'staging', true);
select is(pg_temp.try('profile', '"demo"'), 'saved 4', 'profile = demo saves on staging');
select is(pg_temp.try('profile', '"standard"'), 'saved 5', 'and back on staging');
select set_config('app.env', 'production', true);
select is(pg_temp.try('profile', '"demo"'), 'non_production_only', 'profile = demo is refused in production');
select is(pg_temp.try('auth.provider', '"keycloak"'), 'non_production_only', 'auth.provider = keycloak is refused in production');
select is(pg_temp.try('auth.provider', '"azure"'), 'saved 2', 'auth.provider = azure saves in production');
select is(pg_temp.try('support.contact_email', '""'), 'non_production_only', 'an empty support contact is refused in production');
select is(pg_temp.try('support.contact_email', '"help@usj.test"'), 'saved 2', 'a support contact saves in production');
select is(pg_temp.try('support.contact_email', '"not an address"'), 'email', 'the e-mail rule still holds in production');
select set_config('app.env', ' Production ', true);
select is(pg_temp.try('profile', '"demo"'), 'non_production_only', 'the production check ignores case and spaces');
select set_config('app.env', 'development', true);
select is(pg_temp.try('auth.provider', '"keycloak"'), 'saved 3', 'auth.provider = keycloak saves in development');
select is(pg_temp.try('support.contact_email', '""'), 'saved 3', 'an empty support contact saves in development');

-- 7. admin_settings_history (06 §10).
select is(pg_temp.hist('request.note_max_chars'), '[]'::jsonb, 'a key never saved through the console has no history');
select is(pg_temp.try('request.note_max_chars', '150'), 'saved 2', 'a save');
select is(pg_temp.try('request.note_max_chars', '200'), 'saved 3', 'and another');
select is(
  (select jsonb_agg(e - 'at') from jsonb_array_elements(pg_temp.hist('request.note_max_chars')) as e),
  '[{"version":3,"old":150,"new":200,"reason":"matrix check of the settings rules"},{"version":2,"old":200,"new":150,"reason":"matrix check of the settings rules"}]'::jsonb,
  'the history lists the versions newest first with old, new and the reason');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(pg_temp.hist('request.note_max_chars') -> 0) as k),
  array['at', 'new', 'old', 'reason', 'version'], 'a row names no staff member');
select is(
  (select e ->> 'new' from jsonb_array_elements(pg_temp.hist('support.contact_email')) as e where e ->> 'version' = '2'),
  'withheld', 'a withheld value stays withheld');
select is(pg_temp.hist('no.such_key') ->> 'message', 'not_found', 'an unknown key is not_found');
select is(pg_temp.run_as('ADM', 'select public.admin_settings_history(null)') ->> 'message', 'not_found', 'so is a null key');
select is(pg_temp.hist('app.maintenance'), '[]'::jsonb, 'another key''s saves are not in this one''s history');
select lives_ok($$
  select private.audit(null, 'settings.update', 'setting', 'app.maintenance',
    jsonb_build_object('key', 'app.maintenance', 'old', (g % 2 = 0), 'new', (g % 2 = 1), 'version', g + 1),
    'seeded history row for the cap')
  from generate_series(1, 105) as g$$, '105 rows of one key are written');
select is(jsonb_array_length(pg_temp.hist('app.maintenance')), 100, 'the history holds the 100 newest rows');
select is(pg_temp.hist('app.maintenance') -> 0 ->> 'version', '106', 'newest first');
select is(pg_temp.run_as('MOD', $$select public.admin_settings_history('app.maintenance')$$) ->> 'message', 'forbidden', 'a moderator reads no history');
select is(pg_temp.run_as('U-UNR', $$select public.admin_settings_history('app.maintenance')$$) ->> 'message', 'forbidden', 'a member reads no history');
select is(pg_temp.run_as('ADM', $$select public.admin_settings_history('app.maintenance')$$, true) ->> 'message', 'mfa_required', 'aal1 is refused');
select is(pg_temp.run_as('anon', $$select public.admin_settings_history('app.maintenance')$$) ->> 'state', '42501', 'anon cannot execute it');
create temp table audit_before as select count(*) as n from private.audit_log;
grant select on audit_before to authenticated;
select is(pg_temp.hist('app.maintenance') -> 99 ->> 'version', '7', 'the oldest 5 of 105 rows are dropped');
select is(
  (select jsonb_array_length(pg_temp.hist('app.maintenance'))), 100, 'a read of the history');
select is((select count(*) from private.audit_log), (select n from audit_before), 'reads of the history write no audit row at all');
select lives_ok($$
  select private.audit(null, 'settings.update', 'setting', 'request.ttl',
    jsonb_build_object('key', 'request.ttl', 'old', 12, 'new', 6, 'version', 99), 'a row of another key')$$, 'a row of another key');
select is(jsonb_array_length(pg_temp.hist('app.maintenance')), 100, 'a row of another key stays out');
select is(pg_temp.hist('request.ttl') -> 0 ->> 'version', '99', 'and is in its own');

select * from finish();
rollback;
