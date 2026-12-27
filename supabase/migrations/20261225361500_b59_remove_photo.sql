-- B59 (06 §9.3, 03 admin_remove_content, review-log X1-10): a moderator removes a member's profile photo. Messages
-- keep their own call, admin_remove_message. Forward-only.
do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue() || '{
      "moderation.remove_content": {"fields": ["content_kind", "reports"], "reason": true}
    }'::jsonb)::text));
end;
$migration$;
create function public.admin_remove_content(p_kind text, p_target_id uuid, p_reason text, p_user_message text default null,
  p_report_ids uuid[] default '{}', p_client_request_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_admin constant boolean := private.has_role(v_actor, 'admin');
  v_reason constant text := private.require_reason(p_reason);
  v_reports constant uuid[] := (select coalesce(array_agg(distinct x order by x), '{}') from unnest(coalesce(p_report_ids, '{}')) as x
    where x is not null);
  v_response jsonb;
  v_report public.reports;
  v_found integer := 0;
  v_path text;
  v_action uuid;
begin
  if p_kind is distinct from 'profile_photo' then
    perform private.invalid_input('kind', 'one_of');
  end if;
  if p_target_id is null then
    perform private.invalid_input('target_id', 'required');
  end if;
  if p_user_message is not null and not private.is_clean_text(p_user_message, 300) then
    perform private.invalid_input('user_message', 'clean_text_300');
  end if;
  if cardinality(v_reports) > 20 then
    perform private.invalid_input('report_ids', 'max_20');
  end if;
  v_response := private.idem_begin(v_actor, 'admin_remove_content', p_client_request_id, jsonb_build_object('kind', p_kind,
    'target_id', p_target_id, 'reason', v_reason, 'user_message', p_user_message, 'report_ids', v_reports));
  if v_response is not null then
    return v_response;
  end if;
  if p_target_id = v_actor then
    raise exception using errcode = 'PT403', message = 'self_action_forbidden', hint = 'errors.self_action_forbidden';
  end if;
  -- The order a deletion takes them (03 §1.8): the member's private row, the reports, the profile.
  perform 1 from public.profile_private as pp where pp.user_id = p_target_id for update;
  if not found then
    perform private.not_found('target_id');
  end if;
  if private.sanction_involved(v_actor, p_target_id, now()) then
    raise exception using errcode = 'PT403', message = 'involved_party', hint = 'errors.involved_party';
  end if;
  if not v_admin and exists (select 1 from public.user_roles as ur where ur.user_id = p_target_id) then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;
  for v_report in select r.* from public.reports as r where r.id = any (v_reports) order by r.id for update loop
    v_found := v_found + 1;
    if v_report.target_user_id is distinct from p_target_id then
      perform private.invalid_input('report_ids', 'target');
    end if;
    perform private.refuse_report_party(v_actor, v_report.reporter_id, v_report.target_user_id, v_report.trip_id);
    if v_report.status not in ('in_review', 'escalated') then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v_report.status, 'allowed', array['in_review', 'escalated'])::text,
        hint = 'errors.invalid_state';
    end if;
    if v_report.status = 'escalated' and not v_admin then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
  end loop;
  if v_found <> cardinality(v_reports) then
    perform private.not_found('report_ids');
  end if;

  select p.avatar_path into v_path from public.profiles as p where p.id = p_target_id for update;
  if v_path is null then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', 'no_photo', 'allowed', array['photo'])::text, hint = 'errors.invalid_state';
  end if;
  -- profiles_queue_photo queues the object for media-sweep; no new link is signed from now on.
  update public.profiles as p set avatar_path = null where p.id = p_target_id;
  insert into public.moderation_actions (target_user_id, moderator_id, action, content_kind, content_ref, report_ids,
    reason, user_message, client_request_id)
  values (p_target_id, v_actor, 'remove_content', 'profile_photo', split_part(split_part(v_path, '/', 2), '.', 1),
    v_reports, v_reason, p_user_message, p_client_request_id)
  returning id into v_action;
  -- The message before the audit row, which locks the hash chain last (03 §1.8).
  perform private.sanction_notify('content.removed', p_target_id, jsonb_strip_nulls(jsonb_build_object('action_id', v_action, 'user_message', p_user_message)),
    'content.removed:' || v_action::text);
  -- Named after the decision's kind, so admin_list_audit and the trails withhold it as they do other decisions (06 R-11).
  perform private.audit(v_actor, 'moderation.remove_content', 'user', p_target_id::text,
    jsonb_build_object('content_kind', p_kind, 'reports', cardinality(v_reports)), v_reason);
  return private.idem_finish(v_actor, p_client_request_id, jsonb_build_object('action_id', v_action));
end;
$$;
revoke all on function public.admin_remove_content(text, uuid, text, text, uuid[], uuid) from public, anon, service_role;
grant execute on function public.admin_remove_content(text, uuid, text, text, uuid[], uuid) to authenticated;
comment on function public.admin_remove_content(text, uuid, text, text, uuid[], uuid) is
  'Removes a member''s profile photo (06 §9.3, B59): moderator or admin with MFA, a reason, never an involved party, a staff member''s by an admin; the object is queued for deletion, the member told; audited moderation.remove_content.';
