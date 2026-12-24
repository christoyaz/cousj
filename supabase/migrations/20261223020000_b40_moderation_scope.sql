-- B40 (06 §9.3; 03 §3.17): a limit on what staff reach, found by the deep check of the merged moderation code.
-- A message report filed without the reporter's yes shares the reported message only: the thread is not offered,
-- read, or acted on, apart from that message.
-- And a report's audit trail and detail leave out a decision, and its reason, when it also closed a report their reader
-- is a party to (06 R-11). Who holds or held the report stays visible.
-- Each function below is its current definition with those lines added.

-- A report's thread is attached when the reporter said yes. A member or trip report names a thread only then; a
-- message report always names one, and its frozen snapshot holds neighbouring messages only with the yes (create_report).
-- A yes given in a thread with no other message reads the same as a no, which leaves the staff with less.
create function private.report_thread_attached(p_conversation uuid, p_kind text, p_evidence jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select p_conversation is not null
    and (p_kind <> 'message' or coalesce(pg_catalog.jsonb_array_length(p_evidence -> 'messages'), 0) > 1)
$$;
revoke all on function private.report_thread_attached(uuid, text, jsonb) from public, anon, authenticated, service_role;
comment on function private.report_thread_attached(uuid, text, jsonb) is
  'Whether the reporter shared the conversation of a report with staff (03 §3.17).';

create or replace function public.admin_get_report(p_report_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_report public.reports;
begin
  select r.* into v_report from public.reports as r where r.id = p_report_id;
  if not found or private.is_report_party(v_actor, v_report.reporter_id, v_report.target_user_id, v_report.trip_id) then
    perform private.not_found('report_id');
  end if;
  perform private.audit(v_actor, 'report.view', 'report', v_report.id::text);
  return jsonb_build_object(
    'id', v_report.id, 'target_kind', v_report.target_kind, 'category', v_report.category, 'source', v_report.source,
    'status', v_report.status, 'escalated', v_report.status = 'escalated', 'note', v_report.note,
    -- 06 R-11: not when the decision that closed it also closed a report the reader is a party to, unless they took it.
    'resolution_reason', case when not exists (
        select 1 from public.moderation_actions as m
        join public.reports as o on o.id = any (m.report_ids)
        where v_report.id = any (m.report_ids) and m.starts_at = v_report.closed_at
          and m.moderator_id is distinct from v_actor
          and private.is_report_party(v_actor, o.reporter_id, o.target_user_id, o.trip_id))
      then v_report.resolution_reason end, 'created_at', v_report.created_at,
    'updated_at', v_report.updated_at, 'closed_at', v_report.closed_at,
    'has_conversation',
      private.report_thread_attached(v_report.conversation_id, v_report.target_kind, v_report.evidence), 'trip_id', v_report.trip_id,
    'evidence', v_report.evidence,
    'target', (select jsonb_build_object('user_id', p.id, 'display_name', p.first_name || ' ' || p.last_name)
               from public.profiles as p where p.id = v_report.target_user_id),
    'reporter', (select jsonb_build_object('user_id', p.id, 'display_name', p.first_name || ' ' || p.last_name)
                 from public.profiles as p where p.id = v_report.reporter_id),
    'assigned_to', (select jsonb_build_object('user_id', p.id, 'display_name', p.first_name || ' ' || p.last_name)
                    from public.profiles as p where p.id = v_report.assigned_to),
    'target_history', jsonb_build_object(
      'account_status', (select pp.account_status from public.profile_private as pp where pp.user_id = v_report.target_user_id),
      'reports_received_12m', (select count(*) from public.reports as o
                               where o.target_user_id = v_report.target_user_id and o.created_at > now() - interval '12 months'
                                 and not private.is_report_party(v_actor, o.reporter_id, o.target_user_id, o.trip_id)),
      -- 03 DL-9: the trips and seats the target's blocks cancelled, from the staff-only block.system_cancel rows.
      'blocking_cancellations', (select count(*) from private.audit_log as a
                                 where a.action = 'block.system_cancel' and a.actor_id = v_report.target_user_id),
      'sanctions', coalesce((
        select jsonb_agg(jsonb_build_object('action', s.action, 'suspend_days', s.suspend_days, 'starts_at', s.starts_at,
          'ends_at', s.ends_at, 'lifted', exists (select 1 from public.moderation_actions as l where l.lifts_action_id = s.id))
          order by s.created_at desc)
        from (select m.* from public.moderation_actions as m
              where m.target_user_id = v_report.target_user_id and m.action in ('warn', 'suspend', 'ban')
              order by m.created_at desc limit 20) as s), '[]'::jsonb)),
    'related', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'category', o.category, 'status', o.status, 'created_at', o.created_at)
        order by o.created_at)
      from (select x.* from public.reports as x
            where x.target_user_id = v_report.target_user_id and x.id <> v_report.id
              and x.status in ('open', 'in_review', 'escalated')
              and not private.is_report_party(v_actor, x.reporter_id, x.target_user_id, x.trip_id)
            order by x.created_at limit 20) as o), '[]'::jsonb));
end;
$function$;
revoke all on function public.admin_get_report(uuid) from public, anon, service_role;
grant execute on function public.admin_get_report(uuid) to authenticated;
comment on function public.admin_get_report(uuid) is
  'One report with its frozen evidence snapshot and the target''s history (06 §9.3): moderator or admin with MFA; every call is audited report.view; a party to the report gets not_found; the reason of a decision that also closed a report the reader is a party to is null.';

