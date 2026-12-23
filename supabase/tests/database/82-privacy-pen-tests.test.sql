-- B43: the privacy checks of 08 §25.4 by name, as far as the database holds them.
--   PT-PRIV-01  export completeness: every table that names a person is read by the export, or is listed here as left
--               out. The contents themselves are 52-export-account's.
--   PT-PRIV-03  a retention run: one nightly run of the job, over the sub-steps built today (exports, chat,
--               counters and keys). The other rows of 08 §20.7 have no job yet. Each boundary is 78's and 81's.
--   PT-PRIV-04  consent withdrawal: what the server does after each optional consent is withdrawn.
-- Fictitious people only (the personas of 08 §7.1); everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(15);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- PT-PRIV-01. A table names a person when a column references the account tables, or is called like one that does.
create function pg_temp.person_tables() returns setof text
language sql stable as $$
  select distinct n.nspname || '.' || c.relname
  from pg_catalog.pg_class as c
  join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
  join pg_catalog.pg_attribute as a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  where n.nspname in ('public', 'private') and c.relkind in ('r', 'p')
    and (a.attname ~ '(^|_)(user_id|by|by_id|actor_id|driver_id|passenger_id|recipient_id|sender_id|member_id|owner_id|reporter_id|target_id|subject_id|rater_id|blocker_id|blocked_id)$'
      or exists (select 1 from pg_catalog.pg_constraint as k
        where k.conrelid = c.oid and k.contype = 'f' and a.attnum = any (k.conkey)
          and k.confrelid in ('public.profiles'::regclass, 'public.profile_private'::regclass, 'auth.users'::regclass)))
$$;
-- What the export's own code reads.
create function pg_temp.export_source() returns text
language sql stable as $$
  select string_agg(p.prosrc, ' ') from pg_catalog.pg_proc as p
  join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname in ('export_data', 'export_disputes', 'export_notification_ctx')
$$;

select ok((select count(*) from pg_temp.person_tables()) > 25, 'the catalogue query finds the tables (not an empty pass)');
-- Left out, none of them in 08 §20.10's list of contents:
--   session_sso, idempotency_keys     sign-in and replay bookkeeping
--   notification_outbox, push_tokens  the delivery copy of a notification, and device tokens
--   route_quotes                      route calculations, with the points used
--   data_exports                      the export requests themselves
--   app_settings, holidays, legal_documents  who of the staff wrote a setting or a text
select set_eq(
  $$ select t from pg_temp.person_tables() as t
     where pg_temp.export_source() !~ (replace(t, '.', '\.') || '\M') $$,
  array['private.session_sso', 'private.idempotency_keys', 'private.notification_outbox', 'private.route_quotes',
    'public.push_tokens', 'public.data_exports', 'public.app_settings', 'public.holidays', 'public.legal_documents'],
  'PT-PRIV-01: every other table that names a person is read by the export; a new one must be added to it or here');

-- PT-PRIV-03. One run of the nightly job, 90 days on: something of each built sub-step is due.
delete from private.rate_limit_counters; delete from private.idempotency_keys;
insert into private.rate_limit_counters (action, subject, window_start, hits)
values ('a.one@3600', 's-old', now() - interval '4 days', 1);
insert into private.idempotency_keys (user_id, key, rpc, args_hash, response)
values (pg_temp.uid('U-ACC'), 'f8200000-0000-4000-8000-000000000001', 'r', repeat('0', 64), '{}');
set local session_replication_role = replica; -- no transition writes a row straight into a late state
insert into public.data_exports (id, user_id, status, object_path, requested_at, ready_at, expires_at, next_allowed_at)
values ('f8200000-0000-4000-8000-000000000002', pg_temp.uid('U-ACC'), 'ready',
  pg_temp.uid('U-ACC')::text || '/f8200000-0000-4000-8000-000000000002.zip',
  now() - interval '1 hour', now(), now() + interval '23 hours', now() + interval '23 hours');
set local session_replication_role = origin;
select ok((select count(*) from public.conversations) > 1, 'set-up: there are chats, one of them named by a report');
select ok((select count(*) from public.data_exports where status = 'ready') > 0, 'set-up: there is a ready export');
select lives_ok($$ select private.job_privacy_retention(now() + interval '90 days') $$, 'PT-PRIV-03: the run finishes');
select is((select error from private.job_runs where job = 'privacy-retention' order by id desc limit 1), null,
  'PT-PRIV-03: no sub-step failed');
select is((select count(*) from public.data_exports where status = 'ready'), 0::bigint,
  'PT-PRIV-03: no export stays downloadable past its time');
select results_eq('select id::text from public.conversations order by id',
  array['a3500000-0000-4000-8000-000000000001'],
  'PT-PRIV-03: only the chat an open report and contest name outlives 30 days after its trip');
select is((select count(*) from private.rate_limit_counters) + (select count(*) from private.idempotency_keys),
  0::bigint, 'PT-PRIV-03: old counters and keys are gone');
select is(private.job_privacy_retention(now() + interval '90 days'), 0, 'PT-PRIV-03: a second run changes nothing');
select is((select count(*) from cron.job where jobname = 'privacy-retention' and active), 1::bigint,
  'PT-PRIV-03: and the run is scheduled');

-- PT-PRIV-04. A persona's call, as that persona.
create function pg_temp.call(p_code text, p_sql text) returns text
language plpgsql as $$
declare v text; v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_message = message_text;
    v := v_message;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.state_of(p_code text, p_purpose text) returns text
language sql as $$
  select pg_temp.call(p_code, format(
    $q$ select e ->> 'state' from jsonb_array_elements(public.list_my_consents()) as e where e ->> 'purpose' = %L $q$,
    p_purpose))
$$;

create temp table asked (purpose text, version text);
insert into asked values ('location_pin', 'location_pin@v1'), ('notifications', 'notifications@v1'),
  ('live_location', 'live_location@v2');
select pg_temp.call('U-DRV', format('select public.record_consent(%L, %L, %L)', a.purpose, a.version, x.action))
from asked as a cross join (values ('grant'), ('withdraw')) as x(action);
select results_eq(
  $$ select pg_temp.state_of('U-DRV', a.purpose) from asked as a order by a.purpose $$,
  array['withdrawn', 'withdrawn', 'withdrawn'], 'PT-PRIV-04: each withdrawn consent reads as withdrawn');
select is(pg_temp.state_of('U-DRV', 'charter'), 'granted', 'PT-PRIV-04: and nothing else is withdrawn with it');
select is(pg_temp.call('U-DRV', $$ select public.record_consent('charter', 'charter@v1', 'withdraw')::text $$),
  'invalid_input', 'PT-PRIV-04: the charter is not one that can be withdrawn');
select ok(
  (select count(*) from jsonb_array_elements(private.export_data(pg_temp.uid('U-DRV')) -> 'consents') as e
    where e ->> 'action' = 'withdraw') = 3,
  'PT-PRIV-04: the export shows all three withdrawals');
-- The effect on publishing and starting a trip is 19-publish-trip's and 48-live-sessions' (T-START-2).

select * from finish();
rollback;
