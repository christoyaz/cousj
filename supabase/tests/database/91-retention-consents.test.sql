-- B43 (design 02 §6.1.7, §10.1; 08 §20.4; T-RET-01): the consents of a deleted member go 12 Beirut calendar months after
-- the deletion, dated by the audit row `account.deleted` that svc.delete_account writes. The consents of a living member
-- stay, also of one whose deletion is only requested; so do those of a deleted member with no audit row (nothing dates
-- the deletion). Fictitious people only; everything rolls back.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(17);
set local search_path = "$user", public, extensions;
-- Another zone, with daylight saving: nothing may depend on it.
set local time zone 'Europe/Paris';

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- 2028-04-10 15:00 in Beirut; twelve months before is 2027-04-10 15:00 in Beirut.
create function pg_temp.now_() returns timestamptz language sql immutable as $$ select timestamptz '2028-04-10 12:00+00' $$;
create function pg_temp.cut() returns timestamptz language sql immutable as $$ select timestamptz '2027-04-10 12:00+00' $$;
create function pg_temp.id_(p_n integer) returns uuid language sql immutable as $$
  select ('b4391000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid
$$;
create function pg_temp.consent(p_user uuid, p_action text default 'grant') returns void language sql as $$
  insert into public.consents (user_id, purpose, action, text_version, created_at)
  values (p_user, 'charter', p_action::public.consent_action, 'charter@v1', timestamptz '2026-01-01 00:00+00')
$$;
create function pg_temp.deleted(p_user uuid, p_at timestamptz, p_action text default 'account.deleted') returns void
language sql as $$
  insert into private.audit_log (at, actor_kind, action, entity, entity_id)
  values (p_at, 'system', p_action, 'user', p_user::text)
$$;
create function pg_temp.rows_of(p_user uuid) returns bigint language sql as $$
  select count(*) from public.consents as c where c.user_id = p_user
$$;
create function pg_temp.left_() returns text language sql as $$
  select coalesce(string_agg(distinct right(c.user_id::text, 1), ' ' order by right(c.user_id::text, 1)), '')
  from public.consents as c where c.user_id::text like 'b4391000-%'
$$;

-- 1: long deleted (two rows), 2: deleted exactly 12 months ago, 3: one second less, 4: deleted today, 5: no audit row,
-- 6: an audit row of another action only.
select pg_temp.consent(pg_temp.id_(n)) from generate_series(1, 6) as n;
select pg_temp.consent(pg_temp.id_(1), 'withdraw');
select pg_temp.deleted(pg_temp.id_(1), pg_temp.cut() - interval '100 days');
select pg_temp.deleted(pg_temp.id_(2), pg_temp.cut());
select pg_temp.deleted(pg_temp.id_(3), pg_temp.cut() + interval '1 second');
select pg_temp.deleted(pg_temp.id_(4), pg_temp.now_());
select pg_temp.deleted(pg_temp.id_(6), pg_temp.cut() - interval '100 days', 'account.exported');
-- Living members: U-ACC (no audit row), U-PAST (deletion requested long ago, not completed), and U-DRV with an old
-- `account.deleted` row that should not exist: the account is there, so the rows stay.
update public.profile_private set deletion_requested_at = timestamptz '2026-01-01' where user_id = pg_temp.uid('U-PAST');
select pg_temp.deleted(pg_temp.uid('U-DRV'), pg_temp.cut() - interval '100 days');
create temporary table living as
select c.id from public.consents as c where c.user_id::text not like 'b4391000-%';

select is(private.job_retention_consents(pg_temp.now_()), 3, 'three rows are due: two of one member, one of another');
select is(pg_temp.left_(), '3 4 5 6', 'the rows gone are of members deleted 12 months ago or more');
select is((select count(*) from living as l where not exists (select 1 from public.consents as c where c.id = l.id)),
  0::bigint, 'no living member loses a row, not even one who asked for deletion long ago');
select ok(pg_temp.rows_of(pg_temp.uid('U-PAST')) > 0 and pg_temp.rows_of(pg_temp.uid('U-DRV')) > 0,
  'and those two had rows to lose');
select is(private.job_retention_consents(pg_temp.now_()), 0, 'a second run changes nothing');
select is(private.job_retention_consents(pg_temp.now_() + interval '1 second'), 1, 'the next second the third is due');
-- The table is append-only again after the step.
select throws_ok(format('delete from public.consents where user_id = %L', pg_temp.id_(5)), 'PT403', 'forbidden',
  'a delete outside the job is still refused');

-- The real deletion dates its own rows: delete U-INV, then run a year on.
insert into auth.sessions (id, user_id)
select p.session_id, p.user_id from tests.personas as p where p.code = 'U-INV' on conflict do nothing;
create temporary table gone as select pg_temp.uid('U-INV') as id;
update public.profile_private set deletion_requested_at = now() - interval '8 days' where user_id = (select id from gone);
select lives_ok('select svc.delete_account((select id from gone), now())', 'a member''s account is deleted');
select ok(pg_temp.rows_of((select id from gone)) > 0, 'the proof outlives the account');
select private.job_retention_consents(now() + interval '11 months');
select ok(pg_temp.rows_of((select id from gone)) > 0, 'and stays eleven months');
select private.job_retention_consents(now() + interval '12 months 2 days');
select is(pg_temp.rows_of((select id from gone)), 0::bigint, 'and goes after twelve');

-- The nightly job runs it.
select pg_temp.consent(pg_temp.id_(7));
select pg_temp.deleted(pg_temp.id_(7), now() - interval '13 months');
select private.job_privacy_retention(now());
select is(pg_temp.rows_of(pg_temp.id_(7)), 0::bigint, 'the nightly job deletes the old rows');
select is((select error from private.job_runs where job = 'privacy-retention' order by id desc limit 1), null,
  'with no error');

-- This step failing stops no other.
create function pg_temp.refuse() returns trigger language plpgsql as $$ begin raise exception 'planted'; end $$;
create trigger planted before delete on public.consents for each row execute function pg_temp.refuse();
select pg_temp.consent(pg_temp.id_(8));
select pg_temp.deleted(pg_temp.id_(8), now() - interval '13 months');
insert into private.rate_limit_counters (action, subject, window_start, hits)
values ('planted@60', 'b4391000', now() - interval '100 days', 1);
select lives_ok('select private.job_privacy_retention(now())', 'the job still finishes');
select is((select error from private.job_runs where job = 'privacy-retention' order by id desc limit 1),
  'retention_consents: P0001', 'and records which step failed');
select is((select count(*)::int from private.rate_limit_counters where subject = 'b4391000'), 0, 'the steps after it still ran');
select is(pg_temp.rows_of(pg_temp.id_(8)), 1::bigint, 'the failed step changed nothing');
select * from finish();
rollback;
