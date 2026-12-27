-- B92 part 2 (docs/design/review-log.md X7-3; 02 §6.5; 03 §3.15; 08 §9.4): sending, listing and reading in a trip
-- group, database only, behind features.group_chat. The 1:1 RPCs are unchanged and still answer not_found for a group:
-- a group has its own four. Every 1:1 chat rule holds (limits, community rules, clean text, client_msg_id, read-only).
-- A member reads from their newest join, and never a line across a block, either way. Reports on a group line are part
-- 2b: create_report still refuses them (private.report_conversation_member knows only the two 1:1 columns).

-- The one rule for a line: a current member, joined no later than it, with no block either way between the two.
create function private.group_message_shown(p_viewer uuid, p_conv uuid, p_sender uuid, p_at timestamptz)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.conversation_group_member(p_viewer, p_conv)
    and exists (select 1 from public.conversation_members as m
      where m.conversation_id = p_conv and m.member_id = p_viewer and m.joined_at <= p_at)
    and (p_sender is null or not private.is_blocked_between(p_viewer, p_sender))
$$;
revoke all on function private.group_message_shown(uuid, uuid, uuid, timestamptz)
  from public, anon, authenticated, service_role;

create function private.rls_group_message(p_conv uuid, p_sender uuid, p_at timestamptz) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.feature('group_chat') and private.group_message_shown((select auth.uid()), p_conv, p_sender, p_at)
$$;
revoke all on function private.rls_group_message(uuid, uuid, timestamptz) from public, anon, service_role;
grant execute on function private.rls_group_message(uuid, uuid, timestamptz) to authenticated;

drop policy messages_select on public.messages;
create policy messages_select on public.messages for select to authenticated using (
  hidden_at is null and private.rls_conversation_member(conversation_id)
  and (exists (select 1 from public.conversations as c where c.id = conversation_id and c.kind = 'direct')
    or private.rls_group_message(conversation_id, sender_id, created_at)));

-- Past its window, closed by moderation, or its trip cancelled (at once: the riders left with their seats).
create function private.group_read_only(p_conv public.conversations) returns boolean
language sql stable security definer set search_path = ''
as $$
  select now() >= p_conv.read_only_at or p_conv.closed_reason is not null
    or exists (select 1 from public.trips as t where t.id = p_conv.trip_id and t.status = 'cancelled')
$$;
revoke all on function private.group_read_only(public.conversations) from public, anon, authenticated, service_role;

-- The flag, then membership: a group that is not the caller's is not found.
create function private.assert_group_member(p_uid uuid, p_conv uuid) returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.feature('group_chat') then
    perform private.invalid_input('conversation_id', 'not_available');
  end if;
  if not private.conversation_group_member(p_uid, p_conv) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'conversation_id')::text, hint = 'errors.not_found';
  end if;
end;
$$;
revoke all on function private.assert_group_member(uuid, uuid) from public, anon, authenticated, service_role;

-- 05 M14 and M71: a group as the caller sees it. members and each line's sender are 02 §7.1's person (full names),
-- none across a block; the topic_key is what the app joins, and it changes when someone leaves.
create function private.group_view(p_viewer uuid, p_conv public.conversations) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_conv.id,
    'kind', p_conv.kind,
    'role', case when exists (select 1 from public.trips as t where t.id = p_conv.trip_id and t.driver_id = p_viewer)
      then 'driver' else 'passenger' end,
    'trip', private.request_trip(p_conv.trip_id),
    'topic_key', p_conv.topic_key,
    'members', (
      select coalesce(jsonb_agg(x.person order by x.joined_at, x.member_id), '[]')
      from (select m.joined_at, m.member_id, private.person(p_viewer, m.member_id) as person
        from public.conversation_members as m
        where m.conversation_id = p_conv.id and m.left_at is null and m.member_id <> p_viewer) as x
      where x.person is not null),
    'last_message', (
      select jsonb_build_object('kind', m.kind, 'excerpt', case when m.hidden_at is null then left(m.body, 120) end,
        'quick_reply_code', case when m.hidden_at is null then m.quick_reply_code end, 'removed', m.hidden_at is not null,
        'at', m.created_at, 'is_mine', m.sender_id is not distinct from p_viewer,
        'sender', private.person(p_viewer, m.sender_id))
      from public.messages as m
      where m.conversation_id = p_conv.id
        and private.group_message_shown(p_viewer, p_conv.id, m.sender_id, m.created_at)
      order by m.id desc limit 1),
    'unread_count', (
      select count(*) from public.messages as m
      join public.conversation_members as me on me.conversation_id = m.conversation_id and me.member_id = p_viewer
      where m.conversation_id = p_conv.id and m.sender_id is distinct from p_viewer and m.hidden_at is null
        and m.created_at > coalesce(me.read_at, '-infinity'::timestamptz)
        and private.group_message_shown(p_viewer, p_conv.id, m.sender_id, m.created_at)),
    'state', case when private.group_read_only(p_conv) then 'read_only' else 'open' end,
    'opened_at', p_conv.opened_at,
    'read_only_at', p_conv.read_only_at,
    'purge_after', p_conv.purge_after)
