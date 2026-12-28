-- B85, extra X6 (design 08 §10.3): the nightly ledger check leaves the chain's head in the audit log, so a rewritten
-- ledger no longer matches what was recorded. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(3);
set local search_path = "$user", public, extensions;

create function pg_temp.checkpoints() returns bigint
language sql volatile as $$
  select count(*) from private.audit_log as a where a.action = 'wallet.ledger_checkpoint'
$$;

select private.wallet_seed((select p.user_id from tests.personas as p where p.code = 'U-REQ'));
create temporary table before as select pg_temp.checkpoints() as n;
select private.job_wallet_invariants(now());
select is(pg_temp.checkpoints() - (select n from before), 1::bigint, 'a night with a ledger leaves one checkpoint');
create temporary table last as select a.diff from private.audit_log as a
  where a.action = 'wallet.ledger_checkpoint' order by a.id desc limit 1;
select is((select diff ->> 'head_hash' from last),
  (select translate(encode(l.row_hash, 'hex'), '0123456789', 'ghijklmnop') from wallet.wallet_ledger as l order by l.id desc limit 1),
  'with the hash of the newest line');
select is((select (diff ->> 'breaks')::integer from last), 0, 'and what the check found');

select * from finish();
rollback;
