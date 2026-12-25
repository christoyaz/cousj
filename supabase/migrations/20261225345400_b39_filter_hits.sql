-- B39 (c) (design 08 §9.4; 03 §4.8; decision "B35 part 2c"): the word filter's per-member hit counter, the automatic
-- report after three hits in 24 h, and the limit on refused sends.
--
-- A raised error rolls its transaction back, and the count with it. So a refusal is returned instead: the function
-- sets PostgREST's response.status to 400 and returns the body PostgREST would have written for the same error, and
-- the client reads it as before. The count lives in private.rate_limit_counters (one row per member and minute, so
-- the 24 h window slides); no new field holds anything about a member.

-- The cap on refusals: ten hits in the last 24 h and no more text is taken. The lock serialises a member's text
-- sends, so parallel calls cannot each pass the count.
--
-- It first refuses an unusual Accept: PostgREST cannot write a GeoJSON answer for this function and fails after it
-- ran, which would roll the count back (security review), and it ignores spaces inside the type (targeted check).
-- So only the types a client of this function sends are taken, compared without spaces or parameters. A query
-- string is the other way in; the edge refuses it, and overwrites Accept too (infra/caddy). Owner only.

create function private.filter_cap(p_uid uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_hits integer;
  v_oldest timestamptz;
begin
  if exists (
    select 1
    from unnest(string_to_array(nullif(current_setting('request.headers', true), '')::json ->> 'accept', ',')) as a (item)
    where lower(regexp_replace(split_part(a.item, ';', 1), '\s', '', 'g'))
      not in ('', '*/*', 'application/json', 'text/plain')
  ) then
    perform private.invalid_input('accept', 'not_available');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_key('filter', p_uid));
  select coalesce(sum(c.hits), 0), min(c.window_start) into v_hits, v_oldest
  from private.rate_limit_counters as c
  where c.action = 'filter_hit@60' and c.subject = p_uid::text
    and c.window_start > now() - interval '24 hours 1 minute';
  if v_hits >= 10 then
    raise exception using errcode = 'PT429', message = 'rate_limited',
      detail = json_build_object('limit', 10,
        'retry_after_s', greatest(1, ceil(extract(epoch from v_oldest + interval '24 hours 1 minute' - now())))::integer)::text,
      hint = 'errors.rate_limited';
  end if;
end;
$$;
revoke all on function private.filter_cap(uuid) from public, anon, authenticated, service_role;

