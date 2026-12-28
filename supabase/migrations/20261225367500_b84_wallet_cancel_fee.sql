-- B84, extra X6 (design 03 §4.6; 05 M31): a passenger about to cancel late is told the fee, when money is held for
-- the seat. Without a hold there is no fee and the answer is unchanged. Read only.
--
-- replaces: public.get_cancel_terms 20261225342600
create or replace function public.get_cancel_terms(p_booking_id uuid default null, p_trip_id uuid default null,
  p_scope text default 'occurrence') returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v public.bookings;
  v_trip public.trips;
  v_reason text;
  v_driver boolean;
  v_live integer;
  v_seat public.series_bookings;
  v_fee bigint;
begin
  perform private.assert_not_deleted(v_uid);
  if (p_booking_id is null) = (p_trip_id is null) then
    perform private.invalid_input('booking_id', 'booking_or_trip');
  end if;
  perform private.check_booking_cancel_scope(p_scope);
  if p_scope = 'weekly' and p_trip_id is not null then
    perform private.invalid_input('scope', 'allowed');
  end if;

  if p_booking_id is not null then
    select * into v from public.bookings as b where b.id = p_booking_id;
    if found then
      select * into v_trip from public.trips as t where t.id = v.trip_id;
    end if;
    -- coalesce: a deleted passenger (null) or a missing trip must never fall through to the terms.
    v_driver := coalesce(v_trip.driver_id = v_uid and not private.is_blocked_between(v_uid, v.passenger_id), false);
    if v.id is null or not (coalesce(v.passenger_id = v_uid, false) or v_driver) then
      perform private.not_found('booking_id');
    end if;
    -- Terms only for what the cancel would accept (review round 1): a live seat on a running trip.
    if v.status <> 'confirmed' or v_trip.status not in ('scheduled', 'boarding', 'in_progress') then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v.status, 'trip_state', v_trip.status)::text, hint = 'errors.invalid_state';
    end if;
    if p_scope = 'weekly' then
      select * into v_seat from public.series_bookings as sb
      where sb.id = v.series_booking_id and sb.status in ('active', 'paused');
      if not found then
        perform private.invalid_input('scope', 'not_weekly');
      end if;
    end if;
    if v_driver then
      v_reason := case when private.driver_cancel_is_late(
        private.late_reference(v_trip.id, private.booking_rule(v, 'cancel.driver_late_before'), v.id, null),
        private.booking_rule(v, 'cancel.driver_late_before'), v_now) then 'late' else 'window' end;
      v_live := 1;
    else
      v_reason := private.passenger_cancel_terms(v, v_trip, v_now);
      -- X6: only money held for this seat can be taken. The same sum private.wallet_share takes at settlement:
      -- the booking's late percentage of its price with today's roster, to the lower 5 cents.
      if v_reason = 'late' and exists (select 1 from wallet.wallet_holds as h
          where h.booking_id = v.id and h.status <> 'settled') then
        select pg_catalog.div(least(v.price_locked_minor, q.amount_minor)
            * private.booking_rule(v, 'cancel.passenger_late_fee_pct'), 500) * 5
          into v_fee
        from private.seat_price(v.trip_id, 1 + (select count(*)::integer from public.bookings as b
          where b.trip_id = v.trip_id and b.id <> v.id and b.confirmed_at <= v_now and b.cancelled_at is null
            and b.driver_no_show_reported_at is null and b.absent_marked_at is null), v_now, v.id) as q;
      end if;
    end if;
  else
    select * into v_trip from public.trips as t where t.id = p_trip_id;
    if not found or v_trip.driver_id is distinct from v_uid then
      perform private.not_found('trip_id');
    end if;
    if v_trip.status not in ('scheduled', 'boarding') then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v_trip.status, 'allowed', array['scheduled', 'boarding'])::text,
        hint = 'errors.invalid_state';
    end if;
    v_driver := true;
    select count(*) into v_live from public.bookings as b
    where b.trip_id = v_trip.id and b.status in ('confirmed', 'boarded');
    v_reason := case when v_live > 0 and private.driver_cancel_is_late(
      private.late_reference(v_trip.id, (private.setting('cancel.driver_late_before') #>> '{}')::integer, null, null),
      (private.setting('cancel.driver_late_before') #>> '{}')::integer, v_now) then 'late' else 'window' end;
  end if;

  return jsonb_build_object('free', v_reason <> 'late', 'reason', v_reason, 'counts_as_late', v_reason = 'late',
    'fee_pct', null, 'fee_minor', v_fee, 'reason_required', v_driver and v_reason = 'late',
    'passengers_affected', case when v_driver then v_live end,
    'weekly', case when v_seat.id is not null
      then jsonb_build_object('series_booking_id', v_seat.id, 'weekday', v_seat.weekday) end);
end;
$$;

revoke all on function public.get_cancel_terms(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.get_cancel_terms(uuid, uuid, text) to authenticated;
comment on function public.get_cancel_terms(uuid, uuid, text) is
  'B36, 03 §4.6: the cancel terms (free, why, late, the reason needed) for the passenger or the driver; read only. B37: weekly adds the seat the cancel would end. B84: fee_minor is the late fee taken from held money.';
