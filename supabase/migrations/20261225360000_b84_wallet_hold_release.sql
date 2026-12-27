-- B84, extra X6 (design 02 §6.12.4; 03 §3.9, §3.19 WH-1, WH-5, WH-8): a booked seat's locked price is set aside, paid
-- to the driver after the arrival and returned when the seat is cancelled. No booking, cancel or arrival function is
-- re-created: the hold is a trigger on the new booking, the rest a job that reads how the seat ended. Cancelling late,
-- an absent passenger or driver, and a late arrival keep their rules for B85: a late cancel returns everything for
-- now, the others stay held. With the switch off nothing here does anything.

create function private.bookings_wallet_hold() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_constraint text;
begin
  perform private.wallet_hold(new.id);
  return null;
exception when check_violation then
  get stacked diagnostics v_constraint = constraint_name;
  if v_constraint is distinct from 'wallet_accounts_no_overdraft' then
    raise;
  end if;
  raise exception using errcode = 'PT402', message = 'insufficient_funds', hint = 'errors.insufficient_funds';
end;
$$;
revoke all on function private.bookings_wallet_hold() from public, anon, authenticated, service_role;
-- A booking with no request is a weekly renewal, made by a job with nobody to tell: it pays nothing yet.
create trigger bookings_wallet_hold after insert on public.bookings
  for each row when (new.ride_request_id is not null) execute function private.bookings_wallet_hold();

-- 03 §3.9's tiers for a completed seat: at once when the passenger confirmed, an hour after a driver's clean arrival,
-- else a day.
create function private.wallet_release_at(p_booking_id uuid) returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select case
    when exists (select 1 from public.arrival_events as e
      where e.booking_id = b.id and e.kind = 'passenger_confirmed') then '-infinity'::timestamptz
    else b.completed_at + pg_catalog.make_interval(mins => (select (s.value #>> '{}')::integer
      from public.app_settings as s where s.key =
        case when b.arrival_source in ('driver_tap', 'geofence') and not exists (select 1
            from public.arrival_events as e where e.trip_id = b.trip_id and (e.booking_id = b.id or e.booking_id is null)
              and (e.kind = 'auto_closed'
              or pg_catalog.cardinality(pg_catalog.array_remove(e.flags, 'offline_late'::public.arrival_flag)) > 0))
          then 'release.t1_window' else 'release.t2_window' end))
  end
  from public.bookings as b where b.id = p_booking_id
$$;
revoke all on function private.wallet_release_at(uuid) from public, anon, authenticated, service_role;

create function private.job_release_due(p_now timestamptz default now()) returns integer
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
      or (b.status = 'completed' and b.price_final_minor is not null and t.status in ('arrived', 'completed', 'cancelled')
        and coalesce(t.late_status, 'on_time') not in ('half', 'full') and private.wallet_release_at(b.id) <= p_now))
    order by h.created_at, h.id limit 200
  loop
    begin
      -- Never waits for a seat somebody is changing (a contest, say): the next run takes it. Read again under the lock.
      select * into v_seat from public.bookings as b where b.id = v_due.booking_id for update skip locked;
      if found and v_seat.status in ('cancelled_by_passenger', 'cancelled_by_driver', 'cancelled_by_system',
          'completed') then
        -- The kill switch may have returned a hold listed before this run got the ledger: no second notice for it.
        perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wallet.wallet_ledger'));
        if exists (select 1 from wallet.wallet_holds as h where h.id = v_due.id and h.status = 'settled') then
          continue;
        end if;
        v_amount := case when v_seat.status = 'completed'
          then least(v_seat.price_final_minor, v_due.held_minor) else 0 end;
        perform private.wallet_settle(v_due.id, v_amount, (case when v_seat.status = 'completed' then 'arrival' end)::public.hold_rule);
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

select cron.schedule('release-due', '* * * * *', 'select private.job_release_due(now())');
