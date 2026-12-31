-- B92 part 2b (docs/design/review-log.md X7-3; 03 §3.15, §3.17; 06 §9.3; 08 §9.4): reporting a line of a trip group,
-- database only. create_report takes a group line its caller could read when it was sent (a report is a safety act, 02
-- §5.3: a later block or a lost seat never stops it); the snapshot holds it and, with the reporter's yes, at most 10
-- lines before and 10 after that pass the same rule. Staff reach that snapshot and nothing else of the
-- group: no conversation is attached to a group's report, and only a snapshot line can be removed. The retention job
-- already holds a reported group (20261225359000); the 1:1 thread is unchanged.
-- replaces: public.create_report 20261220031500
-- replaces: private.report_thread_attached 20261224110000
-- replaces: public.admin_remove_message 20261224110000
-- replaces: private.sync_trip_group 20261225359000

-- The reading rule (private.group_message_shown) is about now: a block or a removal would let an abusive sender take
-- the line out of reach. Reporting asks about the moment of sending: the caller's seat held then, and no block of the
-- pair stood then. A new join overwrites joined_at, so the lines of an earlier stay are out.
create function private.group_line_reportable(p_viewer uuid, p_conv uuid, p_sender uuid, p_at timestamptz)
returns boolean
language sql stable security definer set search_path = ''
as $$
  -- A group past its purge date is gone, held or not: never frozen as evidence, never held (08 §6.4).
  select exists (select 1 from public.conversations as c where c.id = p_conv and c.purge_after > now())
    and exists (select 1 from public.conversation_members as m
      where m.conversation_id = p_conv and m.member_id = p_viewer and m.joined_at <= p_at
        and (m.left_at is null or m.left_at >= p_at))
    and (p_sender is null or not exists (select 1 from public.blocks as k
      where ((k.blocker_id = p_viewer and k.blocked_id = p_sender)
          or (k.blocker_id = p_sender and k.blocked_id = p_viewer))
        and k.created_at <= p_at))
$$;
revoke all on function private.group_line_reportable(uuid, uuid, uuid, timestamptz)
  from public, anon, authenticated, service_role;

-- A report's thread is attached when the reporter said yes. A member or trip report names a thread only then; a
-- message report always names one, and its frozen snapshot holds neighbouring messages only with the yes (create_report).
-- A yes given in a thread with no other message reads the same as a no, which leaves the staff with less. A trip
-- group is never attached (X7-3): its report shares the snapshot alone. So the function reads the thread's kind.
create or replace function private.report_thread_attached(p_conversation uuid, p_kind text, p_evidence jsonb)
returns boolean
language sql stable security definer set search_path = '' as $$
  select p_conversation is not null
    and (p_kind <> 'message' or coalesce(pg_catalog.jsonb_array_length(p_evidence -> 'messages'), 0) > 1)
    and not exists (select 1 from public.conversations as c where c.id = p_conversation and c.kind = 'trip_group')
$$;
revoke all on function private.report_thread_attached(uuid, text, jsonb) from public, anon, authenticated, service_role;
comment on function private.report_thread_attached(uuid, text, jsonb) is
  'Whether the reporter shared the conversation of a report with staff (03 §3.17); never a trip group (B92).';