create or replace function public.admin_get_report_conversation(p_report_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_reason constant text := private.require_reason(p_reason);
  v_report public.reports;
  v_count bigint;
  v_messages jsonb;
begin
  select r.* into v_report from public.reports as r where r.id = p_report_id;
  if not found or private.is_report_party(v_actor, v_report.reporter_id, v_report.target_user_id, v_report.trip_id) then
    perform private.not_found('report_id');
  end if;
  if not private.report_thread_attached(v_report.conversation_id, v_report.target_kind, v_report.evidence) then
    raise exception using errcode = 'PT409', message = 'conversation_not_attached',
      hint = 'errors.conversation_not_attached';
  end if;
  perform private.rl_hit('admin_get_report_conversation', v_actor::text, 20, interval '1 hour');

  select count(*) into v_count from public.messages as m where m.conversation_id = v_report.conversation_id;
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id,
      'sender', case when x.sender_id is null then 'system'
        when x.sender_id = v_report.target_user_id then 'target'
        when x.sender_id = v_report.reporter_id then 'reporter' else 'other' end,
      'kind', x.kind, 'body', x.body, 'quick_reply_code', x.quick_reply_code, 'sent_at', x.created_at,
      'removed', x.hidden_at is not null) order by x.id), '[]'::jsonb)
  into v_messages
  from (select m.* from public.messages as m where m.conversation_id = v_report.conversation_id
        order by m.id desc limit 500) as x;

  perform private.audit(v_actor, 'report.conversation_view', 'report', v_report.id::text, '{}'::jsonb, v_reason);
  return jsonb_build_object('messages', v_messages, 'truncated', v_count > 500);
end;
$function$;
revoke all on function public.admin_get_report_conversation(uuid, text) from public, anon, service_role;
grant execute on function public.admin_get_report_conversation(uuid, text) to authenticated;
comment on function public.admin_get_report_conversation(uuid, text) is
  'The conversation attached to a report (06 §9.3): moderator or admin with MFA, a reason, 20 calls an hour, never a party to the report; only where the reporter shared it; audited report.conversation_view.';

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
  -- Without the yes, the reported message is the only one the staff were given.
  if not found or (not private.report_thread_attached(v_report.conversation_id, v_report.target_kind, v_report.evidence)
      and v_report.message_id is distinct from v_message.id) then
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

create or replace function public.admin_entity_audit(p_entity text, p_entity_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_report public.reports;
begin
  if p_entity is distinct from 'report' then
    perform private.invalid_input('entity', 'supported');
  end if;
  select r.* into v_report from public.reports as r where r.id = p_entity_id;
  if not found or private.is_report_party(v_actor, v_report.reporter_id, v_report.target_user_id, v_report.trip_id) then
    perform private.not_found('entity_id');
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'action', x.action, 'at', x.at,
      'actor', case when x.actor_id is not null then (
        select jsonb_build_object('user_id', p.id, 'display_name', p.first_name || ' ' || p.last_name)
        from (select 1) as one left join public.profiles as p on p.id = x.actor_id) end,
      'reason', x.reason, 'diff', x.diff) order by x.id desc)
    from (
      select u.id, u.at, u.action, u.actor_id, u.reason, u.diff
      from (
        select a.id, a.at, a.action, a.actor_id, a.reason, a.diff
        from private.audit_log as a
        where a.entity = 'report' and a.entity_id = v_report.id::text and a.action <> 'report.view'
        union all
        select a.id, a.at, a.action, a.actor_id, a.reason, a.diff
        from public.moderation_actions as m
        join private.audit_log as a on a.entity = 'user' and a.entity_id = m.target_user_id::text
          and a.action = 'moderation.' || m.action::text and a.actor_id = m.moderator_id and a.at = m.starts_at
          and a.reason is not distinct from m.reason
        where v_report.id = any (m.report_ids) and m.action in ('warn', 'suspend', 'ban')
          -- 06 R-11, as admin_list_audit: a decision that also closed a report the reader is a party to is not named to
          -- them here either (its actor and reason are withheld on the member's page too). Their own stays.
          and (a.actor_id is not distinct from v_actor or not exists (select 1 from public.reports as o
            where o.id = any (m.report_ids)
              and private.is_report_party(v_actor, o.reporter_id, o.target_user_id, o.trip_id)))
        union all
        select a.id, a.at, a.action, a.actor_id, a.reason, a.diff
        from public.moderation_actions as m
        join private.audit_log as a on a.entity = 'user' and a.entity_id = m.target_user_id::text
          and a.action = 'moderation.lift' and a.diff ->> 'lifts_action_id' = m.id::text
        where v_report.id = any (m.report_ids) and m.action in ('warn', 'suspend', 'ban')
          -- 06 R-11, as admin_list_audit: a decision that also closed a report the reader is a party to is not named to
          -- them here either (its actor and reason are withheld on the member's page too). Their own stays.
          and (a.actor_id is not distinct from v_actor or not exists (select 1 from public.reports as o
            where o.id = any (m.report_ids)
              and private.is_report_party(v_actor, o.reporter_id, o.target_user_id, o.trip_id)))
      ) as u
      order by u.id desc
      limit 20) as x
  ), '[]'::jsonb);
end;
$function$;
revoke all on function public.admin_entity_audit(text, uuid) from public, anon, service_role;
grant execute on function public.admin_entity_audit(text, uuid) to authenticated;
comment on function public.admin_entity_audit(text, uuid) is
  'The Audit trail of one report (06 §8.2, §10): moderator or admin with MFA; the 20 newest audit rows of the report and of the decisions that closed it, as {action, actor, at, diff, reason}, newest first, without report.view; a party to the report gets not_found; only the entity report for now (invalid_input otherwise); a decision that also closed a report the reader is a party to is left out; not audited.';
