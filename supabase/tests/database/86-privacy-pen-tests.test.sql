-- B43: the privacy checks of 08 §25.4 by name, as far as the database holds them.
--   PT-PRIV-01  export completeness: every table of ours is read by the export, or is listed here as left out;
--               and each member's attestations and pins are in theirs (the other sections are 52-export-account's
--               and, for consents, PT-PRIV-04 below).
--   PT-PRIV-03  a retention run: one nightly run of the job, checking the exports, chat, counters and keys
--               sub-steps. The 12-month removal of member ids, in the same run, is 82's; other rows of 08 §20.7 have no
--               job yet. Each boundary is 78's and 81's, and
--               the removal of expired export rows and of ended sessions' SSO rows is proven in 78 only.
--   PT-PRIV-04  consent withdrawal: what the server does after each optional consent in use today is withdrawn
--               (wallet_terms comes with X6).
-- Fictitious people only (the personas of 08 §7.1); everything rolls back.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(17);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- PT-PRIV-01. Every table we own, so that no new one goes unnoticed whatever its columns are called.
create function pg_temp.own_tables() returns setof text
language sql stable as $$
  select n.nspname || '.' || c.relname from pg_catalog.pg_class as c
  join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private', 'svc', 'wallet') and c.relkind in ('r', 'p')
$$;
-- What the export's own code reads.
create function pg_temp.export_source() returns text
language sql stable as $$
  select string_agg(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), ' ') from pg_catalog.pg_proc as p
  join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname in ('export_data', 'export_disputes', 'export_notification_ctx')
$$;

select ok((select count(*) from pg_temp.own_tables()) > 40, 'the catalogue query finds the tables (not an empty pass)');
-- Left out, none of them in 08 §20.10's list of contents. About a person, or about what a person did:
--   session_sso, idempotency_keys     sign-in and replay bookkeeping
--   notification_outbox, push_tokens  the delivery copy of a notification, and device tokens
--   route_quotes                      route calculations, with the points used
--   data_exports                      the export requests themselves
--   storage_deletions                 object names waiting for their deletion
--   rate_limit_counters               how often a member did something, by member id
--   pickup_codes                      a booking's boarding code
--   banned_subjects                   the one-way fingerprint of a banned identity
--   app_settings, holidays, legal_documents  who of the staff wrote a setting or a text
--   fuel_prices, electricity_prices, fx_rates  who of the staff decided a price (set null with their account)
--   pricing_settings                  who of the staff wrote a version of the price rules (set null with their account)
--   series_trip_times                 the Beirut wall time of a weekly trip's own departure and latest arrival,
--                                     which the export gives in 'trips' as instants; the two differ only after a
--                                     clock-rule change, until dst-reanchor moves the trip (or while it cannot)
--   audit_checkpoints, audit_bridges  the audit log's own chain: row numbers and hashes, no person
--   wallet_accounts, wallet_journals, wallet_ledger, wallet_holds  no member can have a row yet (B82: nothing places a
--                                     hold); the export reads them in the part that first gives a member an account
-- Not about a person: canary, job_runs, faculties, places, place_names (public town names). route_cache holds routes
-- between curated places, with no member id (04 §3.3.5); impact_steps holds a semester and a day (02 §6.11.7).
select set_eq(
  $$ select t from pg_temp.own_tables() as t
     where pg_temp.export_source() !~ (replace(t, '.', '\.') || '\M') $$,
  array['private.session_sso', 'private.idempotency_keys', 'private.notification_outbox', 'private.route_quotes',
    'public.push_tokens', 'public.data_exports', 'private.storage_deletions', 'private.rate_limit_counters', 'private.pickup_codes',
    'private.banned_subjects', 'public.app_settings', 'public.holidays', 'public.legal_documents',
    'private.series_trip_times',
    'private.canary', 'private.job_runs', 'private.host_status', 'private.route_cache', 'private.impact_steps', 'public.faculties', 'public.places', 'private.place_names',
    'public.fuel_prices', 'public.electricity_prices', 'public.fx_rates', 'public.pricing_settings',
    'private.audit_checkpoints', 'private.audit_bridges',
    'wallet.wallet_accounts', 'wallet.wallet_journals', 'wallet.wallet_ledger', 'wallet.wallet_holds'],
  'PT-PRIV-01: every table of ours is read by the export or listed here; a new one must be added to one of the two');
select ok((select count(*) from public.attestations) > 0 and (select count(*) from public.passenger_requests) > 0,
  'set-up: the fixtures hold attestations and pins');
select is((select count(*) from tests.personas as p where p.user_id is not null and (
    jsonb_array_length(private.export_data(p.user_id) -> 'attestations')
      is distinct from (select count(*) from public.attestations as a where a.user_id = p.user_id)
    or jsonb_array_length(private.export_data(p.user_id) -> 'pins')
      is distinct from (select count(*) from public.passenger_requests as q where q.passenger_id = p.user_id))),
  0::bigint, 'PT-PRIV-01: every member''s attestations and pins are in their export');

-- PT-PRIV-03. One run of the nightly job, 90 days on: something of each sub-step checked here is due.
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
select is((select coalesce(error, 'none') from private.job_runs where job = 'privacy-retention' order by id desc limit 1),
  'none',
  'PT-PRIV-03: no sub-step failed');
select is((select count(*) from public.data_exports where status = 'ready'), 0::bigint,
  'PT-PRIV-03: no export stays downloadable past its time');
select results_eq('select id::text from public.conversations order by id',
  array['a3500000-0000-4000-8000-000000000001'],
  'PT-PRIV-03: only the chat an open report and contest name outlives 30 days after its trip');
select is((select count(*) from private.rate_limit_counters) + (select count(*) from private.idempotency_keys),
  0::bigint, 'PT-PRIV-03: old counters and keys are gone');
select is(private.job_privacy_retention(now() + interval '90 days'), 0, 'PT-PRIV-03: a second run changes nothing');
select is((select count(*) from cron.job where jobname = 'privacy-retention' and active
  and command = 'select private.job_privacy_retention(now())'), 1::bigint,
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
