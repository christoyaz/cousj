-- B43 part 5d: an admin lifts a ban decided on a deleted member's report. admin_sanction_departed made a ban's code (private.banned_subjects,
-- kind 'ban') with no moderation_actions row, so admin_lift_sanction (which needs one) could never lift it: a wrong decision stayed for good.
--  - private.banned_subjects.decided_report_ids: the reports whose decisions made a kept code a ban (empty for every other code);
--  - admin_sanction_departed sets it (replaced whole), and only on a code that was a kept one: an ordinary ban on file is never marked;
--  - public.admin_lift_departed_ban(p_report_id, p_reason): admin only, a fresh sign-in (10 minutes), a reason; deletes that ban's code,
--    so the person can sign in again; a code other open reports still wait for turns back into a kept code (the delete trigger), and the
--    mark goes with it; audited moderation.departed_lift. No notice: the account is gone, and the reporter was told when the report closed;
--  - admin_get_report (replaced whole) adds `departed` to a report with no target id (a live target keeps the old shape): whether a code waits for it and whether a ban decided
--    on it is in force (the console offers the decision or the lift by it).

alter table private.banned_subjects add column decided_report_ids uuid[] not null default '{}';
comment on column private.banned_subjects.until is 'when a suspension kept after an account deletion ends; on a departed ban it is the end of a suspension to give back when the ban is lifted, and the job ignores it while the code is a ban (B43)';
comment on column private.banned_subjects.decided_report_ids is 'the reports whose decisions made this a ban after an account deletion; empty for every other code (B43 part 5d)';

do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue()
      || '{"moderation.departed_lift": {"fields": [], "reason": true}}'::jsonb)::text));
end;
$migration$;

