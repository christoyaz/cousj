-- B38a security fix M1 (re-review of the live code, 17 Dec 2026; design 08 §23 threat row "authorization cached for the
-- connection's life", 08 L-5, L-6, AC-09, AC-10; 03 §3.16, §3.17). An OPEN live:<id> channel keeps delivering after the
-- session ends (a block, the kill switch, the 2 h cap, a seat change): Realtime checks a join once, and nothing told the
-- apps to leave. Every end now broadcasts live.ended on live:<session id>, which reaches the driver and every joined
-- watcher on the channel they already hold; a roster_changed end also sends the driver live.restart on user:<driver>,
-- so the app starts a new session on a new topic (L-6). This is the server half; the apps' reaction (stop or switch,
-- stop at expires_at, setAuth after an end) is the client part.
--
-- What a watcher learns: the session id (its own topic) and the word 'ended'. Never why: a block, the kill switch and
-- the cap look the same, and the roster_changed hint goes to the driver only, on their own user: topic, with the session
-- id and nothing else. No coordinate, no trip, no name. Nothing is stored beyond Realtime's own row for the message.
-- stop_live_session (last_dropoff) and start_live_session's stale-session end (cap) are left alone: there the driver's
-- own app is the one that stops or restarts sharing, and the minute job broadcasts the cap's own ends.

-- 02 §7.2, 05 §8: private.broadcast learns the live: topic family with live.ended {session_id, reason} and, on user:,
-- live.restart {session_id}. Re-created from 20261220220000_b38_roster_changed.sql (the roster.changed lines of #543 are kept) with the live
-- additions only. A live event is sent only for a session the database has ended, and a
-- restart only for one ended with roster_changed whose driver is the topic's user, so a caller cannot misuse them.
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
  if v_prefix not in ('user', 'trip', 'conversation', 'live') then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'topic', 'rule', 'prefix')::text, hint = 'errors.invalid_input';
  end if;
  if p_event is null or not (
    (v_prefix = 'user' and p_event in ('notification.created', 'account.changed', 'live.restart'))
    or (v_prefix = 'trip' and p_event in ('trip.updated', 'roster.changed'))
    or (v_prefix = 'conversation' and p_event = 'message.created')
    or (v_prefix = 'live' and p_event = 'live.ended')) then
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
    when 'live.ended' then '{"session_id": "topic_uuid", "reason": "ended_word"}'::jsonb
    when 'live.restart' then '{"session_id": "uuid"}'::jsonb
  end;
  v_required := case p_event
    when 'notification.created' then array['notification_id']
    when 'account.changed' then array['status']
    when 'trip.updated' then array['trip_id', 'edit_seq', 'route_version']
    when 'roster.changed' then array['trip_id']
    when 'message.created' then array['message_id']
    when 'live.ended' then array['session_id', 'reason']
    when 'live.restart' then array['session_id']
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
      when 'ended_word' then jsonb_typeof(v_value) = 'string' and (v_value #>> '{}') = 'ended'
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
  if p_event = 'live.ended' and not exists (
    select 1 from public.live_sessions as s where s.id = private.topic_uuid(p_topic) and s.ended_at is not null) then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'payload', 'rule', 'current')::text, hint = 'errors.invalid_input';
  end if;
  if p_event = 'live.restart' and not exists (
    select 1 from public.live_sessions as s
    where s.id = (p_payload ->> 'session_id')::uuid and s.driver_id = private.topic_uuid(p_topic)
      and s.end_reason = 'roster_changed') then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'payload', 'rule', 'current')::text, hint = 'errors.invalid_input';
  end if;
  perform realtime.send(p_payload, p_event, p_topic, true);
end;
$$;
revoke all on function private.broadcast(text, text, jsonb) from public, anon, authenticated, service_role;

-- Tells the apps one session ended (03 §3.16, 08 L-5/L-6): live.ended to everyone on the session's topic, generic;
-- live.restart to the driver alone when the end was a roster change (the driver starts a new session on a new topic).
-- The session row is already ended in this transaction. A realtime.send failure is only a warning there.
create function private.notify_live_ended(p_session_id uuid, p_driver_id uuid, p_reason public.live_end_reason)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.broadcast('live:' || p_session_id::text, 'live.ended',
    jsonb_build_object('session_id', p_session_id, 'reason', 'ended'));
  -- A null driver (their account gone) has no app to restart; the watchers' live.ended above is all there is to send.
  if p_reason = 'roster_changed' and p_driver_id is not null then
    perform private.broadcast('user:' || p_driver_id::text, 'live.restart',
      jsonb_build_object('session_id', p_session_id));
  end if;
end;
$$;
revoke all on function private.notify_live_ended(uuid, uuid, public.live_end_reason)
  from public, anon, authenticated, service_role;

-- 02 §6.10.1, re-created from 20261218110000_b38a_live_ends.sql: the same end, now with its broadcast.
create or replace function private.end_live_sessions(p_trip_id uuid, p_reason public.live_end_reason, p_now timestamptz)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ended integer := 0;
  v_row record;
begin
  for v_row in
    with ended as (
      update public.live_sessions as s set ended_at = p_now, end_reason = p_reason
      where s.trip_id = p_trip_id and s.ended_at is null
      returning s.id, s.driver_id)
    select e.id, e.driver_id from ended as e order by e.id
  loop
    v_ended := v_ended + 1;
    perform private.notify_live_ended(v_row.id, v_row.driver_id, p_reason);
  end loop;
  return v_ended;
end;
$$;
revoke all on function private.end_live_sessions(uuid, public.live_end_reason, timestamptz)
  from public, anon, authenticated, service_role;

-- 06 §9.10, 03 §3.16, re-created from 20261218110000_b38a_live_ends.sql: every active session ends at once, and each
-- tells its open channel (the driver's app has no seat change to learn it from).
create or replace function private.live_ends_switch() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_row record;
begin
  for v_row in
    with ended as (
      update public.live_sessions as s set ended_at = pg_catalog.now(), end_reason = 'switched_off'
      where s.ended_at is null
      returning s.id, s.driver_id)
    select e.id, e.driver_id from ended as e order by e.id
  loop
    perform private.notify_live_ended(v_row.id, v_row.driver_id, 'switched_off');
  end loop;
  return null;
end;
$$;
revoke all on function private.live_ends_switch() from public, anon, authenticated, service_role;

-- 03 §6 trip-tick, re-created from 20261217210000_b38a_live_topic.sql: the cap's end now tells the open channel.
-- Same signature and result (the rows ended), no coordinate, no session time zone; p_now is the only clock.
create or replace function private.job_stop_expired_live_sessions(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ended integer := 0;
  v_row record;
begin
  for v_row in
    with ended as (
      update public.live_sessions as s set ended_at = p_now, end_reason = 'cap'
      where s.ended_at is null and s.expires_at <= p_now
      returning s.id, s.driver_id)
    select e.id, e.driver_id from ended as e order by e.id
  loop
    v_ended := v_ended + 1;
    perform private.notify_live_ended(v_row.id, v_row.driver_id, 'cap');
  end loop;
  return v_ended;
end;
$$;
revoke all on function private.job_stop_expired_live_sessions(timestamptz)
  from public, anon, authenticated, service_role;
