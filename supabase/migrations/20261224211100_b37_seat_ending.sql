-- B37 part 4a (design 03 §3.6 SB-4, §4.6; 05 M34): ending a standing weekly seat and reading it.
--  * private.end_standing_seat: the one place a seat ends (reason, ended_at, the other side told or not).
--  * private.tell_seat_ended: tells one side that a seat ended, once per seat (the dedupe key is the seat's).
--  * public.end_series_booking(p_series_booking_id): the seat's passenger or its series' driver ends it, always free; the
--    other side is told (series_booking.ended). Ending an ended seat answers with the first ending and writes nothing.
--  * public.get_series_booking(p_series_booking_id): the seat, its series, the other member and the next 8 booked weeks.
-- Lock order (03 §1.8): the series FOR NO KEY UPDATE (level 1), then the seat (6). The weekly scope of the cancels, the
-- series' hooks, the weekly request, the renewal and the retention come in the parts that follow (no seat exists before
-- the weekly request), so this part ends and reads the seats that part 1's fixtures and later parts create.

create function private.end_standing_seat(p_id uuid, p_reason text, p_now timestamptz, p_tell boolean) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_sb public.series_bookings;
begin
  update public.series_bookings as sb set status = 'ended', ended_at = p_now, ended_reason = p_reason
  where sb.id = p_id and sb.status in ('active', 'paused')
  returning * into v_sb;
  if not found then
    return;
  end if;
  if p_tell and v_sb.passenger_id is not null then
    perform private.emit('series_booking.ended', v_sb.passenger_id,
      jsonb_build_object('series_booking_id', v_sb.id, 'series_id', v_sb.series_id, 'campus_id', s.campus_id,
        'direction', s.direction), 'series_booking.ended:' || v_sb.id::text)
    from public.trip_series as s where s.id = v_sb.series_id;
  end if;
end;
$$;
revoke all on function private.end_standing_seat(uuid, text, timestamptz, boolean) from public, anon, authenticated, service_role;
comment on function private.end_standing_seat(uuid, text, timestamptz, boolean) is
  'B37, 03 SB-4: ends one live standing seat (no-op when ended); p_tell tells the passenger series_booking.ended.';

