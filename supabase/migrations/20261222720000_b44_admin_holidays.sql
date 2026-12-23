-- B44 (design 06 §9.8, §10; 03 §3.2, §4.12; 02 §6.2.3; 08 §13): the calendar calls of the console. holidays has no
-- client DML; every change is one of these.
--   * admin_list_holidays(p_campus_id): a moderator or an admin reads the rows; with a campus, its own and the
--     all-campus ones. No member in the answer; not audited.
--   * admin_upsert_holiday(p_holiday, p_cancel_booked, p_reason, p_dry_run): admin only, with MFA. p_holiday keys: id
--     (an update), local_date and campus_id (create only; null or absent campus = every campus), name 3-120, kind,
--     confirmed, source_url, note. A day before today in Beirut is refused (past_date), a second row for a date and
--     scope too (duplicate_holiday). A dry run validates, counts and writes nothing, and needs no reason: it is what
--     the console shows before the reason is typed. The answer is the row plus existing_occurrences and
--     booked_passengers. A new row, or any save with p_cancel_booked, applies 03 §3.2 to the trips of that day and
--     scope that have not left: one with no booking is cancelled (system, holiday, no mark); a booked one gets
--     trip.holiday_prompt for its driver, or is cancelled too when p_cancel_booked. An edit of the name, kind, note,
--     source or "confirmed" touches no trip. Without p_cancel_booked, a public or USJ day leaves alone the trips of a
--     series whose driver drives on holidays (skip_holidays off, or the date restored).
-- Audit rows are written last: private.audit takes a lock on the whole log until commit, and a member's action takes
-- its trip and user locks before it.
-- Known limit: a publish, or a driver's edit onto the day, that runs while it is being saved can still put a trip on it,
-- as one a second later may (neither refuses holidays).
-- created_by stays null: every member reads holidays, and the id would say who is staff. The audit row names the actor.
--   * admin_delete_holiday(p_id, p_reason): admin only. The holiday skips of that date go (unless another row still
--     covers it) and the series make the date now if it is inside the horizon. Nothing cancelled is restored.
-- Audit: calendar.create / calendar.update / calendar.cancel_day / calendar.delete.
-- The audit catalogue is replaced whole, as every step does: main's list (20261222250000) plus the four.
-- Decided by Claude (decisions log): 06's signature (p_holiday jsonb) wins over 03 §4.12's flat one; the date and the
-- campus of a row never change; one-off trips count as occurrences (03 §3.1, §3.2).

