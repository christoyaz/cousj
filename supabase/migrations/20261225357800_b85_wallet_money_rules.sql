-- B85, extra X6 (design 03 §2, §3.9 to §3.12, §3.19): who gets a held price when a seat does not simply end well.
-- A passenger who cancels late pays half; an absent passenger pays all of it and an absent driver nothing, once the
-- mark is no longer contestable; a late driver is paid half over 5 minutes and nothing over 15, unless the console
-- removes the mark; a contest keeps the money. A deleted member's wallet closes by the same rules. No booking,
-- cancel, arrival or contest function is re-created.
--
-- replaces: private.job_release_due 20261225356900
-- replaces: private.wallet_close_member 20261225356800

-- The driver's part of a booking's held price as the seat now stands. Null while it cannot be told: the seat is still
-- ahead or under way, contested, not priced yet, or a mark on it can still be contested. With p_as_it_stands (a wallet
-- that closes) a late mark that is not voided counts. The percentages and thresholds are the booking's own (03 §1.6).
create function private.wallet_share(p_booking_id uuid, p_as_it_stands boolean default false) returns bigint
language plpgsql stable security definer set search_path = ''
as $$
declare
  v public.bookings;
  v_price bigint;
  v_mark public.reliability_status;
begin
  select * into v from public.bookings as b where b.id = p_booking_id;
  -- 06 §9.4: a contest the passenger wins, or one that finds neither claim right, costs them nothing, however the
  -- decision leaves the seat.
  if v.status <> 'disputed' and exists (select 1 from public.disputes as d
      where d.booking_id = v.id and d.status = 'decided'
        and (d.decision = 'both_void' or (d.decision = 'void' and d.opened_role = 'passenger'))) then
    return 0;
  end if;
  if v.status in ('cancelled_by_driver', 'cancelled_by_system') then
    return 0;
  end if;
  if v.status = 'cancelled_by_passenger' then
    if v.late_cancel is not true then
      return 0;
    end if;
    -- 03 §2: the booking's percentage of the price with the roster of the moment of the cancel, the canceller counted,
    -- never of more than was locked.
    select least(coalesce(v.price_locked_minor, 0), q.amount_minor) into v_price
    from private.seat_price(v.trip_id, 1 + (select count(*)::integer from public.bookings as b
      where b.trip_id = v.trip_id and b.id <> v.id and b.confirmed_at <= v.cancelled_at
        and (b.cancelled_at is null or b.cancelled_at > v.cancelled_at)
        and (b.driver_no_show_reported_at is null or b.driver_no_show_reported_at > v.cancelled_at)
        and (b.absent_marked_at is null or b.absent_marked_at > v.cancelled_at)), v.cancelled_at, v.id) as q;
    return pg_catalog.div(coalesce(v_price, v.price_locked_minor, 0)
      * private.booking_rule(v, 'cancel.passenger_late_fee_pct'), 500) * 5;
  end if;
  if v.status in ('no_show', 'driver_no_show') then
    select e.status into v_mark from public.reliability_events as e
    where e.booking_id = v.id and e.kind = 'no_show'
      and e.role = (case v.status when 'no_show' then 'passenger' else 'driver' end)::public.trip_role
    order by e.id desc limit 1;
    if v_mark is distinct from 'confirmed' then
      return null;
    end if;
    return case v.status when 'no_show' then v.price_final_minor else 0 end;
  end if;
  if v.status <> 'completed' or v.price_final_minor is null then
    return null;
  end if;
  if coalesce(v.late_by_s, 0) <= greatest(private.booking_rule(v, 'late.grace_s'), 300) then
    return v.price_final_minor;
  end if;
  -- 03 §3.10: one mark per trip, and the driver's to contest.
  select e.status into v_mark from public.reliability_events as e
  where e.trip_id = v.trip_id and e.kind = 'late_arrival' order by e.id desc limit 1;
  if v_mark in ('pending', 'disputed') and not p_as_it_stands then
    return null;
  end if;
  -- A voided mark, or none at all (the arrival judged the trip on time, or never marked it): nothing to take.
  if v_mark is null or v_mark = 'voided' then
    return v.price_final_minor;
  end if;
  if v.late_by_s > private.booking_rule(v, 'late.full_refund_after_s') then
    return 0;
  end if;
  return pg_catalog.div(v.price_final_minor * private.booking_rule(v, 'late.half_refund_pct'), 500) * 5;
end;
$$;
revoke all on function private.wallet_share(uuid, boolean) from public, anon, authenticated, service_role;

