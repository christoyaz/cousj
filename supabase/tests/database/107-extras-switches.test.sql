-- B97: the X7 extras that are built may be switched from the console (design 03 §1.6; 06 §9.10): each ships editable
-- and still off, and only an admin turns it on or off. Group chat, instant booking and
-- saved rides stay read-only until what they owe is done. B64's features.live_traffic switches the same way. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(8);
set local search_path = "$user", public, extensions;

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
create function pg_temp.switch(p_value boolean, p_version int) returns text
language sql as $$
  select pg_catalog.format(
    'select public.admin_update_settings(%L::jsonb, %L)',
    (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', k, 'value', p_value, 'expected_version', p_version))
     from pg_catalog.unnest(array['features.admin_stats', 'features.live_traffic', 'features.notification_preferences', 'features.offline_card', 'features.place_search']) as k),
    'the extras gate is signed off')
$$;
create function pg_temp.on_count() returns int
language sql as $$
  select count(*)::int from public.app_settings as s
  where s.key in ('features.admin_stats', 'features.live_traffic', 'features.notification_preferences', 'features.offline_card', 'features.place_search') and s.value = 'true'::jsonb
$$;

select is(
  (select count(*)::int from public.app_settings as s
   where s.key in ('features.admin_stats', 'features.live_traffic', 'features.notification_preferences', 'features.offline_card', 'features.place_search')
     and s.editable and s.value = 'false'::jsonb and s.version = 1 and s.visibility = 'member'),
  5, 'the five ship editable, still off, at version 1 (06 §9.10)');
select is(
  (select count(*)::int from public.app_settings as s
   where s.key in ('features.group_chat', 'features.instant_booking', 'features.saved_searches') and not s.editable and s.value = 'false'::jsonb),
  3, 'group chat, instant booking and saved rides stay read-only and off');
select is(pg_temp.run_as('MOD', pg_temp.switch(true, 1)), 'PT403:forbidden', 'a moderator may not turn them on');
select is(pg_temp.on_count(), 0, 'all still off');
select is(pg_temp.run_as('ADM', pg_temp.switch(true, 1)), 'ok', 'an admin turns them on');
select is(pg_temp.on_count(), 5, 'all five are on');
select is(pg_temp.run_as('ADM', pg_temp.switch(false, 2)), 'ok', 'and off again');
select is(pg_temp.on_count(), 0, 'all five are off');

select * from finish();
rollback;
