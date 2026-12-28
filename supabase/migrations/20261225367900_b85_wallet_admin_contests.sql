-- replaces: private.wallet_settle 20261225359400
-- B85, extra X6 (design 03 §3.9 step 4, §3.10, §3.12; 06 AC-9): the two money rules the first slice left out. A late
-- arrival's cut is booked as late_arrival_refund, not as a release; and a contest over held money is decided by an
-- admin, not a moderator. With no hold nothing changes.

create or replace function private.wallet_settle(p_hold_id uuid, p_driver_minor bigint, p_rule public.hold_rule) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v wallet.wallet_holds;
  v_paid bigint := p_driver_minor;
  v_legs jsonb;
  v_late boolean;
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
  -- B85: a completed seat whose driver gets less than the price (never more than was held) was cut for a late
  -- arrival: a fuller car's lower price is not a cut.
  v_late := p_rule = 'arrival' and exists (select 1 from public.bookings as b where b.id = v.booking_id
    and coalesce(b.late_by_s, 0) > greatest(private.booking_rule(b, 'late.grace_s'), 300)
    and b.price_final_minor is not null
    and not exists (select 1 from public.disputes as d where d.booking_id = b.id and d.status = 'decided'
      and (d.decision = 'both_void' or (d.decision = 'void' and d.opened_role = 'passenger')))
    and v_paid < least(b.price_final_minor, v.held_minor));
  -- A driver who has gone is paid nothing.
  if v.payee_id is null or exists (select 1 from wallet.wallet_accounts as a
    where a.owner_id = v.payee_id and a.kind = 'user_available' and a.closed_at is not null) then
    v_paid := 0;
    v_late := false;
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
  perform private.post_journal(case when v_late then 'late_arrival_refund' when v_paid = 0 then 'hold_return' when p_rule = 'no_show' then 'no_show_capture'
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

-- A trigger, so the console's resolution keeps its text. A trip-level late-arrival contest has no booking: any seat of
-- the trip with money held counts. A decision with no member behind it is the system's own.
create function private.disputes_money_admin() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and exists (select 1 from wallet.wallet_holds as h
      join public.bookings as b on b.id = h.booking_id
      where h.status <> 'settled'
        and (b.id = new.booking_id or new.booking_id is null and b.trip_id = new.trip_id)) then
    perform private.require_staff('admin');
  end if;
  return new;
end;
$$;
revoke all on function private.disputes_money_admin() from public, anon, authenticated, service_role;
create trigger disputes_money_admin before update of status on public.disputes
  for each row when (old.status = 'open' and new.status = 'decided') execute function private.disputes_money_admin();
