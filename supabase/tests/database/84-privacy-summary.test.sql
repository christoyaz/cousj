-- B43 (05 M58; 08 §20.7): get_privacy_summary(), the retention times "What CoUSJ keeps about you" shows. Who may
-- execute it is the generated matrix (supabase/tests/rpc/); this file proves the values and the closed account.
-- Fictitious people only (the personas of 08 §7.1); everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(7);
set local search_path = "$user", public, extensions;

create function pg_temp.summary(p_code text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
begin
  begin
    perform tests.authenticate_as(p_code);
    select public.get_privacy_summary() into v;
  exception when others then
    v := jsonb_build_object('message', sqlerrm);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

select is(pg_temp.summary('U-UNR'),
  '{"trips_months": 12, "chats_read_only_hours": 168, "chats_delete_days": 30}'::jsonb,
  'the retention times of 08 §20.7 as built');
select is(pg_temp.summary('U-SUS') ->> 'chats_delete_days', '30', 'a suspended member reads them too');
select is(pg_temp.summary('U-BAN') ->> 'chats_delete_days', '30', 'and a banned one');

update public.app_settings set value = '48' where key = 'chat.read_only_after_trip';
update public.app_settings set value = '45' where key = 'chat.purge_after_trip';
select is(pg_temp.summary('U-UNR') ->> 'chats_read_only_hours', '48', 'the read-only time follows its setting');
select is(pg_temp.summary('U-UNR') ->> 'chats_delete_days', '45', 'and the delete time follows its own');

update public.profile_private set account_status = 'deleting'
where user_id = (select user_id from tests.personas where code = 'U-UNR');
select is(pg_temp.summary('U-UNR') ->> 'message', 'account_inactive', 'closed to an account being deleted');

-- The 12 is a literal in two places: the job's cutoff and the answer must not part.
select ok(
  pg_catalog.pg_get_functiondef('private.job_pseudonymise_history(timestamptz)'::regprocedure)
    like '%interval ''' || (pg_temp.summary('U-SUS') ->> 'trips_months') || ' months''%',
  'the trips time is the pseudonymisation job''s cutoff');

select * from finish();
rollback;
