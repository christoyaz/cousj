-- B71, extra X3 (docs/design/x3-pricing-impact.md §3.3): a member whose seat request is still waiting is shown no more
-- than the amount they saw when they asked, which is all acceptance can lock. Before, a dearer fuel table or a
-- smaller roster showed them more. Only private.trip_price changes.
-- replaces: private.trip_price 20261225356600

create or replace function private.trip_price(p_uid uuid, p_trip_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_t public.trips;
  v_seat public.bookings;
  v_q record;
  v_active integer;
  v_n integer;
  v_seen bigint;
  v_requested boolean := false;
  v_amount bigint;
begin
  select * into v_t from public.trips as t where t.id = p_trip_id;
  select * into v_seat from public.bookings as b
  where b.trip_id = p_trip_id and b.passenger_id = p_uid
    and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
  order by b.confirmed_at desc limit 1;
  -- Before the divisor is frozen, the driver and a seat holder count who will divide at the end: a rider already set
  -- down or marked stays in (the settlement's own count). Anyone else counts the seats still held.
  select count(*) into v_active from public.bookings as b
  where b.trip_id = p_trip_id and (b.status in ('confirmed', 'boarded')
    or ((v_t.driver_id = p_uid or v_seat.id is not null) and b.status in ('completed', 'no_show', 'disputed')));
  v_n := case
    when v_t.final_paid_seats is not null then greatest(v_t.final_paid_seats, 1)
    when v_t.driver_id = p_uid or v_seat.id is not null then greatest(v_active, 1)
    else v_active + 1
  end;
  -- A stopped trip is read from its settled seats' rows, so the driver's figure does not drift with later tables.
  select * into v_q from private.seat_price(p_trip_id, v_n, now(), coalesce(v_seat.id,
    case when v_t.driver_id = p_uid and v_t.final_paid_seats is not null then
      (select b.id from public.bookings as b where b.trip_id = p_trip_id and b.price_final_minor is not null
       order by b.id limit 1) end));
  if v_seat.id is null then
    select r.price_seen_minor into v_seen from public.ride_requests as r
    where r.trip_id = p_trip_id and r.passenger_id = p_uid and r.status = 'pending' and r.expires_at > now()
    order by r.created_at desc limit 1;
    v_requested := found;
  end if;
  -- A seat holder is never shown more than they can be charged: their lock caps it (x3 §3.2); no lock is free.
  -- A rider whose driver did not come is charged nothing (x3 §3.3).
  -- A live request is capped by what its sender was shown (acceptance locks no more than that; x3 §3.3); one that
  -- kept no amount is free.
  v_amount := coalesce(v_seat.price_final_minor,
    case when v_seat.status = 'driver_no_show' then 0
      when v_seat.id is not null then least(coalesce(v_seat.price_locked_minor, 0), v_q.amount_minor)
      when v_requested then least(coalesce(v_seen, 0), v_q.amount_minor)
      else v_q.amount_minor end);
  return jsonb_build_object(
    'trip_id', p_trip_id,
    'state', case when v_q.breakdown ? 'unavailable' then 'unavailable' when v_amount = 0 then 'free' else 'priced' end,
    'per_seat_minor', v_amount,
    'per_seat_lbp', private.lbp_of(v_amount, v_q.fx_rate_id),
    'currency', v_q.currency,
    'my_locked_minor', coalesce(v_seat.price_locked_minor, v_seen),
    'my_final_minor', v_seat.price_final_minor,
    'breakdown', v_q.breakdown,
    'fuel_price_id', v_q.fuel_price_id,
    'electricity_price_id', v_q.electricity_price_id);
end;
$$;
revoke all on function private.trip_price(uuid, uuid) from public, anon, authenticated, service_role;
