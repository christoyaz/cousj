-- B82 part 2, extra X6 (design 02 §6.12.4; 03 §3.19 WH-1, WH-8, DL-15; design review log X6-7): money set aside for
-- a seat, its settlement, the kill switch, and closing a deleted member's wallet. Nothing places a hold on its own
-- yet, so with or without the switch the app behaves as before. Demo members only (08 W-3).
--
-- replaces: private.wallet_invariant_breaks 20261225358200
-- replaces: svc.delete_account 20261225357900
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
  -- One hold per booking, ever. One that is already settled holds nothing: null, so no caller reads it as paid for.
  select h.id, h.status <> 'settled' into v_id, v_on from wallet.wallet_holds as h where h.booking_id = p_booking_id;
  if found then
    return case when v_on then v_id end;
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

-- X6-7: a member who goes. A ride already taken or missed is paid by its price first, every other open hold goes
-- back to the passenger, what is left is written off and the accounts are closed, so the profile can be deleted.
create function private.wallet_close_member(p_user uuid) returns void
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
  for v_hold in select h.id, b.status,
      least(coalesce(b.price_final_minor, h.held_minor), h.held_minor)::bigint as due
    from wallet.wallet_holds as h join public.bookings as b on b.id = h.booking_id
    where (h.payer_id = p_user or h.payee_id = p_user) and h.status <> 'settled' order by h.id
  loop
    perform private.wallet_settle(v_hold.id,
      case when v_hold.status in ('completed', 'no_show') then v_hold.due else 0 end,
      case v_hold.status when 'completed' then 'arrival' when 'no_show' then 'no_show' else 'admin' end::public.hold_rule);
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

-- svc.delete_account as 20261225357900 wrote it, with one call more: the wallet closes inside it (above). The trigger
-- on profiles stays for every other route that deletes one.
create or replace function svc.delete_account(p_user_id uuid, p_now timestamptz) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_requested timestamptz;
  v_effects jsonb;
  v_id uuid;
  v_seats integer := 0;
  v_held text;
  v_audit bigint;
  v_admin uuid;
  v_email text;
  v_escalated uuid[] := '{}'::uuid[];
  v_alerts jsonb := '[]'::jsonb;
