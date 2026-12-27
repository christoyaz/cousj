-- B82 part 1, extra X6 (design 02 §6.12.1-§6.12.3; 03 §3.19; 08 §10.3): the test wallet's ledger. Double entry,
-- append-only, hash-chained, never overdrawn, and out of every client's reach. Pretend money only (MockWallet).
-- Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(43);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.acct(p_code text, p_kind text) returns uuid
language sql volatile as $$
  select private.wallet_account(case when p_code is null then null else pg_temp.uid(p_code) end,
    p_kind::public.wallet_account_kind)
$$;
create function pg_temp.balance(p_code text, p_kind text) returns bigint
language sql volatile as $$
  select a.balance_minor from wallet.wallet_accounts as a where a.id = pg_temp.acct(p_code, p_kind)
$$;
create function pg_temp.legs(p_from uuid, p_to uuid, p_amount bigint) returns jsonb
language sql immutable as $$
  select jsonb_build_array(jsonb_build_object('account', p_from, 'amount', -p_amount),
    jsonb_build_object('account', p_to, 'amount', p_amount))
$$;
create function pg_temp.topup(p_key text, p_code text, p_amount bigint) returns uuid
language sql volatile as $$
  select private.post_journal('topup_credit', p_key, 'topup', 'b8200000-0000-4000-8000-000000000001',
    pg_temp.legs(pg_temp.acct(null, 'ext_topup_clearing'), pg_temp.acct(p_code, 'user_available'), p_amount))
$$;
create function pg_temp.breaks() returns text
language sql volatile as $$
  select coalesce(string_agg(distinct b.rule, ',' order by b.rule), '') from private.wallet_invariant_breaks() as b
$$;

-- Out of reach of every client role (08 AZ-1, PT-WAL-01).
select is((select count(*)::integer from pg_catalog.pg_class as c where c.relnamespace = 'wallet'::regnamespace
  and c.relkind = 'r' and c.relrowsecurity), 4, 'every wallet table enables row level security');
select is((select count(*)::integer from unnest(array['anon', 'authenticated', 'service_role']) as r (name)
  where has_schema_privilege(r.name, 'wallet', 'usage')), 0, 'no client role may use the schema');
select is((select count(*)::integer
  from unnest(array['anon', 'authenticated', 'service_role']) as r (name),
    unnest(array['wallet.wallet_accounts', 'wallet.wallet_journals', 'wallet.wallet_ledger']) as t (name),
    unnest(array['select', 'insert', 'update', 'delete', 'truncate']) as p (name)
  where has_table_privilege(r.name, t.name, p.name)), 0, 'and no client role holds any privilege on its tables');
select is((select count(*)::integer from pg_catalog.pg_proc as f
  cross join unnest(array['anon', 'authenticated', 'service_role']) as r (name)
  where (f.pronamespace = 'wallet'::regnamespace or f.pronamespace = 'private'::regnamespace
      and f.proname in ('wallet_account', 'post_journal', 'wallet_invariant_breaks', 'job_wallet_invariants'))
    and has_function_privilege(r.name, f.oid, 'execute')), 0, 'no client role may run a wallet function');

select ok((select p.prosrc ~ 'pg_advisory_xact_lock' from pg_catalog.pg_proc as p
  where p.oid = 'private.wallet_account(uuid, public.wallet_account_kind)'::regprocedure),
  'opening an account takes the ledger lock, as posting does');

-- One balanced movement.
create temporary table first_topup as select pg_temp.topup('seed:u-acc', 'U-ACC', 2000) as id;
select is(pg_temp.balance('U-ACC', 'user_available'), 2000::bigint, 'the member is credited');
select is(pg_temp.balance(null, 'ext_topup_clearing'), -2000::bigint, 'against the clearing account');
select is((select sum(l.amount_minor)::bigint from wallet.wallet_ledger as l), 0::bigint, 'the journal sums to zero');
select is(pg_temp.topup('seed:u-acc', 'U-ACC', 2000), (select id from first_topup),
  'the same key returns the first journal');
select is(pg_temp.balance('U-ACC', 'user_available'), 2000::bigint, 'and moves nothing again');
select throws_ok($$select private.post_journal('hold', 'seed:u-acc', 'booking',
    'b8200000-0000-4000-8000-000000000001', pg_temp.legs(pg_temp.acct('U-ACC', 'user_available'),
    pg_temp.acct('U-ACC', 'user_held'), 100))$$,
  'PT409', 'invalid_state', 'a key already used for another movement is refused');
