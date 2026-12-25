-- B29 series reads (design 05 M12 list_my_series, M33 get_trip_series). Read only: the weekly trips a member drives
-- and the weekly seats they hold; and, for the driver, one weekly trip's rule with the dates of the next 7 days and
-- its standing passengers. No coordinate or route leaves either. These reads give a passenger nothing of the driver's
-- own rule (02 §6.3.1 still lets a standing passenger read the series row).

-- The part of a weekly trip that its driver and its passengers both read (as get_series_booking's `series`).
create function private.series_brief(p_series public.trip_series) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', (p_series).id,
    'direction', (p_series).direction,
    'campus', (
      select jsonb_build_object('id', c.id, 'code', c.code, 'name', c.name)
      from public.campuses as c where c.id = (p_series).campus_id),
    'local_departure_time', to_char((p_series).local_departure_time, 'HH24:MI'),
    'tz', (p_series).tz,
    'status', (p_series).status,
    'paused_until', (p_series).paused_until,
    'ends_on', (p_series).ends_on)
$$;
revoke all on function private.series_brief(public.trip_series) from public, anon, authenticated, service_role;

-- What the driver reads besides: their own label, days, promise and seats.
create function private.series_rule(p_series public.trip_series) returns jsonb
language sql stable set search_path = ''
as $$
  select private.series_brief(p_series) || jsonb_build_object(
    'home_label', (p_series).home_label,
    'weekdays', to_jsonb((p_series).weekdays),
    'local_latest_arrival_time', to_char((p_series).local_latest_arrival_time, 'HH24:MI'),
    'seats_total', (p_series).seats_total)
$$;
revoke all on function private.series_rule(public.trip_series) from public, anon, authenticated, service_role;

create function public.list_my_series() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
begin
  perform private.assert_active_member(v_uid);
  return jsonb_build_object(
    'driving', (
      select coalesce(jsonb_agg(private.series_rule(s) order by s.local_departure_time, s.id), '[]')
      from public.trip_series as s
      where s.driver_id = v_uid and s.status <> 'ended'),
    'riding', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'series_booking_id', sb.id,
          'status', sb.status,
          'weekday', sb.weekday,
          'pickup_label', sb.pickup_label,
          'member', jsonb_build_object('user_id', p.id, 'first_name', p.first_name, 'last_name', p.last_name,
            'verified', private.is_verified(p.id)),
          'series', private.series_brief(s))
        order by sb.weekday, s.local_departure_time, sb.id), '[]')
      from public.series_bookings as sb
      join public.trip_series as s on s.id = sb.series_id
      join public.profiles as p on p.id = sb.driver_id
      where sb.passenger_id = v_uid and sb.status <> 'ended'
        and not private.is_blocked_between(sb.driver_id, sb.passenger_id)));
end;
$$;
revoke all on function public.list_my_series() from public, anon, service_role;
grant execute on function public.list_my_series() to authenticated;
comment on function public.list_my_series() is
  'B29, 05 M12: the weekly trips the caller drives and the weekly seats they hold, ended ones left out.';

create function public.get_trip_series(p_series_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_series public.trip_series;
  v_today date;
  v_lead interval;
  v_horizon timestamptz;
begin
  perform private.assert_not_deleted(v_uid);
  select * into v_series from public.trip_series as s where s.id = p_series_id;
  if not found or v_series.driver_id is distinct from v_uid then
    perform private.not_found('series_id');
  end if;
  v_today := (now() at time zone v_series.tz)::date;
  -- The materialiser's window (03 §3.2), so that next week's trip shows once today's has left.
  v_lead := make_interval(mins => (private.setting('trip.publish_min_lead') #>> '{}')::integer);
  v_horizon := private.publish_horizon_end(now());
  return private.series_rule(v_series) || jsonb_build_object(
    'starts_on', v_series.starts_on,
    'notes', v_series.notes,
    'edit_seq', v_series.edit_seq,
    'next', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'local_date', d.local_date,
          'trip_id', t.id,
          'status', t.status,
          -- A date with no trip says why; a holiday the job has not reached yet is already known.
          'skipped', case when t.id is null then coalesce(x.kind,
            case when v_series.skip_holidays and h.name is not null and not x.overridden
              then 'holiday_skip'::public.series_exception_kind end) end,
          'holiday', h.name)
        order by d.local_date), '[]')
      from (
        select v_today + i as local_date from generate_series(0, (v_horizon at time zone v_series.tz)::date - v_today) as i
      ) as d
      left join public.trips as t on t.series_id = v_series.id and t.occurrence_date = d.local_date
      left join lateral (
        select h.name from public.holidays as h
        where h.local_date = d.local_date and (h.campus_id is null or h.campus_id = v_series.campus_id)
        order by h.campus_id nulls last, h.name limit 1
      ) as h on true
      cross join lateral (
        select
          (array_agg(e.kind order by e.kind) filter (where e.kind <> 'holiday_override'))[1] as kind,
          coalesce(bool_or(e.kind = 'holiday_override'), false) as overridden
        from public.trip_series_exceptions as e
        where e.series_id = v_series.id and e.local_date = d.local_date
      ) as x0
      cross join lateral (
        select case when x0.overridden and x0.kind = 'holiday_skip' then null else x0.kind end as kind,
          x0.overridden
      ) as x
      cross join lateral (
        select (d.local_date + v_series.local_departure_time) at time zone v_series.tz as departs_at
      ) as dep
      -- A date with a trip is listed as it is. One without is listed only while the job could still make it.
      where v_series.status <> 'ended' and (t.id is not null or (
        extract(isodow from d.local_date)::smallint = any (v_series.weekdays)
        and d.local_date >= v_series.starts_on
        and (v_series.ends_on is null or d.local_date <= v_series.ends_on)
        and dep.departs_at > now() + v_lead and dep.departs_at <= v_horizon
        and not (v_series.status = 'paused'
          and (v_series.paused_until is null or d.local_date < v_series.paused_until))))),
    'passengers', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'series_booking_id', sb.id,
          'status', sb.status,
          'weekday', sb.weekday,
          'pickup_label', sb.pickup_label,
          'member', jsonb_build_object('user_id', p.id, 'first_name', p.first_name, 'last_name', p.last_name,
            'verified', private.is_verified(p.id)))
        order by sb.weekday, sb.created_at, sb.id), '[]')
      from public.series_bookings as sb
      join public.profiles as p on p.id = sb.passenger_id
      where sb.series_id = v_series.id and sb.status <> 'ended'
        and not private.is_blocked_between(sb.driver_id, sb.passenger_id)));
end;
$$;
revoke all on function public.get_trip_series(uuid) from public, anon, service_role;
grant execute on function public.get_trip_series(uuid) to authenticated;
comment on function public.get_trip_series(uuid) is
  'B29, 05 M33: the driver''s weekly trip, the dates to the publishing horizon and the standing passengers.';
