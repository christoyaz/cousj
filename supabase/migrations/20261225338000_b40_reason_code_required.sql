-- B40 (S0-82): a suspension or a ban is refused without its reason category, now that the console sends one. The body is
-- 20261225335500's with that one check added; the signature is unchanged; the grants and the comment are
-- restated, the comment to say the category is required.
-- replaces: public.admin_apply_sanction 20261225335500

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
  if p_reason_code is null and v_days <> 0 then
    perform private.invalid_input('reason_code', 'required');
  end if;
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
    -- B37 (03 §1.8 level 2): and the series where the member holds a live standing seat, the predicate suspend_effects locks by.
    perform 1 from public.trip_series as s
    where (s.driver_id = p_user_id and s.status in ('active', 'paused'))
      or s.id in (select sb.series_id from public.series_bookings as sb where sb.passenger_id = p_user_id and sb.status in ('active', 'paused'))
    order by s.id for no key update of s;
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
  'Warns, suspends or bans a member (06 §9.3, 03 §3.17): moderator with MFA (a ban: admin with a step-up), a reason of 10 to 500 characters, never oneself, staff only by an admin; ends what the suspension or ban covers and signs the member out, closes the reports it names, tells the member and the reporters; one audit row. A suspension or a ban carries the reason category the member is shown (S0-82); a warning has none. A ban or a suspension locks the admin rows first and checks the actor''s standing again under the lock (one admin stays active).';
