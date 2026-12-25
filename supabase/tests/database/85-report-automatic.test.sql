-- B39 (design 08 §9.4; 06 §9.3): the two report reads say which reports the system filed itself, so the
-- console never shows one as filed by a deleted member. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(6);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

create function pg_temp.run_as(p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as('MOD', false, false);
  execute p_sql into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- An automatic report (as filter_refusal files it), one whose reporter's account has gone, and one a member filed
-- with the same word in its evidence.
insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, note, evidence)
values
  ('a8500000-0000-4000-8000-000000000001', null, 'member', pg_temp.uid('U-SUS'), 'inappropriate_message', 'chat',
   'Filed automatically.', '{"schema": 1, "automatic": true}'),
  ('a8500000-0000-4000-8000-000000000002', null, 'member', pg_temp.uid('U-REQ'), 'other', 'profile',
   'Reporter gone.', '{"schema": 1}'),
  ('a8500000-0000-4000-8000-000000000003', pg_temp.uid('U-ACC'), 'member', pg_temp.uid('U-DRV'), 'other', 'profile',
   'Member filed.', '{"schema": 1, "automatic": true}');

create function pg_temp.listed(p_id text) returns jsonb
language sql as $$
  select r -> 'automatic'
  from jsonb_array_elements(pg_temp.run_as('select public.admin_list_reports(''{}''::jsonb, null, 100)') -> 'rows') as t (r)
  where r ->> 'id' = p_id
$$;

create function pg_temp.got(p_id text) returns jsonb
language sql as $$
  select pg_temp.run_as(format('select public.admin_get_report(%L)', p_id)) -> 'automatic'
$$;

select is(pg_temp.listed('a8500000-0000-4000-8000-000000000001'), 'true'::jsonb, 'the queue marks an automatic report');
select is(pg_temp.listed('a8500000-0000-4000-8000-000000000002'), 'false'::jsonb, 'a gone reporter is not automatic');
select is(pg_temp.listed('a8500000-0000-4000-8000-000000000003'), 'false'::jsonb, 'nor is a member''s own report');
select is(pg_temp.got('a8500000-0000-4000-8000-000000000001'), 'true'::jsonb, 'the detail marks an automatic report');
select is(pg_temp.got('a8500000-0000-4000-8000-000000000002'), 'false'::jsonb, 'a gone reporter is not automatic');
select is(pg_temp.got('a8500000-0000-4000-8000-000000000003'), 'false'::jsonb, 'nor is a member''s own report');

select * from finish();
rollback;
