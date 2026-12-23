-- B40 (06 §9.3, §6.5; 03 §3.17; 02 §6.5.2): a moderator reads the conversation attached to a report
-- (admin_get_report_conversation) and removes one of its messages (admin_remove_message). A removed message is hidden
-- (hidden_at) and keeps its text for the staff read above: 02 says the body is overwritten, but the report's evidence
-- is frozen and may not hold the message, so overwriting could destroy the only copy (decisions log). The member's own
-- policy therefore stops returning hidden rows (audit 17 Dec, F2: a direct select gave the removed text back).

alter policy messages_select on public.messages using (
  hidden_at is null and private.rls_conversation_member(conversation_id));

-- audit_catalogue is replaced whole: main's list (as 20261222250000 left it) plus the two actions of this file.
create or replace function private.audit_catalogue() returns jsonb
language sql immutable set search_path = ''
as $$
  select '{
    "role.grant": {"fields": ["role"], "reason": true},
    "role.revoke": {"fields": ["role"], "reason": true},
    "role.bootstrap": {"fields": ["role"], "reason": true},
    "consent.grant": {"fields": ["purpose"], "reason": false},
    "consent.withdraw": {"fields": ["purpose"], "reason": false},
    "trip.publish": {"fields": ["campus_id", "direction"], "reason": false},
    "trip.edit": {"fields": ["edit_seq", "changed"], "reason": false},
    "booking.create": {"fields": ["trip_id"], "reason": false},
    "report.create": {"fields": ["target_kind"], "reason": false},
    "block.system_cancel": {"fields": ["trip_id", "booking_id"], "reason": false},
    "console.access_denied": {"fields": ["cause"], "reason": false},
    "console.session_start": {"fields": [], "reason": false},
    "user.search": {"fields": ["mode", "query_length", "result_ids"], "reason": false},
    "user.view": {"fields": [], "reason": false},
    "dispute.view": {"fields": ["subject"], "reason": false},
    "dispute.resolve": {"fields": ["subject", "decision", "booking_status"], "reason": true},
    "report.view": {"fields": [], "reason": false},
    "report.assign": {"fields": ["status", "assigned_to"], "reason": false},
    "report.dismiss": {"fields": ["status"], "reason": true},
    "report.escalate": {"fields": ["status"], "reason": true},
    "report.reopen": {"fields": ["status"], "reason": true},
    "moderation.warn": {"fields": ["suggested", "reports"], "reason": true},
    "moderation.suspend": {"fields": ["suggested", "ends_at", "trips_cancelled", "bookings_cancelled", "reports"],
      "reason": true},
    "moderation.ban": {"fields": ["suggested", "trips_cancelled", "bookings_cancelled", "reports"], "reason": true},
    "moderation.lift": {"fields": ["lifts_action_id"], "reason": true},
    "settings.update": {"fields": ["key", "old", "new", "version"], "reason": true},
    "export.requested": {"fields": [], "reason": false},
    "campus.create": {"fields": ["code", "name", "short_name", "aliases", "address", "active", "sort",
      "reference_point_moved_m", "outline"], "reason": true},
    "campus.update": {"fields": ["code", "name", "short_name", "aliases", "address", "active", "sort",
      "reference_point_moved_m", "outline"], "reason": true},
    "place.create": {"fields": ["name", "kind", "locality", "district", "campus"], "reason": true},
    "place.update": {"fields": ["name", "locality", "district", "moved_m"], "reason": true},
    "place.activate": {"fields": ["active"], "reason": true},
    "place.deactivate": {"fields": ["active"], "reason": true},
    "report.conversation_view": {"fields": [], "reason": true},
    "moderation.remove_message": {"fields": ["content_ref"], "reason": true}
  }'::jsonb
$$;

-- 06 §9.3 "View full conversation": the newest 500 messages of the attached thread, oldest first, removed ones with
-- their text and marked. A reason, 20 calls an hour (06 §6.5) and one audit row each time; a party to the report gets
-- not_found, as from admin_get_report (06 R-11).
create function public.admin_get_report_conversation(p_report_id uuid, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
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
  if v_report.conversation_id is null then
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
$$;
revoke all on function public.admin_get_report_conversation(uuid, text) from public, anon, service_role;
grant execute on function public.admin_get_report_conversation(uuid, text) to authenticated;
comment on function public.admin_get_report_conversation(uuid, text) is
  'The conversation attached to a report (06 §9.3): moderator or admin with MFA, a reason, 20 calls an hour, never a party to the report; audited report.conversation_view.';

-- 06 §9.3 "Remove message": hides one member message of the report's own thread, records a remove_content action and
-- tells its author (content.removed). The report stays as it is: the decision on it is taken apart. Who may act is as
-- for the other decisions: the report taken (in_review, or escalated for an admin), no party, and an admin where the
-- report is about, or the message was written by, a staff member (06 §5.3).
create function public.admin_remove_message(
  p_report_id uuid, p_message_id bigint, p_reason text, p_client_request_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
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
  if not found then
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
$$;
revoke all on function public.admin_remove_message(uuid, bigint, text, uuid) from public, anon, service_role;
grant execute on function public.admin_remove_message(uuid, bigint, text, uuid) to authenticated;
comment on function public.admin_remove_message(uuid, bigint, text, uuid) is
  'Removes a message of a report''s conversation (06 §9.3): moderator or admin with MFA, a reason, never a party to the report; hidden from both members, kept for staff; audited moderation.remove_message.';
