-- B82 part 2, extra X6 (design 02 §6.12.4; 03 §3.19 WH-1, WH-8, DL-15; design review log X6-7): money set aside for
-- a seat, its settlement, the kill switch, and closing a deleted member's wallet. Nothing places a hold on its own
-- yet, so with or without the switch the app behaves as before. Demo members only (08 W-3).
--
-- replaces: private.wallet_invariant_breaks 20261225354500
create type public.hold_status as enum ('held', 'scheduled', 'disputed', 'release_blocked', 'settled');
create type public.hold_outcome as enum ('released', 'split', 'returned');
create type public.hold_rule as enum ('arrival', 'no_show', 'driver_no_show', 'late_cancel', 'admin');

create table wallet.wallet_holds (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings (id) on delete restrict,
  payer_id uuid references public.profiles (id) on delete set null,
  payee_id uuid references public.profiles (id) on delete set null,
  currency char(3) not null default 'USD' constraint wallet_holds_currency_chk check (currency = 'USD'),
  held_minor bigint not null constraint wallet_holds_held_chk check (held_minor > 0),
  released_minor bigint not null default 0 constraint wallet_holds_released_chk check (released_minor >= 0),
  returned_minor bigint not null default 0 constraint wallet_holds_returned_chk check (returned_minor >= 0),
  status public.hold_status not null default 'held',
  outcome public.hold_outcome,
  rule public.hold_rule,
  tier text constraint wallet_holds_tier_chk check (tier in ('T0', 'T1', 'T2')),
  release_at timestamptz,
  dispute_id uuid references public.disputes (id) on delete set null,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint wallet_holds_sum_chk check (released_minor + returned_minor <= held_minor),
  constraint wallet_holds_settled_chk check (status <> 'settled'
    or (released_minor + returned_minor = held_minor and outcome is not null and settled_at is not null))
);
create index wallet_holds_release on wallet.wallet_holds (status, release_at) where status = 'scheduled';
create index wallet_holds_payer on wallet.wallet_holds (payer_id, status);
create index wallet_holds_payee on wallet.wallet_holds (payee_id, status);
alter table wallet.wallet_holds enable row level security;
revoke all on wallet.wallet_holds from public, anon, authenticated, service_role;
create trigger wallet_holds_touch before update on wallet.wallet_holds
  for each row execute function private.touch_updated_at();

-- Every demo member starts with US$20.00 of pretend money (08 W-5), given the first time a ride needs their wallet.
create function private.wallet_seed(p_user uuid) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_account uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wallet.wallet_ledger'));
  if not exists (select 1 from public.profiles as p where p.id = p_user and p.is_demo)
    or exists (select 1 from wallet.wallet_accounts as a where a.owner_id = p_user and a.kind = 'user_available') then
    return;
  end if;
  v_account := private.wallet_account(p_user, 'user_available');
  perform private.post_journal('topup_credit', 'seed_topup:' || v_account::text, 'topup', v_account,
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('account', private.wallet_account(null, 'ext_topup_clearing'), 'amount', -2000),
      pg_catalog.jsonb_build_object('account', v_account, 'amount', 2000)));
end;
$$;
revoke all on function private.wallet_seed(uuid) from public, anon, authenticated, service_role;

-- WH-1: sets the locked price of one booked seat aside. Null when there is nothing to hold: the wallet is off, the
-- seat is free or not booked, or one of the two is not a demo member. A short balance raises 23514 on
-- wallet_accounts_no_overdraft. The switch is read with a share lock, so the kill switch waits for this and this for
-- it (DL-15).
create function private.wallet_hold(p_booking_id uuid) returns uuid
language plpgsql volatile set search_path = ''
as $$
declare
  v_on boolean;
  v_seat public.bookings;
  v_id uuid;
begin
  select (s.value #>> '{}')::boolean into v_on
  from public.app_settings as s where s.key = 'wallet.enabled' for share;
  if v_on is not true then
    return null;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wallet.wallet_ledger'));
  select h.id into v_id from wallet.wallet_holds as h where h.booking_id = p_booking_id;
  if found then
    return v_id;
  end if;
  select * into v_seat from public.bookings as b where b.id = p_booking_id and b.status in ('confirmed', 'boarded');
  if not found or coalesce(v_seat.price_locked_minor, 0) <= 0
    or (select count(*) from public.profiles as p
      where p.id in (v_seat.passenger_id, v_seat.driver_id) and p.is_demo) <> 2 then
    return null;
  end if;
  perform private.wallet_seed(v_seat.passenger_id);
  perform private.wallet_seed(v_seat.driver_id);
  insert into wallet.wallet_holds (booking_id, payer_id, payee_id, held_minor)
  values (v_seat.id, v_seat.passenger_id, v_seat.driver_id, v_seat.price_locked_minor) returning id into v_id;
  perform private.post_journal('hold', 'hold:' || v_seat.id::text, 'hold', v_id, pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object('account', private.wallet_account(v_seat.passenger_id, 'user_available'),
      'amount', -v_seat.price_locked_minor),
    pg_catalog.jsonb_build_object('account', private.wallet_account(v_seat.passenger_id, 'user_held'),
      'amount', v_seat.price_locked_minor)));
  return v_id;
end;
$$;
revoke all on function private.wallet_hold(uuid) from public, anon, authenticated, service_role;

-- Ends a hold once: p_driver_minor to the driver, the rest back to the passenger. A settled hold is left alone.
create function private.wallet_settle(p_hold_id uuid, p_driver_minor bigint, p_rule public.hold_rule) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v wallet.wallet_holds;
  v_paid bigint := p_driver_minor;
  v_legs jsonb;
