-- B29 series management, update_trip_series (03 §4.2, §3.2, §3.8; DS-06's "Every Monday"): the driver changes what
-- the weekly trip makes from now on. Only the template changes. A date already made is edited one at a time with
-- update_trip (its route and passengers need their own quote), so the answer lists those still to leave.
create function public.update_trip_series(p_series_id uuid, p_expected_edit_seq integer, p_patch jsonb,
  p_client_request_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  c_keys constant text[] := array['departure_time', 'latest_arrival_time', 'seats_total', 'notes'];
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_response jsonb;
  v_series public.trip_series;
  v_key text;
  v_departure time;
  v_latest time;
  v_seats numeric;
  v_notes text;
  v_times record;
  v_changed text;
  v_made uuid[];
  v_seq integer;
begin
  perform private.assert_driver(v_uid);
  v_response := private.idem_begin(v_uid, 'update_trip_series', p_client_request_id, jsonb_build_object(
    'series_id', p_series_id, 'expected_edit_seq', p_expected_edit_seq, 'patch', p_patch));
  if v_response is not null then
    return v_response;
  end if;
  v_series := private.lock_own_series(p_series_id, v_uid, array['active', 'paused']::public.series_status[]);
  if v_series.edit_seq is distinct from p_expected_edit_seq then
    raise exception using errcode = 'PT409', message = 'version_conflict',
      detail = json_build_object('edit_seq', v_series.edit_seq)::text, hint = 'errors.version_conflict';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    perform private.invalid_input('patch', 'object');
  end if;
  if exists (select 1 from jsonb_object_keys(p_patch) as k where k <> all (c_keys)) then
    perform private.invalid_input('patch', 'unknown_key'); -- the pin and the days are not editable yet
  end if;
  perform private.rl_hit('update_trip', v_uid::text,
    (private.setting('limits.trip_edits_per_day') #>> '{}')::integer, interval '1 day');

  v_departure := v_series.local_departure_time;
  v_latest := v_series.local_latest_arrival_time;
  v_seats := v_series.seats_total;
  v_notes := v_series.notes;
  if p_patch ?| array['departure_time', 'latest_arrival_time'] then
    -- The rules publish_trip's repeat holds, over the series' own days and drive.
    select * into v_times from private.check_repeat(jsonb_build_object(
      'weekdays', to_jsonb(v_series.weekdays),
      'local_departure_time', coalesce(p_patch -> 'departure_time', to_jsonb(to_char(v_departure, 'HH24:MI'))),
      'local_latest_arrival_time',
        coalesce(p_patch -> 'latest_arrival_time', to_jsonb(to_char(v_latest, 'HH24:MI')), 'null'::jsonb),
      'starts_on', to_jsonb((v_now at time zone v_series.tz)::date)),
      v_series.direction = 'to_campus', v_series.route_duration_s, v_now);
    v_departure := v_times.o_departure_time;
    v_latest := v_times.o_latest_arrival_time;
  end if;
  if p_patch ? 'seats_total' then
    if jsonb_typeof(p_patch -> 'seats_total') <> 'number' then
      perform private.invalid_input('seats_total', 'seats_1_to_4');
    end if;
    v_seats := (p_patch ->> 'seats_total')::numeric;
    if v_seats <> trunc(v_seats) or v_seats not between 1 and 4 then
      perform private.invalid_input('seats_total', 'seats_1_to_4');
    end if;
  end if;
  if p_patch ? 'notes' then
    if jsonb_typeof(p_patch -> 'notes') not in ('string', 'null') then
      perform private.invalid_input('notes', 'text');
    end if;
    v_notes := nullif(private.clean_text(p_patch ->> 'notes', true), '');
    if char_length(v_notes) > 300 then
      perform private.invalid_input('notes', 'max_length');
    end if;
  end if;

  v_changed := concat_ws(',',
    case when v_departure is distinct from v_series.local_departure_time then 'departure_time' end,
    case when v_latest is distinct from v_series.local_latest_arrival_time then 'latest_arrival_time' end,
    case when v_seats <> v_series.seats_total then 'seats_total' end,
    case when v_notes is distinct from v_series.notes then 'notes' end);
  v_seq := v_series.edit_seq;
  if v_changed <> '' then
    v_seq := v_seq + 1;
    update public.trip_series as s
    set local_departure_time = v_departure, local_latest_arrival_time = v_latest,
      seats_total = v_seats::smallint, notes = v_notes, edit_seq = v_seq
    where s.id = p_series_id;
    perform private.audit(v_uid, 'trip.edit', 'trip_series', p_series_id::text,
      jsonb_build_object('edit_seq', v_seq, 'changed', v_changed));
  end if;
  select coalesce(array_agg(t.id order by t.departure_at), '{}') into v_made
  from public.trips as t
  where t.series_id = p_series_id and t.status = 'scheduled' and t.departure_at > v_now;
  return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('series_id', p_series_id,
    'edit_seq', v_seq, 'made_trip_ids', to_jsonb(v_made)));
end;
$$;
revoke all on function public.update_trip_series(uuid, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function public.update_trip_series(uuid, integer, jsonb, uuid) to authenticated;
comment on function public.update_trip_series(uuid, integer, jsonb, uuid) is
  'B29, 03 §4.2: the driver changes the times, seats and note a weekly trip makes from now on; made dates are edited one at a time.';
