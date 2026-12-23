-- B41 staff-alert gap (design 03 §1.7 as amended, 06 §12): private.emit skipped every recipient who had blocked the
-- actor, so a staff member's block of a member silenced the staff alerts that member caused through a caller that
-- runs with the member's own claims: staff.contest_new (a dispute opened) and staff.admin_granted (a role granted).
-- The report alerts already got through, since their callers clear the claims and send them as the system's own
-- notice. A staff alert is never muted, so the block rule now applies to every event but staff.*. Nothing else
-- changes: the body is B36 part 3c's (push key) apart from that one condition, and the actor still never hears about
-- their own action. The same signature, so create or replace keeps the owner-only grants; they are stated again below.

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
    p_event_type not like 'staff.%' and exists (
      select 1 from public.blocks as b where b.blocker_id = p_recipient_id and b.blocked_id = v_actor))) then
    return;
  end if;

  insert into public.notifications (user_id, type, ctx, dedupe_key)
  values (p_recipient_id, p_event_type, v_ctx, p_dedupe_key)
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  if v_id is null then
    return; -- the same event again (03 RC-22)
  end if;
  perform private.broadcast('user:' || p_recipient_id::text, 'notification.created',
    jsonb_build_object('notification_id', v_id));

  if not (v_entry ->> 'push')::boolean
    or not exists (select 1 from public.push_tokens as t where t.user_id = p_recipient_id) then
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

-- The older low (coordinator, 23 Dec): the two contest alerts picked their recipients from user_roles alone, so a suspended
-- or banned staff member (a sanction keeps the role row) and one whose deletion is scheduled were still sent
-- staff.contest_new. They now pick them with private.has_role(user, 'moderator') like every staff check (an active member,
-- no deletion scheduled, the role or admin). The two bodies below are main's (B42's open_dispute, B38c's open_late_contest)
-- with that one condition changed; the parties stay excluded as before. The ACLs are unchanged (create or replace keeps them).
create or replace function private.open_dispute(p_booking_id uuid, p_subject public.dispute_subject, p_opened_by uuid,
  p_role public.dispute_opener, p_against uuid, p_reason text, p_note text, p_mark bigint, p_window timestamptz)
returns uuid
language plpgsql volatile set search_path = ''
as $$
declare
  v_id uuid;
  v_trip uuid;
  v_parties uuid[];
  v_user uuid;
begin
  update public.bookings as b set status_before_dispute = b.status, status = 'disputed'
  where b.id = p_booking_id
  returning b.trip_id, array[b.passenger_id, (select t.driver_id from public.trips as t where t.id = b.trip_id)]
  into v_trip, v_parties;
  update public.reliability_events as r set status = 'disputed' where r.id = p_mark;
  insert into public.disputes (subject, trip_id, booking_id, reliability_event_id, opened_by, opened_role,
    against_user_id, reason_code, note, window_ends_at)
  values (p_subject, v_trip, p_booking_id, p_mark, p_opened_by, p_role, p_against, p_reason, p_note, p_window)
  returning id into v_id;
  -- 03 §3.12, 02 §6.5.1: the thread is kept past its purge date while a contest is open. The lock (03 §1.8, level 6½)
  -- comes before the flag, so a report's insert and a release never pass each other.
  perform 1 from public.conversations as c where c.booking_id = p_booking_id for update;
  update public.conversations as c set legal_hold = true where c.booking_id = p_booking_id and not c.legal_hold;

  foreach v_user in array v_parties loop
    if v_user is not null and v_user is distinct from p_opened_by then
      perform private.emit('contest.opened', v_user,
        jsonb_build_object('trip_id', v_trip, 'booking_id', p_booking_id, 'dispute_id', v_id),
        'contest.opened:' || v_id::text || ':' || v_user::text);
    end if;
  end loop;
  for v_user in
    select distinct r.user_id from public.user_roles as r
    where private.has_role(r.user_id, 'moderator') and r.user_id <> all (array_remove(v_parties, null))
  loop
    perform private.emit('staff.contest_new', v_user, jsonb_build_object('dispute_id', v_id),
      'staff.contest_new:' || v_id::text || ':' || v_user::text);
  end loop;
  return v_id;
end;
$$;

create or replace function private.open_late_contest(p_uid uuid, p_now timestamptz, p_trip_id uuid, p_booking_id uuid,
  p_reason text, p_note text) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  v_trip public.trips;
  v_mark public.reliability_events;
  v_dispute uuid;
  v_user uuid;
begin
  select * into v_trip from public.trips as t where t.id = p_trip_id for update;
  select * into v_mark from public.reliability_events as r
  where r.trip_id = p_trip_id and r.kind = 'late_arrival' and r.role = 'driver' and r.user_id = p_uid for update;
  if not found or v_mark.status = 'disputed' or exists (select 1 from public.disputes as d
      where d.trip_id = p_trip_id and d.subject = 'late_arrival' and d.reliability_event_id = v_mark.id) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_trip.status, 'mark', coalesce(v_mark.status::text, 'none'))::text,
      hint = 'errors.invalid_state';
  end if;
  if v_mark.status <> 'pending' or p_now >= v_mark.contest_until then
    raise exception using errcode = 'PT409', message = 'too_late',
      detail = json_build_object('closed_at', coalesce(v_mark.resolved_at, v_mark.contest_until))::text,
      hint = 'errors.too_late';
  end if;

  insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, received_at)
  values (p_trip_id, null, 'contest_opened', 'driver_tap', p_uid, p_now);
  update public.reliability_events as r set status = 'disputed' where r.id = v_mark.id;
  insert into public.disputes (subject, trip_id, booking_id, reliability_event_id, opened_by, opened_role,
    against_user_id, reason_code, note, window_ends_at)
  values ('late_arrival', p_trip_id, null, v_mark.id, p_uid, 'driver', null, p_reason, p_note, v_mark.contest_until)
  returning id into v_dispute;
  for v_user in
    select distinct r.user_id from public.user_roles as r
    where private.has_role(r.user_id, 'moderator') and not private.is_dispute_party(r.user_id, p_uid, null, p_trip_id)
  loop
    perform private.emit('staff.contest_new', v_user, jsonb_build_object('dispute_id', v_dispute),
      'staff.contest_new:' || v_dispute::text || ':' || v_user::text);
  end loop;
  return jsonb_build_object('dispute_id', v_dispute, 'booking_id', p_booking_id, 'status', 'disputed');
end;
$$;
