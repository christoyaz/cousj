-- B23: every host has the faculty list, so a new member can finish "About you" (02 S0-124b: faculty and campus are
-- required there). The rows come from a migration, not from seed.sql, which no deployed host loads. The fixtures
-- replace the list with their own, so the seeded rows are kept aside first and put back. Everything rolls back.
begin;
create temp table seeded as select * from public.faculties;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(4);
set local search_path = "$user", public, extensions;

select is((select count(*) from seeded), 39::bigint, 'the migrations alone give the 39 faculties and services');
select is((select count(*) from seeded as s where s.active), 39::bigint, 'all open');

insert into public.faculties select * from seeded;
create function pg_temp.result_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  execute p_sql into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v;
end;
$$;
select ok(pg_temp.result_as('U-DRV', 'select public.list_faculties()')::text like '%"ESIB"%',
  'a member is offered them');
select lives_ok(
  $q$select pg_temp.result_as('U-DRV', 'select public.update_my_profile(''ESIB'', (select c.id from public.campuses as c where c.code = ''CST''))')$q$,
  'and one of them is saved, which is what Continue sends');
select * from finish();
rollback;
