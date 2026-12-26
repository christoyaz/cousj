-- B77: ratings are built, so features.ratings may be turned on (design 03 §1.6; 06 §9.10): it ships editable and still
-- off, and only an admin turns it on from the console. The flag is read as shipped by the migration.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(6);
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
create function pg_temp.turn_on() returns text
language sql as $$
  select $q$select public.admin_update_settings('[{"key":"features.ratings","value":true,"expected_version":1}]'::jsonb,
    'ratings are signed off')$q$
$$;

select is(
  (select to_jsonb(r) from (
     select s.value, s.editable, s.version, s.visibility::text as visibility, s.phase
     from public.app_settings as s where s.key = 'features.ratings') as r),
  '{"value": false, "editable": true, "version": 1, "visibility": "member", "phase": "X4"}'::jsonb,
  'features.ratings ships editable, still off, at version 1 (06 §9.10)');
select is(private.feature('ratings'), false, 'ratings stay off');
select is(pg_temp.run_as('MOD', pg_temp.turn_on()), 'PT403:forbidden', 'a moderator may not turn it on');
select is(private.feature('ratings'), false, 'still off');
select is(pg_temp.run_as('ADM', pg_temp.turn_on()), 'ok', 'an admin turns it on');
select is(private.feature('ratings'), true, 'ratings are on');

select * from finish();
rollback;
