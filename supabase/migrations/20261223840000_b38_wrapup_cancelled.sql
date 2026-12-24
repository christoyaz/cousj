-- B38, fault 10 of the trip day audit (24 Dec 2026): a passenger marked absent (or a driver marked « didn't come »)
-- must still reach the contest when the driver then interrupts the trip. open_contest has no status check and the
-- window runs 24 h (03 §3.12), but get_trip_wrap_up refused every cancelled trip, so the sheet that offers the contest
-- had nothing to show. A cancelled trip now answers only for seats that carry a no-show mark, and only to those who
-- may read them: the driver (every marked seat, with its rider) and a passenger (their own marked seat). A cancelled
-- trip with no marked seat visible to the caller stays invalid_state, as before; every other state is unchanged.
-- As 20261222600000 otherwise.
create or replace function public.get_trip_wrap_up(p_trip_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.trips;
  v_found boolean;
  v_driver boolean;
  v_own public.bookings;
  v_mark public.reliability_events;
begin
  perform private.assert_active_member(v_uid);
  select * into v from public.trips as t where t.id = p_trip_id;
  v_found := found;
  v_driver := v_found and v.driver_id is not distinct from v_uid;
  if v_found and not v_driver then
    -- bookings_live_key allows one confirmed or boarded seat per trip; the newest seat wins, as get_trip's does.
    select * into v_own from public.bookings as b
    where b.trip_id = p_trip_id and b.passenger_id = v_uid
      and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
    order by b.confirmed_at desc, b.id limit 1;
  end if;
  if not v_found or (not v_driver and (v_own.id is null or private.is_blocked_between(v_uid, v.driver_id))) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  if v.status = 'cancelled' then
    -- an interrupted trip: only a seat that carries a no-show mark, read by the driver (with the rider) or by its
    -- own passenger, so the contest stays reachable. The gate uses the aggregate's statuses below, so what the
    -- driver reads never depends on another seat; a trip cancelled before it ran has no mark and stays refused
    if not exists (
      select 1 from public.bookings as b
      where b.trip_id = v.id
        and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
        and exists (select 1 from public.reliability_events as m where m.booking_id = b.id and m.kind = 'no_show')
        and ((v_driver and private.person(v_uid, b.passenger_id) is not null) or b.id = v_own.id)
    ) then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v.status, 'allowed', array['in_progress', 'arrived', 'completed'])::text,
        hint = 'errors.invalid_state';
    end if;
  elsif v.status not in ('in_progress', 'arrived', 'completed') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status, 'allowed', array['in_progress', 'arrived', 'completed'])::text,
      hint = 'errors.invalid_state';
  end if;
  select * into v_mark from public.reliability_events as r
  where r.trip_id = v.id and r.kind = 'late_arrival' and r.status <> 'voided';
  return jsonb_build_object(
    'trip_id', v.id,
    'trip_status', v.status,
    'arrived_at', v.arrived_at,
    'bookings', coalesce((
      select jsonb_agg(y.j order by y.seq nulls last, y.confirmed_at, y.id)
      from (
        select b.id, b.confirmed_at, s.seq,
          jsonb_build_object('booking_id', b.id, 'status', b.status,
            'arrival', case when b.completed_at is not null then jsonb_build_object('at', b.completed_at,
              'source', b.arrival_source) end,
            'late', case when b.late_by_s is not null then jsonb_build_object(
              'minutes', pg_catalog.ceil(b.late_by_s / 60.0)::integer, 'mark', v_mark.id is not null,
              'contest_until', v_mark.contest_until, 'mark_status', v_mark.status) end,
            'no_show', (select jsonb_build_object('by', m.role, 'at', m.created_at, 'contest_until', m.contest_until,
                'status', m.status)
              from public.reliability_events as m
              where m.booking_id = b.id and m.kind = 'no_show' order by m.id desc limit 1))
          || case when v_driver then jsonb_build_object('rider', private.person(v_uid, b.passenger_id))
                  else '{}'::jsonb end as j
        from public.bookings as b
        left join public.trip_stops as s on s.id = b.pickup_stop_id
        where b.trip_id = v.id
          and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
          and (v.status <> 'cancelled' or exists (
            select 1 from public.reliability_events as m where m.booking_id = b.id and m.kind = 'no_show'))
          and ((v_driver and private.person(v_uid, b.passenger_id) is not null) or b.id = v_own.id)
      ) as y), '[]'));
end;
$$;
revoke all on function public.get_trip_wrap_up(uuid) from public, anon, service_role;
grant execute on function public.get_trip_wrap_up(uuid) to authenticated;
comment on function public.get_trip_wrap_up(uuid) is
  'The trip day''s end for its driver or a seated passenger: arrivals, late and no-show marks (03 §3.10); an interrupted trip answers only for its no-show-marked seats, so the contest stays reachable.';