$$;
revoke all on function private.group_view(uuid, public.conversations) from public, anon, authenticated, service_role;

-- 05 M14: the caller's groups, open ones first, then by the newest line the caller reads. None with the flag off.
create function public.list_group_conversations() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
begin
  perform private.assert_chat_reader(v_uid);
  if not private.feature('group_chat') then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(x.v order by x.v ->> 'state' <> 'open',
      coalesce((x.v #>> '{last_message,at}')::timestamptz, x.opened_at) desc, x.id)
    from (select c.id, c.opened_at, private.group_view(v_uid, c) as v
      from public.conversation_members as m
      join public.conversations as c on c.id = m.conversation_id
      where m.member_id = v_uid and m.left_at is null and private.conversation_group_member(v_uid, c.id)) as x), '[]');
end;
$$;
revoke all on function public.list_group_conversations() from public, anon, service_role;
grant execute on function public.list_group_conversations() to authenticated;
comment on function public.list_group_conversations() is
  'B92, 05 M14: the caller''s trip groups, open first, newest first, with the members, the trip and the unread count.';

-- 05 M71: a page of a group, newest first, paged as list_messages.
create function public.list_group_messages(
  p_conversation_id uuid,
  p_before bigint default null,
  p_after bigint default null,
  p_limit integer default 30
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_conv public.conversations;
  v_rows jsonb;
  v_count integer;
begin
  perform private.assert_chat_reader(v_uid);
  perform private.assert_group_member(v_uid, p_conversation_id);
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    perform private.invalid_input('limit', 'range');
  end if;
  select * into v_conv from public.conversations as c where c.id = p_conversation_id;
  select jsonb_agg(x.v order by x.id desc) filter (where x.n <= p_limit), count(*) into v_rows, v_count
  from (
    select m.id, row_number() over (order by case when p_after is not null then m.id else -m.id end) as n,
      jsonb_build_object('id', m.id, 'kind', m.kind, 'body', case when m.hidden_at is null then m.body end,
      'quick_reply_code', case when m.hidden_at is null then m.quick_reply_code end, 'removed', m.hidden_at is not null,
      'created_at', m.created_at, 'is_mine', m.sender_id is not distinct from v_uid,
      'sender', private.person(v_uid, m.sender_id),
      'client_msg_id', case when m.sender_id = v_uid then m.client_msg_id end) as v
    from public.messages as m
    where m.conversation_id = v_conv.id
      and (p_before is null or m.id < p_before)
      and (p_after is null or m.id > p_after)
      and private.group_message_shown(v_uid, v_conv.id, m.sender_id, m.created_at)
    order by case when p_after is not null then m.id else -m.id end
    limit p_limit + 1
  ) as x;
  return jsonb_build_object(
    'conversation', private.group_view(v_uid, v_conv),
    'messages', coalesce(v_rows, '[]'),
    'has_more', coalesce(v_count, 0) > p_limit);
end;
$$;
revoke all on function public.list_group_messages(uuid, bigint, bigint, integer) from public, anon, service_role;
grant execute on function public.list_group_messages(uuid, bigint, bigint, integer) to authenticated;
comment on function public.list_group_messages(uuid, bigint, bigint, integer) is
  'B92, 05 M71: a page of one of the caller''s trip groups, newest first, from their newest join, with its header.';

-- The caller's read marker in the group moves to a line they read, never back.
create function public.mark_group_read(p_conversation_id uuid, p_last_message_id bigint) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_at timestamptz;
begin
  perform private.assert_chat_reader(v_uid);
  perform private.assert_group_member(v_uid, p_conversation_id);
  select m.created_at into v_at from public.messages as m
  where m.id = p_last_message_id and m.conversation_id = p_conversation_id
    and private.group_message_shown(v_uid, p_conversation_id, m.sender_id, m.created_at);
  if v_at is null then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'last_message_id')::text, hint = 'errors.not_found';
  end if;
  update public.conversation_members as m set read_at = greatest(m.read_at, v_at)
  where m.conversation_id = p_conversation_id and m.member_id = v_uid
  returning m.read_at into v_at;
  return jsonb_build_object('read_at', v_at);
end;
$$;
revoke all on function public.mark_group_read(uuid, bigint) from public, anon, service_role;
grant execute on function public.mark_group_read(uuid, bigint) to authenticated;
comment on function public.mark_group_read(uuid, bigint) is
  'B92, 03 §4.8: moves the caller''s read marker in one of their trip groups to a line''s time, never back.';

-- send_message's rules (03 §4.8) for a group. The name keeps it under the edge's send_message* matchers
-- (infra/caddy), which a text the community rules refuse needs.
create function public.send_message_to_group(
  p_conversation_id uuid,
  p_body text default null,
  p_quick_reply text default null,
  p_client_msg_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_body text;
  v_max integer;
  v_conv public.conversations;
  v_msg public.messages;
  v_other uuid;
begin
  perform private.assert_active_member(v_uid);

  if (p_body is null) = (p_quick_reply is null) then
    perform private.invalid_input('body', 'one_of');
  end if;
  if p_quick_reply is not null then
    if p_quick_reply not in ('at_pickup', 'running_5_late', 'running_10_late', 'cant_find_you', 'on_my_way', 'boarded') then
      perform private.invalid_input('quick_reply', 'one_of');
    end if;
    v_body := p_quick_reply;
  else
    v_body := private.clean_text(p_body, true);
    if v_body is null then
      perform private.invalid_input('body', 'required');
    end if;
    v_max := least((private.setting('chat.max_chars') #>> '{}')::integer, 1000);
    if char_length(v_body) > v_max then
      perform private.invalid_input('body', 'max_length');
    end if;
  end if;

  -- The group's row lock orders this against a roster change (private.sync_trip_group takes the same one), so the
  -- membership read after it is the one the line is stored under.
  select * into v_conv from public.conversations as c where c.id = p_conversation_id and c.kind = 'trip_group'
  for update;
  perform private.assert_group_member(v_uid, p_conversation_id);

  if p_client_msg_id is not null then
    select * into v_msg from public.messages as m
    where m.conversation_id = v_conv.id and m.sender_id = v_uid and m.client_msg_id = p_client_msg_id;
    if found then
      return jsonb_build_object('message_id', v_msg.id, 'created_at', v_msg.created_at);
    end if;
  end if;

  if private.group_read_only(v_conv) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'read_only')::text, hint = 'errors.invalid_state';
  end if;

  if p_quick_reply is not null and p_quick_reply <> all (case
      when exists (select 1 from public.trips as t where t.id = v_conv.trip_id and t.driver_id = v_uid)
      then array['at_pickup', 'running_5_late', 'running_10_late', 'on_my_way', 'cant_find_you']
      else array['at_pickup', 'running_5_late', 'running_10_late', 'cant_find_you', 'boarded', 'on_my_way'] end) then
    perform private.invalid_input('quick_reply', 'role');
  end if;

  if p_quick_reply is null then
    perform private.filter_cap(v_uid);
    if private.community_rules_hit(v_body) then
      return private.filter_refusal(v_uid, 'chat', 'body', p_client_msg_id, v_body);
    end if;
  end if;

  perform private.rl_hit('send_message', v_conv.id::text || ':' || v_uid::text,
    (private.setting('chat.max_per_minute') #>> '{}')::integer, interval '1 minute');
  perform private.rl_hit('send_message_day', v_uid::text,
    (private.setting('limits.messages_per_day') #>> '{}')::integer, interval '1 day');

  -- No last_message_at on a group row: members read that column, and it would show a blocked member's activity.
  begin
    -- The time is read under the group's lock, not at the transaction's start: a send that waited for a join is
    -- stamped after it, and a later line never carries an earlier time (the read marker is a time).
    insert into public.messages (conversation_id, sender_id, kind, body, quick_reply_code, client_msg_id, created_at)
    values (v_conv.id, v_uid, case when p_quick_reply is null then 'text' else 'quick_reply' end::public.message_kind,
      v_body, p_quick_reply, p_client_msg_id, clock_timestamp())
    returning * into v_msg;
  exception
    when check_violation then
      perform private.invalid_input('body', 'check');
  end;

  -- message.new to every other current member, none across a block. The ctx key is group_id, not conversation_id:
  -- svc.outbox_claim reads the trip and the side from conversation_id, and a group push names neither (X7-3).
  for v_other in
    select m.member_id from public.conversation_members as m
    where m.conversation_id = v_conv.id and m.left_at is null and m.member_id <> v_uid
      and private.conversation_group_member(m.member_id, v_conv.id)
      and not private.is_blocked_between(v_uid, m.member_id)
    order by m.member_id
  loop
    perform private.emit('message.new', v_other, jsonb_build_object('group_id', v_conv.id),
      'msg:' || v_conv.id::text || ':' || v_other::text || ':'
        || floor(extract(epoch from v_msg.created_at) / 300)::bigint::text);
  end loop;
  return jsonb_build_object('message_id', v_msg.id, 'created_at', v_msg.created_at);
end;
$$;
revoke all on function public.send_message_to_group(uuid, text, text, uuid) from public, anon, service_role;
grant execute on function public.send_message_to_group(uuid, text, text, uuid) to authenticated;
comment on function public.send_message_to_group(uuid, text, text, uuid) is
  'B92, 03 §4.8: writes a text line or a quick reply in one of the caller''s trip groups; the other members are told.';

-- replaces: private.broadcast_message_created 20261216017000
-- A group's line goes to its topic_key's topic, the id alone; private.broadcast knows a conversation topic only by the
-- row's id, so this one is sent here. A blocked member's app gets the id too and reads nothing for it.
create or replace function private.broadcast_message_created() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_key uuid;
begin
  select c.topic_key into v_key from public.conversations as c where c.id = new.conversation_id;
  if v_key is null then
    perform private.broadcast('conversation:' || new.conversation_id::text, 'message.created',
      jsonb_build_object('message_id', new.id));
  else
    perform realtime.send(jsonb_build_object('message_id', new.id), 'message.created',
      'conversation:' || v_key::text, true);
  end if;
  return null;
end;
$$;
revoke all on function private.broadcast_message_created() from public, anon, authenticated, service_role;

-- X7-3: a new topic_key (someone left) is announced to who remains, each on their own user: topic, so who left hears
-- nothing; the app reads its groups again and joins the new topic.
create function private.broadcast_group_roster() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform realtime.send(jsonb_build_object('conversation_id', new.id), 'roster_changed',
    'user:' || m.member_id::text, true)
  from public.conversation_members as m
  where m.conversation_id = new.id and m.left_at is null;
  return null;
end;
$$;
revoke all on function private.broadcast_group_roster() from public, anon, authenticated, service_role;
create trigger conversations_roster_changed after update of topic_key on public.conversations
  for each row when (old.topic_key is distinct from new.topic_key)
  execute function private.broadcast_group_roster();

-- replaces: private.job_retention_chat 20261222440000
-- One term more than before: an open contest of any booking on the trip holds the trip's group.
create or replace function private.job_retention_chat(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_due uuid[];
  v_deleted integer;
begin
  select coalesce(array_agg(x.id), '{}') into v_due
  from (select c.id from public.conversations as c where c.purge_after <= p_now order by c.id
    for update skip locked) as x;
  perform 1 from public.reports as r where r.conversation_id = any (v_due) order by r.id for update;
  delete from public.conversations as c
  where c.id = any (v_due)
    and not exists (select 1 from public.reports as r
      where r.conversation_id = c.id and r.status in ('open', 'in_review', 'escalated'))
    and not exists (select 1 from public.disputes as d
      where d.status = 'open' and (d.booking_id = c.booking_id
        or ((d.booking_id is null or c.kind = 'trip_group') and d.trip_id = c.trip_id)))
    and (not c.legal_hold
      or (select max(r.closed_at) from public.reports as r where r.conversation_id = c.id)
        + make_interval(days => (private.setting('chat.purge_after_trip') #>> '{}')::integer) <= p_now);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;
revoke all on function private.job_retention_chat(timestamptz) from public, anon, authenticated, service_role;

-- replaces: private.sync_trip_group 20261225355400
-- Part 1's text; the one change is joined_at: the time after the group's lock, so a line stored before the join by a
-- send that held the lock is earlier than it, and the joiner never reads it.
create or replace function private.sync_trip_group(p_trip uuid, p_may_open boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_conv uuid;
  v_members uuid[];
begin
  if p_may_open and (private.setting('features.group_chat') #>> '{}')::boolean then
    insert into public.conversations (trip_id, kind, topic_key, read_only_at, purge_after)
    select t.id, 'trip_group', gen_random_uuid(), least(d.read_only, d.purge), d.purge
    from public.trips as t
    cross join lateral (select
      t.window_end_at + make_interval(hours => (private.setting('chat.read_only_after_trip') #>> '{}')::int) as read_only,
      t.window_end_at + make_interval(days => (private.setting('chat.purge_after_trip') #>> '{}')::int) as purge) as d
    where t.id = p_trip
    on conflict (trip_id) where kind = 'trip_group' do nothing;
  end if;
  select c.id into v_conv from public.conversations as c
  where c.trip_id = p_trip and c.kind = 'trip_group' for update;
  if v_conv is null then
    return;
  end if;

  select coalesce(array_agg(x.id), '{}') into v_members from (
    select t.driver_id as id from public.trips as t where t.id = p_trip and t.driver_id is not null
    union
    select b.passenger_id from public.bookings as b
    where b.trip_id = p_trip and b.passenger_id is not null
      and case when b.status = 'disputed' then b.status_before_dispute else b.status end
        in ('confirmed', 'boarded', 'completed')) as x;

  update public.conversation_members as m set left_at = now()
  where m.conversation_id = v_conv and m.left_at is null and m.member_id <> all (v_members);
  if found then
    update public.conversations as c set topic_key = gen_random_uuid() where c.id = v_conv;
  end if;
  insert into public.conversation_members as m (conversation_id, member_id, joined_at)
  select v_conv, u.id, clock_timestamp() from unnest(v_members) as u (id)
  on conflict (conversation_id, member_id) do update set joined_at = clock_timestamp(), left_at = null, read_at = null
  where m.left_at is not null;
end;
$$;
revoke all on function private.sync_trip_group(uuid, boolean) from public, anon, authenticated, service_role;

-- replaces: private.export_notification_ctx 20261222120000
-- 08 §20.10: a group's message.new carries group_id, the member's own conversation; the export keeps it.
create or replace function private.export_notification_ctx(p_ctx jsonb) returns jsonb
language sql immutable parallel safe set search_path = ''
as $$
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
  from jsonb_each(coalesce(p_ctx, '{}'::jsonb)) as e
  where e.key ~ '_at$'
    or e.key in ('trip_id', 'booking_id', 'request_id', 'campus_id', 'conversation_id', 'group_id', 'dispute_id', 'report_id',
      'series_id', 'export_id', 'direction', 'late', 'late_status', 'local_date', 'kind', 'side', 'decision',
      'outcome', 'reason_code', 'minutes', 'expired')
$$;
revoke all on function private.export_notification_ctx(jsonb) from public, anon, authenticated, service_role;
