-- Issue #785 (B29; design 03 §1.8, §3.2): a series run holds a series while it waits for a driver's user lock. A
-- driver's cancel of a weekly trip holds a passenger's user lock and, on its second update of the trip, needs KEY
-- SHARE on the series, which FOR UPDATE refuses: a deadlock. materialise_series now locks the series FOR NO KEY
-- UPDATE, which still conflicts with itself and with FOR UPDATE, so two runs and a series edit still wait for each
-- other; it changes no key column of trip_series. The body is 20261217040000's with that lock strength only. The
-- hourly job's own cursor is changed separately (step/b29-materialise-error), after this one.

create or replace function private.materialise_series(p_series_id uuid, p_now timestamptz) returns uuid[]
language plpgsql set search_path = ''
as $$
declare
  v_series public.trip_series;
  v_lead interval;
  v_horizon timestamptz;
  v_from date;
  v_to date;
  v_day date;
  v_dep timestamptz;
  v_latest timestamptz;
  v_planned timestamptz;
  v_window_end timestamptz;
  v_trip uuid;
  v_made uuid[] := '{}';
  v_kind public.series_exception_kind;
begin
  select * into v_series from public.trip_series as s where s.id = p_series_id for no key update;
  if not found or v_series.status <> 'active' then
    return v_made;
  end if;
  if not private.is_active_member(v_series.driver_id)
    or not exists (select 1 from public.attestations as a
      where a.user_id = v_series.driver_id and a.kind = 'driver_licence_insurance' and a.withdrawn_at is null
        and (a.valid_until is null or a.valid_until > p_now))
    or not exists (select 1 from public.campuses as c where c.id = v_series.campus_id and c.active)
    -- Review round 1 (B29 rebuild): publish_trip's live-location consent (B28, the student's "Keep 8 Oct
    -- rule"), asked again at each run, so a withdrawal or a newer notice stops new occurrences.
    or not private.has_consent(v_series.driver_id, 'live_location', private.consent_version('live_location')) then
    return v_made;
  end if;
  -- publish_trip's lock: the overlap read and the insert see the driver's trips whole.
  perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_series.driver_id));
  v_lead := make_interval(mins => (private.setting('trip.publish_min_lead') #>> '{}')::integer);
  v_horizon := private.publish_horizon_end(p_now);
  v_from := greatest(v_series.starts_on, (p_now at time zone v_series.tz)::date);
  v_to := least(coalesce(v_series.ends_on, 'infinity'::date), (v_horizon at time zone v_series.tz)::date);
  for v_day in select v_from + n from generate_series(0, v_to - v_from) as n loop
    continue when not (extract(isodow from v_day)::smallint = any (v_series.weekdays));
    v_dep := (v_day + v_series.local_departure_time) at time zone v_series.tz; -- DST-safe (03 §1.5)
    continue when v_dep <= p_now + v_lead or v_dep > v_horizon;
    continue when exists (select 1 from public.trip_series_exceptions as x
      where x.series_id = v_series.id and x.local_date = v_day and x.kind = 'skip');
    continue when exists (select 1 from public.trips as t where t.series_id = v_series.id and t.occurrence_date = v_day);
    v_latest := (v_day + v_series.local_latest_arrival_time) at time zone v_series.tz;
    v_planned := v_dep + make_interval(secs => v_series.route_duration_s);
    v_window_end := coalesce(v_latest, v_planned, v_dep + interval '2 hours') + interval '30 minutes';
    v_kind := null;
    v_trip := null;
    if v_series.skip_holidays and private.is_holiday(v_day, v_series.campus_id)
      and not exists (select 1 from public.trip_series_exceptions as x
        where x.series_id = v_series.id and x.local_date = v_day and x.kind = 'holiday_override') then
      v_kind := 'holiday_skip';
    -- B33's helper over the occurrence's whole window (the range trips_no_overlap holds, 02 §6.3.3): the driver's
    -- live trips and the driver's own live seats as a passenger (DL-18, any campus).
    elsif private.user_has_overlap(v_series.driver_id, v_dep, v_window_end) then
      v_kind := 'conflict_skip';
    else
      begin
        insert into public.trips (series_id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
          departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_version, notes)
        values (v_series.id, v_day, v_series.driver_id, v_series.campus_id, v_series.direction, v_series.home_pin,
          v_series.home_label, v_dep, v_latest, v_planned, v_window_end,
          v_series.seats_total, 1, v_series.notes)
        on conflict (series_id, occurrence_date) where series_id is not null do nothing
        returning id into v_trip;
      exception when exclusion_violation then
        v_kind := 'conflict_skip'; -- trips_no_overlap (02 §6.3.3), the backstop against a concurrent publish
      end;
    end if;
    if v_kind is not null then
      insert into public.trip_series_exceptions (series_id, local_date, kind)
      values (v_series.id, v_day, v_kind)
      on conflict on constraint trip_series_exceptions_key do nothing
      returning id into v_trip;
      if v_trip is not null then
        perform private.emit(case v_kind when 'holiday_skip' then 'series.holiday_skipped'
            else 'series.conflict_skipped' end, v_series.driver_id,
          jsonb_build_object('series_id', v_series.id, 'local_date', v_day),
          concat_ws(':', 'series.' || v_kind, v_series.id, v_day));
      end if;
      continue;
    end if;
    continue when v_trip is null; -- made by a concurrent run: idempotent
    perform private.copy_series_route(v_series.id, v_trip);
    perform private.emit('trip.materialised', v_series.driver_id,
      jsonb_build_object('trip_id', v_trip, 'series_id', v_series.id, 'local_date', v_day),
      'trip.materialised:' || v_trip);
    v_made := v_made || v_trip;
  end loop;
  if cardinality(v_made) > 0 then
    update public.trip_series as s
    set materialised_through = greatest(s.materialised_through,
      (select max(t.occurrence_date) from public.trips as t where t.id = any (v_made)))
    where s.id = v_series.id;
  end if;
  return v_made;
end;
$$;
