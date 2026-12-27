-- B82 part 1, extra X6 (design 02 §6.12.1-§6.12.3; 03 §3.19; 08 §10.2, §10.3): the test wallet's ledger. Pretend
-- money only (MockWallet). Nothing here is reachable by a client and nothing calls it yet, so no app behaviour
-- changes. The schema is not exposed by PostgREST; RLS is on with no policy as a second wall (AZ-1, AZ-2).
create schema wallet;
revoke all on schema wallet from public, anon, authenticated, service_role;

create type public.wallet_account_kind as enum ('user_available', 'user_held', 'user_withdraw_pending',
  'user_receivable', 'ext_topup_clearing', 'ext_withdraw_clearing', 'platform_suspense', 'platform_writeoff');
create type public.wallet_journal_kind as enum ('topup_credit', 'hold', 'hold_return', 'release', 'late_cancel_split',
  'no_show_capture', 'late_arrival_refund', 'withdrawal_request', 'withdrawal_complete', 'withdrawal_fail',
  'admin_adjust', 'reversal');
create type public.wallet_provider as enum ('mock');

create table wallet.wallet_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete set null,
  kind public.wallet_account_kind not null,
  currency char(3) not null default 'USD' constraint wallet_accounts_currency_chk check (currency = 'USD'),
  balance_minor bigint not null default 0,
  version bigint not null default 0,
  provider public.wallet_provider not null default 'mock',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  constraint wallet_accounts_no_overdraft check (kind not in ('user_available', 'user_held', 'user_withdraw_pending',
    'user_receivable') or balance_minor >= 0),
  -- A system account has no owner; a member's account loses its owner only once it is closed.
  constraint wallet_accounts_owner_chk check (case when kind in ('user_available', 'user_held',
    'user_withdraw_pending', 'user_receivable') then owner_id is not null or closed_at is not null
    else owner_id is null end),
  constraint wallet_accounts_closed_chk check (closed_at is null or balance_minor = 0 or kind not in
    ('user_available', 'user_held', 'user_withdraw_pending', 'user_receivable'))
);
create unique index wallet_accounts_member on wallet.wallet_accounts (owner_id, kind, currency)
  where owner_id is not null;
create unique index wallet_accounts_system on wallet.wallet_accounts (kind, currency, provider)
  where owner_id is null and closed_at is null;

create table wallet.wallet_journals (
  id uuid primary key default gen_random_uuid(),
  kind public.wallet_journal_kind not null,
  idempotency_key text not null unique constraint wallet_journals_key_chk
    check (char_length(idempotency_key) between 1 and 200),
  ref_type text not null constraint wallet_journals_ref_chk
    check (ref_type in ('booking', 'hold', 'topup', 'withdrawal', 'adjustment', 'dispute')),
  ref_id uuid not null,
  actor_id uuid, -- no foreign key: the books outlive the account; null is the system
  reason text constraint wallet_journals_reason_len check (char_length(reason) <= 500
    and private.no_personal_data(reason)),
  created_at timestamptz not null default now(),
  constraint wallet_journals_reason_chk check (kind not in ('admin_adjust', 'reversal') or reason is not null)
);

create table wallet.wallet_ledger (
  id bigint generated always as identity primary key,
  journal_id uuid not null references wallet.wallet_journals (id) on delete restrict,
  account_id uuid not null references wallet.wallet_accounts (id) on delete restrict,
  amount_minor bigint not null constraint wallet_ledger_amount_chk check (amount_minor <> 0),
  currency char(3) not null default 'USD' constraint wallet_ledger_currency_chk check (currency = 'USD'),
  prev_hash bytea not null,
  row_hash bytea not null,
  created_at timestamptz not null default now()
);
create index wallet_ledger_journal on wallet.wallet_ledger (journal_id);
create index wallet_ledger_account on wallet.wallet_ledger (account_id, id desc);

alter table wallet.wallet_accounts enable row level security;
alter table wallet.wallet_journals enable row level security;
alter table wallet.wallet_ledger enable row level security;
revoke all on wallet.wallet_accounts, wallet.wallet_journals, wallet.wallet_ledger
  from public, anon, authenticated, service_role;