create or replace function public.create_report(
  p_target_kind text,
  p_target_id text,
  p_category text,
  p_source text,
  p_note text default null,
  p_include_conversation boolean default false,
  p_client_request_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_include constant boolean := coalesce(p_include_conversation, false);
  v_response jsonb;
  v_note text;
  v_target uuid;
  v_trip uuid;
  v_booking uuid;
  v_conv uuid;
  v_message public.messages;
  v_group boolean := false;
  v_id uuid;
  v_messages jsonb := '[]'::jsonb;
  v_request_note text;
  v_evidence jsonb;
  v_notification uuid;
begin
  -- 1-2. Not deleted (03 §4.9 Auth); a replay returns its stored response.
  perform private.assert_not_deleted(v_uid);
  v_response := private.idem_begin(v_uid, 'create_report', p_client_request_id, jsonb_build_object(
    'target_kind', p_target_kind, 'target_id', p_target_id, 'category', p_category, 'source', p_source,
    'note', p_note, 'include_conversation', v_include));
  if v_response is not null then
    return v_response;
  end if;

  -- 3. The inputs: 02's target kinds and enums; the X4 and X5 sources behind their flags; a note of at most 1000
  -- characters once cleaned (02's CHECK allows 2000; 03 §4.9 takes 1000).
  if p_target_kind is null or p_target_kind not in ('member', 'trip', 'message', 'rating') then
    perform private.invalid_input('target_kind', 'enum');
  end if;
  if p_target_kind = 'rating' then
    perform private.invalid_input('target_kind', 'not_available');
  end if;
  if p_category is null or not (p_category = any (enum_range(null::public.report_category)::text[])) then
    perform private.invalid_input('category', 'enum');
  end if;
  if p_source is null or not (p_source = any (enum_range(null::public.report_source)::text[])) then
    perform private.invalid_input('source', 'enum');
  end if;
  if (p_source = 'rating' and not private.feature('ratings')) or (p_source = 'urgence' and not private.feature('urgence')) then
    perform private.invalid_input('source', 'not_available');
  end if;
  v_note := private.clean_text(p_note, true);
  if v_note is not null and not private.is_clean_text(v_note, 1000) then
    perform private.invalid_input('note', 'length');
  end if;

  -- 4. The target and the ride context.
  if p_target_kind in ('member', 'trip') then
    if p_target_id is null
      or p_target_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      perform private.invalid_input('target_id', 'format');
    end if;
  elsif p_target_id is null or p_target_id !~ '^[0-9]{1,18}$' then
    perform private.invalid_input('target_id', 'format');
  end if;

  if p_target_kind = 'member' then
    v_target := p_target_id::uuid;
    if v_target = v_uid or not private.report_context(v_uid, v_target) then
      raise exception using errcode = 'PT404', message = 'not_found',
        detail = json_build_object('field', 'target_id')::text, hint = 'errors.not_found';
    end if;
    if v_include then
      -- The pair's latest thread, whatever a block says (a report is a safety act).
      -- A purged thread (purge_after <= now(), held or not) is hidden from both members (08 §6.4 (2)): never frozen
      -- as evidence and never held, so the pair's latest thread that is not purged, or none.
      select c.id into v_conv from public.conversations as c
      where ((c.driver_id = v_uid and c.passenger_id = v_target) or (c.passenger_id = v_uid and c.driver_id = v_target))
        and c.purge_after > v_now
      order by coalesce(c.last_message_at, c.opened_at) desc, c.id
      limit 1;
    end if;
    -- The target's request note, as the reporter (its driver) saw it: a request's only, never the driver's own invite note.
    select r.note into v_request_note from public.ride_requests as r
    where r.passenger_id = v_target and r.driver_id = v_uid and r.kind = 'request' and r.note is not null
    order by r.created_at desc limit 1;
  elsif p_target_kind = 'trip' then
    v_trip := p_target_id::uuid;
    if not private.trip_reportable(v_uid, v_trip) then
      raise exception using errcode = 'PT404', message = 'not_found',
        detail = json_build_object('field', 'target_id')::text, hint = 'errors.not_found';
    end if;
    select t.driver_id into v_target from public.trips as t where t.id = v_trip;
    select b.id into v_booking from public.bookings as b
    where b.trip_id = v_trip and b.passenger_id = v_uid order by b.created_at desc, b.id limit 1;
    if v_include then
      select c.id into v_conv from public.conversations as c
      -- The same rule: a purged thread is neither frozen as evidence nor held.
      where c.trip_id = v_trip and c.passenger_id = v_uid and c.driver_id = v_target and c.purge_after > v_now
      order by c.opened_at desc, c.id limit 1;
    end if;
  else
    -- A message the caller can read in its own thread (02 §5.4), or could read in a trip group when it was sent (B92,
    -- X7-3: private.group_line_reportable, with the flag on), written by another member, not removed.
    select * into v_message from public.messages as m where m.id = p_target_id::bigint;
    select c.kind = 'trip_group' into v_group from public.conversations as c where c.id = v_message.conversation_id;
    if v_message.id is null or v_message.sender_id is null or v_message.sender_id = v_uid
      or v_message.hidden_at is not null
      or not (case when v_group
        then private.can_report(v_uid) and private.feature('group_chat')
          and private.group_line_reportable(v_uid, v_message.conversation_id, v_message.sender_id, v_message.created_at)
        else private.report_conversation_member(v_uid, v_message.conversation_id) end)
      -- Round 2 (L2): the member path's subject rule (02 §5.3): a banned or deleting sender is out of every context.
      or exists (select 1 from public.profile_private as pp
                 where pp.user_id = v_message.sender_id and pp.account_status in ('banned', 'deleting')) then
      raise exception using errcode = 'PT404', message = 'not_found',
        detail = json_build_object('field', 'target_id')::text, hint = 'errors.not_found';
    end if;
    v_target := v_message.sender_id;
    v_conv := v_message.conversation_id;
  end if;
  if v_conv is not null then
    select c.booking_id, c.trip_id into v_booking, v_trip from public.conversations as c where c.id = v_conv;
  end if;

  -- 5. 08 §14: at most limits.reports_per_day a Beirut day.
  perform private.rl_hit('create_report', v_uid::text, (private.setting('limits.reports_per_day') #>> '{}')::integer,
    interval '1 day');

  -- 6. 03 §1.8: the caller's lock (level 4), so two identical reports never both insert; an identical open report
  -- (same target and category) returns the existing id (03 §3.17).
  perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_uid));
  select r.id into v_id from public.reports as r
  where r.reporter_id = v_uid and r.target_kind = p_target_kind and r.category = p_category::public.report_category
    and r.status in ('open', 'in_review', 'escalated')
    and r.target_user_id is not distinct from v_target
    and (p_target_kind <> 'trip' or r.trip_id = v_trip)
    and (p_target_kind <> 'message' or r.message_id = v_message.id)
    -- Review round 1 (L2): a repeat that adds the reporter's yes to the conversation is not identical to a report
    -- that left it out, since the held thread is what the snapshot and the legal hold need. Critique (16 Dec, L1):
    -- the same thread, not any thread, so a newer thread is captured and held; and a message report holds its
    -- neighbours only if it was made with the yes (its snapshot has more than the message), or none exist.
    and (v_conv is null or r.conversation_id = v_conv)
    and (p_target_kind <> 'message' or not v_include or jsonb_array_length(r.evidence -> 'messages') > 1
      or not exists (select 1 from public.messages as x
                     where x.conversation_id = v_conv and x.hidden_at is null and x.id <> v_message.id
                       and (v_group is not true
                         or private.group_line_reportable(v_uid, v_conv, x.sender_id, x.created_at))))
  order by r.created_at, r.id limit 1;
  if v_id is not null then
    return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('report_id', v_id));
  end if;

  -- 7. The snapshot (06 §9.3 v1). A message: it, and with the reporter's yes the 10 before and the 10 after; a member
  -- or a trip with the reporter's yes: the thread's last 50. Removed messages are left out (the reporter no longer
  -- saw them). In a trip group the neighbours pass the same rule as the line.
  if v_conv is not null then
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id,
        'sender', case when m.sender_id = v_target then 'target' when m.sender_id = v_uid then 'reporter' else 'other' end,
        'sent_at', m.created_at, 'body', m.body) order by m.id), '[]')
    into v_messages
    from (
      select x.* from public.messages as x
      where p_target_kind = 'message' and x.id = v_message.id
      union all
      (select x.* from public.messages as x
       where p_target_kind = 'message' and v_include and x.conversation_id = v_conv and x.hidden_at is null
         and x.id < v_message.id
         and (v_group is not true or private.group_line_reportable(v_uid, v_conv, x.sender_id, x.created_at))
       order by x.id desc limit 10)
      union all
      (select x.* from public.messages as x
       where p_target_kind = 'message' and v_include and x.conversation_id = v_conv and x.hidden_at is null
         and x.id > v_message.id
         and (v_group is not true or private.group_line_reportable(v_uid, v_conv, x.sender_id, x.created_at))
       order by x.id limit 10)
      union all
      (select x.* from public.messages as x
       where p_target_kind <> 'message' and x.conversation_id = v_conv and x.hidden_at is null
       order by x.id desc limit 50)
    ) as m;
  end if;
  v_evidence := jsonb_build_object(
    'schema', 1,
    'captured_at', v_now,
    'target', (select jsonb_build_object('user_id', p.id, 'display_name', p.first_name || ' ' || p.last_name,
        -- Review round 1 (L3b): the faculty is on the person card, which a prospect reporting a trip never saw (05 M35).
        'faculty', case when p_target_kind <> 'trip' or v_booking is not null or v_request_note is not null
          then (select f.name from public.faculties as f where f.code = p.faculty_code) end)
      from public.profiles as p where p.id = v_target),
    'trip', case when v_trip is not null then private.report_trip_block(v_trip) end,
    'messages', v_messages,
    'request_note', v_request_note,
    'photo_path', null,
    'rating', null);

  insert into public.reports (reporter_id, target_kind, target_user_id, trip_id, booking_id, conversation_id, message_id,
    category, source, note, evidence)
  values (v_uid, p_target_kind, v_target, v_trip, v_booking, v_conv, v_message.id,
    p_category::public.report_category, p_source::public.report_source, v_note, v_evidence)
  returning id into v_id;

  -- 8. 02 §6.5.1, 08 §13.2: the thread is kept past its purge date while the report is open.
  if v_conv is not null then
    update public.conversations as c set legal_hold = true where c.id = v_conv and not c.legal_hold;
  end if;

  -- 9. 03 §3.20: report.received, in-app, to the reporter. private.emit never tells the actor about its own action,
  -- so the inbox row and its broadcast are written here as emit writes them (the catalogue gives it no push).
  insert into public.notifications (user_id, type, ctx, dedupe_key)
  values (v_uid, 'report.received', jsonb_build_object('report_id', v_id), 'report.received:' || v_id::text)
  on conflict (dedupe_key) do nothing
  returning id into v_notification;
  if v_notification is not null then
    perform private.broadcast('user:' || v_uid::text, 'notification.created',
      jsonb_build_object('notification_id', v_notification));
  end if;

  -- 10. The trail (03 §1.7): the kind only.
  perform private.audit(v_uid, 'report.create', 'report', v_id::text, jsonb_build_object('target_kind', p_target_kind));
  return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('report_id', v_id));
