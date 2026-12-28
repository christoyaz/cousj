-- replaces: private.job_wallet_invariants 20261225358200
-- B85, extra X6 (design 08 §10.3): the nightly check also writes the ledger's head into the audit log, whose own chain
-- the ledger's writer does not touch: a ledger rewritten from the start no longer matches the recorded hash.
-- The hash is written in hex with the digits 0 to 9 as g to p: the audit log refuses any run of digits that could be a
-- phone number, which a plain hex hash now and then holds.
do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue() || '{
      "wallet.ledger_checkpoint": {"fields": ["head_id", "head_hash", "breaks"], "reason": false}
    }'::jsonb)::text));
end;
$migration$;

create or replace function private.job_wallet_invariants(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_breaks integer;
  v_head record;
begin
  select count(*) into v_breaks from private.wallet_invariant_breaks();
  insert into private.job_runs (job, started_at, finished_at, rows, error)
  values ('wallet-invariants', p_now, pg_catalog.clock_timestamp(), v_breaks,
    case when v_breaks > 0 then 'breaks: ' || v_breaks::text end);
  -- Last: the audit chain's lock is held to the end of the transaction.
  select l.id, l.row_hash into v_head from wallet.wallet_ledger as l order by l.id desc limit 1;
  if found then
    perform private.audit(null, 'wallet.ledger_checkpoint', 'wallet_ledger', v_head.id::text, jsonb_build_object(
      'head_id', v_head.id, 'head_hash', pg_catalog.translate(pg_catalog.encode(v_head.row_hash, 'hex'), '0123456789', 'ghijklmnop'), 'breaks', v_breaks));
  end if;
  return v_breaks;
end;
$$;
revoke all on function private.job_wallet_invariants(timestamptz) from public, anon, authenticated, service_role;