select is(pg_temp.acct('U-ACC', 'user_available'), pg_temp.acct('U-ACC', 'user_available'),
  'one account per member and kind');
select isnt(pg_temp.acct('U-ACC', 'user_available'), pg_temp.acct('U-DRV', 'user_available'),
  'and each member has their own');

-- Never overdrawn, never unbalanced.
select throws_ok($$select private.post_journal('hold', 'h:1', 'booking', 'b8200000-0000-4000-8000-000000000002',
    pg_temp.legs(pg_temp.acct('U-ACC', 'user_available'), pg_temp.acct('U-ACC', 'user_held'), 2001))$$,
  '23514', null, 'a member account never goes below zero');
select is(pg_temp.balance('U-ACC', 'user_available'), 2000::bigint, 'and nothing of the refused movement stays');
select lives_ok($$select private.post_journal('hold', 'h:1', 'booking', 'b8200000-0000-4000-8000-000000000002',
    pg_temp.legs(pg_temp.acct('U-ACC', 'user_available'), pg_temp.acct('U-ACC', 'user_held'), 2000))$$,
  'the whole balance may be held');
select throws_ok($$select private.post_journal('admin_adjust', 'bad:1', 'adjustment',
    'b8200000-0000-4000-8000-000000000003', jsonb_build_array(jsonb_build_object('account',
    pg_temp.acct('U-DRV', 'user_available'), 'amount', 100)), null, 'a test')$$,
  '23514', null, 'a single leg is refused');
select throws_ok($$select private.post_journal('admin_adjust', 'bad:2', 'adjustment',
    'b8200000-0000-4000-8000-000000000003', jsonb_build_array(
    jsonb_build_object('account', pg_temp.acct(null, 'platform_suspense'), 'amount', -100),
    jsonb_build_object('account', pg_temp.acct('U-DRV', 'user_available'), 'amount', 101)), null, 'a test')$$,
  '23514', null, 'legs that do not sum to zero are refused');
select throws_ok($$select private.post_journal('admin_adjust', 'bad:3', 'adjustment',
    'b8200000-0000-4000-8000-000000000003', pg_temp.legs(pg_temp.acct(null, 'platform_suspense'),
    pg_temp.acct('U-DRV', 'user_available'), 100))$$,
  '23514', null, 'a correction needs a reason');
select throws_ok($$update wallet.wallet_accounts set balance_minor = 999999
    where kind = 'user_available'$$, 'PT403', 'forbidden', 'a balance changes only with a ledger line');
select throws_ok($$insert into wallet.wallet_accounts (owner_id, kind, balance_minor)
    values (pg_temp.uid('U-NEW'), 'user_available', 500)$$, 'PT403', 'forbidden',
  'and no account starts with money');

-- The check at commit runs as the session's own role: a member's request posts through a definer function and commits
-- as that member, who may not use the schema.
select private.post_journal('release', 'h:1:release', 'booking', 'b8200000-0000-4000-8000-000000000002',
  pg_temp.legs(pg_temp.acct('U-ACC', 'user_held'), pg_temp.acct('U-DRV', 'user_available'), 500));
set local role authenticated;
select lives_ok($$set constraints all immediate$$, 'a movement commits under a client role');
reset role;
set constraints all deferred;

-- The commit-time check stands on its own, for lines written without post_journal. The journal here is already
-- checked, so only the line's own trigger can refuse.
create temporary table suspense as select pg_temp.acct(null, 'platform_suspense') as id;
grant select on suspense, first_topup to public;
set constraints all immediate;
set constraints all deferred;
select throws_ok($q$do $d$
  begin
    insert into wallet.wallet_ledger (journal_id, account_id, amount_minor)
    select f.id, s.id, 100 from first_topup as f, suspense as s;
    set constraints all immediate;
  end $d$$q$, '23514', null, 'a lone line added to a checked journal cannot commit');
select throws_ok($q$do $d$
  begin
    insert into wallet.wallet_journals (kind, idempotency_key, ref_type, ref_id)
    values ('topup_credit', 'raw:1', 'topup', 'b8200000-0000-4000-8000-000000000005');
    set constraints all immediate;
  end $d$$q$, '23514', null, 'nor can a journal with no lines');
set constraints all immediate;
set constraints all deferred;

-- Append-only (T-WAL-03).
select throws_ok($$update wallet.wallet_ledger set amount_minor = amount_minor * 2$$, 'PT403', 'forbidden',
  'a ledger line is never updated');