-- A balance moves only with a ledger line (02 §6.12.1): apply_ledger_leg sets the transaction-local guard.
create function wallet.guard_balance() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if coalesce(current_setting('cousj.ledger_apply', true), '') <> 'on' and (
    tg_op = 'INSERT' and (new.balance_minor <> 0 or new.version <> 0)
    or tg_op = 'UPDATE' and (new.balance_minor, new.version, new.kind, new.currency)
      is distinct from (old.balance_minor, old.version, old.kind, old.currency))
    -- Never, with or without the guard: an account changes hands to nobody only (deletion), and keeps its provider.
    or tg_op = 'UPDATE' and (new.owner_id is not null and new.owner_id is distinct from old.owner_id
      or new.provider is distinct from old.provider) then
    raise exception using errcode = 'PT403', message = 'forbidden',
      detail = json_build_object('table', 'wallet.wallet_accounts', 'operation', lower(tg_op))::text,
      hint = 'errors.forbidden';
  end if;
  return new;
end;
$$;
revoke all on function wallet.guard_balance() from public, anon, authenticated, service_role;
create trigger wallet_accounts_guard before insert or update on wallet.wallet_accounts
  for each row execute function wallet.guard_balance();
create trigger wallet_accounts_touch before update on wallet.wallet_accounts
  for each row execute function private.touch_updated_at();

-- The hashed form of a line, with its journal's header, so neither can change unseen. Times are epoch
-- microseconds, so no session time zone moves the hash.
create function wallet.ledger_canonical(l wallet.wallet_ledger) returns text
language sql stable set search_path = ''
as $$
  select pg_catalog.jsonb_build_array(l.id, (extract(epoch from l.created_at) * 1000000)::bigint, l.journal_id,
    l.account_id, l.amount_minor, l.currency, j.kind, j.idempotency_key, j.ref_type, j.ref_id, j.actor_id,
    j.reason, (extract(epoch from j.created_at) * 1000000)::bigint)::text
  from wallet.wallet_journals as j where j.id = l.journal_id
$$;
revoke all on function wallet.ledger_canonical(wallet.wallet_ledger) from public, anon, authenticated, service_role;

-- 08 §10.3: row_hash = sha256(prev_hash ‖ canonical row), under a transaction lock, so id order is chain order.
create function wallet.chain_ledger_line() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_prev bytea;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wallet.wallet_ledger'));
  new.id := nextval(pg_get_serial_sequence('wallet.wallet_ledger', 'id'));
  select l.row_hash into v_prev from wallet.wallet_ledger as l order by l.id desc limit 1;
  new.prev_hash := coalesce(v_prev, decode(repeat('00', 32), 'hex'));
  new.row_hash := sha256(new.prev_hash || convert_to(wallet.ledger_canonical(new), 'UTF8'));
  return new;
end;
$$;
revoke all on function wallet.chain_ledger_line() from public, anon, authenticated, service_role;
create trigger wallet_ledger_chain before insert on wallet.wallet_ledger
  for each row execute function wallet.chain_ledger_line();

-- Adds the line to its account; the no-overdraft CHECK refuses a balance below zero.
create function wallet.apply_ledger_leg() returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform pg_catalog.set_config('cousj.ledger_apply', 'on', true);
  update wallet.wallet_accounts as a set balance_minor = a.balance_minor + new.amount_minor, version = a.version + 1
  where a.id = new.account_id and a.closed_at is null and a.currency = new.currency;
  if not found then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('account', 'closed_or_other_currency')::text, hint = 'errors.invalid_state';
  end if;
  perform pg_catalog.set_config('cousj.ledger_apply', '', true);
  return null;
end;
$$;
revoke all on function wallet.apply_ledger_leg() from public, anon, authenticated, service_role;
create trigger wallet_ledger_apply after insert on wallet.wallet_ledger
  for each row execute function wallet.apply_ledger_leg();

-- At commit: every journal has two lines or more and sums to zero. Definer, because a deferred trigger runs as the
-- session's role, which for a member's request is one that may not use this schema.
create function wallet.check_journal_balanced() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  -- From JSON, since the two tables name the journal differently.
  v_id constant uuid := coalesce(to_jsonb(new) ->> 'journal_id', to_jsonb(new) ->> 'id')::uuid;
  v_lines integer;
  v_sum numeric;
begin
  select count(*), coalesce(sum(l.amount_minor), 0) into v_lines, v_sum
  from wallet.wallet_ledger as l where l.journal_id = v_id;
  if v_lines < 2 or v_sum <> 0 then
    raise exception using errcode = '23514', message = 'invalid_state',
      detail = json_build_object('journal', v_id, 'rule', 'balanced')::text, hint = 'errors.invalid_state';
  end if;
  return null;
