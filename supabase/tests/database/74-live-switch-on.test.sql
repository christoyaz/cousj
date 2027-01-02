-- B38a, the privacy kill switch is on (design 03 §1.6, §3.16; 06 §9.10; 08 L-5): features.live_location is true and
-- editable as shipped, so sharing works for everyone and an admin can still turn it off from the console, which ends
-- every active session at once with switched_off. LS1 is T1's active session (fixture); U-DRV drives T1, U-ACC holds a
-- confirmed seat. The flag is read as shipped by the migration, never set by this file before the first cases.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(20);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- One statement as a persona (aal2 for MOD and ADM): 'ok', or '<SQLSTATE>:<message>'. The owner again afterwards.
create function pg_temp.run_as(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql;
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    return 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v_state || ':' || v_message;
end;
$$;
-- admin_update_settings as ADM for the flag, with a ready reason.
create function pg_temp.save_flag(p_value boolean, p_version integer) returns text
language sql as $$
  select pg_temp.run_as('ADM', format(
    $q$select public.admin_update_settings('[{"key":"features.live_location","value":%s,"expected_version":%s}]'::jsonb,
      'the privacy kill switch under test')$q$, case when p_value then 'true' else 'false' end, p_version))
$$;
create function pg_temp.ls1() returns text
language sql stable as $$
  select coalesce(s.end_reason::text, 'active') from public.live_sessions as s
  where s.id = 'a3a00000-0000-4000-8000-000000000001'
$$;
-- T1 running, started by the driver's tap, LS1 active for two hours (as the fixture and 52-live-ends hold it).
create function pg_temp.t1_running() returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.trips set status = 'in_progress', started_at = now(), driver_started_at = now(), seats_booked = 1,
    departure_at = now() - interval '30 minutes', latest_arrival_at = now() + interval '40 minutes',
    planned_arrival_at = now() + interval '35 minutes', window_end_at = now() + interval '100 minutes'
    where id = 'a2800000-0000-4000-8000-000000000001';
  update public.live_sessions set ended_at = null, end_reason = null, started_at = now(),
    expires_at = now() + interval '2 hours' where id = 'a3a00000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end;
$$;

-- 1. As shipped: on, editable, a member-visible boolean in the Core group, the one features row that changed.
select is(
  (select to_jsonb(r) from (
     select s.value, s.editable, s.visibility::text as visibility, s.value_schema, s.phase, s.setting_group
     from public.app_settings as s where s.key = 'features.live_location') as r),
  '{"value": true, "editable": true, "visibility": "member", "value_schema": {"type": "boolean"}, "phase": "Core",
    "setting_group": "features"}'::jsonb,
  'features.live_location is true and editable (03 §1.6, 06 §9.10)');
select is(private.feature('live_location'), true, 'private.feature reads it as on');
select is(
  (select array_agg(s.key order by s.key) from public.app_settings as s
   where s.key like 'features.%' and (s.value <> 'false'::jsonb or s.editable)),
  array['features.admin_stats', 'features.impact', 'features.live_location', 'features.live_traffic', 'features.notification_preferences', 'features.offline_card', 'features.photos',
    'features.place_search', 'features.pricing', 'features.ratings', 'features.saved_searches', 'features.urgence', 'features.vehicles'],
  'no other features.* row is on or editable (urgence since B79, ratings since B77, four X7 extras since B97, pricing since B71, live traffic since B64, cars since B57, saved rides since B91, impact since B72, photos since B58)');
select is((select s.version from public.app_settings as s where s.key = 'features.live_location'), 1,
  'the migration did not move the version (the first console save expects 1)');

-- 2. Sharing is no longer refused on the flag: the driver of a running trip gets the session already active.
select pg_temp.t1_running();
select is(pg_temp.run_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$), 'ok',
  'the driver may start sharing on a running trip');
select is((select count(*)::int from public.live_sessions where trip_id = 'a2800000-0000-4000-8000-000000000001'
    and ended_at is null), 1, 'one active session, none added');
select is(pg_temp.run_as('U-ACC', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  'PT404:not_found', 'a passenger still never learns the trip is there');

-- 3. Only an admin turns it off, with a reason and the version they saw.
select is(pg_temp.run_as('MOD', $$select public.admin_update_settings(
    '[{"key":"features.live_location","value":false,"expected_version":1}]'::jsonb, 'a moderator may not do this')$$),
  'PT403:forbidden', 'a moderator may not turn it off');
select is(pg_temp.run_as('U-DRV', $$select public.admin_update_settings(
    '[{"key":"features.live_location","value":false,"expected_version":2}]'::jsonb, 'a member may not do this')$$),
  'PT403:forbidden', 'a member may not turn it off');
select is(private.feature('live_location'), true, 'both refusals left it on');
select is(pg_temp.ls1(), 'active', 'and the session running');

-- 4. The kill switch from the console: the session ends at once with switched_off, new starts are refused.
select is(pg_temp.save_flag(false, 2), 'PT409:version_conflict', 'a save on an old version is a conflict');
select is(pg_temp.save_flag(false, 1), 'ok', 'an admin turns sharing off');
select is(private.feature('live_location'), false, 'the flag is off');
select is(pg_temp.ls1(), 'switched_off', 'LS1 ended with switched_off');
select is((select count(*)::int from public.live_sessions where ended_at is null), 0, 'no session is left active');
select is(pg_temp.run_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  'PT400:invalid_input', 'a new start is refused (not_available)');

-- 5. Turned on again: nothing that ended comes back, and the version moved once per save.
select is(pg_temp.save_flag(true, 2), 'ok', 'an admin turns sharing on again');
select is(pg_temp.ls1(), 'switched_off', 'the ended session stays ended');
select is((select s.version from public.app_settings as s where s.key = 'features.live_location'), 3,
  'the version counts the two saves');

select * from finish();
rollback;