create or replace function public.admin_sanction_departed(p_report_id uuid, p_action text, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_reason constant text := private.require_reason(p_reason);
  v_now constant timestamptz := now();
  v_days constant integer := private.sanction_days(p_action);
  v_ban constant boolean := v_days < 0;
  v_until constant timestamptz := case when v_days > 0 then v_now + make_interval(hours => v_days * 24) end;
  v_report public.reports;
  v_hash bytea;
  v_audit bigint;
begin
  if v_ban then
    -- As admin_apply_sanction: a ban is an admin's, with a fresh sign-in.
    if not private.has_role(v_actor, 'admin') then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
    perform private.assert_recent_sso(interval '10 minutes');
  end if;
  select r.* into v_report from public.reports as r where r.id = p_report_id for update;
  if not found then
    perform private.not_found('report_id');
  end if;
  if v_report.target_user_id is not null then
    perform private.invalid_input('report_id', 'target'); -- the member is still here: admin_apply_sanction decides it
  end if;
  perform private.refuse_report_party(v_actor, v_report.reporter_id, null, v_report.trip_id);
  if v_report.status not in ('in_review', 'escalated') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_report.status, 'allowed', array['in_review', 'escalated'])::text,
      hint = 'errors.invalid_state';
  end if;
  if v_report.status = 'escalated' and not private.has_role(v_actor, 'admin') then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;
  if not exists (select 1 from private.banned_subjects as b where p_report_id = any (b.report_ids)) then
    perform private.not_found('report_id'); -- no code waits for it: nothing to decide on
  end if;
  for v_hash in select b.subject_hash from private.banned_subjects as b where p_report_id = any (b.report_ids)
    order by b.subject_hash for update loop
    if v_ban then
      -- The code becomes a ban's (the design gives it no end); the other open reports' ids stay and leave as each closes, and none of
      -- them can end the ban: only a ban's own lift does. A suspension's end already on the code stays in `until` (the job leaves a
      -- ban alone) so that lifting the ban gives the suspension back. A kept code that becomes a ban, or a departed ban that a second
      -- report bans again, remembers the report that decided it (admin_lift_departed_ban finds it by that id); a ban already on file
      -- (admin_lift_sanction's) is left as it is: no id, so this decision cannot lift it.
      update private.banned_subjects as b set kind = 'ban',
        decided_report_ids = case when b.kind = 'kept' or cardinality(b.decided_report_ids) > 0
          then (select coalesce(array_agg(distinct x order by x), '{}') from unnest(b.decided_report_ids || p_report_id) as x)
          else b.decided_report_ids end
      where b.subject_hash = v_hash;
    elsif v_days > 0 then
      -- The code stays until the suspension ends (or a later end it already had); closing the report releases the report's id only.
      update private.banned_subjects as b set until = greatest(coalesce(b.until, v_until), v_until)
      where b.subject_hash = v_hash and (b.kind = 'kept' or cardinality(b.decided_report_ids) > 0); -- a departed ban keeps it for its lift
    end if;
  end loop;
  v_audit := private.audit(v_actor, 'moderation.departed', 'report', p_report_id::text,
    jsonb_strip_nulls(jsonb_build_object('action', p_action, 'ends_at', v_until)), v_reason);
  update public.reports as r set status = 'actioned', closed_by = v_actor, closed_at = v_now, resolution_reason = v_reason
  where r.id = p_report_id;
  if v_report.reporter_id is not null then
    perform private.sanction_notify('report.closed', v_report.reporter_id, jsonb_build_object('report_id', p_report_id),
      'report.closed:' || p_report_id::text || ':' || v_audit::text);
  end if;
  return jsonb_build_object('report_id', p_report_id, 'action', p_action, 'ends_at', v_until);
end;
$$;
revoke all on function public.admin_sanction_departed(uuid, text, text) from public, anon, service_role;
grant execute on function public.admin_sanction_departed(uuid, text, text) to authenticated;
comment on function public.admin_sanction_departed(uuid, text, text) is
  'B43 part 5c (06 §9.3): decides a report about a member whose account was deleted while it was open (a warning, a suspension or a ban): moderator with MFA (a ban: admin with a step-up), a reason of 10 to 500 characters; the kept code takes the suspension''s end (a departed ban keeps it for its lift), an ordinary ban''s stays; the reporter is told report.closed.';


-- A code turned back into a kept one forgets the decisions that made it a ban (a suspension's end on it stays).
create or replace function private.keep_code_for_open_reports() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update private.banned_subjects as b set kind = 'kept', decided_report_ids = '{}' where b.subject_hash = old.subject_hash;
  return null;
end;
$$;
revoke all on function private.keep_code_for_open_reports() from public, anon, authenticated, service_role;


-- The lift of a ban decided on a departed member's report (06 §9.3 "Lift", for a member whose account is gone).
create function public.admin_lift_departed_ban(p_report_id uuid, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_reason constant text := private.require_reason(p_reason);
  v_now constant timestamptz := now();
  v_report public.reports;
  v_found boolean;
  v_row private.banned_subjects;
begin
  perform private.assert_recent_sso(interval '10 minutes');
  select r.* into v_report from public.reports as r where r.id = p_report_id for update;
  v_found := found;
  -- A report purged after its retention can still be named: the mark on the code is what proves the ban (no party check is possible then).
  if v_found then
    perform private.refuse_report_party(v_actor, v_report.reporter_id, null, v_report.trip_id);
  end if;
  select b.* into v_row from private.banned_subjects as b
  where p_report_id = any (b.decided_report_ids) and b.kind = 'ban' for update;
  if not found then
    if not v_found then
      perform private.not_found('report_id');
    end if;
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', 'not_in_force')::text, hint = 'errors.invalid_state';
  end if;
  if cardinality(array_remove(v_row.decided_report_ids, p_report_id)) > 0 then
    -- Another decision on the same identity still bans it: only this one is taken back.
    update private.banned_subjects as b set decided_report_ids = array_remove(b.decided_report_ids, p_report_id)
    where b.subject_hash = v_row.subject_hash;
  elsif v_row.until > v_now then
    -- A suspension was running when the ban was decided: the code goes back to being its kept code.
    update private.banned_subjects as b set kind = 'kept', decided_report_ids = '{}' where b.subject_hash = v_row.subject_hash;
  else
    -- The delete trigger turns a code that open reports still wait for into a kept code instead (and clears the marks).
    delete from private.banned_subjects as b where b.subject_hash = v_row.subject_hash;
  end if;
  perform private.audit(v_actor, 'moderation.departed_lift', 'report', p_report_id::text, '{}'::jsonb, v_reason);
  return jsonb_build_object('report_id', p_report_id);
end;
$$;
revoke all on function public.admin_lift_departed_ban(uuid, text) from public, anon, service_role;
grant execute on function public.admin_lift_departed_ban(uuid, text) to authenticated;
comment on function public.admin_lift_departed_ban(uuid, text) is
  'Lifts a ban decided on a deleted member''s report (B43 part 5d): admin with a step-up, a reason of 10 to 500 characters, never a party of the report; the ban''s code is deleted (a code other open reports wait for, or a suspension still running, stays as a kept one; another decision still banning the identity keeps the ban); audited moderation.departed_lift.';

-- The report read (06 §9.3): a report with no target id also carries `departed`, so the console knows whether one waits or a ban stands.
create or replace function public.admin_get_report(p_report_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_report public.reports;
begin
  select r.* into v_report from public.reports as r where r.id = p_report_id;
  if not found or private.is_report_party(v_actor, v_report.reporter_id, v_report.target_user_id, v_report.trip_id) then
    perform private.not_found('report_id');
  end if;
  perform private.audit(v_actor, 'report.view', 'report', v_report.id::text);
  return (jsonb_build_object(
    'id', v_report.id, 'target_kind', v_report.target_kind, 'category', v_report.category, 'source', v_report.source,
    'status', v_report.status, 'escalated', v_report.status = 'escalated', 'note', v_report.note,
    'resolution_reason', v_report.resolution_reason, 'created_at', v_report.created_at,
    'updated_at', v_report.updated_at, 'closed_at', v_report.closed_at,
    'has_conversation', v_report.conversation_id is not null, 'trip_id', v_report.trip_id,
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
            order by x.created_at limit 20) as o), '[]'::jsonb)))
    -- B43 part 5d: a report with no target id (the member's account is gone) also says where the one-way code stands, so the console offers
    -- the decision (a code waits for it) or the lift (a ban decided on this report is in force). A report about a member who is here
    -- keeps the shape it had.
    || case when v_report.target_user_id is null then jsonb_build_object('departed', jsonb_build_object(
      'code_waiting', exists (select 1 from private.banned_subjects as b where v_report.id = any (b.report_ids)),
      'ban_in_force', exists (select 1 from private.banned_subjects as b where v_report.id = any (b.decided_report_ids) and b.kind = 'ban')))
      else '{}'::jsonb end;
end;
$$;
revoke all on function public.admin_get_report(uuid) from public, anon, service_role;
grant execute on function public.admin_get_report(uuid) to authenticated;
comment on function public.admin_get_report(uuid) is
  'One report with its frozen evidence snapshot and the target''s history (06 §9.3): moderator or admin with MFA; every call is audited report.view; a party to the report gets not_found; departed (B43 part 5d) says where a deleted member''s code stands.';