create or replace function private.audit_catalogue() returns jsonb
language sql immutable set search_path = ''
as $$
  select '{
    "role.grant": {"fields": ["role"], "reason": true},
    "role.revoke": {"fields": ["role"], "reason": true},
    "role.bootstrap": {"fields": ["role"], "reason": true},
    "consent.grant": {"fields": ["purpose"], "reason": false},
    "consent.withdraw": {"fields": ["purpose"], "reason": false},
    "trip.publish": {"fields": ["campus_id", "direction"], "reason": false},
    "trip.edit": {"fields": ["edit_seq", "changed"], "reason": false},
    "booking.create": {"fields": ["trip_id"], "reason": false},
    "report.create": {"fields": ["target_kind"], "reason": false},
    "block.system_cancel": {"fields": ["trip_id", "booking_id"], "reason": false},
    "console.access_denied": {"fields": ["cause"], "reason": false},
    "console.session_start": {"fields": [], "reason": false},
    "user.search": {"fields": ["mode", "query_length", "result_ids"], "reason": false},
    "user.view": {"fields": [], "reason": false},
    "dispute.view": {"fields": ["subject"], "reason": false},
    "dispute.resolve": {"fields": ["subject", "decision", "booking_status"], "reason": true},
    "report.view": {"fields": [], "reason": false},
    "report.assign": {"fields": ["status", "assigned_to"], "reason": false},
    "report.dismiss": {"fields": ["status"], "reason": true},
    "report.escalate": {"fields": ["status"], "reason": true},
    "report.reopen": {"fields": ["status"], "reason": true},
    "moderation.warn": {"fields": ["suggested", "reports"], "reason": true},
    "moderation.suspend": {"fields": ["suggested", "ends_at", "trips_cancelled", "bookings_cancelled", "reports"],
      "reason": true},
    "moderation.ban": {"fields": ["suggested", "trips_cancelled", "bookings_cancelled", "reports"], "reason": true},
    "moderation.lift": {"fields": ["lifts_action_id"], "reason": true},
    "settings.update": {"fields": ["key", "old", "new", "version"], "reason": true},
    "export.requested": {"fields": [], "reason": false},
    "campus.create": {"fields": ["code", "name", "short_name", "aliases", "address", "active", "sort",
      "reference_point_moved_m", "outline"], "reason": true},
    "campus.update": {"fields": ["code", "name", "short_name", "aliases", "address", "active", "sort",
      "reference_point_moved_m", "outline"], "reason": true},
    "place.create": {"fields": ["name", "kind", "locality", "district", "campus"], "reason": true},
    "place.update": {"fields": ["name", "locality", "district", "moved_m"], "reason": true},
    "place.activate": {"fields": ["active"], "reason": true},
    "place.deactivate": {"fields": ["active"], "reason": true},
    "account.deletion_requested": {"fields": ["trips_cancelled", "seats_cancelled", "requests_cancelled"], "reason": false},
    "calendar.create": {"fields": ["local_date", "campus", "name", "kind", "confirmed", "source_url", "note"],
      "reason": true},
    "calendar.update": {"fields": ["name", "kind", "confirmed", "source_url", "note"], "reason": true},
    "calendar.cancel_day": {"fields": ["local_date", "campus", "trips_cancelled", "bookings_cancelled"], "reason": true},
    "calendar.delete": {"fields": ["local_date", "campus", "name", "kind"], "reason": true}
  }'::jsonb
$$;

create function private.holiday_json(p_row public.holidays) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('id', p_row.id, 'local_date', p_row.local_date, 'campus_id', p_row.campus_id,
    'campus_code', c.code, 'campus_short_name', c.short_name, 'name', p_row.name, 'kind', p_row.kind,
    'confirmed', p_row.confirmed, 'source_url', p_row.source_url, 'note', p_row.note, 'updated_at', p_row.updated_at)
  from (select 1) as one
  left join public.campuses as c on c.id = p_row.campus_id
$$;
revoke all on function private.holiday_json(public.holidays) from public, anon, authenticated, service_role;

-- The trips a holiday of this date and scope meets (03 §3.2): that Beirut day, that campus or every one, either
-- direction, not yet left. In ascending id, the lock order of trips (03 §1.8).
create function private.holiday_trips(p_date date, p_campus_id uuid, p_now timestamptz) returns setof uuid
language sql stable set search_path = ''
as $$
  select t.id from public.trips as t
  where t.status in ('scheduled', 'boarding') and t.departure_at > p_now
    and (p_campus_id is null or t.campus_id = p_campus_id)
    and (t.departure_at at time zone 'Asia/Beirut')::date = p_date
  order by t.id
$$;
revoke all on function private.holiday_trips(date, uuid, timestamptz) from public, anon, authenticated, service_role;

-- One notice of a calendar change: to them whoever the admin is (as private.sanction_notify, so that a member who
-- blocked the admin still hears of their own trip), one push per recipient for the whole save (03 DL-17).
create function private.holiday_notify(p_event text, p_to uuid, p_ctx jsonb, p_key text, p_operation uuid) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_claims constant text := current_setting('request.jwt.claims', true);
begin
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  perform private.emit(p_event, p_to, p_ctx, p_key, now(), 'holiday:' || p_operation::text || ':' || p_to::text);
  perform pg_catalog.set_config('request.jwt.claims', coalesce(v_claims, ''), true);
