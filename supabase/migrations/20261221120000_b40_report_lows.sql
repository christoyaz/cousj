-- B40 FB part 3 (06 §9.3, §12): three open lows of the report triage, in two functions re-created from their current
-- definitions (admin_assign_report: 20261219140001; admin_reopen_report: 20261218120000), grants and signatures unchanged.
--  1. admin_assign_report: an escalated report is assigned only to an admin (a moderator could not act on it).
--  2. admin_assign_report: handing a report to the member who holds it already writes nothing and audits nothing.
--  3. admin_reopen_report: a reopening that returns the report to escalated sends staff.report_escalated to the admins
--     again (not the actor, not a party), as an escalation does.

create or replace function public.admin_assign_report(p_report_id uuid, p_assignee uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_admin constant boolean := private.has_role(v_actor, 'admin');
  v_report public.reports;
  v_to public.report_status;
  v_allowed text[];
begin
  select r.* into v_report from public.reports as r where r.id = p_report_id for update;
  if not found then
    perform private.not_found('report_id');
  end if;
  perform private.refuse_report_party(v_actor, v_report.reporter_id, v_report.target_user_id, v_report.trip_id);

  if p_assignee is null then -- release
    v_allowed := array['in_review'];
    if v_report.status::text <> all (v_allowed) then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v_report.status, 'allowed', v_allowed)::text, hint = 'errors.invalid_state';
    end if;
    if not v_admin and v_report.assigned_to is distinct from v_actor then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
    v_to := 'open';
  else -- take, or assign (admin)
    if p_assignee <> v_actor and not v_admin then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
    -- 06 R-11: a moderator takes no report about a staff member (any role row, whatever the member's standing); an
    -- admin decides it. A release stays open to the moderator who holds one.
    if not v_admin and exists (select 1 from public.user_roles as ur where ur.user_id = v_report.target_user_id) then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
    v_allowed := case when v_admin then array['open', 'in_review', 'escalated'] else array['open'] end;
    if v_report.status::text <> all (v_allowed) then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v_report.status, 'allowed', v_allowed)::text, hint = 'errors.invalid_state';
    end if;
    -- The assignee is an active staff member (a moderator or an admin in good standing) and no party to the report.
    if not private.has_role(p_assignee, 'moderator') then
      perform private.invalid_input('assignee', 'staff');
    end if;
    perform private.refuse_report_party(p_assignee, v_report.reporter_id, v_report.target_user_id, v_report.trip_id);
    -- An escalated report is an admin's to decide (06 §9.3): a moderator holding it could not act on it.
    if v_report.status = 'escalated' and not private.has_role(p_assignee, 'admin') then
      perform private.invalid_input('assignee', 'admin');
    end if;
    v_to := case when v_report.status = 'open' then 'in_review' else v_report.status end;
    -- Handing a report to the member who holds it changes nothing: no write, no audit row.
    if v_to = v_report.status and v_report.assigned_to is not distinct from p_assignee then
      return private.report_action_dto(v_report.id);
    end if;
  end if;

  update public.reports as r set status = v_to, assigned_to = p_assignee where r.id = v_report.id;
  perform private.audit(v_actor, 'report.assign', 'report', v_report.id::text,
    jsonb_build_object('status', jsonb_build_array(v_report.status, v_to),
      'assigned_to', jsonb_build_array(v_report.assigned_to, p_assignee)));
  return private.report_action_dto(v_report.id);
end;
$$;

-- The same grants as before (create or replace keeps them); stated again so the migration stands on its own.
revoke all on function public.admin_assign_report(uuid, uuid) from public, anon, service_role;
grant execute on function public.admin_assign_report(uuid, uuid) to authenticated;
comment on function public.admin_assign_report(uuid, uuid) is
  'Takes, assigns or releases a report (06 §9.3): moderator or admin with MFA; a moderator takes an open report (not one about a staff member) or releases their own, an admin assigns anyone who is staff (an escalated report only to an admin, and the member who holds it already changes nothing); never the report''s target or another party; audited report.assign.';

create or replace function public.admin_reopen_report(p_report_id uuid, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_reason constant text := private.require_reason(p_reason);
  v_report public.reports;
  v_to public.report_status;
  v_audit bigint;
  v_admin uuid;
  v_claims text;
begin
  select r.* into v_report from public.reports as r where r.id = p_report_id for update;
  if not found then
    perform private.not_found('report_id');
  end if;
  perform private.refuse_report_party(v_actor, v_report.reporter_id, v_report.target_user_id, v_report.trip_id);
  if v_report.status not in ('actioned', 'dismissed') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_report.status, 'allowed', array['actioned', 'dismissed'])::text,
      hint = 'errors.invalid_state';
  end if;

  v_to := case when exists (select 1 from private.audit_log as a
      where a.entity = 'report' and a.entity_id = v_report.id::text and a.action = 'report.escalate')
    then 'escalated'::public.report_status else 'in_review'::public.report_status end;

  -- Closed to in_review, then on to escalated: each step is an edge of 02's report_status (the reports_status trigger).
  update public.reports as r set status = 'in_review', closed_by = null, closed_at = null, resolution_reason = null
  where r.id = v_report.id;
  if v_to = 'escalated' then
    update public.reports as r set status = 'escalated' where r.id = v_report.id;
  end if;
  v_audit := private.audit(v_actor, 'report.reopen', 'report', v_report.id::text,
    jsonb_build_object('status', jsonb_build_array(v_report.status, v_to)), v_reason);
  if v_to = 'escalated' then
    -- Back in the admins' queue: they are told as for an escalation (same notice, same recipients: admins in good
    -- standing, no party to the report, not the actor), as the system's own notice (see admin_escalate_report). The
    -- audit row of this reopening keys each notice.
    v_claims := current_setting('request.jwt.claims', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    for v_admin in
      select distinct ur.user_id from public.user_roles as ur
      where ur.role = 'admin' and ur.user_id <> v_actor and private.has_role(ur.user_id, 'admin')
        and not private.is_report_party(ur.user_id, v_report.reporter_id, v_report.target_user_id, v_report.trip_id)
      order by ur.user_id
    loop
      perform private.emit('staff.report_escalated', v_admin, jsonb_build_object('report_id', v_report.id),
        'staff.report_escalated:' || v_report.id::text || ':' || v_audit::text || ':' || v_admin::text);
    end loop;
    perform pg_catalog.set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  end if;
  return private.report_action_dto(v_report.id);
end;
$$;
revoke all on function public.admin_reopen_report(uuid, text) from public, anon, service_role;
grant execute on function public.admin_reopen_report(uuid, text) to authenticated;
comment on function public.admin_reopen_report(uuid, text) is
  'Reopens an actioned or dismissed report (06 §9.3): admin with MFA, a reason of 10 to 500 characters, never the report''s target or another party; back to in_review, or to escalated (the admins are told again) when it was escalated before it closed; audited report.reopen.';
