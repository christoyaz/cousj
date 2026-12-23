-- B34 (design 05 S0-122; 03 §3.20): the lock-screen text says what happened and the trip's day and time, never a
-- name, a place, an amount or a message text. notify-dispatch renders the generic key with `{title_kind, day, time,
-- role}`; the kind is the generic key, the day and time come from the trip's departure instant (Beirut time, drawn by
-- the function), and the role is the recipient's side of that trip. So svc.outbox_claim now also hands over, for an
-- event whose inbox ctx names a trip (`ctx.trip_id`, or for a message `ctx.conversation_id`, a uuid each), that trip's `departure_at` as `trip_at` and the
-- recipient's `role` ('driver' or 'passenger'); both are null for any other event. Nothing else of the inbox ctx
-- leaves the database: only those two values, which name no one and no place. The function is otherwise the one of
-- B13a, unchanged (same claim, same attempts, same tokens).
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