end;
$$;
revoke all on function wallet.check_journal_balanced() from public, anon, authenticated, service_role;
create constraint trigger wallet_journals_balanced after insert on wallet.wallet_journals
  deferrable initially deferred for each row execute function wallet.check_journal_balanced();
create constraint trigger wallet_ledger_balanced after insert on wallet.wallet_ledger
  deferrable initially deferred for each row execute function wallet.check_journal_balanced();

-- Not private.forbid_update_delete: no retention job removes a line of the books.
create function wallet.forbid_change() returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception using errcode = 'PT403', message = 'forbidden',
    detail = json_build_object('table', tg_table_schema || '.' || tg_table_name, 'operation', lower(tg_op))::text,
    hint = 'errors.forbidden';
end;
$$;
revoke all on function wallet.forbid_change() from public, anon, authenticated, service_role;
create trigger wallet_journals_append_only before update or delete on wallet.wallet_journals
  for each row execute function wallet.forbid_change();
create trigger wallet_journals_no_truncate before truncate on wallet.wallet_journals
  for each statement execute function wallet.forbid_change();
create trigger wallet_ledger_append_only before update or delete on wallet.wallet_ledger
  for each row execute function wallet.forbid_change();
create trigger wallet_ledger_no_truncate before truncate on wallet.wallet_ledger
  for each statement execute function wallet.forbid_change();

-- A member's account of one kind, or the system's (a null owner); made at first use.
create function private.wallet_account(p_owner uuid, p_kind public.wallet_account_kind) returns uuid
language plpgsql volatile set search_path = ''
as $$
declare
  v_id uuid;
begin
  select a.id into v_id from wallet.wallet_accounts as a
  where a.kind = p_kind and a.currency = 'USD' and a.owner_id is not distinct from p_owner
    and (p_owner is not null or a.closed_at is null);
  if v_id is not null then
    return v_id;
  end if;
  -- The ledger's lock before the insert: a transaction that already posted must never wait here on one that
  -- will wait for the lock (two new accounts of one kind).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wallet.wallet_ledger'));
  insert into wallet.wallet_accounts (owner_id, kind) values (p_owner, p_kind) on conflict do nothing;
  select a.id into v_id from wallet.wallet_accounts as a
  where a.kind = p_kind and a.currency = 'USD' and a.owner_id is not distinct from p_owner
    and (p_owner is not null or a.closed_at is null);
  return v_id;
end;
$$;
revoke all on function private.wallet_account(uuid, public.wallet_account_kind)
  from public, anon, authenticated, service_role;

-- 03 §3.19 "Posting": the only way money moves. p_legs is [{"account": uuid, "amount": minor units}]. The same key
-- again returns the first journal. The ledger's lock comes before any account's, so two movements never wait on
-- each other in opposite orders. A transaction that also writes the audit log posts first, then audits (both locks
-- are held to commit). An overdraft raises 23514 on wallet_accounts_no_overdraft: a caller that turns it into
-- insufficient_funds matches that constraint's name, not the code alone.
create function private.post_journal(p_kind public.wallet_journal_kind, p_key text, p_ref_type text, p_ref_id uuid,
  p_legs jsonb, p_actor uuid default null, p_reason text default null) returns uuid
language plpgsql volatile set search_path = ''
as $$
declare
  v_old wallet.wallet_journals;
  v_id uuid;
  v_lines integer;
  v_sum numeric;
