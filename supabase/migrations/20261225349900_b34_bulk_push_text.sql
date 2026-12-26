-- B34 follow-up (design 03 §3.20 "Bulk operations", DL-17): one push per recipient per operation is queued by the
-- operation's first event, and svc.outbox_claim handed notify-dispatch that event's trip. A series cancelled over many
-- trips therefore said "Your Mon 07:30 trip has an update" about all of them. The outbox row now says whether it is
-- `bulk` (a second event arrived under its push key), and svc.outbox_claim gives a bulk row no trip instant and no
-- role, so the dispatcher sends the generic line (03 §3.20). A push for one event is unchanged. Nothing else
-- changes: the two bodies are main's, private.emit's from B41 (the block rule for staff alerts, B43's push stop) and
-- svc.outbox_claim's from B43 (the late and stale reminder cancel, B34's trip_at and role), each with the one
-- change above; the same signatures, so create or replace keeps their owner-only grants (stated again below).
-- replaces: private.emit 20261225341000
-- replaces: svc.outbox_claim 20261225341100

alter table private.notification_outbox add column bulk boolean not null default false;
comment on column private.notification_outbox.bulk is
  'B34, 03 §3.20: true when the push stands for several events of one bulk operation (DL-17); its claim names no one trip.';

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
  -- Never to the actor about their own action. Never to a member who blocked the actor, except for news about the
  -- recipient's own trip (B36, 03 §1.7) and for a staff alert: a staff member cannot mute those (06 §12), so an admin
  -- who blocked the member who filed a report, opened a dispute or granted a role still hears about it.
  if v_actor is not null and (v_actor = p_recipient_id or (
    p_event_type not in ('trip.route_changed', 'request.auto_withdrawn') and p_event_type not like 'staff.%'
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
  -- The push key was taken: this event joins a push an earlier event of the operation queued, so that push stands
  -- for several events, perhaps several trips. It is marked, and svc.outbox_claim then names no one trip's time.
  -- The same operation's own transaction queued the row, so it is still pending; a row already claimed stays as it is.
  if p_push_key is not null and not found then
    update private.notification_outbox as o set bulk = true
    where o.dedupe_key = p_push_key and not o.bulk and o.status in ('pending', 'failed');
  end if;
end;
$$;
revoke all on function private.emit(text, uuid, jsonb, text, timestamptz, text)
  from public, anon, authenticated, service_role;

create or replace function svc.outbox_claim(p_batch integer) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v jsonb;
begin
  if p_batch is null or p_batch < 1 or p_batch > 100 then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'batch', 'rule', 'range')::text, hint = 'errors.invalid_input';
  end if;
  update private.notification_outbox as o set status = 'cancelled', claimed_at = null,
    last_error = case when exists (select 1 from public.push_tokens as t where t.user_id = o.recipient_id) then 'deletion' else 'no_token' end
  where o.id in (
    select d.id from private.notification_outbox as d
    where d.status in ('pending', 'failed') and d.not_before <= now() and d.next_attempt_at <= now()
      and (not exists (select 1 from public.push_tokens as t where t.user_id = d.recipient_id)
           or (exists (select 1 from public.profile_private as pp
                       where pp.user_id = d.recipient_id and pp.deletion_requested_at is not null)
               and not exists (select 1 from private.running_trips(d.recipient_id))))
    for update skip locked);
  -- A retried push may be claimed long after its time. A reminder is not sent more than 10 minutes late (the
  -- instant it was due ends its dedupe key), nor once its trip, its time or its seat changed (the inbox row's ctx).
  update private.notification_outbox as o set status = 'cancelled', claimed_at = null,
    last_error = case when r.late then 'too_late' else 'no_longer_applies' end
  from (
    select d.id,
      coalesce(d.dedupe_key ~ '^reminder\.t[0-9]+:[0-9a-f-]{36}:[0-9]+$'
        and pg_catalog.to_timestamp(pg_catalog.split_part(d.dedupe_key, ':', 3)::bigint)
          < now() - interval '10 minutes', false) as late,
      n.ctx ? 'trip_id' and not exists (
        select 1 from public.trips as t
        where t.id = (n.ctx ->> 'trip_id')::uuid
          -- A driver who has started is not told to leave; a passenger still waits for the car.
          and (t.status in ('scheduled', 'boarding') or (t.status = 'in_progress' and n.ctx ? 'booking_id'))
          -- A driver's reminder follows the departure; a passenger's follows their own pick-up time, below.
          and (n.ctx ? 'booking_id'
            or pg_catalog.to_char(t.departure_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
              = n.ctx ->> 'departure_at')
          and exists (select 1 from public.bookings as b
            left join public.trip_stops as s on s.id = b.pickup_stop_id
            where b.trip_id = t.id and b.status = 'confirmed'
              -- A passenger's pick-up time too: another accepted rider moves it without moving the departure.
              and (not n.ctx ? 'booking_id' or (b.id = (n.ctx ->> 'booking_id')::uuid
                and pg_catalog.to_char((case when t.direction = 'to_campus' then s.promised_at else t.departure_at end)
                  at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') = n.ctx ->> 'pickup_at')))) as stale
    from private.notification_outbox as d
    join public.notifications as n on n.id = d.notification_id
    where d.status in ('pending', 'failed') and d.not_before <= now() and d.next_attempt_at <= now()
      and d.event_type like 'reminder.%'
    for update of d skip locked
  ) as r
  where o.id = r.id and (r.late or r.stale);
  with due as (
    select d.id from private.notification_outbox as d
    where d.status in ('pending', 'failed') and d.not_before <= now() and d.next_attempt_at <= now()
    order by d.next_attempt_at, d.id
    limit p_batch
    for update skip locked
  ), claimed as (
    update private.notification_outbox as o
    set status = 'sending', attempts = o.attempts + 1, claimed_at = now()
    from due where o.id = due.id
    returning o.id, o.attempts, o.notification_id, o.recipient_id, o.event_type, o.generic_key, o.priority,
      o.collapse_key, o.bulk
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'attempt', c.attempts, 'notification_id', c.notification_id, 'type', c.event_type,
      'generic_key', c.generic_key,
      'priority', c.priority, 'collapse_key', c.collapse_key, 'deep_link', n.deep_link,
      -- The trip the event is about, when its ctx names one: its departure instant and the recipient's side. A bulk
      -- push (one for several events of an operation) names none: the first event's trip would stand for them all.
      'trip_at', tr.departure_at,
      'role', case when tr.id is null then null
                   when tr.driver_id = c.recipient_id then 'driver' else 'passenger' end,
      'tokens', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'token', t.token) order by t.id), '[]')
        from public.push_tokens as t where t.user_id = c.recipient_id))
    order by c.id), '[]')
  into v
  from claimed as c join public.notifications as n on n.id = c.notification_id
  -- The event's trip: ctx.trip_id when it names one, else the trip of ctx.conversation_id (a message event's ctx
  -- is the conversation id alone, 08 §9.3). Each id is cast only when it has the form of a uuid.
  left join public.conversations as cv on cv.id = case
    when n.ctx ->> 'conversation_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then (n.ctx ->> 'conversation_id')::uuid end
  left join public.trips as tr on not c.bulk and tr.id = coalesce(
    case when n.ctx ->> 'trip_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then (n.ctx ->> 'trip_id')::uuid end,
    cv.trip_id);
  return v;
end;
$$;
revoke all on function svc.outbox_claim(integer) from public, anon, authenticated;
grant execute on function svc.outbox_claim(integer) to service_role;
comment on function svc.outbox_claim(integer) is
  'B13a, 03 §3.20: notify-dispatch claims up to 100 due outbox rows (sending, attempts + 1), with their tokens and, for a trip event, the trip''s departure instant and the recipient''s role (B34, S0-122; none for a bulk push, which stands for several events); a late or stale reminder is cancelled, not claimed; B43: so is a due push of a member with a deletion scheduled and no trip running.';