select throws_ok($$delete from wallet.wallet_ledger$$, 'PT403', 'forbidden', 'nor deleted');
select throws_ok($$delete from wallet.wallet_journals$$, 'PT403', 'forbidden', 'nor is a journal');
select throws_ok($$truncate wallet.wallet_ledger$$, 'PT403', 'forbidden', 'nor truncated');
select throws_ok($$update wallet.wallet_journals set reason = 'changed'$$, 'PT403', 'forbidden',
  'a journal is never updated');

-- Who an account belongs to never changes hands, and the same key with other amounts is not the same movement.
select throws_ok($$update wallet.wallet_accounts set owner_id = pg_temp.uid('U-REQ')
    where id = pg_temp.acct('U-ACC', 'user_available')$$, 'PT403', 'forbidden', 'an account never moves to another member');
select throws_ok($$select pg_temp.topup('seed:u-acc', 'U-ACC', 500)$$, 'PT409', 'invalid_state',
  'a used key with another amount is refused');
select set_config('cousj.retention_job', 'on', true);
select throws_ok($$delete from wallet.wallet_ledger$$, 'PT403', 'forbidden', 'the retention job may not remove a line either');
select set_config('cousj.retention_job', '', true);

-- A closed account takes no more money.
create temporary table closed as select pg_temp.acct('U-REQ', 'user_available') as id;
update wallet.wallet_accounts set closed_at = now() where id = (select id from closed);
select throws_ok($$select private.post_journal('topup_credit', 'closed:1', 'topup',
    'b8200000-0000-4000-8000-000000000004', pg_temp.legs(pg_temp.acct(null, 'ext_topup_clearing'),
    (select id from wallet.wallet_accounts where owner_id = pg_temp.uid('U-REQ') and kind = 'user_available'), 100))$$,
  'PT409', 'invalid_state', 'a closed account is refused');

-- The daily checks (T-WAL-04, T-WAL-05).
-- What is still on hold here has no hold row, so it goes back first.
select private.post_journal('hold_return', 'h:1:return', 'booking', 'b8200000-0000-4000-8000-000000000002',
  pg_temp.legs(pg_temp.acct('U-ACC', 'user_held'), pg_temp.acct('U-ACC', 'user_available'), 1500));
select is(pg_temp.breaks(), '', 'an honest ledger has no break');
select is(private.job_wallet_invariants(), 0, 'the job finds nothing');
select is((select r.error from private.job_runs as r where r.job = 'wallet-invariants' order by r.id desc limit 1),
  null, 'and records a clean run');
select results_eq($$select j.schedule, j.active from cron.job as j where j.jobname = 'wallet-invariants'$$,
  $$values ('20 1 * * *'::text, true)$$, 'it runs every night');
set local session_replication_role = replica;
update wallet.wallet_journals set created_at = created_at - interval '1 day' where idempotency_key = 'h:1';
set local session_replication_role = origin;
select matches(pg_temp.breaks(), 'chain_row_hash', 'a redated journal is found');
set local session_replication_role = replica;
update wallet.wallet_journals set created_at = created_at + interval '1 day' where idempotency_key = 'h:1';
-- A balanced pair slipped into an old journal, hashes and balances kept right.
insert into wallet.wallet_ledger (journal_id, account_id, amount_minor, prev_hash, row_hash, created_at)
select f.id, s.id, x.amount, '\x00', '\x00', now() + interval '1 minute'
from first_topup as f, suspense as s, (values (1), (-1)) as x (amount);
set local session_replication_role = origin;
select matches(pg_temp.breaks(), 'late_line', 'a line added to a journal later is found');
set local session_replication_role = replica;
delete from wallet.wallet_ledger where account_id = (select id from suspense);
set local session_replication_role = origin;
set local session_replication_role = replica;
update wallet.wallet_ledger set amount_minor = amount_minor + 1
where id = (select min(l.id) from wallet.wallet_ledger as l);
set local session_replication_role = origin;
select is(pg_temp.breaks(), 'balance_mismatch,chain_row_hash,journal_unbalanced',
  'a line changed by the owner is found three ways');
set local session_replication_role = replica;
delete from wallet.wallet_ledger where id = (select min(l.id) from wallet.wallet_ledger as l);
set local session_replication_role = origin;
select matches(pg_temp.breaks(), 'chain_link', 'a removed line breaks the chain');
select cmp_ok(private.job_wallet_invariants(), '>', 0, 'the job counts the breaks');
select matches((select r.error from private.job_runs as r where r.job = 'wallet-invariants'
  order by r.id desc limit 1), '^breaks: [0-9]+$', 'and records them as a failed run');

select * from finish();
rollback;
