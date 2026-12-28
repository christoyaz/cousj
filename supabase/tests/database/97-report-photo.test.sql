-- B59 (06 §9.3, X1-9's moderator branch): staff read the photo a report kept. Fictitious rows only; rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(11);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.run(p_as text, p_sql text) returns text
language plpgsql as $$
declare
  v text;
begin
  begin
    perform tests.authenticate_as(p_as);
    execute p_sql into v;
  exception when others then
    v := sqlerrm;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

update public.app_settings set value = 'true' where key = 'features.photos';
select pg_temp.uid('U-DRV') || '/b5900000-0000-4000-8000-000000000001.jpg' as photo \gset
update public.profiles set avatar_path = :'photo' where id = pg_temp.uid('U-DRV');
select pg_temp.run('U-ACC', format('select public.create_report(%L, %L, %L, %L) ->> %L', 'member',
  pg_temp.uid('U-DRV'), 'fake_identity', 'profile', 'report_id')) as report \gset
update public.profiles set avatar_path = null where id = pg_temp.uid('U-DRV');
select format('select public.admin_get_report_photo(%L)', :'report') as ask \gset

select is(pg_temp.run('MOD', :'ask'), :'photo', 'a moderator reads the photo the report kept, removed since');
select is((select count(*)::int from private.audit_log where action = 'report.view' and entity_id = :'report'), 1,
  'and the read is audited');
select is((select actor_id from private.audit_log where action = 'report.view' and entity_id = :'report'),
  pg_temp.uid('MOD'), 'in the moderator''s name');
select is(pg_temp.run('U-ACC', :'ask'), 'forbidden', 'never a member, the reporter included');
select is(pg_temp.run('MOD', 'select public.admin_get_report_photo(gen_random_uuid())'), 'not_found', 'unknown report');
update public.reports set reporter_id = pg_temp.uid('MOD') where id = :'report';
select is(pg_temp.run('MOD', :'ask'), 'not_found', 'never a party to the report');
select is(pg_temp.run('ADM', :'ask'), :'photo', 'an admin who is not one reads it');
set local session_replication_role = replica; -- evidence is frozen otherwise
update public.reports set evidence = evidence - 'photo_path' where id = :'report';
set local session_replication_role = origin;
select is(pg_temp.run('ADM', :'ask'), null, 'a report that kept no photo has none');
select is((select count(*)::int from private.audit_log where action = 'report.view' and entity_id = :'report'
  and actor_id = pg_temp.uid('ADM')), 1, 'and nothing is audited for it');
update public.reports set status = 'dismissed', closed_at = now() where id = :'report';
select is(pg_temp.run('ADM', :'ask'), 'invalid_state', 'not once the report is closed');
update public.app_settings set value = 'false' where key = 'features.photos';
select is(pg_temp.run('ADM', :'ask'), 'invalid_input', 'off with the photos');

select * from finish();
rollback;