begin
  -- The ledger's lock before the hold's row: a batch keeps the first while it takes the next row.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wallet.wallet_ledger'));
  select * into v from wallet.wallet_holds as h where h.id = p_hold_id for update;
  if not found or v.status = 'settled' then
    return;
  end if;
  if v_paid is null or v_paid < 0 or v_paid > v.held_minor then
    perform private.invalid_input('driver_amount_minor', 'out_of_range');
  end if;
  -- A driver who has gone is paid nothing.
  if v.payee_id is null or exists (select 1 from wallet.wallet_accounts as a
    where a.owner_id = v.payee_id and a.kind = 'user_available' and a.closed_at is not null) then
    v_paid := 0;
  end if;
  v_legs := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
    'account', private.wallet_account(v.payer_id, 'user_held'), 'amount', -v.held_minor));
  if v_paid > 0 then
    v_legs := v_legs || pg_catalog.jsonb_build_object(
      'account', private.wallet_account(v.payee_id, 'user_available'), 'amount', v_paid);
  end if;
  if v.held_minor > v_paid then
    v_legs := v_legs || pg_catalog.jsonb_build_object(
      'account', private.wallet_account(v.payer_id, 'user_available'), 'amount', v.held_minor - v_paid);
  end if;
  perform private.post_journal(case when v_paid = 0 then 'hold_return' when p_rule = 'no_show' then 'no_show_capture'
      when p_rule = 'late_cancel' then 'late_cancel_split' else 'release' end::public.wallet_journal_kind,
    'settle:' || v.id::text, 'hold', v.id, v_legs);
  update wallet.wallet_holds as h set status = 'settled', rule = p_rule, released_minor = v_paid,
    returned_minor = v.held_minor - v_paid, settled_at = pg_catalog.now(), release_at = null,
    outcome = case when v_paid = 0 then 'returned' when v_paid = v.held_minor then 'released'
      else 'split' end::public.hold_outcome
  where h.id = v.id;
end;
$$;
revoke all on function private.wallet_settle(uuid, bigint, public.hold_rule)
  from public, anon, authenticated, service_role;

-- X6-7: a member who goes. Their open holds go back to the passenger, what is left is written off and the accounts
-- are closed, so the profile can be deleted.
create function private.wallet_close_member(p_user uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_hold uuid;
  v_account uuid;
  v_left bigint;
begin
  if not exists (select 1 from wallet.wallet_accounts as a where a.owner_id = p_user) then
    return;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wallet.wallet_ledger'));
  for v_hold in select h.id from wallet.wallet_holds as h
    where (h.payer_id = p_user or h.payee_id = p_user) and h.status <> 'settled' order by h.id
  loop
    perform private.wallet_settle(v_hold, 0, 'admin');
  end loop;
  select a.id, a.balance_minor into v_account, v_left from wallet.wallet_accounts as a
  where a.owner_id = p_user and a.kind = 'user_available' and a.closed_at is null;
  if v_left > 0 then
    perform private.post_journal('admin_adjust', 'account_deletion_writeoff:' || v_account::text, 'adjustment',
      v_account, pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('account', v_account, 'amount', -v_left),
        pg_catalog.jsonb_build_object('account', private.wallet_account(null, 'platform_writeoff'), 'amount', v_left)),
      null, 'account_deleted');
  end if;
  update wallet.wallet_accounts as a set closed_at = pg_catalog.now()
  where a.owner_id = p_user and a.closed_at is null;
end;
$$;
revoke all on function private.wallet_close_member(uuid) from public, anon, authenticated, service_role;

create function private.profiles_close_wallet() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.wallet_close_member(old.id);
  return old;
end;
$$;
revoke all on function private.profiles_close_wallet() from public, anon, authenticated, service_role;
create trigger profiles_close_wallet before delete on public.profiles
  for each row execute function private.profiles_close_wallet();

-- The kill switch (DL-15): turned off by whatever route, every open hold goes back in the same transaction and its
-- payer is told once. The seats stay booked, free.
create function private.wallet_switched_off() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_hold record;
  v_payers uuid[] := '{}';
  v_payer uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wallet.wallet_ledger'));
  for v_hold in select h.id, h.payer_id from wallet.wallet_holds as h where h.status <> 'settled' order by h.id loop
    perform private.wallet_settle(v_hold.id, 0, 'admin');
    v_payers := v_payers || v_hold.payer_id;
  end loop;
  for v_payer in select distinct x.id from unnest(v_payers) as x (id) where x.id is not null order by x.id loop
    perform private.emit('wallet.disabled', v_payer, '{}'::jsonb,
      'wallet.disabled:' || new.version::text || ':' || v_payer::text);
  end loop;
  return null;
end;
$$;
revoke all on function private.wallet_switched_off() from public, anon, authenticated, service_role;
create trigger app_settings_wallet_off after update of value on public.app_settings
  for each row when (new.key = 'wallet.enabled' and old.value = 'true'::jsonb and new.value is distinct from old.value)
  execute function private.wallet_switched_off();

-- As part 1's, with one rule more: what a member has on hold is what their open holds say.
create or replace function private.wallet_invariant_breaks() returns table (rule text, ref text)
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
  select 'held_mismatch', a.id::text
  from wallet.wallet_accounts as a
  where a.kind = 'user_held' and a.owner_id is not null and a.balance_minor <> (select coalesce(sum(h.held_minor), 0)
    from wallet.wallet_holds as h where h.payer_id = a.owner_id and h.status <> 'settled')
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
