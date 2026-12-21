-- B38 part 1e, roster.changed on the trip: topic (design 02 §7.2; 05 §8 "trip:<trip_id>"; 03 §3.16; 08 §6.8, DM-7).
-- The server sent only trip.updated; the design also lists roster.changed (a seat booked, cancelled or boarded). Two
-- changes:
--   1. private.broadcast learns roster.changed on trip: with one key, trip_id (the topic's own, an existing trip). No
--      seat count, status, booking id, person id or name: a count or a status would tell a rider that another rider
--      hidden from them by a block (DM-7) exists or moved. The payload is the same for every participant; the app
--      reads get_trip again, which hides what a member may not see. The event's timing can still show that some seat
--      changed (as live: payload v2's stop list does): accepted residual, never a name or a count.
--   2. A statement trigger on bookings sends it once per trip and statement when a seat enters or leaves the live set
--      (confirmed, boarded): a booking inserted live, a seat boarded, cancelled, dropped off, no-show. A write that
--      leaves the live set as it was (a dispute on a finished seat, a touch) sends nothing.
-- eta.updated is NOT added: no DB write has a live ETA to announce. The planned times move only with route_version,
-- which trip.updated already carries, and the live ones ride the live: topic's payload v2 (04 §5.4). Decisions log.
-- The function body is B35 part 1b's (20261216017000) with the roster.changed lines added; nothing else changes.

create or replace function private.broadcast(p_topic text, p_event text, p_payload jsonb) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_prefix text;
  v_key text;
  v_value jsonb;
  v_kinds jsonb;
  v_required text[];
  v_ok boolean;
begin
  if p_topic is null
    or p_topic !~ '^[a-z]+:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'topic', 'rule', 'format')::text, hint = 'errors.invalid_input';
  end if;
  v_prefix := split_part(p_topic, ':', 1);
  if v_prefix not in ('user', 'trip', 'conversation') then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'topic', 'rule', 'prefix')::text, hint = 'errors.invalid_input';
  end if;
  if p_event is null or not (
    (v_prefix = 'user' and p_event in ('notification.created', 'account.changed'))
    or (v_prefix = 'trip' and p_event in ('trip.updated', 'roster.changed'))
    or (v_prefix = 'conversation' and p_event = 'message.created')) then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'event', 'rule', 'catalogue')::text, hint = 'errors.invalid_input';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'payload', 'rule', 'object')::text, hint = 'errors.invalid_input';
  end if;
  if (select count(*) from jsonb_object_keys(p_payload)) > 8 then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'payload', 'rule', 'size')::text, hint = 'errors.invalid_input';
  end if;
  -- Each event's keys, the kind of value each takes, and the keys it must carry (02 §7.2; 05 §8).
  v_kinds := case p_event
    when 'notification.created' then '{"notification_id": "uuid"}'::jsonb
    when 'account.changed' then '{"status": "account_status"}'::jsonb
    when 'trip.updated' then '{"trip_id": "topic_uuid", "edit_seq": "counter", "route_version": "counter"}'::jsonb
    when 'roster.changed' then '{"trip_id": "topic_uuid"}'::jsonb
    when 'message.created' then '{"message_id": "row_id"}'::jsonb
  end;
  v_required := case p_event
    when 'notification.created' then array['notification_id']
    when 'account.changed' then array['status']
    when 'trip.updated' then array['trip_id', 'edit_seq', 'route_version']
    when 'roster.changed' then array['trip_id']
    when 'message.created' then array['message_id']
  end;
  for v_key, v_value in select e.key, e.value from jsonb_each(p_payload) as e loop
    if v_key in ('lat', 'lng', 'lon', 'long', 'latitude', 'longitude', 'coord', 'coords', 'coordinates',
                 'position', 'location', 'geom', 'geometry', 'point') then
      raise exception using errcode = 'PT400', message = 'invalid_input',
        detail = json_build_object('field', 'payload', 'rule', 'coordinate')::text, hint = 'errors.invalid_input';
    end if;
    v_ok := case v_kinds ->> v_key
      when 'uuid' then jsonb_typeof(v_value) = 'string'
        and (v_value #>> '{}') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      when 'topic_uuid' then jsonb_typeof(v_value) = 'string' and (v_value #>> '{}') = split_part(p_topic, ':', 2)
      when 'counter' then jsonb_typeof(v_value) = 'number' and (v_value #>> '{}') ~ '^[0-9]{1,10}$'
        and (v_value #>> '{}')::bigint <= 2147483647
      when 'row_id' then jsonb_typeof(v_value) = 'number' and (v_value #>> '{}') ~ '^[1-9][0-9]{0,15}$'
      when 'account_status' then jsonb_typeof(v_value) = 'string'
        and (v_value #>> '{}') = any (enum_range(null::public.account_status)::text[])
      else false
    end;
    if not v_ok then
      raise exception using errcode = 'PT400', message = 'invalid_input',
        detail = json_build_object('field', 'payload', 'rule', 'ids_and_states')::text,
        hint = 'errors.invalid_input';
    end if;
  end loop;
  if not (p_payload ?& v_required) then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'payload', 'rule', 'ids_and_states')::text,
      hint = 'errors.invalid_input';
  end if;
  if p_event = 'trip.updated' and not exists (
    select 1 from public.trips as t
    where t.id = private.topic_uuid(p_topic)
      and t.edit_seq = (p_payload ->> 'edit_seq')::integer
      and t.route_version = (p_payload ->> 'route_version')::integer) then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'payload', 'rule', 'current')::text, hint = 'errors.invalid_input';
  end if;
  if p_event = 'roster.changed' and not exists (
    select 1 from public.trips as t where t.id = private.topic_uuid(p_topic)) then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'payload', 'rule', 'current')::text, hint = 'errors.invalid_input';
  end if;
  if p_event = 'message.created' and not exists (
    select 1 from public.messages as m
    where m.id = (p_payload ->> 'message_id')::bigint and m.conversation_id = private.topic_uuid(p_topic)) then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'payload', 'rule', 'current')::text, hint = 'errors.invalid_input';
  end if;
  perform realtime.send(p_payload, p_event, p_topic, true);
end;
$$;
revoke all on function private.broadcast(text, text, jsonb) from public, anon, authenticated, service_role;

-- A seat entering or leaving the live set (03 §3.16: confirmed or boarded) changes the roster. Statement-level, with
-- transition tables, so one cancel of a whole trip sends one event per trip, not one per seat. In the writer's
-- transaction, like trip.updated beside it. Never reads a name or a position.
create function private.broadcast_roster_changed() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_trip uuid;
begin
  -- Two queries, one per event: a statement names only the transition tables its own trigger has.
  if tg_op = 'INSERT' then
    for v_trip in select distinct n.trip_id from new_rows as n where n.status in ('confirmed', 'boarded') order by 1 loop
      perform private.broadcast('trip:' || v_trip::text, 'roster.changed', jsonb_build_object('trip_id', v_trip));
    end loop;
  else
    for v_trip in
      select distinct n.trip_id from new_rows as n join old_rows as o on o.id = n.id
      where o.status is distinct from n.status and (o.status in ('confirmed', 'boarded') or n.status in ('confirmed', 'boarded'))
      order by 1
    loop
      perform private.broadcast('trip:' || v_trip::text, 'roster.changed', jsonb_build_object('trip_id', v_trip));
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function private.broadcast_roster_changed() from public, anon, authenticated, service_role;

create trigger bookings_roster_insert after insert on public.bookings
  referencing new table as new_rows for each statement execute function private.broadcast_roster_changed();
create trigger bookings_roster_update after update on public.bookings
  referencing old table as old_rows new table as new_rows for each statement
  execute function private.broadcast_roster_changed();
