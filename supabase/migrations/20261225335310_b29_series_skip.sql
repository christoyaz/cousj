-- B29 series management, part b (03 §4.2 "Series management", §3.2, §1.4, §1.8; 02 §6.3.2): the driver skips one
-- date of a weekly series or brings it back. Standing bookings come with B37.

-- The date must be one the series still runs on: from today (or its start) to its end, at most a year ahead, on one
-- of its weekdays.
create function private.check_series_date(p_series public.trip_series, p_date date, p_now timestamptz) returns void
language plpgsql stable set search_path = ''
as $$
declare
  v_today constant date := (p_now at time zone p_series.tz)::date;
begin
  if p_date is null or p_date < greatest(p_series.starts_on, v_today) or p_date > v_today + 366
    or p_date > p_series.ends_on or not (extract(isodow from p_date)::smallint = any (p_series.weekdays)) then
    perform private.invalid_input('local_date', 'series_date');
  end if;
end;
$$;
revoke all on function private.check_series_date(public.trip_series, date, timestamptz)
  from public, anon, authenticated, service_role;

-- A date not yet made gets a skip; a made one is cancelled as cancel_trip cancels it (late rules and all), then
-- skipped. Skipping only takes away, so a suspended driver may (as cancel_trip).
create function public.skip_series_date(p_series_id uuid, p_local_date date,
  p_reason_code public.cancel_reason default null, p_reason_text text default null, p_ack_late boolean default false,
  p_client_request_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_response jsonb;
  v_series public.trip_series;
  v_trip public.trips;
  v_core jsonb := '{"late": false, "refunded_bookings": 0}'::jsonb;
  v_cancelled uuid;
begin
  perform private.assert_not_deleted(v_uid);
  v_response := private.idem_begin(v_uid, 'skip_series_date', p_client_request_id,
    jsonb_build_object('series_id', p_series_id, 'local_date', p_local_date::text, 'reason_code', p_reason_code,
      'reason_text', p_reason_text, 'ack_late', coalesce(p_ack_late, false)));
  if v_response is not null then
    return v_response;
  end if;
  v_series := private.lock_own_series(p_series_id, v_uid, array['active', 'paused']::public.series_status[]);
  perform private.check_series_date(v_series, p_local_date, v_now);
  perform private.check_driver_reason(p_reason_code, p_reason_text, false);
  -- Locked, so that an edit moving the trip to another date cannot slip between this read and the cancel.
  select * into v_trip from public.trips as t where t.series_id = p_series_id and t.occurrence_date = p_local_date
  for update;
  if v_trip.id is null then
    if (p_local_date + v_series.local_departure_time) at time zone v_series.tz <= v_now then
      perform private.invalid_input('local_date', 'past');
    end if;
  elsif v_trip.status <> 'cancelled' then
    v_core := private.cancel_trip_core(v_trip.id, v_uid, p_reason_code, p_reason_text, p_ack_late, v_now);
    v_cancelled := v_trip.id;
  end if;
  insert into public.trip_series_exceptions (series_id, local_date, kind, created_by)
  values (p_series_id, p_local_date, 'skip', v_uid)
  on conflict on constraint trip_series_exceptions_key do nothing;
  return private.idem_finish(v_uid, p_client_request_id, v_core || jsonb_build_object('series_id', p_series_id,
    'local_date', p_local_date, 'cancelled_trip_id', v_cancelled));
end;
$$;
revoke all on function public.skip_series_date(uuid, date, public.cancel_reason, text, boolean, uuid)
  from public, anon, service_role;
grant execute on function public.skip_series_date(uuid, date, public.cancel_reason, text, boolean, uuid)
  to authenticated;
comment on function public.skip_series_date(uuid, date, public.cancel_reason, text, boolean, uuid) is
  'B29, 03 §4.2: the driver skips one date of a weekly series; a trip already made for it is cancelled (late rules apply).';

-- Drops the driver's skip, or records that they drive on a holiday, and makes the dates inside the horizon. It makes
-- trips, so it asks what resume asks, and only for a date still far enough ahead to be published. A trip already
-- cancelled stays cancelled: a series has one trip per date (02 §6.3). trip_id is the date's own trip, null when none
-- was made (beyond the horizon, a paused series, or an overlap, which leaves a conflict_skip).
create function public.restore_series_date(p_series_id uuid, p_local_date date, p_client_request_id uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_response jsonb;
  v_series public.trip_series;
  v_status public.trip_status;
  v_holiday boolean;
  v_skips integer;
  v_made uuid[];
  v_trip uuid;
begin
  perform private.assert_not_deleted(v_uid);
  v_response := private.idem_begin(v_uid, 'restore_series_date', p_client_request_id,
    jsonb_build_object('series_id', p_series_id, 'local_date', p_local_date::text));
  if v_response is not null then
    return v_response;
  end if;
  v_series := private.lock_own_series(p_series_id, v_uid, array['active', 'paused']::public.series_status[]);
  perform private.check_series_date(v_series, p_local_date, v_now);
  if (p_local_date + v_series.local_departure_time) at time zone v_series.tz
    <= v_now + make_interval(mins => (private.setting('trip.publish_min_lead') #>> '{}')::integer) then
    perform private.invalid_input('local_date', 'past');
  end if;
  perform private.assert_driver(v_uid);
  if not private.has_consent(v_uid, 'live_location', private.consent_version('live_location')) then
    raise exception using errcode = 'PT409', message = 'live_consent_required',
      detail = json_build_object('purpose', 'live_location')::text, hint = 'errors.live_consent_required';
  end if;
  select t.status into v_status from public.trips as t
  where t.series_id = p_series_id and t.occurrence_date = p_local_date;
  if v_status = 'cancelled' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_status)::text, hint = 'errors.invalid_state';
  end if;
  delete from public.trip_series_exceptions as x
  where x.series_id = p_series_id and x.local_date = p_local_date and x.kind = 'skip';
  get diagnostics v_skips = row_count;
  v_holiday := v_series.skip_holidays and private.is_holiday(p_local_date, v_series.campus_id);
  if v_status is not null or (v_skips = 0 and not v_holiday) then
    perform private.invalid_input('local_date', 'not_skipped');
  end if;
  if v_holiday then
    delete from public.trip_series_exceptions as x
    where x.series_id = p_series_id and x.local_date = p_local_date and x.kind = 'holiday_skip';
    insert into public.trip_series_exceptions (series_id, local_date, kind, created_by)
    values (p_series_id, p_local_date, 'holiday_override', v_uid)
    on conflict on constraint trip_series_exceptions_key do nothing;
  end if;
  v_made := private.materialise_series(p_series_id, v_now);
  select t.id into v_trip from public.trips as t
  where t.series_id = p_series_id and t.occurrence_date = p_local_date;
  return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('series_id', p_series_id,
    'local_date', p_local_date, 'trip_id', v_trip, 'trip_ids', to_jsonb(v_made)));
end;
$$;
revoke all on function public.restore_series_date(uuid, date, uuid) from public, anon, service_role;
grant execute on function public.restore_series_date(uuid, date, uuid) to authenticated;
comment on function public.restore_series_date(uuid, date, uuid) is
  'B29, 03 §4.2: the driver brings back a skipped date of a weekly series, or drives it although it is a holiday.';
