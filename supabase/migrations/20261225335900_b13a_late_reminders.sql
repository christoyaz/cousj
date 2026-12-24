-- B13a (design 03 §3.20: an outbox row is `cancelled` when its event no longer applies, and a reminder more than
-- 10 minutes late is skipped). Until now only the job that writes reminders kept the 10-minute rule; a retried
-- push (back-off up to about an hour) was sent whatever had happened meanwhile. svc.outbox_claim is B34's
-- (b34_push_text.sql: trip_at, role and their two joins) with one statement added before the claim. Forward-only;
-- grants and the comment are stated again as they were.

-- replaces: svc.outbox_claim 20261224212000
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
  update private.notification_outbox as o set status = 'cancelled', last_error = 'no_token', claimed_at = null
  where o.id in (
    select d.id from private.notification_outbox as d
    where d.status in ('pending', 'failed') and d.not_before <= now() and d.next_attempt_at <= now()
      and not exists (select 1 from public.push_tokens as t where t.user_id = d.recipient_id)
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
      o.collapse_key
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'attempt', c.attempts, 'notification_id', c.notification_id, 'type', c.event_type,
      'generic_key', c.generic_key,
      'priority', c.priority, 'collapse_key', c.collapse_key, 'deep_link', n.deep_link,
      -- The trip the event is about, when its ctx names one: its departure instant and the recipient's side.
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
  left join public.trips as tr on tr.id = coalesce(
    case when n.ctx ->> 'trip_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then (n.ctx ->> 'trip_id')::uuid end,
    cv.trip_id);
  return v;
end;
$$;
revoke all on function svc.outbox_claim(integer) from public, anon, authenticated;
grant execute on function svc.outbox_claim(integer) to service_role;
comment on function svc.outbox_claim(integer) is
  'B13a, 03 §3.20: notify-dispatch claims up to 100 due outbox rows (sending, attempts + 1), with their tokens and, for a trip event, the trip''s departure instant and the recipient''s role (B34, S0-122).';
