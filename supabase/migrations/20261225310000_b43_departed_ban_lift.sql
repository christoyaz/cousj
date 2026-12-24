-- B43 part 5d: an admin lifts a ban decided on a deleted member's report (06 §9.3). admin_sanction_departed made a ban's code
-- (private.banned_subjects, kind 'ban') with no moderation_actions row, so admin_lift_sanction (which needs one) could never lift it:
-- a wrong decision stayed for good.
--  - private.banned_subjects.decided_report_ids: the reports whose decisions made the code a ban (empty for every other code);
--    underlying_action_id: the action id of an ordinary ban that was on the identity when a departed ban was decided over it;
--  - admin_sanction_departed (re-created from part 5c) sets them; the fresh action id of 5c stays, so lifting an ordinary ban never
--    removes a departed ban's code;
--  - public.admin_lift_departed_ban(p_report_id, p_reason): admin only, a fresh sign-in (10 minutes), a reason; takes that decision back:
--    the code is deleted so the person can sign in again; an ordinary ban that was under it comes back; a code other open reports still
--    wait for turns back into a kept code (the delete trigger); audited moderation.departed_lift. No notice: the account is gone;
--  - admin_get_report (re-created from part 4b) adds `departed` to a report with no target id: whether a code waits for it and whether a
--    ban decided on it is in force (the console offers the decision or the lift by it);
--  - admin_lift_sanction (re-created from part B40-5) and admin_apply_sanction (from B40's reason category, S0-82) lock the member's series first, in id
--    order, before the profile row (03 §1.8): a lift, a new sanction and a deletion no longer deadlock on the series; the ordinary lift also
--    clears underlying_action_id of a departed ban decided over it, so the two lifts order on the code row.
-- replaces: private.keep_code_for_open_reports 20261224100000
-- replaces: public.admin_apply_sanction 20261225300000
-- replaces: public.admin_get_report 20261224217000
-- replaces: public.admin_lift_sanction 20261220170000
-- replaces: public.admin_sanction_departed 20261224100000

alter table private.banned_subjects add column decided_report_ids uuid[] not null default '{}';
alter table private.banned_subjects add column underlying_action_id uuid;
comment on column private.banned_subjects.decided_report_ids is 'the reports whose decisions made this a ban after an account deletion; empty for every other code (B43 part 5d)';
comment on column private.banned_subjects.underlying_action_id is 'the action id of an ordinary ban that was on the identity when a departed ban was decided over it; given back when that decision is lifted (B43 part 5d, no FK)';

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
      -- The code becomes a ban's (no end: the design gives none); the other open reports' ids stay and leave as each closes, and none of
      -- them can end the ban: only a ban's own lift does.
      -- It also takes a fresh action id: a code that already had a ban's id (an older ban, on the same identity) must not leave
      -- when that older ban is lifted, because this ban was never lifted (a lift deletes the code by action id).
      -- It remembers the report that decided it (admin_lift_departed_ban finds the ban by that id). A ban already on the identity
      -- (admin_lift_sanction's) is under it: its action id is kept in underlying_action_id, so that lifting this decision gives that ban
      -- back, and lifting that ban first leaves this decision standing.
      update private.banned_subjects as b set kind = 'ban', until = null, action_id = gen_random_uuid(),
        underlying_action_id = case when b.kind = 'ban' and cardinality(b.decided_report_ids) = 0 then b.action_id else b.underlying_action_id end,
        decided_report_ids = (select coalesce(array_agg(distinct x order by x), '{}') from unnest(b.decided_report_ids || p_report_id) as x)
      where b.subject_hash = v_hash;
    elsif v_days > 0 then
      if exists (select 1 from private.banned_subjects as b where b.subject_hash = v_hash and b.kind = 'ban') then
        -- A ban already stands on this identity: a suspension would add nothing and would be lost with that ban's lift.
        raise exception using errcode = 'PT409', message = 'invalid_state',
          detail = json_build_object('state', 'banned', 'allowed', array['warn', 'ban'])::text, hint = 'errors.invalid_state';
      end if;
      -- The code stays until the suspension ends (or a later end it already had); closing the report releases the report's id only.
      update private.banned_subjects as b set until = greatest(coalesce(b.until, v_until), v_until) where b.subject_hash = v_hash and b.kind = 'kept';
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
  'B43 part 5c (06 §9.3): decides a report about a member whose account was deleted while it was open (a warning, a suspension or a ban): moderator with MFA (a ban: admin with a step-up), a reason of 10 to 500 characters; the kept code takes the suspension''s end, a ban''s stays; the reporter is told report.closed.';


-- A code turned back into a kept one forgets the decisions that made it a ban.
create or replace function private.keep_code_for_open_reports() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update private.banned_subjects as b set kind = 'kept', until = null, decided_report_ids = '{}', underlying_action_id = null where b.subject_hash = old.subject_hash;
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
  v_still boolean := false;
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
    v_still := true;
  elsif v_row.underlying_action_id is not null and not exists (
      select 1 from public.moderation_actions as l where l.lifts_action_id = v_row.underlying_action_id) then
    -- An ordinary ban was on the identity when this decision was made and still stands: it is back, as admin_lift_sanction left it.
    update private.banned_subjects as b set action_id = b.underlying_action_id, underlying_action_id = null, decided_report_ids = '{}'
    where b.subject_hash = v_row.subject_hash;
    v_still := true;
  else
    -- The delete trigger turns a code that open reports still wait for into a kept code instead (and clears the marks).
    delete from private.banned_subjects as b where b.subject_hash = v_row.subject_hash;
  end if;
  perform private.audit(v_actor, 'moderation.departed_lift', 'report', p_report_id::text, '{}'::jsonb, v_reason);
  return jsonb_build_object('report_id', p_report_id, 'still_banned', v_still);
end;
$$;
revoke all on function public.admin_lift_departed_ban(uuid, text) from public, anon, service_role;
grant execute on function public.admin_lift_departed_ban(uuid, text) to authenticated;
comment on function public.admin_lift_departed_ban(uuid, text) is
  'Lifts a ban decided on a deleted member''s report (B43 part 5d): admin with a step-up, a reason of 10 to 500 characters, never a party of the report; the ban''s code is deleted (a code other open reports wait for stays as a kept one; another decision still banning the identity keeps the ban; an ordinary ban that was under it comes back); the answer says whether the identity is still banned; audited moderation.departed_lift.';

-- The report read (06 §9.3): a report with no target id also carries `departed`, so the console knows whether one waits or a ban stands.
CREATE OR REPLACE FUNCTION public.admin_get_report(p_report_id uuid)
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
  return (jsonb_build_object(
    'id', v_report.id, 'target_kind', v_report.target_kind, 'category', v_report.category, 'source', v_report.source,
    'status', v_report.status, 'escalated', v_report.status = 'escalated', 'note', v_report.note,
    -- 06 R-11: not when the decision that closed it also closed a report the reader is a party to, unless they took it.
    'resolution_reason', case when not exists (
        select 1 from public.moderation_actions as m
        join public.reports as o on o.id = any (m.report_ids)
        where v_report.id = any (m.report_ids) and m.starts_at = v_report.closed_at
          and m.moderator_id is distinct from v_actor
          and private.is_report_party(v_actor, o.reporter_id, o.target_user_id, o.trip_id))
        -- Past its 12 months (it waits for a contest or a held chat), the other reports of its decision, and the
        -- decision's row, may be deleted: only whoever closed it still reads the reason.
        and (v_report.closed_by is not distinct from v_actor
          or v_report.closed_at > private.months_before(now(), 12))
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
            order by x.created_at limit 20) as o), '[]'::jsonb)))
    -- B43 part 5d: a report with no target id (the member's account is gone) also says where the one-way code stands, so the console offers
    -- the decision (a code waits for it) or the lift (a ban decided on this report is in force). A report about a member who is here
    -- keeps the shape it had.
    || case when v_report.target_user_id is null then jsonb_build_object('departed', jsonb_build_object(
      'code_waiting', exists (select 1 from private.banned_subjects as b where v_report.id = any (b.report_ids)),
      'ban_in_force', exists (select 1 from private.banned_subjects as b where v_report.id = any (b.decided_report_ids) and b.kind = 'ban')))
      else '{}'::jsonb end;
end;
$function$;
revoke all on function public.admin_get_report(uuid) from public, anon, service_role;
grant execute on function public.admin_get_report(uuid) to authenticated;
comment on function public.admin_get_report(uuid) is
  'One report with its frozen evidence snapshot and the target''s history (06 §9.3): moderator or admin with MFA; every call is audited report.view; a party to the report gets not_found; the reason of a decision that also closed a report the reader is a party to is null; departed (B43 part 5d) says where a deleted member''s code stands.';

create or replace function public.admin_lift_sanction(p_moderation_action_id uuid, p_reason text, p_client_request_id uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_reason constant text := private.require_reason(p_reason);
  v_now constant timestamptz := now();
  v_response jsonb;
  v_target public.moderation_actions;
  v_lift uuid;
  v_status public.account_status;
  v_until timestamptz;
  v_found boolean := false;
begin
  -- 06 §5.7 DL-10: lifting a ban is an admin's, with a fresh sign-in (08 §5.9's step-up, 10 minutes), as the ban is.
  if exists (select 1 from public.moderation_actions as m where m.id = p_moderation_action_id and m.action = 'ban') then
    if not private.has_role(v_actor, 'admin') then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
    perform private.assert_recent_sso(interval '10 minutes');
  end if;
  v_response := private.idem_begin(v_actor, 'admin_lift_sanction', p_client_request_id,
    jsonb_build_object('action_id', p_moderation_action_id, 'reason', v_reason));
  if v_response is not null then
    return v_response;
  end if;
  select m.* into v_target from public.moderation_actions as m where m.id = p_moderation_action_id;
  if not found then
    perform private.not_found('moderation_action_id');
  end if;
  if v_target.action not in ('suspend', 'ban') or v_target.target_user_id is null then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_target.action, 'allowed', array['suspend', 'ban'])::text, hint = 'errors.invalid_state';
  end if;
  -- 03 §1.8 (found by the attacks review, 24 Dec 2026): the member's series come first, FOR NO KEY UPDATE in id order, as a deletion takes
  -- them, before the profile row below is locked; the other way round (profile, then the series resume) deadlocks with a deletion.
  perform 1 from public.trip_series as s where s.driver_id = v_target.target_user_id and s.status in ('active', 'paused')
    order by s.id for no key update;
  if v_target.action = 'suspend' then
    perform private.sanction_target(v_actor, v_target.target_user_id, true);
    if v_target.ends_at <= v_now or exists (select 1 from public.moderation_actions as l where l.lifts_action_id = v_target.id) then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', 'not_in_force')::text, hint = 'errors.invalid_state';
    end if;
  else
    -- A banned account: sanction_target takes only active or suspended ones, so its checks are made here, with the profile row
    -- locked first. A deleted account has no row; its ban is still lifted (the hash is what keeps the person out).
    if v_target.target_user_id = v_actor then
      raise exception using errcode = 'PT403', message = 'self_action_forbidden', hint = 'errors.self_action_forbidden';
    end if;
    perform 1 from public.profile_private as pp where pp.user_id = v_target.target_user_id for update;
    select pp.account_status into v_status from public.profile_private as pp where pp.user_id = v_target.target_user_id;
    v_found := found;
    if exists (select 1 from public.moderation_actions as l where l.lifts_action_id = v_target.id) then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', 'not_in_force')::text, hint = 'errors.invalid_state';
    end if;
    if v_found and v_status <> 'banned' then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v_status, 'allowed', array['banned'])::text, hint = 'errors.invalid_state';
    end if;
    if private.sanction_involved(v_actor, v_target.target_user_id, v_now) then
      raise exception using errcode = 'PT403', message = 'involved_party', hint = 'errors.involved_party';
    end if;
  end if;
  insert into public.moderation_actions (target_user_id, moderator_id, action, starts_at, lifts_action_id, reason, client_request_id)
  values (v_target.target_user_id, v_actor, 'lift', v_now, v_target.id, v_reason, p_client_request_id)
  returning id into v_lift;
  if v_target.action = 'ban' then
    -- A departed ban decided over this ban remembers it in underlying_action_id: once lifted it must not come back (found by the Opus review,
    -- 24 Dec 2026: with two lifts at once the other one could restore it). Cleared before the delete, so the two calls order on the row.
    -- The code row of this ban, or of a departed decision over it, is locked first, so a decision made at the same moment is waited for.
    perform 1 from private.banned_subjects as b where b.action_id = v_target.id or b.underlying_action_id = v_target.id for update;
    update private.banned_subjects as b set underlying_action_id = null where b.underlying_action_id = v_target.id;
    delete from private.banned_subjects as b where b.action_id = v_target.id;
    if v_found then
      -- Out of banned first (recompute_account_status leaves a banned account alone), then from what still stands.
      update public.profile_private as pp set account_status = 'active', suspended_until = null, status_changed_at = v_now
      where pp.user_id = v_target.target_user_id;
      perform private.recompute_account_status(v_target.target_user_id, v_now);
    end if;
  else
    perform private.recompute_account_status(v_target.target_user_id, v_now);
  end if;
  select pp.account_status, pp.suspended_until into v_status, v_until from public.profile_private as pp
  where pp.user_id = v_target.target_user_id;
  -- 03 §3.17: the series this suspension paused (paused until the day after its end, Beirut) resume, or, while another
  -- suspension still stands, wait for that one's end. A series paused for another reason has another date and stays.
  -- (A ban ended its member's series for good: nothing to resume.)
  if v_target.action = 'suspend' then
    if v_status = 'active' then
      update public.trip_series as s set status = 'active', paused_until = null
      where s.driver_id = v_target.target_user_id and s.status = 'paused'
        and s.paused_until = ((v_target.ends_at at time zone 'Asia/Beirut')::date + 1);
    elsif v_until is not null then
      update public.trip_series as s set paused_until = ((v_until at time zone 'Asia/Beirut')::date + 1)
      where s.driver_id = v_target.target_user_id and s.status = 'paused'
        and s.paused_until = ((v_target.ends_at at time zone 'Asia/Beirut')::date + 1);
    end if;
  elsif v_status = 'active' then
    -- recompute_account_status said nothing for banned to active (it saw no change): the member's client is told here.
    perform private.broadcast('user:' || v_target.target_user_id::text, 'account.changed', jsonb_build_object('status', v_status));
  end if;
  perform private.audit(v_actor, 'moderation.lift', 'user', v_target.target_user_id::text,
    jsonb_build_object('lifts_action_id', v_target.id), v_reason);
  -- Told only once the account is active again: a lift that leaves another suspension standing says nothing new.
  if v_status = 'active' then
    perform private.sanction_notify('moderation.lifted', v_target.target_user_id, jsonb_build_object('action_id', v_lift),
      'moderation.lifted:' || v_lift::text);
  end if;
  return private.idem_finish(v_actor, p_client_request_id, jsonb_build_object('action_id', v_lift,
    'lifts_action_id', v_target.id, 'status', v_status, 'suspended_until', v_until));
end;
$$;
revoke all on function public.admin_lift_sanction(uuid, text, uuid) from public, anon, service_role;
comment on function public.admin_lift_sanction(uuid, text, uuid) is
  'Lifts a suspension or a ban early (06 §9.3): moderator with MFA for a suspension, admin with a step-up for a ban, a reason of 10 to 500 characters; a new lift row, a banned identity''s hash deleted, the account recomputed from what still stands, the member told once active; nothing a ban ended comes back; the member''s series are locked first (03 §1.8).';

-- admin_apply_sanction (B40 admin lock), re-created with one added statement: the member's series are locked first, as in the lift above.
create or replace function public.admin_apply_sanction(p_user_id uuid, p_action text, p_reason text, p_user_message text default null,
  p_report_ids uuid[] default '{}', p_client_request_id uuid default null,
  p_reason_code text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_reason constant text := private.require_reason(p_reason);
  v_now constant timestamptz := now();
  v_days constant integer := private.sanction_days(p_action);
  v_ban constant boolean := v_days < 0;
  v_until constant timestamptz := case when v_days > 0 then v_now + make_interval(hours => v_days * 24) end;
  v_reports constant uuid[] := (select coalesce(array_agg(distinct x order by x), '{}') from unnest(coalesce(p_report_ids, '{}')) as x
    where x is not null);
  v_suggested text;
  v_response jsonb;
  v_impact jsonb;
  v_action uuid;
  v_audit bigint;
  v_report public.reports;
  v_found integer := 0;
  v_closed integer := 0;
  v_role record;
  v_link record;
begin
  -- 06 §9.3, DL-10: a ban is an admin's, with a fresh sign-in (08 §5.9's step-up, 10 minutes), like granting a role.
  if v_ban then
    if not private.has_role(v_actor, 'admin') then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
    perform private.assert_recent_sso(interval '10 minutes');
    -- 06 §5.7: at least one admin stays active. Every ban takes the admin rows first, as admin_grant_role and
    -- admin_revoke_role do, then asks again whether the actor is still an active admin: two admins banning each other, or
    -- a ban racing a revoke, run one after the other, and the second finds itself refused.
    perform 1 from public.user_roles as ur where ur.role = 'admin' order by ur.user_id for update;
    if not private.has_role(v_actor, 'admin') then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
  elsif v_days > 0 then
    -- A suspension takes the admin rows first too, whoever the target is: a suspended admin is no longer an active admin, so two
    -- admins suspending each other would leave none, and a role granted to the target meanwhile (admin_grant_role holds these
    -- rows) is then seen by sanction_target, which reads the roles only after this lock. Then the actor's standing again: the
    -- second of two such calls finds itself suspended and refused. Who may suspend a staff member stays sanction_target's rule.
    perform 1 from public.user_roles as ur where ur.role = 'admin' order by ur.user_id for update;
    if not private.has_role(v_actor, 'moderator') then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
  end if;
  if p_user_message is not null and not private.is_clean_text(p_user_message, 300) then
    perform private.invalid_input('user_message', 'clean_text_300');
  end if;
  -- S0-82: the category the member is shown, the moderator's own pick. It is never read from a report.
  if p_reason_code is not null and v_days = 0 then
    perform private.invalid_input('reason_code', 'suspend_or_ban_only');
  end if;
  if p_reason_code is not null
    and p_reason_code not in ('unsafe_driving', 'harassment', 'false_information', 'repeated_no_shows', 'other') then
    perform private.invalid_input('reason_code', 'one_of');
  end if;
  if cardinality(v_reports) > 20 then
    perform private.invalid_input('report_ids', 'max_20');
  end if;
  v_response := private.idem_begin(v_actor, 'admin_apply_sanction', p_client_request_id, jsonb_build_object('user_id', p_user_id,
    'action', p_action, 'reason', v_reason, 'user_message', p_user_message, 'report_ids', v_reports)
    || jsonb_strip_nulls(jsonb_build_object('reason_code', p_reason_code)));
  if v_response is not null then
    return v_response;
  end if;
  -- 03 §1.8 (the Opus review of the lift, 24 Dec 2026): the member's series first, FOR NO KEY UPDATE in id order, as a deletion and a lift take
  -- them, before the profile row sanction_target locks; suspend_effects then finds them held. A warning touches no series.
  if v_days <> 0 then
    perform 1 from public.trip_series as s where s.driver_id = p_user_id and s.status in ('active', 'paused') order by s.id for no key update;
  end if;
  perform private.sanction_target(v_actor, p_user_id, true);
  v_suggested := private.sanction_suggestion(p_user_id, v_now);
  for v_report in select r.* from public.reports as r where r.id = any (v_reports) order by r.id for update loop
    v_found := v_found + 1;
    if v_report.target_user_id is distinct from p_user_id then
      perform private.invalid_input('report_ids', 'target');
    end if;
    perform private.refuse_report_party(v_actor, v_report.reporter_id, v_report.target_user_id, v_report.trip_id);
    if v_report.status not in ('in_review', 'escalated') then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v_report.status, 'allowed', array['in_review', 'escalated'])::text,
        hint = 'errors.invalid_state';
    end if;
    if v_report.status = 'escalated' and not private.has_role(v_actor, 'admin') then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
  end loop;
  if v_found <> cardinality(v_reports) then
    perform private.not_found('report_ids');
  end if;

  v_impact := private.sanction_impact(p_user_id, case when v_ban then 'infinity'::timestamptz else v_until end);
  insert into public.moderation_actions (target_user_id, moderator_id, action, suspend_days, starts_at, ends_at, report_ids,
    reason, user_message, client_request_id, reason_code)
  values (p_user_id, v_actor, case when v_days = 0 then 'warn' when v_ban then 'ban' else 'suspend' end::public.moderation_action_kind,
    case when v_days > 0 then v_days end, v_now, v_until, v_reports, v_reason, p_user_message, p_client_request_id,
    p_reason_code)
  returning id into v_action;

  if v_days <> 0 then
    perform private.suspend_effects(p_user_id, case when v_ban then 'infinity'::timestamptz else v_until end, v_now);
    -- 08 §5.8: the member is signed out; the next refresh fails and they sign in again to the restricted state.
    perform private.end_user_sessions(p_user_id);
  end if;
  if v_ban then
    -- 06 §9.3: staff roles go with the ban (audited as role.revoke); the keyed hash of the identity stays refused at
    -- sign-in after the account is deleted (02 §6.1.11). A missing ban_hash_key refuses the whole ban (fails closed).
    for v_role in select ur.role from public.user_roles as ur where ur.user_id = p_user_id order by ur.role for update loop
      delete from public.user_roles as ur where ur.user_id = p_user_id and ur.role = v_role.role;
      perform private.audit(v_actor, 'role.revoke', 'user', p_user_id::text, jsonb_build_object('role', v_role.role), v_reason);
    end loop;
    for v_link in select l.tid, l.oid from private.identity_links as l where l.user_id = p_user_id loop
      insert into private.banned_subjects (subject_hash, action_id) values (private.subject_hash(v_link.tid, v_link.oid), v_action)
      on conflict (subject_hash) do nothing;
    end loop;
  end if;

  v_audit := private.audit(v_actor, case when v_days = 0 then 'moderation.warn' when v_ban then 'moderation.ban' else 'moderation.suspend' end, 'user',
    p_user_id::text, case when v_days = 0 then jsonb_build_object('suggested', v_suggested, 'reports', cardinality(v_reports))
      when v_ban then jsonb_build_object('suggested', v_suggested, 'trips_cancelled', v_impact -> 'trips_cancelled',
        'bookings_cancelled', v_impact -> 'bookings_cancelled', 'reports', cardinality(v_reports))
      else jsonb_build_object('suggested', v_suggested, 'ends_at', v_until, 'trips_cancelled', v_impact -> 'trips_cancelled',
        'bookings_cancelled', v_impact -> 'bookings_cancelled', 'reports', cardinality(v_reports)) end, v_reason);
  for v_report in select r.* from public.reports as r where r.id = any (v_reports) order by r.id loop
    update public.reports as r set status = 'actioned', closed_by = v_actor, closed_at = v_now, resolution_reason = v_reason
    where r.id = v_report.id;
    v_closed := v_closed + 1;
    if v_report.reporter_id is not null then
      perform private.sanction_notify('report.closed', v_report.reporter_id, jsonb_build_object('report_id', v_report.id),
        'report.closed:' || v_report.id::text || ':' || v_audit::text);
    end if;
  end loop;
  perform private.sanction_notify(case when v_days = 0 then 'moderation.warned' when v_ban then 'moderation.banned'
      else 'moderation.suspended' end, p_user_id,
    jsonb_strip_nulls(jsonb_build_object('action_id', v_action, 'ends_at', v_until, 'user_message', p_user_message)),
    case when v_days = 0 then 'moderation.warned:' when v_ban then 'moderation.banned:' else 'moderation.suspended:' end || v_action::text);
  return private.idem_finish(v_actor, p_client_request_id, jsonb_build_object('action_id', v_action, 'action', p_action,
    'ends_at', v_until, 'status', (select pp.account_status from public.profile_private as pp where pp.user_id = p_user_id),
    'trips_cancelled', case when v_days <> 0 then v_impact -> 'trips_cancelled' else to_jsonb(0) end,
    'bookings_cancelled', case when v_days <> 0 then v_impact -> 'bookings_cancelled' else to_jsonb(0) end,
    'reports_actioned', v_closed));
end;
$$;
revoke all on function public.admin_apply_sanction(uuid, text, text, text, uuid[], uuid, text) from public, anon, service_role;
grant execute on function public.admin_apply_sanction(uuid, text, text, text, uuid[], uuid, text) to authenticated;
comment on function public.admin_apply_sanction(uuid, text, text, text, uuid[], uuid, text) is
  'Warns, suspends or bans a member (06 §9.3, 03 §3.17): moderator with MFA (a ban: admin with a step-up), a reason of 10 to 500 characters, never oneself, staff only by an admin; ends what the suspension or ban covers and signs the member out, closes the reports it names, tells the member and the reporters; one audit row. A suspension or a ban may carry the reason category the member is shown (S0-82). A ban or a suspension locks the admin rows first and checks the actor''s standing again under the lock (one admin stays active).';
