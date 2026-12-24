-- B36, the inbox's trip notices (05 M43 as built; decisions log, Sat 28 Nov 2026, the ctx contract; 03 §3.20): the
-- emitters write ids, so "Trip changed" and "Trip cancelled" named no driver, trip or time. private.emit, the one place
-- every notice goes through, now fills what a trip event's ctx lacks from the trip it names (ctx.trip_id): campus_id,
-- direction and departure_at on every trip event, and on trip.edited, trip.route_changed and trip.cancelled the
-- driver's full name, with trip.edited's old_departure_at and new_departure_at from that edit's trip_changes row. A key
-- the emitter wrote is kept. The push text is untouched (generic, and it reads no ctx value here). The block mute (03
-- §1.7 rule 3) also changes: it mutes on the actor, so a block between two passengers hid news about the recipient's
-- own trip. trip.route_changed and request.auto_withdrawn are no longer muted: their ctx names the recipient's own
-- trip, booking or request and its driver, never the actor. The function is otherwise
-- 20261225400000_b41_staff_alert_block's (staff alerts are never muted; no push to a member with a deletion
-- scheduled and no running trip), with the same signature and grants.
create function private.trip_notice_ctx(p_event_type text, p_ctx jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  c_iso constant text := 'YYYY-MM-DD"T"HH24:MI:SS"Z"';
  v_trip public.trips;
  v_add jsonb;
  v_moved jsonb;
begin
  if p_event_type !~ '^(trip|request|invite|booking|series|series_booking|reminder|late_arrival|arrival)\.'
    or coalesce(p_ctx ->> 'trip_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return p_ctx;
  end if;
  select * into v_trip from public.trips as t where t.id = (p_ctx ->> 'trip_id')::uuid;
  if not found then
    return p_ctx;
  end if;
  v_add := jsonb_build_object('campus_id', v_trip.campus_id, 'direction', v_trip.direction,
    'departure_at', to_char(v_trip.departure_at at time zone 'UTC', c_iso));
  if p_event_type in ('trip.edited', 'trip.route_changed', 'trip.cancelled') then
    v_add := v_add || jsonb_strip_nulls(jsonb_build_object('driver_name',
      (select p.first_name || ' ' || p.last_name from public.profiles as p where p.id = v_trip.driver_id)));
  end if;
  if p_event_type = 'trip.edited' then
    select c.fields -> 'departure_at' into v_moved from public.trip_changes as c
    where c.trip_id = v_trip.id and c.edit_seq = (p_ctx ->> 'edit_seq')::integer;
    if v_moved is not null then
      v_add := v_add || jsonb_build_object(
        'old_departure_at', to_char((v_moved ->> 0)::timestamptz at time zone 'UTC', c_iso),
        'new_departure_at', to_char((v_moved ->> 1)::timestamptz at time zone 'UTC', c_iso));
    end if;
  end if;
  return v_add || p_ctx;
end;
$$;
revoke all on function private.trip_notice_ctx(text, jsonb) from public, anon, authenticated, service_role;

create or replace function private.emit(
  p_event_type text, p_recipient_id uuid, p_ctx jsonb, p_dedupe_key text, p_not_before timestamptz default now(),
  p_push_key text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := (select auth.uid());
  v_entry constant jsonb := private.push_catalogue(p_event_type);
  v_ctx constant jsonb := coalesce(p_ctx, '{}');
  v_not_before timestamptz := coalesce(p_not_before, now());
  v_id uuid;
  v_quiet jsonb;
  v_local timestamp;
  v_start time;
  v_end time;
begin
  if v_entry is null then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'event_type', 'rule', 'catalogue')::text, hint = 'errors.invalid_input';
  end if;
  if p_recipient_id is null then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'recipient_id', 'rule', 'required')::text, hint = 'errors.invalid_input';
  end if;
  if not private.params_ok(v_ctx) then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'ctx', 'rule', 'params')::text, hint = 'errors.invalid_input';
  end if;
  if exists (select 1 from jsonb_object_keys(v_ctx) as k
    where lower(k) in ('lat', 'lng', 'lon', 'long', 'latitude', 'longitude', 'coord', 'coords', 'coordinates',
      'position', 'location', 'geom', 'geometry', 'point')) then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'ctx', 'rule', 'coordinate')::text, hint = 'errors.invalid_input';
  end if;
  -- DL-17: the push key names its operation and its recipient, and fits the outbox's dedupe_key.
  if p_push_key is not null then
    if char_length(p_push_key) > 200 then
      raise exception using errcode = 'PT400', message = 'invalid_input',
        detail = json_build_object('field', 'push_key', 'rule', 'length')::text, hint = 'errors.invalid_input';
    end if;
    if char_length(p_push_key) <= 37 or right(p_push_key, 37) <> ':' || p_recipient_id::text then
      raise exception using errcode = 'PT400', message = 'invalid_input',
        detail = json_build_object('field', 'push_key', 'rule', 'recipient')::text, hint = 'errors.invalid_input';
    end if;
  end if;
  -- Never to the actor about their own action. Never to a member who blocked the actor, except for a staff
  -- alert: a staff member cannot mute those (06 §12), so an admin who blocked the member who filed a report,
  -- opened a dispute or granted a role still hears about it.
  if v_actor is not null and (v_actor = p_recipient_id or (
    p_event_type not like 'staff.%' and p_event_type not in ('trip.route_changed', 'request.auto_withdrawn')
    and exists (
      select 1 from public.blocks as b where b.blocker_id = p_recipient_id and b.blocked_id = v_actor))) then
    return;
  end if;

  insert into public.notifications (user_id, type, ctx, dedupe_key)
  values (p_recipient_id, p_event_type, private.trip_notice_ctx(p_event_type, v_ctx), p_dedupe_key)
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  if v_id is null then
    return; -- the same event again (03 RC-22)
  end if;
  perform private.broadcast('user:' || p_recipient_id::text, 'notification.created',
    jsonb_build_object('notification_id', v_id));

  -- No push to a member who asked to delete their account (B43, 03 §3.18): they are signed out, and the in-app notice above is
  -- all that is stored, unless a trip of theirs is running (then the driver is still told what happens on it).
  if not (v_entry ->> 'push')::boolean
    or not exists (select 1 from public.push_tokens as t where t.user_id = p_recipient_id)
    or (exists (select 1 from public.profile_private as pp
                where pp.user_id = p_recipient_id and pp.deletion_requested_at is not null)
        and not exists (select 1 from private.running_trips(p_recipient_id))) then
    return;
  end if;
  if v_entry ->> 'priority' = 'low' then
    v_quiet := private.setting('notify.quiet_hours');
    v_start := (v_quiet ->> 'start')::time;
    v_end := (v_quiet ->> 'end')::time;
    v_local := v_not_before at time zone 'Asia/Beirut';
    if (v_start > v_end and (v_local::time >= v_start or v_local::time < v_end))
      or (v_start < v_end and v_local::time >= v_start and v_local::time < v_end) then
      v_not_before := ((v_local::date + case when v_start > v_end and v_local::time >= v_start then 1 else 0 end)
        + v_end) at time zone 'Asia/Beirut';
    end if;
  end if;
  -- One push per recipient per operation (DL-17): a second event under the same push key adds no outbox row.
  insert into private.notification_outbox (notification_id, recipient_id, event_type, generic_key, priority,
    dedupe_key, not_before, next_attempt_at)
  values (v_id, p_recipient_id, p_event_type, v_entry ->> 'generic_key', v_entry ->> 'priority',
    coalesce(p_push_key, p_dedupe_key, 'notification:' || v_id::text), v_not_before, v_not_before)
  on conflict (dedupe_key) do nothing;
end;
$$;
revoke all on function private.emit(text, uuid, jsonb, text, timestamptz, text)
  from public, anon, authenticated, service_role;

-- A driver's name in another member's notice leaves with their profile (02 §3's account deletion cascades from
-- auth.users to profiles; the deleted member's own notices go with the cascade). Before the delete, while the trips
-- still name their driver. It also covers the name B34's reminders write.
-- A deliberate backstop beside svc.delete_account's own scrub of the same key (20261223480000_b43_delete_account): that
-- one covers the account deletion job, this one any other delete of a profile.
create function private.scrub_driver_name() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.notifications as n set ctx = n.ctx - 'driver_name'
  where n.ctx ? 'driver_name' and n.user_id <> old.id
    and n.ctx ->> 'trip_id' in (select t.id::text from public.trips as t where t.driver_id = old.id);
  return old;
end;
$$;
revoke all on function private.scrub_driver_name() from public, anon, authenticated, service_role;

create trigger profiles_scrub_driver_name before delete on public.profiles
  for each row execute function private.scrub_driver_name();