end;
$$;
revoke all on function public.create_report(text, text, text, text, text, boolean, uuid) from public, anon, service_role;
grant execute on function public.create_report(text, text, text, text, text, boolean, uuid) to authenticated;
comment on function public.create_report(text, text, text, text, text, boolean, uuid) is
  'B39, 03 §4.9: the caller reports a member, a trip or a message it met; the evidence snapshot, the legal hold.';

create or replace function public.admin_remove_message(p_report_id uuid, p_message_id bigint, p_reason text, p_client_request_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_admin constant boolean := private.has_role(v_actor, 'admin');
  v_reason constant text := private.require_reason(p_reason);
  v_report public.reports;
  v_message public.messages;
  v_response jsonb;
  v_action uuid;
begin
  v_response := private.idem_begin(v_actor, 'admin_remove_message', p_client_request_id,
    jsonb_build_object('report_id', p_report_id, 'message_id', p_message_id, 'reason', v_reason));
  if v_response is not null then
    return v_response;
  end if;
  select r.* into v_report from public.reports as r where r.id = p_report_id for update;
  if not found then
    perform private.not_found('report_id');
  end if;
  perform private.refuse_report_party(v_actor, v_report.reporter_id, v_report.target_user_id, v_report.trip_id);
  if v_report.status not in ('in_review', 'escalated') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_report.status, 'allowed', array['in_review', 'escalated'])::text,
      hint = 'errors.invalid_state';
  end if;
  if not v_admin and (v_report.status = 'escalated'
      or exists (select 1 from public.user_roles as ur where ur.user_id = v_report.target_user_id)) then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;
  if v_report.conversation_id is null then
    raise exception using errcode = 'PT409', message = 'conversation_not_attached',
      hint = 'errors.conversation_not_attached';
  end if;

  select m.* into v_message from public.messages as m
  where m.id = p_message_id and m.conversation_id = v_report.conversation_id for update;
  -- Without the thread (no yes, or a trip group, B92), staff were given the reported message and the snapshot alone.
  if not found or (not private.report_thread_attached(v_report.conversation_id, v_report.target_kind, v_report.evidence)
      and v_report.message_id is distinct from v_message.id
      and not coalesce(v_report.evidence -> 'messages' @> jsonb_build_array(jsonb_build_object('id', v_message.id)),
        false)) then
    perform private.not_found('message_id');
  end if;
  if v_message.sender_id is null then
    perform private.invalid_input('message_id', 'member_message');
  end if;
  if not v_admin and exists (select 1 from public.user_roles as ur where ur.user_id = v_message.sender_id) then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;
  if v_message.hidden_at is not null then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', 'removed', 'allowed', array['visible'])::text, hint = 'errors.invalid_state';
  end if;

  update public.messages as m set hidden_at = now() where m.id = v_message.id;
  insert into public.moderation_actions (target_user_id, moderator_id, action, content_kind, content_ref, report_ids,
    reason, client_request_id)
  values (v_message.sender_id, v_actor, 'remove_content', 'message', v_message.id::text, array[v_report.id], v_reason,
    p_client_request_id)
  returning id into v_action;
  perform private.audit(v_actor, 'moderation.remove_message', 'report', v_report.id::text,
    jsonb_build_object('content_ref', jsonb_build_array(null, v_message.id)), v_reason);
  perform private.sanction_notify('content.removed', v_message.sender_id, jsonb_build_object('action_id', v_action),
    'content.removed:' || v_action::text);
  return private.idem_finish(v_actor, p_client_request_id,
    jsonb_build_object('action_id', v_action, 'message_id', v_message.id));
end;
$function$;
revoke all on function public.admin_remove_message(uuid, bigint, text, uuid) from public, anon, service_role;
grant execute on function public.admin_remove_message(uuid, bigint, text, uuid) to authenticated;
comment on function public.admin_remove_message(uuid, bigint, text, uuid) is
  'Removes a message of a report''s conversation (06 §9.3): moderator or admin with MFA, a reason, never a party to the report; hidden from both members, kept for staff; audited moderation.remove_message.';

-- Part 2's text (20261225359000); the one change is left_at.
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

  -- The clock, read under the group's lock, as a line's time is: a line sent before the seat was lost is never dated
  -- after it, so it stays reportable.
  update public.conversation_members as m set left_at = clock_timestamp()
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