end;
$$;
revoke all on function private.holiday_notify(text, uuid, jsonb, text, uuid)
  from public, anon, authenticated, service_role;

-- 03 §3.2 on one trip whose row and passengers the caller holds: cancels it (no booking, or p_cancel_booked) or asks
-- its driver. Answers the number of seats cancelled with it, or -1 when the trip stays.
create function private.holiday_apply_trip(p_trip_id uuid, p_cancel_booked boolean, p_holiday_id uuid,
  p_operation uuid, p_now timestamptz) returns integer
language plpgsql volatile set search_path = ''
as $$
declare
  v_trip public.trips;
  v_id uuid;
  v_who uuid;
  v_ctx jsonb;
  v_seats integer;
begin
  select * into v_trip from public.trips as t where t.id = p_trip_id;
  if not found or v_trip.status not in ('scheduled', 'boarding') then
    return -1;
  end if;
  perform 1 from public.ride_requests as r where r.trip_id = p_trip_id and r.status = 'pending' order by r.id for update;
  perform 1 from public.bookings as b where b.trip_id = p_trip_id and b.status in ('confirmed', 'boarded')
    order by b.id for update;
  select count(*) into v_seats from public.bookings as b
  where b.trip_id = p_trip_id and b.status in ('confirmed', 'boarded');
  v_ctx := jsonb_build_object('trip_id', p_trip_id, 'campus_id', v_trip.campus_id, 'direction', v_trip.direction,
    'departure_at', v_trip.departure_at, 'local_date', (v_trip.departure_at at time zone 'Asia/Beirut')::date);

  if v_seats > 0 and not p_cancel_booked then
    perform private.holiday_notify('trip.holiday_prompt', v_trip.driver_id, v_ctx,
      'trip.holiday_prompt:' || p_trip_id::text || ':' || p_holiday_id::text, p_operation);
    return -1;
  end if;

  update public.trips as t set status = 'cancelled', cancelled_at = p_now, cancelled_by = 'system',
    cancel_reason_code = 'holiday', late_cancel = false where t.id = p_trip_id;
  for v_id, v_who in
    select b.id, b.passenger_id from public.bookings as b
    where b.trip_id = p_trip_id and b.status in ('confirmed', 'boarded') order by b.id
  loop
    perform private.end_booking(v_id, 'cancelled_by_system', 'holiday', null, false, p_now);
    if v_who is not null then
      perform private.holiday_notify('booking.cancelled_by_system', v_who,
        v_ctx || jsonb_build_object('booking_id', v_id), 'booking.cancelled_by_system:' || v_id::text, p_operation);
    end if;
  end loop;
  for v_id, v_who in
    select r.id, r.passenger_id from public.ride_requests as r
    where r.trip_id = p_trip_id and r.status = 'pending' order by r.id
  loop
    perform private.cancel_request(v_id, 'trip_cancelled', p_now);
    if v_who is not null then
      perform private.holiday_notify('request.cancelled', v_who, v_ctx || jsonb_build_object('request_id', v_id),
        'request.cancelled:' || v_id::text, p_operation);
    end if;
  end loop;
  perform private.holiday_notify('trip.cancelled', v_trip.driver_id, v_ctx,
    'trip.cancelled:' || p_trip_id::text || ':' || v_trip.driver_id::text, p_operation);
  -- Releasing a seat moves route_version, so both counters are read again.
  perform private.broadcast('trip:' || p_trip_id::text, 'trip.updated', jsonb_build_object('trip_id', p_trip_id,
    'edit_seq', v_trip.edit_seq, 'route_version', (select t.route_version from public.trips as t where t.id = p_trip_id)));
  return v_seats;
end;
$$;
revoke all on function private.holiday_apply_trip(uuid, boolean, uuid, uuid, timestamptz)
  from public, anon, authenticated, service_role;

