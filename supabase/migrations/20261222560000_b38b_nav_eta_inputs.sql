-- B38b (04 §5.6; decisions log, 23 Dec 2026). The driver's phone turns eta-live's leg times into arrival times with
-- the factor of the hour (eta.tod_factors, a staff setting the phone cannot read) and the pickup dwell, so the
-- driver-only navigation read now gives both. Nothing else changes: same caller check, same states, same stops.
create or replace function public.get_navigation_stops(p_trip_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.trips;
begin
  perform private.assert_active_member(v_uid);
  select * into v from public.trips as t where t.id = p_trip_id;
  if not found or v.driver_id is distinct from v_uid then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  if v.status not in ('scheduled', 'boarding', 'in_progress') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status, 'allowed', array['scheduled', 'boarding', 'in_progress'])::text,
      hint = 'errors.invalid_state';
  end if;
  return jsonb_build_object(
    'trip_id', v.id,
    'direction', v.direction,
    'tod_factor', private.tod_factor(now()),
    'dwell_s', private.setting('trip.pickup_dwell_s'),
    'stops', coalesce((
      select jsonb_agg(x.stop order by x.ord)
      from (
        select s.seq::integer as ord, jsonb_build_object('seq', s.seq, 'kind', s.kind, 'label', s.label,
          'lat', extensions.st_y(s.point::extensions.geometry), 'lng', extensions.st_x(s.point::extensions.geometry)) as stop
        from public.trip_stops as s
        join public.bookings as b on b.id = s.booking_id
        where s.trip_id = v.id and s.kind in ('pickup', 'dropoff') and s.status = 'pending' and s.point is not null
          and (b.status = 'confirmed' or (b.status = 'boarded' and s.kind = 'dropoff'))
        union all
        select 1000, jsonb_build_object('seq', null, 'kind', 'campus', 'label', c.short_name,
          'lat', extensions.st_y(c.location::extensions.geometry), 'lng', extensions.st_x(c.location::extensions.geometry))
        from public.campuses as c where c.id = v.campus_id and v.direction = 'to_campus'
        union all
        select 1000, jsonb_build_object('seq', d.seq, 'kind', d.kind, 'label', d.label,
          'lat', extensions.st_y(d.point::extensions.geometry), 'lng', extensions.st_x(d.point::extensions.geometry))
        from public.trip_stops as d
        where d.trip_id = v.id and d.kind = 'destination' and d.status = 'pending' and d.point is not null
          and v.direction = 'from_campus'
      ) as x), '[]'));
end;
$$;
-- create or replace keeps the grants; restated so the file stands alone (03 §1.1).
revoke all on function public.get_navigation_stops(uuid) from public, anon, service_role;
grant execute on function public.get_navigation_stops(uuid) to authenticated;
comment on function public.get_navigation_stops(uuid) is
  'B38, 03 §4.7: the trip''s driver reads the stops still to reach, in route order, with coordinates, for the Navigate hand-off, plus the hour''s traffic factor and the pickup dwell for the live arrival times (B38b); nothing is logged.';
