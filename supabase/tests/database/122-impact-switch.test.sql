-- B72: "Your impact" has its own switch, features.impact (the student, 31 Dec 2026): it opens without seat prices, and
-- the price switch alone opens nothing of it. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(8);
set local search_path = "$user", public, extensions;

-- One statement as a persona (aal2 for ADM): 'ok', or '<SQLSTATE>:<message>'. The owner again afterwards.
create function pg_temp.run_as(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v_out text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v_out;
    v_out := coalesce(v_out, 'ok');
  exception when others then
    v_out := sqlstate || ':' || sqlerrm;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v_out;
end;
$$;

select is(
  (select to_jsonb(r) from (
     select s.value, s.editable, s.version, s.visibility::text as visibility, s.phase
     from public.app_settings as s where s.key = 'features.impact') as r),
  '{"value": false, "editable": true, "version": 1, "visibility": "member", "phase": "X3"}'::jsonb,
  'features.impact ships off, editable, for members to read');

update public.app_settings set value = 'true' where key = 'features.pricing';
select is(pg_temp.run_as('U-ACC', 'select public.get_impact_summary()::text')::jsonb,
  '{"mine": null, "community": null, "counterfactual": null}'::jsonb, 'prices on, impact off: no figures');
select matches(pg_temp.run_as('U-ACC', $q$select public.set_commute_counterfactual('drive_alone')::text$q$),
  '^PT400:invalid_input', 'prices on, impact off: no commute answer is taken');
update public.app_settings set value = 'false' where key = 'features.pricing';

select is(
  pg_temp.run_as('ADM', $q$select public.admin_update_settings(
    '[{"key":"features.impact","value":true,"expected_version":1}]'::jsonb, 'the savings words are published')::text$q$)
    !~ '^PT', true, 'an admin turns impact on');
select is(private.feature('impact'), true, 'impact is on');
select is(private.feature('pricing'), false, 'and prices stay off');
select is(pg_temp.run_as('U-ACC', $q$select public.set_commute_counterfactual('drive_alone')::text$q$) !~ '^PT', true,
  'the commute answer is taken with prices off');
select is(pg_temp.run_as('U-ACC', 'select public.get_impact_summary()::text')::jsonb ->> 'counterfactual',
  'drive_alone', 'the summary answers with prices off');

select * from finish();
rollback;