create function public.admin_list_holidays(p_campus_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_rows jsonb;
begin
  perform private.require_staff('moderator'); -- 06 §5.2: a live staff role, MFA and a recent SSO

  select coalesce(jsonb_agg(private.holiday_json(x.h) order by (x.h).local_date, x.code nulls first), '[]'::jsonb)
  into v_rows
  from (
    select h, c.code
    from public.holidays as h
    left join public.campuses as c on c.id = h.campus_id
    where p_campus_id is null or h.campus_id is null or h.campus_id = p_campus_id
    order by h.local_date, c.code nulls first
    limit 1000
  ) as x;

  return v_rows;
end;
$$;
revoke all on function public.admin_list_holidays(uuid) from public, anon, service_role;
grant execute on function public.admin_list_holidays(uuid) to authenticated;
comment on function public.admin_list_holidays(uuid) is
  'The calendar (06 §9.8) for a moderator or admin with MFA: every row, or a campus''s own and the all-campus rows; no member.';

create function public.admin_upsert_holiday(p_holiday jsonb, p_cancel_booked boolean default false,
  p_reason text default null, p_dry_run boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_now constant timestamptz := now();
  v_today constant date := (now() at time zone 'Asia/Beirut')::date;
  v_dry constant boolean := coalesce(p_dry_run, false);
  v_cancel constant boolean := coalesce(p_cancel_booked, false);
  v_allowed constant text[] := array['id', 'local_date', 'campus_id', 'name', 'kind', 'confirmed', 'source_url', 'note'];
  v_reason text;
  v_key text;
  v_old public.holidays;
  v_row public.holidays;
  v_code text;
  v_existing integer;
  v_booked integer;
  v_seats integer;
  v_trips_cancelled integer := 0;
  v_seats_cancelled integer := 0;
  v_diff jsonb := '{}'::jsonb;
  v_trips uuid[];
  v_trip uuid;
  v_who uuid;
  v_operation constant uuid := gen_random_uuid();
  v_apply boolean;
begin
  if not v_dry then
    v_reason := private.require_reason(p_reason);
  end if;
  if jsonb_typeof(p_holiday) is distinct from 'object' then
    perform private.invalid_input('holiday', 'object');
  end if;
  for v_key in select jsonb_object_keys(p_holiday) loop
    if not (v_key = any (v_allowed)) then
      perform private.invalid_input('holiday', 'unknown_key');
    end if;
  end loop;

  if p_holiday ? 'id' then
    if jsonb_typeof(p_holiday -> 'id') is distinct from 'string'
       or (p_holiday ->> 'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      perform private.invalid_input('id', 'uuid');
    end if;
    select * into v_old from public.holidays as h where h.id = (p_holiday ->> 'id')::uuid for update;
    if not found then
      raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
    end if;
    if p_holiday ? 'local_date' and p_holiday ->> 'local_date' is distinct from v_old.local_date::text then
      perform private.invalid_input('local_date', 'immutable');
    end if;
    if p_holiday ? 'campus_id' and lower(p_holiday ->> 'campus_id') is distinct from v_old.campus_id::text then
      perform private.invalid_input('campus_id', 'immutable');
    end if;
    v_row := v_old;
  else
    if not (p_holiday ?& array['local_date', 'name', 'kind']) then
      perform private.invalid_input('holiday', 'required_fields');
    end if;
    if jsonb_typeof(p_holiday -> 'local_date') is distinct from 'string'
       or (p_holiday ->> 'local_date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      perform private.invalid_input('local_date', 'date');
    end if;
    begin
      v_row.local_date := (p_holiday ->> 'local_date')::date;
    exception when datetime_field_overflow or invalid_datetime_format then
      perform private.invalid_input('local_date', 'date');
    end;
    if p_holiday ? 'campus_id' and jsonb_typeof(p_holiday -> 'campus_id') <> 'null' then
      if jsonb_typeof(p_holiday -> 'campus_id') <> 'string'
         or (p_holiday ->> 'campus_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        perform private.invalid_input('campus_id', 'uuid');
      end if;
      v_row.campus_id := (p_holiday ->> 'campus_id')::uuid;
      if not exists (select 1 from public.campuses as c where c.id = v_row.campus_id) then
        raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
      end if;
    end if;
    v_row.confirmed := true;
  end if;

  if v_row.local_date < v_today then
    raise exception using errcode = 'PT409', message = 'past_date', hint = 'errors.past_date';
  end if;

  if p_holiday ? 'name' then
    if jsonb_typeof(p_holiday -> 'name') is distinct from 'string' or char_length(p_holiday ->> 'name') < 3
       or p_holiday ->> 'name' <> btrim(p_holiday ->> 'name') or not private.is_clean_text(p_holiday ->> 'name', 120) then
      perform private.invalid_input('name', 'text_3_to_120');
    end if;
    v_row.name := p_holiday ->> 'name';
  end if;
  if p_holiday ? 'kind' then
    if jsonb_typeof(p_holiday -> 'kind') is distinct from 'string'
       or not (p_holiday ->> 'kind' = any (select e::text from unnest(enum_range(null::public.holiday_kind)) as e)) then
      perform private.invalid_input('kind', 'one_of_the_list');
    end if;
    v_row.kind := (p_holiday ->> 'kind')::public.holiday_kind;
  end if;
  if p_holiday ? 'confirmed' then
    if jsonb_typeof(p_holiday -> 'confirmed') is distinct from 'boolean' then
      perform private.invalid_input('confirmed', 'boolean');
    end if;
    v_row.confirmed := (p_holiday ->> 'confirmed')::boolean;
  end if;
  if p_holiday ? 'source_url' then
    if jsonb_typeof(p_holiday -> 'source_url') = 'null' then
      v_row.source_url := null;
    elsif jsonb_typeof(p_holiday -> 'source_url') <> 'string' or (p_holiday ->> 'source_url') !~ '^https://[^[:space:]]+$'
       or not private.is_clean_text(p_holiday ->> 'source_url', 500) then
      perform private.invalid_input('source_url', 'https_url');
    else
      v_row.source_url := p_holiday ->> 'source_url';
    end if;
  end if;
  if p_holiday ? 'note' then
    if jsonb_typeof(p_holiday -> 'note') = 'null' then
      v_row.note := null;
    elsif jsonb_typeof(p_holiday -> 'note') <> 'string' or p_holiday ->> 'note' <> btrim(p_holiday ->> 'note')
       or not private.is_clean_text(p_holiday ->> 'note', 300) then
      perform private.invalid_input('note', 'text_1_to_300');
    else
      v_row.note := p_holiday ->> 'note';
    end if;
  end if;

  if v_old.id is null and exists (select 1 from public.holidays as h
    where h.local_date = v_row.local_date and h.campus_id is not distinct from v_row.campus_id) then
    raise exception using errcode = 'PT409', message = 'duplicate_holiday', hint = 'errors.duplicate_holiday';
  end if;

  select count(*) into v_existing from private.holiday_trips(v_row.local_date, v_row.campus_id, v_now);
  select count(*) into v_booked from public.bookings as b
  where b.status in ('confirmed', 'boarded')
    and b.trip_id in (select x from private.holiday_trips(v_row.local_date, v_row.campus_id, v_now) as x);
  select c.code into v_code from public.campuses as c where c.id = v_row.campus_id;

  if v_dry then
    return private.holiday_json(v_row)
      || jsonb_build_object('existing_occurrences', v_existing, 'booked_passengers', v_booked);
  end if;

  if v_old.id is not null then
    if v_row.name is distinct from v_old.name then
      v_diff := v_diff || jsonb_build_object('name', jsonb_build_array(
        private.campus_diff_value(to_jsonb(v_old.name)), private.campus_diff_value(to_jsonb(v_row.name))));
    end if;
    if v_row.kind is distinct from v_old.kind then
      v_diff := v_diff || jsonb_build_object('kind', jsonb_build_array(v_old.kind, v_row.kind));
    end if;
    if v_row.confirmed is distinct from v_old.confirmed then
      v_diff := v_diff || jsonb_build_object('confirmed', jsonb_build_array(v_old.confirmed, v_row.confirmed));
    end if;
    if v_row.source_url is distinct from v_old.source_url then
      v_diff := v_diff || jsonb_build_object('source_url', jsonb_build_array(
        private.campus_diff_value(to_jsonb(v_old.source_url)), private.campus_diff_value(to_jsonb(v_row.source_url))));
    end if;
    if v_row.note is distinct from v_old.note then
      v_diff := v_diff || jsonb_build_object('note', jsonb_build_array(
        private.campus_diff_value(to_jsonb(v_old.note)), private.campus_diff_value(to_jsonb(v_row.note))));
    end if;
    if v_diff = '{}'::jsonb and not v_cancel then
      perform private.invalid_input('holiday', 'no_change');
    end if;
  end if;

  v_apply := v_old.id is null or v_cancel;
  -- The series of the scope are held first, so that the hourly job (which passes over a locked series) and an edit of
  -- a series make no trip of this date behind the save.
  perform 1 from public.trip_series as s where v_row.campus_id is null or s.campus_id = v_row.campus_id
    order by s.driver_id, s.id for update;

  if v_old.id is null then
    begin
      insert into public.holidays (local_date, campus_id, name, kind, confirmed, source_url, note)
      values (v_row.local_date, v_row.campus_id, v_row.name, v_row.kind, v_row.confirmed, v_row.source_url, v_row.note)
      returning * into v_row;
    exception when unique_violation then
      raise exception using errcode = 'PT409', message = 'duplicate_holiday', hint = 'errors.duplicate_holiday';
    end;
  elsif v_diff <> '{}'::jsonb then
    update public.holidays as h set name = v_row.name, kind = v_row.kind, confirmed = v_row.confirmed,
      source_url = v_row.source_url, note = v_row.note
    where h.id = v_old.id returning * into v_row;
  end if;

  if v_apply then
    -- 03 §1.8: every trip in ascending id, then every passenger in ascending id, then requests and bookings.
    select coalesce(array_agg(x.id order by x.id), '{}') into v_trips
    from (
      select t.id from public.trips as t
      where t.id in (select h from private.holiday_trips(v_row.local_date, v_row.campus_id, v_now) as h)
      order by t.id
      for update
    ) as x;
    for v_who in
      select distinct b.passenger_id from public.bookings as b
      where b.trip_id = any (v_trips) and b.status in ('confirmed', 'boarded') and b.passenger_id is not null
      order by 1
    loop
      perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_who));
    end loop;
    foreach v_trip in array v_trips loop
      -- Read again under the lock: a driver's edit that this save waited for may have moved the trip off the day.
      continue when v_trip not in (select h from private.holiday_trips(v_row.local_date, v_row.campus_id, v_now) as h);
      -- A driver who drives on holidays keeps a public or USJ day, unless the booked trips are cancelled too.
      continue when not v_cancel and v_row.kind <> 'closure' and exists (
        select 1 from public.trips as t
        join public.trip_series as s on s.id = t.series_id
        where t.id = v_trip and (not s.skip_holidays or exists (select 1 from public.trip_series_exceptions as x
          where x.series_id = s.id and x.local_date = v_row.local_date and x.kind = 'holiday_override')));
      v_seats := private.holiday_apply_trip(v_trip, v_cancel, v_row.id, v_operation, v_now);
      if v_seats >= 0 then
        v_trips_cancelled := v_trips_cancelled + 1;
        v_seats_cancelled := v_seats_cancelled + v_seats;
      end if;
    end loop;
  end if;

  -- The audit rows last (the header).
  if v_old.id is null then
    perform private.audit(v_actor, 'calendar.create', 'holiday', v_row.id::text, jsonb_build_object(
      'local_date', jsonb_build_array(null, v_row.local_date), 'campus', jsonb_build_array(null, v_code),
      'name', jsonb_build_array(null, private.campus_diff_value(to_jsonb(v_row.name))),
      'kind', jsonb_build_array(null, v_row.kind), 'confirmed', jsonb_build_array(null, v_row.confirmed),
      'source_url', jsonb_build_array(null, private.campus_diff_value(to_jsonb(v_row.source_url))),
      'note', jsonb_build_array(null, private.campus_diff_value(to_jsonb(v_row.note)))), v_reason);
  elsif v_diff <> '{}'::jsonb then
    perform private.audit(v_actor, 'calendar.update', 'holiday', v_row.id::text, v_diff, v_reason);
  end if;
  if v_cancel or v_trips_cancelled > 0 then
    perform private.audit(v_actor, 'calendar.cancel_day', 'holiday', v_row.id::text, jsonb_build_object(
      'local_date', v_row.local_date, 'campus', v_code, 'trips_cancelled', v_trips_cancelled,
      'bookings_cancelled', v_seats_cancelled), v_reason);
  end if;

  return private.holiday_json(v_row)
    || jsonb_build_object('existing_occurrences', v_existing, 'booked_passengers', v_booked);
end;
$$;
revoke all on function public.admin_upsert_holiday(jsonb, boolean, text, boolean) from public, anon, service_role;
grant execute on function public.admin_upsert_holiday(jsonb, boolean, text, boolean) to authenticated;
comment on function public.admin_upsert_holiday(jsonb, boolean, text, boolean) is
  'Saves a calendar row (06 §9.8): admin with MFA and a reason; past_date, duplicate_holiday; a dry run counts the trips and booked passengers of the day; a save cancels the empty trips, asks or (p_cancel_booked) cancels the booked ones (03 §3.2).';

create function public.admin_delete_holiday(p_id uuid, p_reason text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_reason constant text := private.require_reason(p_reason);
  v_old public.holidays;
  v_series record;
begin
  select * into v_old from public.holidays as h where h.id = p_id for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
  end if;
  if v_old.local_date < (now() at time zone 'Asia/Beirut')::date then
    raise exception using errcode = 'PT409', message = 'past_date', hint = 'errors.past_date';
  end if;
  delete from public.holidays as h where h.id = v_old.id;

  -- 03 §4.12: the skips this row caused go, and the date is made now if it is inside the horizon. A series that
  -- fails is left to the hourly job, which records why.
  -- Every series of the scope is held before the first driver's lock (a sanction holds a series and then waits for
  -- a passenger's lock).
  perform 1 from public.trip_series as s where v_old.campus_id is null or s.campus_id = v_old.campus_id
    order by s.driver_id, s.id for update;
  for v_series in
    select s.id from public.trip_series as s
    where (v_old.campus_id is null or s.campus_id = v_old.campus_id)
      and not private.is_holiday(v_old.local_date, s.campus_id)
    order by s.driver_id, s.id
  loop
    delete from public.trip_series_exceptions as x
    where x.series_id = v_series.id and x.local_date = v_old.local_date and x.kind = 'holiday_skip';
    begin
      perform private.materialise_series(v_series.id, now());
    exception when others then
      raise warning 'materialise after a deleted holiday failed: series %, %', v_series.id, sqlstate;
    end;
  end loop;
  perform private.audit(v_actor, 'calendar.delete', 'holiday', v_old.id::text, jsonb_build_object(
    'local_date', v_old.local_date,
    'campus', (select c.code from public.campuses as c where c.id = v_old.campus_id),
    'name', private.campus_diff_value(to_jsonb(v_old.name)), 'kind', v_old.kind), v_reason);
end;
$$;
revoke all on function public.admin_delete_holiday(uuid, text) from public, anon, service_role;
grant execute on function public.admin_delete_holiday(uuid, text) to authenticated;
comment on function public.admin_delete_holiday(uuid, text) is
  'Deletes a calendar row (06 §9.8): admin with MFA and a reason; a past day stays (past_date); the series make the date again if it is inside the horizon.';