begin
  -- Only READ COMMITTED sees the line the previous writer committed, so a stricter level would fork the chain.
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('isolation', current_setting('transaction_isolation'))::text,
      hint = 'errors.invalid_state';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wallet.wallet_ledger'));
  select * into v_old from wallet.wallet_journals as j where j.idempotency_key = p_key;
  if found then
    if (v_old.kind, v_old.ref_type, v_old.ref_id) is distinct from (p_kind, p_ref_type, p_ref_id)
      or exists (
        (select l.account_id, l.amount_minor from wallet.wallet_ledger as l where l.journal_id = v_old.id
          except all select (x.leg ->> 'account')::uuid, (x.leg ->> 'amount')::bigint
          from pg_catalog.jsonb_array_elements(p_legs) as x (leg))
        union all
        (select (x.leg ->> 'account')::uuid, (x.leg ->> 'amount')::bigint
          from pg_catalog.jsonb_array_elements(p_legs) as x (leg)
          except all select l.account_id, l.amount_minor from wallet.wallet_ledger as l where l.journal_id = v_old.id)
      ) then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('key', 'used')::text, hint = 'errors.invalid_state';
    end if;
    return v_old.id;
  end if;
  select count(*), coalesce(sum((x.leg ->> 'amount')::bigint), 0) into v_lines, v_sum
  from pg_catalog.jsonb_array_elements(p_legs) as x (leg);
  if v_lines < 2 or v_sum <> 0 then
    raise exception using errcode = '23514', message = 'invalid_state',
      detail = json_build_object('rule', 'balanced')::text, hint = 'errors.invalid_state';
  end if;
  perform 1 from wallet.wallet_accounts as a
  where a.id in (select (x.leg ->> 'account')::uuid from pg_catalog.jsonb_array_elements(p_legs) as x (leg))
  order by a.id for no key update;
  insert into wallet.wallet_journals (kind, idempotency_key, ref_type, ref_id, actor_id, reason)
  values (p_kind, p_key, p_ref_type, p_ref_id, p_actor, p_reason) returning id into v_id;
  -- Credits first, so an account that pays and is paid in one journal is not refused halfway.
  insert into wallet.wallet_ledger (journal_id, account_id, amount_minor)
  select v_id, (x.leg ->> 'account')::uuid, (x.leg ->> 'amount')::bigint
  from pg_catalog.jsonb_array_elements(p_legs) with ordinality as x (leg, n)
  order by (x.leg ->> 'amount')::bigint desc, x.n;
  return v_id;
end;
$$;
revoke all on function private.post_journal(public.wallet_journal_kind, text, text, uuid, jsonb, uuid, text)
  from public, anon, authenticated, service_role;

-- 08 §10.3 T-WAL-04, T-WAL-05: every way the books disagree with themselves. Empty when they are right.
create function private.wallet_invariant_breaks() returns table (rule text, ref text)
language sql stable set search_path = ''
as $$
  select 'journal_unbalanced', j.id::text
  from wallet.wallet_journals as j
  left join wallet.wallet_ledger as l on l.journal_id = j.id
  group by j.id
  having count(l.id) < 2 or sum(l.amount_minor) <> 0
  union all
  -- A journal's lines are written with it, so they carry its time.
  select 'late_line', l.id::text
  from wallet.wallet_ledger as l join wallet.wallet_journals as j on j.id = l.journal_id
  where l.created_at <> j.created_at
  union all
  select 'member_negative', a.id::text from wallet.wallet_accounts as a
  where a.kind in ('user_available', 'user_held', 'user_withdraw_pending', 'user_receivable') and a.balance_minor < 0
  union all
  select 'balance_mismatch', a.id::text
  from wallet.wallet_accounts as a
  left join wallet.wallet_ledger as l on l.account_id = a.id
  group by a.id
  having a.balance_minor <> coalesce(sum(l.amount_minor), 0)
  union all
  select 'chain_row_hash', c.id::text
  from (select l.id, l.row_hash,
      sha256(l.prev_hash || convert_to(wallet.ledger_canonical(l), 'UTF8')) as expected
    from wallet.wallet_ledger as l) as c
  where c.row_hash is distinct from c.expected
  union all
  select 'chain_link', c.id::text
  from (select l.id, l.prev_hash, lag(l.row_hash) over (order by l.id) as previous
    from wallet.wallet_ledger as l) as c
  where c.prev_hash <> coalesce(c.previous, decode(repeat('00', 32), 'hex'))
$$;
revoke all on function private.wallet_invariant_breaks() from public, anon, authenticated, service_role;

-- 03 §6: the nightly check. A break makes the run a failed one, which ops-health reports.
create function private.job_wallet_invariants(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_breaks integer;
begin
  select count(*) into v_breaks from private.wallet_invariant_breaks();
  insert into private.job_runs (job, started_at, finished_at, rows, error)
  values ('wallet-invariants', p_now, pg_catalog.clock_timestamp(), v_breaks,
    case when v_breaks > 0 then 'breaks: ' || v_breaks::text end);
  return v_breaks;
end;
$$;
revoke all on function private.job_wallet_invariants(timestamptz) from public, anon, authenticated, service_role;

select cron.schedule('wallet-invariants', '20 1 * * *', 'select private.job_wallet_invariants(now())');