-- Tells one side that a seat ended, once per seat (the dedupe key is the seat's).
create function private.tell_seat_ended(p_seat uuid, p_to uuid) returns void
language plpgsql volatile set search_path = ''
as $$
begin
  if p_to is null then
    return;
  end if;
  perform private.emit('series_booking.ended', p_to,
    jsonb_build_object('series_booking_id', sb.id, 'series_id', sb.series_id, 'campus_id', s.campus_id,
      'direction', s.direction), 'series_booking.ended:' || sb.id::text)
  from public.series_bookings as sb join public.trip_series as s on s.id = sb.series_id where sb.id = p_seat;
end;
$$;
revoke all on function private.tell_seat_ended(uuid, uuid) from public, anon, authenticated, service_role;

-- The seat's passenger or its series' driver ends the seat, always free (SB-4). §1.8: the series FOR NO KEY UPDATE (level 1),
-- then the seat (level 6); no trip and no user lock is needed, as only the seat is written.
create function public.end_series_booking(p_series_booking_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v public.series_bookings;
  v_reason text;
begin
  perform private.assert_not_deleted(v_uid);
  select * into v from public.series_bookings as sb where sb.id = p_series_booking_id;
  if not found or not (coalesce(v_uid = v.passenger_id, false) or coalesce(v_uid = v.driver_id, false))
    or private.is_blocked_between(v.driver_id, v.passenger_id) then
    perform private.not_found('series_booking_id');
  end if;
  perform 1 from public.trip_series as s where s.id = v.series_id for no key update;
  select * into v from public.series_bookings as sb where sb.id = p_series_booking_id for update;
  if not (coalesce(v_uid = v.passenger_id, false) or coalesce(v_uid = v.driver_id, false))
    or private.is_blocked_between(v.driver_id, v.passenger_id) then
    perform private.not_found('series_booking_id');
  end if;
  if v.status <> 'ended' then
    v_reason := case when v_uid = v.passenger_id then 'ended_by_passenger' else 'ended_by_driver' end;
    perform private.end_standing_seat(v.id, v_reason, v_now, false);
    perform private.tell_seat_ended(v.id, case when v_uid = v.passenger_id then v.driver_id else v.passenger_id end);
    select * into v from public.series_bookings as sb where sb.id = p_series_booking_id;
  end if;
  return jsonb_build_object('series_booking_id', v.id, 'status', v.status, 'ended_at', v.ended_at,
    'ended_reason', v.ended_reason);
end;
$$;
revoke all on function public.end_series_booking(uuid) from public, anon, service_role;
grant execute on function public.end_series_booking(uuid) to authenticated;
comment on function public.end_series_booking(uuid) is
  'B37, 03 SB-4: the passenger or the driver ends a standing weekly seat, free; the other side is told; ended twice is a no-op.';

-- 05 M34: the seat as its two members read it, the other member beside it and the next booked weeks of the seat (at most 8).
create function public.get_series_booking(p_series_booking_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.series_bookings;
  v_series public.trip_series;
  v_campus public.campuses;
  v_other uuid;
  v_passenger boolean;
begin
  perform private.assert_not_deleted(v_uid);
  select * into v from public.series_bookings as sb where sb.id = p_series_booking_id;
  if not found or not (coalesce(v_uid = v.passenger_id, false) or coalesce(v_uid = v.driver_id, false))
    or private.is_blocked_between(v.driver_id, v.passenger_id) then
    perform private.not_found('series_booking_id');
  end if;
  v_passenger := coalesce(v_uid = v.passenger_id, false);
  v_other := case when v_passenger then v.driver_id else v.passenger_id end;
  select * into v_series from public.trip_series as s where s.id = v.series_id;
  select * into v_campus from public.campuses as c where c.id = v_series.campus_id;
  return jsonb_build_object(
    'id', v.id,
    'status', v.status,
    'weekday', v.weekday,
    'as', case when v_passenger then 'passenger' else 'driver' end,
    'pickup_label', v.pickup_label,
    'pickup_offset_s', v.pickup_offset_s,
    'ended_at', v.ended_at,
    'ended_reason', v.ended_reason,
    'series', jsonb_build_object(
      'id', v_series.id,
      'direction', v_series.direction,
      'campus', jsonb_build_object('id', v_campus.id, 'code', v_campus.code, 'name', v_campus.name),
      'local_departure_time', to_char(v_series.local_departure_time, 'HH24:MI'),
      'tz', v_series.tz,
      'status', v_series.status,
      'paused_until', v_series.paused_until,
      'ends_on', v_series.ends_on),
    'member', (
      select jsonb_build_object('user_id', p.id, 'first_name', p.first_name, 'last_name', p.last_name,
        'verified', private.is_verified(p.id))
      from public.profiles as p where p.id = v_other),
    'upcoming', (
      select coalesce(jsonb_agg(jsonb_build_object('trip_id', x.trip_id, 'booking_id', x.booking_id,
        'departure_at', x.departure_at, 'booking_status', x.status) order by x.departure_at, x.trip_id), '[]')
      from (
        select t.id as trip_id, b.id as booking_id, t.departure_at, b.status
        from public.bookings as b join public.trips as t on t.id = b.trip_id
        where b.series_booking_id = v.id and b.status in ('confirmed', 'boarded')
          and t.status in ('scheduled', 'boarding', 'in_progress')
        order by t.departure_at, t.id limit 8) as x));
end;
$$;
revoke all on function public.get_series_booking(uuid) from public, anon, service_role;
grant execute on function public.get_series_booking(uuid) to authenticated;
comment on function public.get_series_booking(uuid) is
  'B37, 05 M34: a standing weekly seat for its passenger or its series'' driver: the seat, the series, the other member, the next 8 booked weeks.';