-- Counts one hit, files the automatic report at the third in 24 h (one a day, and none while one is open), and gives
-- the refusal to return. The report names the member only: a refused text is stored nowhere, this included. Call it
-- only after private.filter_cap (its lock). A resend (the same p_resend_id and text: the app resends a line whose
-- answer was lost) is the same hit. Its marker is a counter row of its own, which no client value can name: among
-- the idempotency keys, where a member chooses them, another call could be made to deadlock with this one and roll
-- the count back. Its subject ends with ':' and the member's id, as account deletion finds it. Owner only.
create function private.filter_refusal(p_uid uuid, p_source text, p_field text, p_resend_id uuid, p_text text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_hits integer;
  v_id uuid;
  v_seen boolean := false;
begin
  if p_resend_id is not null then
    insert into private.rate_limit_counters (action, subject, window_start, hits)
    values ('filter_seen@86400', md5(p_resend_id::text || ':' || p_text) || ':' || p_uid::text,
      date_trunc('day', now(), 'Asia/Beirut'), 1)
    on conflict (action, subject, window_start) do nothing;
    v_seen := not found;
  end if;
  if not v_seen then
    perform private.rl_hit('filter_hit', p_uid::text, 2147483647, interval '1 minute');
    select coalesce(sum(c.hits), 0) into v_hits
    from private.rate_limit_counters as c
    where c.action = 'filter_hit@60' and c.subject = p_uid::text
      and c.window_start > now() - interval '24 hours 1 minute';

    if v_hits >= 3 and not exists (
      select 1 from public.reports as r
      where r.target_user_id = p_uid and r.reporter_id is null and r.evidence -> 'automatic' = 'true'
        and (r.status in ('open', 'in_review', 'escalated') or r.created_at > now() - interval '24 hours')
    ) then
      insert into public.reports (target_kind, target_user_id, category, source, note, evidence)
      values ('member', p_uid, 'inappropriate_message', p_source::public.report_source,
        'Filed automatically: the community rules refused 3 texts in 24 hours.',
        jsonb_build_object('schema', 1, 'automatic', true, 'captured_at', now(),
          'target', (select jsonb_build_object('user_id', p.id, 'display_name', p.first_name || ' ' || p.last_name,
              'faculty', null)
            from public.profiles as p where p.id = p_uid),
          'trip', null, 'messages', '[]'::jsonb, 'request_note', null, 'photo_path', null, 'rating', null))
      returning id into v_id;
      perform private.audit(null, 'report.create', 'report', v_id::text, jsonb_build_object('target_kind', 'member'));
    end if;
  end if;

  perform pg_catalog.set_config('response.status', '400', true);
  return jsonb_build_object('code', 'PT400', 'message', 'invalid_input',
    'details', json_build_object('field', p_field, 'rule', 'community_rules')::text, 'hint', 'errors.invalid_input');
end;
$$;
revoke all on function private.filter_refusal(uuid, text, text, uuid, text) from public, anon, authenticated, service_role;

-- 03 §4.8: send_message as 20261225344600 wrote it, with step 4b changed.
-- replaces: public.send_message 20261225344600
create or replace function public.send_message(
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
  v_side text;
  v_other uuid;
  v_msg public.messages;
begin
  -- Auth (03 §4.8): an active member; a suspended one reads only (account_inactive).
  perform private.assert_active_member(v_uid);

  -- The inputs, before any lock (08 §15.2): exactly one of a body and a quick reply. The body is cleaned (multi-line,
  -- no control or bidirectional characters, trimmed) and holds 1 to chat.max_chars code points; the column's CHECK
  -- holds 1,000 whatever the setting says. Nothing of the input goes into an error.
  if (p_body is null) = (p_quick_reply is null) then
    perform private.invalid_input('body', 'one_of');
  end if;
  if p_quick_reply is not null then
    if p_quick_reply not in ('at_pickup', 'running_5_late', 'running_10_late', 'cant_find_you', 'on_my_way', 'boarded') then
      perform private.invalid_input('quick_reply', 'one_of');
    end if;
    v_body := p_quick_reply; -- a quick reply's body is its code (part 1a, D14), so the row stays clean text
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

  -- 1. Lock the thread (03 §1.8 as built: conversations after bookings; nothing else is locked). A thread that is not
  -- the caller's, or that a block hides, is not found: the block must not be observable (decisions log, conflict 2).
  select * into v_conv from public.conversations as c where c.id = p_conversation_id for update;
  if not found or not private.conversation_member(v_uid, v_conv.id) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'conversation_id')::text, hint = 'errors.not_found';
  end if;
  v_side := case when v_conv.driver_id = v_uid then 'driver' else 'passenger' end;
  v_other := case when v_side = 'driver' then v_conv.passenger_id else v_conv.driver_id end;

  -- 2. Idempotent (02 §6.5.2): a repeat of the same client_msg_id returns the first message, even once read-only.
  if p_client_msg_id is not null then
    select * into v_msg from public.messages as m
    where m.conversation_id = v_conv.id and m.sender_id = v_uid and m.client_msg_id = p_client_msg_id;
    if found then
      return jsonb_build_object('message_id', v_msg.id, 'created_at', v_msg.created_at);
    end if;
  end if;

  -- 3. Writable (03 §3.15): before read_only_at, and not closed by a block (even a lifted one: nothing is restored)
  -- or by moderation. The reason is not named (08 AZ-9): read_only alone.
  if now() >= v_conv.read_only_at or v_conv.closed_reason in ('blocked', 'moderation') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'read_only')::text, hint = 'errors.invalid_state';
  end if;

  -- 4. The quick reply belongs to the sender's side (03 §3.15, amended Sat 28 Nov 2026).
  if p_quick_reply is not null and p_quick_reply <> all (case v_side
      when 'driver' then array['at_pickup', 'running_5_late', 'running_10_late', 'on_my_way', 'cant_find_you']
      else array['at_pickup', 'running_5_late', 'running_10_late', 'cant_find_you', 'boarded', 'on_my_way'] end) then
    perform private.invalid_input('quick_reply', 'role');
  end if;

  -- 4b. The community-rules filter (08 §9.4): free text only; a quick reply is a fixed code. A member at the cap of
  -- refusals sends no text at all, listed or not, so the list cannot be probed further. A refused line is stored
  -- nowhere and spends none of step 5's limits; it is answered, not raised, so that its count commits.
  if p_quick_reply is null then
    perform private.filter_cap(v_uid);
    if private.community_rules_hit(v_body) then
      return private.filter_refusal(v_uid, 'chat', 'body', p_client_msg_id, v_body);
    end if;
  end if;

  -- 5. The limits (03 §4.8; 08 §9.3, §14): chat.max_per_minute per conversation per sender, and
  -- limits.messages_per_day a Beirut day per sender.
  perform private.rl_hit('send_message', v_conv.id::text || ':' || v_uid::text,
    (private.setting('chat.max_per_minute') #>> '{}')::integer, interval '1 minute');
  perform private.rl_hit('send_message_day', v_uid::text,
    (private.setting('limits.messages_per_day') #>> '{}')::integer, interval '1 day');

  -- 6. The message; 1b's trigger broadcasts message.created {message_id} on conversation:<id>.
  begin
    insert into public.messages (conversation_id, sender_id, kind, body, quick_reply_code, client_msg_id)
    values (v_conv.id, v_uid, case when p_quick_reply is null then 'text' else 'quick_reply' end::public.message_kind,
      v_body, p_quick_reply, p_client_msg_id)
    returning * into v_msg;
  exception
    when check_violation then
      perform private.invalid_input('body', 'check');
  end;
  update public.conversations set last_message_at = v_msg.created_at where id = v_conv.id;

  -- 7. The other member is told (03 §4.8: message.new, push.message, one per conversation, recipient and 5 minutes);
  -- the ctx is the conversation id alone, never the body (08 §9.3). A deleted counterpart is told nothing.
  if v_other is not null then
    perform private.emit('message.new', v_other, jsonb_build_object('conversation_id', v_conv.id),
      'msg:' || v_conv.id::text || ':' || v_other::text || ':'
        || floor(extract(epoch from v_msg.created_at) / 300)::bigint::text);
  end if;
  return jsonb_build_object('message_id', v_msg.id, 'created_at', v_msg.created_at);
end;
$$;
revoke all on function public.send_message(uuid, text, text, uuid) from public, anon, service_role;
grant execute on function public.send_message(uuid, text, text, uuid) to authenticated;
comment on function public.send_message(uuid, text, text, uuid) is
  'B35, 03 §4.8: writes a text line or a quick reply in one of the caller''s threads; the other member is told.';
