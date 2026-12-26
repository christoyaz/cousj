-- B29, B36, S0-106 (05 M12): the driver's row of a weekly trip says so ("Every Monday" on its card), and a
-- finished drive keeps the passengers it carried: private.complete_booking gives each seat back as its ride ends,
-- so an arrived or completed trip read "0 passengers". For those two states `passengers` counts the bookings that
-- rode, and `seats_left` uses the same count. A passenger whose driver cancelled the whole trip is told the
-- trip's reason, not only trip_cancelled (M31: "shown to your passengers"). The body is list_my_trips as B36 made it. A passenger's row stays
-- not weekly: a seat is one day's until the weekly seat (B37).

create or replace function public.list_my_trips(p_from timestamptz, p_to timestamptz, p_role text default 'all')
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
begin
  perform private.assert_active_member(v_uid);
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '31 days' then
    perform private.invalid_input('range', 'up_to_31_days');
  end if;
  if p_role is null or p_role not in ('all', 'driving', 'riding') then
    perform private.invalid_input('role', 'one_of');
  end if;
  return coalesce((
    select jsonb_agg(x.v order by x.departure_at, x.trip_id)
    from (
      -- The trips the caller drives.
      select t.departure_at, t.id as trip_id, jsonb_build_object(
          'side', 'driving', 'trip_id', t.id, 'booking_id', null,
          'departs_at', t.departure_at, 'latest_arrival_at', t.latest_arrival_at, 'direction', t.direction,
          'campus', jsonb_build_object('id', c.id, 'code', c.code, 'short_name', c.short_name),
          'status', t.status, 'trip_status', t.status,
          'passengers', n.passengers, 'seats_left', t.seats_total - n.passengers, 'seats_total', t.seats_total,
          'pending_requests', (
            select count(*) from public.ride_requests as r
            where r.trip_id = t.id and r.kind = 'request' and r.status = 'pending' and r.expires_at > v_now
              and not private.is_blocked_between(v_uid, r.passenger_id)),
          'weekly', private.series_weekdays(t.id) is not null, 'changed', false,
          'cancel_reason_code', t.cancel_reason_code, 'late_cancel', t.late_cancel,
          'driver', null, 'pickup_eta_at', null, 'promised_pickup_at', null) as v
      from public.trips as t
      join public.campuses as c on c.id = t.campus_id
      -- A finished drive counts who rode (capped at the car's seats, or the page schema refuses the row).
      cross join lateral (
        select case when t.status in ('arrived', 'completed')
          then least((select count(*) from public.bookings as b
            where b.trip_id = t.id and coalesce(b.status_before_dispute, b.status) = 'completed'), t.seats_total)
          else t.seats_booked end as passengers) as n
      where p_role in ('all', 'driving')
        and t.driver_id = v_uid
        and t.departure_at >= p_from and t.departure_at < p_to
        and t.departure_at >= v_now - interval '30 days'
        and (t.status <> 'cancelled' or t.departure_at < v_now or t.cancelled_at > v_now - interval '24 hours')
      union all
      -- The caller's seats: on each trip the live one, or else the latest.
      select t.departure_at, t.id, jsonb_build_object(
          'side', 'riding', 'trip_id', t.id, 'booking_id', b.id,
          'departs_at', t.departure_at, 'latest_arrival_at', t.latest_arrival_at, 'direction', t.direction,
          'campus', jsonb_build_object('id', c.id, 'code', c.code, 'short_name', c.short_name),
          'status', b.status, 'trip_status', t.status,
          'passengers', null, 'seats_left', null, 'seats_total', null, 'pending_requests', null,
          'weekly', false, 'changed', b.status = 'confirmed' and b.edit_seq_seen < t.edit_seq,
          'cancel_reason_code', case
            when b.cancel_reason_code in ('safety_block', 'moderation')
              or (b.cancel_reason_code = 'trip_cancelled' and t.cancel_reason_code in ('safety_block', 'moderation'))
              then 'other'
            when b.status = 'cancelled_by_driver' and b.cancel_reason_code = 'trip_cancelled'
              then coalesce(t.cancel_reason_code, b.cancel_reason_code)::text
            else b.cancel_reason_code::text end,
          'late_cancel', b.late_cancel,
          'driver', private.person(v_uid, t.driver_id),
          'pickup_eta_at', s.planned_eta_at, 'promised_pickup_at', s.promised_at)
      from (
        select distinct on (b.trip_id) b.*
        from public.bookings as b
        where p_role in ('all', 'riding') and b.passenger_id = v_uid
        order by b.trip_id, (b.status::text not like 'cancelled%') desc, b.created_at desc, b.id) as b
      join public.trips as t on t.id = b.trip_id
      join public.campuses as c on c.id = t.campus_id
      left join public.trip_stops as s on s.id = b.pickup_stop_id and s.status <> 'removed'
        and b.status::text not like 'cancelled%'
      where t.departure_at >= p_from and t.departure_at < p_to
        and t.departure_at >= v_now - interval '30 days'
        and (b.status::text not like 'cancelled%' or t.departure_at < v_now
          or b.cancelled_at > v_now - interval '24 hours')
        and not private.is_blocked_between(v_uid, t.driver_id)
    ) as x), '[]');
end;
$$;
revoke all on function public.list_my_trips(timestamptz, timestamptz, text) from public, anon, service_role;
grant execute on function public.list_my_trips(timestamptz, timestamptz, text) to authenticated;
comment on function public.list_my_trips(timestamptz, timestamptz, text) is
  'B36, 05 M12: the caller''s trips as driver and as passenger departing in a range of at most 31 days, soonest first.';