begin
  if p_user_id is null or p_now is null then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', case when p_user_id is null then 'user_id' else 'now' end, 'rule', 'required')::text,
      hint = 'errors.invalid_input';
  end if;
  select pp.deletion_requested_at into v_requested from public.profile_private as pp where pp.user_id = p_user_id;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'user_id')::text, hint = 'errors.not_found';
  end if;
  if v_requested is null then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'deletion_not_requested')::text, hint = 'errors.invalid_state';
  end if;
  -- The seventh-day floor (the PC manager's decision of 24 Dec): no caller that passes the real time completes a deletion earlier (the cron job does; the service key's holder, who may pass any time, is trusted as for every job).
  if p_now < private.deletion_earliest_at(v_requested) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'too_early')::text, hint = 'errors.invalid_state';
  end if;
  if exists (select 1 from private.running_trips(p_user_id)) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'trip_in_progress')::text, hint = 'errors.invalid_state';
  end if;
  -- What is still ahead ends first, under 03 §1.8's locks (series, trips, then the users); then the member is read again, the
  -- blockers once more (a contest opened, or a trip started, before the locks were held), and a refusal rolls the effects back.
  -- 03 §1.8: the series, then every trip of theirs that is not over (those the effects end, and the arrived ones the SET NULL of the
  -- delete will touch), in ascending order, before the member's own rows are locked; the effects take the same locks again.
  perform 1 from public.trip_series as s
  where (s.driver_id = p_user_id and s.status in ('active', 'paused'))
    or s.id in (select sb.series_id from public.series_bookings as sb where sb.passenger_id = p_user_id and sb.status in ('active', 'paused'))
  order by s.id for no key update of s;
  perform 1 from public.trips as t where t.id in (
      select x from private.sanction_trips(p_user_id, 'infinity') as x
      union select q.trip_id from private.sanction_seats(p_user_id, 'infinity') as q
      union select a.id from public.trips as a where a.status = 'arrived' and a.driver_id = p_user_id
      union select b.trip_id from public.bookings as b join public.trips as a on a.id = b.trip_id
        where a.status = 'arrived' and b.passenger_id = p_user_id and b.status in ('confirmed', 'boarded', 'no_show', 'driver_no_show', 'disputed')
      union select c.id from public.trips as c where c.status = 'cancelled'
        and (c.driver_id = p_user_id or exists (select 1 from public.bookings as b where b.trip_id = c.id and b.passenger_id = p_user_id))
        and (exists (select 1 from public.disputes as d where d.trip_id = c.id and d.status = 'open')
          or exists (select 1 from public.reliability_events as e where e.trip_id = c.id and e.status in ('pending', 'disputed'))))
    order by t.id for update;
  v_effects := private.deletion_effects(p_user_id, p_now);
  if exists (select 1 from private.running_trips(p_user_id)) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'trip_in_progress')::text, hint = 'errors.invalid_state';
  end if;

  -- Read again under the member's lock (a second call that waited for the first finds nobody; a request taken back meanwhile
  -- is not completed), then the blockers once more: a contest may have been opened since the first look.
  select pp.deletion_requested_at into v_requested from public.profile_private as pp where pp.user_id = p_user_id for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'user_id')::text, hint = 'errors.not_found';
  end if;
  if v_requested is null then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'deletion_not_requested')::text, hint = 'errors.invalid_state';
  end if;
  if p_now < private.deletion_earliest_at(v_requested) then -- the floor again, on the value read under the lock
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'too_early')::text, hint = 'errors.invalid_state';
  end if;
  if p_now < private.deletion_due_at(v_requested) and jsonb_array_length(private.deletion_blockers(p_user_id)) > 0 then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'blockers')::text, hint = 'errors.invalid_state';
  end if;
  v_held := private.deletion_held(p_user_id, p_now);
  if v_held is not null then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', v_held)::text, hint = 'errors.invalid_state';
  end if;
  -- A seat under a contest keeps its passenger (the seat must be 'disputed' for staff to decide it, and a disputed seat needs its
  -- passenger, 02 §6.4.5): the member waits for the decision, whatever the day.
  if exists (select 1 from public.bookings as b where b.passenger_id = p_user_id and b.status = 'disputed') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'seat_in_contest')::text, hint = 'errors.invalid_state';
  end if;
  if private.deletion_marks_open(p_user_id) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'mark_pending')::text, hint = 'errors.invalid_state';
  end if;
  -- A seat still active on a trip that has arrived (the effects end only seats on trips not yet started): the ride that was taken
  -- is completed, one that was not is cancelled. Trips first, then seats, each in ascending order (03 §1.8).
  for v_id in select b.id from public.bookings as b join public.trips as t on t.id = b.trip_id
    where b.passenger_id = p_user_id and b.status in ('confirmed', 'boarded') and t.status = 'arrived' order by b.id loop
    perform 1 from public.bookings as b where b.id = v_id for update;
    if (select b.status from public.bookings as b where b.id = v_id) = 'boarded' then
      perform private.complete_booking(v_id, 'cron', p_now);
    else
      perform private.end_booking(v_id, 'cancelled_by_passenger', 'member_choice', null, false, p_now);
      v_seats := v_seats + 1;
    end if;
  end loop;
  -- B82, X6-7: the test wallet closes here, with their seats already ended (a ride taken is paid) and before the first
  -- audit entry: the ledger's lock comes before the audit chain's (03 §3.19).
  perform private.wallet_close_member(p_user_id);
  -- A contest keeps the mark it was opened on by a RESTRICT key, and the member's marks go with them: the contest stays for
  -- staff without it.
  update public.disputes as d set reliability_event_id = null
  where d.reliability_event_id in (select e.id from public.reliability_events as e where e.user_id = p_user_id);

  v_effects := jsonb_set(v_effects, '{seats_cancelled}', to_jsonb((v_effects ->> 'seats_cancelled')::integer + v_seats));

  -- The reminders written to passengers carry the driver's full name in their text: it goes with the driver.
  update public.notifications as n set ctx = n.ctx - 'driver_name'
  where n.ctx ? 'driver_name' and n.ctx ->> 'trip_id' in (select t.id::text from public.trips as t where t.driver_id = p_user_id);

  delete from private.idempotency_keys as k where k.user_id = p_user_id;
  -- The counters keyed by the member's id: the plain id, and the per-conversation message counter (`<conversation id>:<member id>`).
  delete from private.rate_limit_counters as c where c.subject = p_user_id::text or c.subject like '%:' || p_user_id::text;
  delete from private.route_quotes as q where q.requested_by = p_user_id;
  insert into public.consents (user_id, purpose, action, text_version, source)
  select l.user_id, l.purpose, 'withdraw', l.text_version, 'system'
  from (select distinct on (c.purpose) c.user_id, c.purpose, c.action, c.text_version
        from public.consents as c where c.user_id = p_user_id order by c.purpose, c.created_at desc, c.id desc) as l
  where l.action = 'grant';

  -- A suspension still running on the day, or a report still open about the member: the identity's keyed code stays (a missing
  -- ban_hash_key stops the deletion, as it stops a ban: the member waits and the job reports it). It ends with the suspension (its
  -- date `until`), and a report's id in `report_ids` goes when that report is closed (trigger on reports); a sanction decided on
  -- the report afterwards sets the end (admin_sanction_departed). The open reports are locked first, so one closing at this moment
  -- either is counted here or sees the code and releases it.
  -- The reports that name the member (filed, about them, taken or closed) first, whatever their status: the delete below sets their keys
  -- to null, and a staff call on such a report (a dismissal, a sanction, a removed message) holds it and then tells the reporter or the
  -- reported member, which needs a key share on the member's row taken next. The open ones about the member are locked again below.
  perform 1 from public.reports as r
  where r.reporter_id = p_user_id or r.target_user_id = p_user_id or r.assigned_to = p_user_id or r.closed_by = p_user_id
  order by r.id for update;
  -- The member's row first: a report filed about them at this moment needs a key share on it, so it waits, then finds the member gone.
  perform 1 from public.profiles as p where p.id = p_user_id for update;
  perform 1 from public.reports as r where r.target_user_id = p_user_id and r.status in ('open', 'in_review', 'escalated')
    order by r.id for update;
  -- 06 R-11: a report about a staff member is decided by an admin. The role goes with the account, so the report is escalated
  -- first (it then stays an admin's: admin_dismiss_report and admin_sanction_departed refuse a moderator on an escalated report).
  if exists (select 1 from public.user_roles as ur where ur.user_id = p_user_id) then
    update public.reports as r set status = 'in_review' where r.target_user_id = p_user_id and r.status = 'open';
    for v_id in select r.id from public.reports as r where r.target_user_id = p_user_id and r.status = 'in_review' order by r.id loop
      update public.reports as r set status = 'escalated' where r.id = v_id;
      v_escalated := v_escalated || v_id;
      -- As admin_escalate_report does (the call has no signed-in actor here, so no block can hide it): every admin who is no party is told
      -- (worked out here, sent with the audit row at the end: the audit chain's lock comes last).
      for v_admin in
        select distinct ur.user_id from public.user_roles as ur join public.reports as r on r.id = v_id
        where ur.role = 'admin' and ur.user_id <> p_user_id and private.has_role(ur.user_id, 'admin')
          and not private.is_report_party(ur.user_id, r.reporter_id, p_user_id, r.trip_id)
        order by ur.user_id
      loop
        v_alerts := v_alerts || jsonb_build_array(jsonb_build_object('report', v_id, 'admin', v_admin));
      end loop;
    end loop;
  end if;
  if (exists (select 1 from public.profile_private as pp where pp.user_id = p_user_id and pp.account_status = 'suspended'
        and pp.suspended_until > p_now)
      or exists (select 1 from public.reports as r where r.target_user_id = p_user_id and r.status in ('open', 'in_review', 'escalated')))
     and not exists (select 1 from private.identity_links as l where l.user_id = p_user_id) then
    -- No identity to keep a code of: the member would come back fresh. Fails closed: the member waits and the job reports it.
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'identity_missing')::text, hint = 'errors.invalid_state';
  end if;
  insert into private.banned_subjects (subject_hash, action_id, until, report_ids, kind)
  select private.subject_hash(l.tid, l.oid),
    coalesce((select m.id from public.moderation_actions as m where m.target_user_id = p_user_id and m.action = 'suspend'
      order by m.created_at desc limit 1), gen_random_uuid()),
    case when pp.account_status = 'suspended' and pp.suspended_until > p_now then pp.suspended_until end,
    coalesce((select array_agg(r.id order by r.id) from public.reports as r
      where r.target_user_id = p_user_id and r.status in ('open', 'in_review', 'escalated')), '{}'),
    'kept'
  from public.profile_private as pp join private.identity_links as l on l.user_id = pp.user_id
  where pp.user_id = p_user_id
    and ((pp.account_status = 'suspended' and pp.suspended_until > p_now)
      or exists (select 1 from public.reports as r where r.target_user_id = p_user_id and r.status in ('open', 'in_review', 'escalated')))
  -- A ban already on file stays a ban; it takes the open reports' ids, so lifting it later cannot free the member while one is open.
  on conflict (subject_hash) do update set report_ids = (select coalesce(array_agg(distinct x order by x), '{}')
    from unnest(private.banned_subjects.report_ids || excluded.report_ids) as x);

  -- The member's own exact locations do not stay on the rows that do (security review, 24 Dec): a block hid them from the member it
  -- named, and the block row goes with the profile while the other id on these rows becomes null, which every reader counts as "no
  -- block". The home pin of their trips (and the route line, which starts or ends at it) and the stops they owned lose their point (the labels, a place or locality, stay); their ride
  -- requests, which carry a pickup point, a label and a note, are deleted (a booking made from one only loses the link).
  update public.trips as t set home_pin = null, route_line = null
  where t.driver_id = p_user_id and t.status in ('arrived', 'completed', 'cancelled', 'lapsed');
  -- A rider's pickup is a vertex of the driver's route: a trip that is over keeps no line once somebody who held a
  -- seat on it goes (PT-PRIV-02). A trip still ahead keeps its line for the recompute sweep to draw again.
  update public.trips as t set route_line = null
  where t.status in ('arrived', 'completed', 'cancelled', 'lapsed') and t.route_line is not null
    and exists (select 1 from public.bookings as b where b.trip_id = t.id and b.passenger_id = p_user_id);
  update public.trip_stops as s set point = null where s.owner_id = p_user_id;
  delete from public.ride_requests as r where r.passenger_id = p_user_id;
  -- Their weekly series first (the effects ended them): see part 5b.
  delete from public.trip_series as ts where ts.driver_id = p_user_id;
  delete from public.profiles as p where p.id = p_user_id;
  -- The sign-in account goes in the same transaction (its sessions, refresh tokens and identities follow by the cascades of auth):
  -- no gap in which a token could still sign the member in and make a fresh, empty profile under the same id. No file of the member
  -- is owned in Storage (the exports are written by the service), so the Storage API has nothing to remove first.
  select u.email into v_email from auth.users as u where u.id = p_user_id;
  delete from auth.users as u where u.id = p_user_id;
  delete from auth.flow_state as f where f.user_id = p_user_id; -- a sign-in left half done: no foreign key, tokens of the provider
  -- The sign-in service's own log has no foreign key and holds the e-mail address and the network address: the entries made under the
  -- member's id, about it (traits), or under its e-mail address alone (a failed sign-in) go with the account, so that the ids kept
  -- elsewhere (the audit trail, the consent proof) cannot be turned back into an address (02 §6: the uuid points to nobody).
  delete from auth.audit_log_entries as e
  where e.payload ->> 'actor_id' = p_user_id::text or e.payload #>> '{traits,user_id}' = p_user_id::text
     or (v_email is not null and e.payload ->> 'actor_username' = v_email);
  -- The audit chain's one lock lasts to the end of the transaction (03 §1.8): every row lock this deletion needs is held by now, so no
  -- call that holds one of those rows and then waits for the chain can be waiting for this deletion. (The job that completes several
  -- members in one transaction holds the chain from the second member on: a separate change.)
  for v_id in select e.id from unnest(v_escalated) as e (id) order by e.id loop
    v_audit := private.audit(null, 'report.escalate', 'report', v_id::text, jsonb_build_object('status', jsonb_build_array('in_review', 'escalated')),
      'Escalated when the staff member''s account was deleted.');
    for v_admin in select (a.x ->> 'admin')::uuid from jsonb_array_elements(v_alerts) as a (x) where (a.x ->> 'report')::uuid = v_id
      order by 1 loop
      perform private.emit('staff.report_escalated', v_admin, jsonb_build_object('report_id', v_id),
        'staff.report_escalated:' || v_id::text || ':' || v_audit::text || ':' || v_admin::text);
    end loop;
  end loop;
  perform private.audit(null, 'account.deleted', 'user', p_user_id::text, v_effects);
  return jsonb_build_object('user_id', p_user_id) || v_effects;
end;
$$;
revoke all on function svc.delete_account(uuid, timestamptz) from public, anon, authenticated;
grant execute on function svc.delete_account(uuid, timestamptz) to service_role;
comment on function svc.delete_account(uuid, timestamptz) is
  'B43, 03 §3.18: completes a requested account deletion in one transaction (ends what is ahead, purges, withdraws consents, keeps a one-way code for a suspension or a report still open, deletes the profile and the sign-in account, audits).';