create function private.wallet_rule(p_status public.booking_status, p_late_cancel boolean) returns public.hold_rule
language sql immutable set search_path = ''
as $$
  select (case
    when p_status = 'completed' then 'arrival'
    when p_status = 'no_show' then 'no_show'
    when p_status = 'driver_no_show' then 'driver_no_show'
    when p_status = 'cancelled_by_passenger' and p_late_cancel then 'late_cancel'
  end)::public.hold_rule
$$;
revoke all on function private.wallet_rule(public.booking_status, boolean)
  from public, anon, authenticated, service_role;

create or replace function private.job_release_due(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_due record;
  v_seat public.bookings;
  v_amount bigint;
  v_done integer := 0;
  v_failed integer := 0;
  v_state text;
begin
  for v_due in
    select h.id, h.booking_id, h.held_minor, h.payer_id, h.payee_id
    from wallet.wallet_holds as h
    join public.bookings as b on b.id = h.booking_id
    join public.trips as t on t.id = b.trip_id
    where h.status <> 'settled' and (
      b.status in ('cancelled_by_passenger', 'cancelled_by_driver', 'cancelled_by_system')
      or (b.status in ('no_show', 'driver_no_show') and private.wallet_share(b.id) is not null)
      -- A completed seat waits for its tier, and on a trip to campus until a late arrival can no longer be re-read.
      or (b.status = 'completed' and t.status in ('arrived', 'completed', 'cancelled')
        and private.wallet_release_at(b.id) <= p_now
        and (t.arrived_at is null or t.latest_arrival_at is null or t.arrived_at + pg_catalog.make_interval(
          mins => (private.setting('late.reevaluate_window') #>> '{}')::integer) <= p_now)
        and private.wallet_share(b.id) is not null))
    order by h.created_at, h.id limit 200
  loop
    begin
      -- Never waits for a seat somebody is changing (a contest, say): the next run takes it. Read again under the lock.
      select * into v_seat from public.bookings as b where b.id = v_due.booking_id for update skip locked;
      v_amount := case when found then private.wallet_share(v_seat.id) end;
      if v_amount is not null then
        -- The kill switch may have returned a hold listed before this run got the ledger: no second notice for it.
        perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wallet.wallet_ledger'));
        if exists (select 1 from wallet.wallet_holds as h where h.id = v_due.id and h.status = 'settled') then
          continue;
        end if;
        v_amount := least(v_amount, v_due.held_minor);
        perform private.wallet_settle(v_due.id, v_amount, private.wallet_rule(v_seat.status, v_seat.late_cancel));
        if v_amount > 0 and v_due.payee_id is not null then
          perform private.emit('wallet.released', v_due.payee_id, '{}'::jsonb, 'wallet.released:' || v_due.id::text);
        end if;
        if v_due.held_minor > v_amount and v_due.payer_id is not null then
          perform private.emit('wallet.refunded', v_due.payer_id, '{}'::jsonb, 'wallet.refunded:' || v_due.id::text);
        end if;
        v_done := v_done + 1;
      end if;
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      v_failed := v_failed + 1;
    end;
  end loop;
  -- Every run is recorded, an empty one too: the health check reads a job with no recent run as stale.
  insert into private.job_runs (job, started_at, finished_at, rows, error)
  values ('release-due', p_now, pg_catalog.clock_timestamp(), v_done,
    case when v_failed > 0 then 'releases_failed: ' || v_failed || ' (' || v_state || ')' end);
  return v_done;
end;
$$;
revoke all on function private.job_release_due(timestamptz) from public, anon, authenticated, service_role;

-- As 20261225356800 wrote it, with the shares above, each seat as it stands: a closed wallet cannot wait.
create or replace function private.wallet_close_member(p_user uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_hold record;
  v_account uuid;
  v_left bigint;
begin
  if not exists (select 1 from wallet.wallet_accounts as a where a.owner_id = p_user) then
    return;
  end if;
  -- Never waits: the deletion job takes many members in one transaction and holds the audit chain's lock after the
  -- first, while the order everywhere else is ledger, then audit. A busy ledger refuses this member; the job takes
  -- them again on its next run.
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtext('wallet.wallet_ledger')) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'wallet_busy')::text, hint = 'errors.invalid_state';
  end if;
  for v_hold in select h.id, b.status, b.late_cancel,
      least(coalesce(private.wallet_share(b.id, true), case when b.status in ('completed', 'no_show')
        then coalesce(b.price_final_minor, h.held_minor) end, 0), h.held_minor)::bigint as due
    from wallet.wallet_holds as h join public.bookings as b on b.id = h.booking_id
    where (h.payer_id = p_user or h.payee_id = p_user) and h.status <> 'settled' order by h.id
  loop
    perform private.wallet_settle(v_hold.id, v_hold.due, private.wallet_rule(v_hold.status, v_hold.late_cancel));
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
