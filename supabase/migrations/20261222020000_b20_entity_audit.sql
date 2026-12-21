-- B20 (06 §8.2 AuditTrail, §9.3, §10; 08 §13.4): admin_entity_audit(p_entity, p_entity_id), the Audit trail block of the console's
-- report page (demo scene DS-08: "the warn appears in its Audit trail block").
--   Today only the entity 'report' is read; the other entities of the design (a contest, a vehicle, a member) join with their pages.
--   A moderator or an admin with MFA reads the 20 newest audit rows of one report, newest first, as {action, actor, at, diff, reason}
--   (actor = null for the system, {user_id, display_name} otherwise; both null when the actor has no profile, so a deleted
--   member's id never links two reports). Never a hash,
--   a row id, a request id or an entity: the audit table stays private, this is a DTO.
--   The rows are the report's own (entity 'report': report.create, assign, escalate, dismiss, reopen), without report.view (one row
--   per page visit would fill the 20), and the decisions that closed it. A sanction is audited against the member (entity 'user'),
--   not the report, so it is found through public.moderation_actions.report_ids: the audit row of the same kind, by the same
--   moderator, in the same transaction (at = starts_at, both now()) and with the same reason, and the lift of that action
--   (moderation.lift names it in diff.lifts_action_id). Each call is its own transaction, so two decisions never share a time.
--   A party to the report (its reporter or its target) gets not_found, as admin_get_report does. Reading writes no audit row
--   (06 §10: no audit code). Nothing else changes; the audit catalogue is not touched.
-- Forward-only.

create function public.admin_entity_audit(p_entity text, p_entity_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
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
        where v_report.id = any (m.report_ids) and m.target_user_id = v_report.target_user_id and m.action in ('warn', 'suspend', 'ban')
        union all
        select a.id, a.at, a.action, a.actor_id, a.reason, a.diff
        from public.moderation_actions as m
        join private.audit_log as a on a.entity = 'user' and a.entity_id = m.target_user_id::text
          and a.action = 'moderation.lift' and a.diff ->> 'lifts_action_id' = m.id::text
        where v_report.id = any (m.report_ids) and m.target_user_id = v_report.target_user_id and m.action in ('warn', 'suspend', 'ban')
      ) as u
      order by u.id desc
      limit 20) as x
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_entity_audit(text, uuid) from public, anon, service_role;
grant execute on function public.admin_entity_audit(text, uuid) to authenticated;
comment on function public.admin_entity_audit(text, uuid) is
  'The Audit trail of one report (06 §8.2, §10): moderator or admin with MFA; the 20 newest audit rows of the report and of the decisions that closed it, as {action, actor, at, diff, reason}, newest first, without report.view; a party to the report gets not_found; only the entity report for now (invalid_input otherwise); not audited.';
