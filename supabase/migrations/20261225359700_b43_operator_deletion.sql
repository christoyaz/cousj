-- B43 (08 §20.11; the PC manager under the student's delegation, 26 Dec 2026): a member who cannot sign in has a
-- deletion recorded by an operator on the server, through the same helper as the member's own request. No console
-- function, no API. Forward-only.
--
-- replaces: public.request_account_deletion 20261225341100
-- replaces: public.admin_entity_audit 20261225313000

do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue() || '{
      "account.deletion_recorded_by_operator": {"fields": ["trips_cancelled", "seats_cancelled", "requests_cancelled", "ticket"], "reason": true}
    }'::jsonb)::text));
end;
$migration$;

-- What a request does, for the member's own call and for an operator's: ends what is ahead, sets the date once, signs
-- the member out and stops their pushes. The callers check who may ask and write their own audit row.
create function private.record_deletion_request(p_uid uuid, p_now timestamptz) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_before timestamptz;
  v_requested timestamptz;
  v_effects jsonb;
begin
  v_effects := private.deletion_effects(p_uid, p_now);
  select pp.deletion_requested_at into v_before from public.profile_private as pp where pp.user_id = p_uid;
  -- Completed while the locks were awaited: nothing is left to record, and no second audit row is written.
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
  end if;
  v_requested := coalesce(v_before, p_now);
  if v_before is null then
    update public.profile_private as pp set deletion_requested_at = v_requested where pp.user_id = p_uid;
    delete from auth.sessions as s where s.user_id = p_uid;
  end if;
  -- A signed-out member gets no push on that phone: with no trip running the tokens go and queued pushes are cancelled
  -- (private.emit refuses new ones either way); with a trip running they stay until a later request or the completion.
  if not exists (select 1 from private.running_trips(p_uid)) then
    delete from public.push_tokens as t where t.user_id = p_uid;
    update private.notification_outbox as o set status = 'cancelled', last_error = 'deletion', claimed_at = null
    where o.recipient_id = p_uid and o.status in ('pending', 'failed');
  end if;
  return jsonb_build_object('requested_at', v_requested, 'first', v_before is null, 'effects', v_effects);
end;
$$;
revoke all on function private.record_deletion_request(uuid, timestamptz) from public, anon, authenticated, service_role;

create or replace function public.request_account_deletion() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_done jsonb;
  v_requested timestamptz;
begin
  perform private.assert_not_deleted(v_uid);
  perform private.assert_recent_sso(pg_catalog.make_interval(mins => (private.setting('wallet.step_up_max_age') #>> '{}')::int));
  -- 06 §9: admins who can act must stay at least one (a scheduled account has no role effect, as has_role reads it); locked as
  -- admin_revoke_role locks them.
  perform 1 from public.user_roles as r where r.role = 'admin' order by r.user_id for update;
  if exists (select 1 from public.user_roles as r where r.user_id = v_uid and r.role = 'admin')
     and not exists (select 1 from public.user_roles as r where r.role = 'admin' and r.user_id <> v_uid
                       and private.has_role(r.user_id, 'admin')) then
    raise exception using errcode = 'PT409', message = 'last_admin', hint = 'errors.last_admin';
  end if;
  v_done := private.record_deletion_request(v_uid, now());
  v_requested := (v_done ->> 'requested_at')::timestamptz;
  if (v_done ->> 'first')::boolean then
    perform private.audit(v_uid, 'account.deletion_requested', 'user', v_uid::text, v_done -> 'effects');
  end if;
  return jsonb_build_object('requested_at', v_requested, 'due_at', private.deletion_due_at(v_requested),
    'blockers', private.deletion_blockers(v_uid));
end;
$$;
revoke all on function public.request_account_deletion() from public, anon, service_role;
grant execute on function public.request_account_deletion() to authenticated;
comment on function public.request_account_deletion() is
  'B43, 03 §3.18: asks to delete the caller''s account after a fresh sign-in; ends what the member has ahead, keeps a trip in progress, signs the member out, stops their pushes and schedules the deletion (due ten days later); answers {requested_at, due_at, blockers}.';

-- 08 §20.11: for a member who cannot sign in. Run on the server by an operator, never by the console or a client.
-- Without p_confirm = 'record' it does the work, reports it and undoes it.
create function private.operator_request_deletion(p_user_id uuid, p_reason text, p_ticket text, p_confirm text default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_done jsonb;
  v_answer jsonb;
begin
  if p_confirm is not null and p_confirm <> 'record' then
    perform private.invalid_input('confirm', 'value');
  end if;
  if coalesce(p_reason, '') !~ '[^[:space:]]' then
    perform private.invalid_input('reason', 'required');
  end if;
  if length(p_reason) > 200 then
    perform private.invalid_input('reason', 'too_long');
  end if;
  if not private.no_personal_data(p_reason) then
    perform private.invalid_input('reason', 'personal_data');
  end if;
  if coalesce(p_ticket, '') !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$' or not private.no_personal_data(p_ticket) then
    perform private.invalid_input('ticket', 'format');
  end if;
  -- Locked as request_account_deletion and admin_revoke_role lock them: two requests never run side by side.
  perform 1 from public.user_roles as r where r.role = 'admin' order by r.user_id for update;
  if not exists (select 1 from public.profile_private as pp where pp.user_id = p_user_id) then
    raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
  end if;
  perform private.assert_not_deleted(p_user_id);
  if exists (select 1 from public.user_roles as r where r.user_id = p_user_id) then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;
  begin
    v_done := private.record_deletion_request(p_user_id, now());
    if (v_done ->> 'first')::boolean then
      perform private.audit(null, 'account.deletion_recorded_by_operator', 'user', p_user_id::text,
        (v_done -> 'effects') || jsonb_build_object('ticket', p_ticket), p_reason);
    end if;
    v_answer := jsonb_build_object('recorded', p_confirm is not null,
        'already_requested', not (v_done ->> 'first')::boolean,
        'requested_at', v_done -> 'requested_at',
        'due_at', private.deletion_due_at((v_done ->> 'requested_at')::timestamptz),
        'blockers', private.deletion_blockers(p_user_id))
      || (v_done -> 'effects');
    if p_confirm is null then
      -- Never leaves the function: it only undoes this block. The message and hint are the catalogue's form.
      raise exception using errcode = 'CDRY0', message = 'invalid_input', hint = 'errors.invalid_input';
    end if;
  exception when sqlstate 'CDRY0' then
    null; -- Only the report was asked for: everything above is rolled back, the report stays.
  end;
  return v_answer;
end;
$$;
revoke all on function private.operator_request_deletion(uuid, text, text, text) from public, anon, authenticated, service_role;
comment on function private.operator_request_deletion(uuid, text, text, text) is
  '08 §20.11: an operator records a deletion on the server for a member who cannot sign in (runbook deletion-requests). Without confirm ''record'' it only reports.';

-- 20261225313000's text; only the operator's deletion record joins the admin's group of a member's trail.
CREATE OR REPLACE FUNCTION public.admin_entity_audit(p_entity text, p_entity_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_report public.reports;
  v_dispute public.disputes;
begin
  if p_entity is null or p_entity not in ('report', 'dispute', 'user') then
    perform private.invalid_input('entity', 'supported');
  end if;

  if p_entity = 'dispute' then
    -- A party to the contest gets not_found, as admin_get_dispute does.
    select d.* into v_dispute from public.disputes as d where d.id = p_entity_id;
    if not found or private.is_dispute_party(v_actor, v_dispute.opened_by, v_dispute.against_user_id, v_dispute.trip_id) then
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
        select a.id, a.at, a.action, a.actor_id, a.reason, a.diff
        from private.audit_log as a
        where a.entity = 'dispute' and a.entity_id = v_dispute.id::text and a.action <> 'dispute.view'
        order by a.id desc
        limit 20) as x
    ), '[]'::jsonb);
  end if;

  if p_entity = 'user' then
    if not exists (select 1 from public.profile_private as pp where pp.user_id = p_entity_id) then
      perform private.not_found('entity_id');
    end if;
    -- The decisions; the role changes and a deletion request (an admin's to read); never page visits. A decision the
    -- reader may not learn about (one about them, or one that closed a report they are a party to, and the role
    -- revoked by such a ban: admin_list_audit's rule) is left out: the member's page still shows that it stands.
    return coalesce((
      select jsonb_agg(jsonb_build_object(
        'action', x.action, 'at', x.at,
        'actor', case when x.actor_id is not null then (
          select jsonb_build_object('user_id', p.id, 'display_name', p.first_name || ' ' || p.last_name)
          from (select 1) as one left join public.profiles as p on p.id = x.actor_id) end,
        'reason', x.reason, 'diff', x.diff) order by x.id desc)
      from (
        select a.id, a.at, a.action, a.actor_id, a.reason, a.diff
        from private.audit_log as a
        where a.entity = 'user' and a.entity_id = p_entity_id::text
          and (a.action in ('moderation.warn', 'moderation.suspend', 'moderation.ban', 'moderation.lift')
               or (a.action in ('role.grant', 'role.revoke', 'role.bootstrap', 'account.deletion_requested',
                                'account.deletion_recorded_by_operator')
                   and private.has_role(v_actor, 'admin')))
          -- Left out where admin_list_audit (20261224217000) withholds the actor and reason: a decision about the reader,
          -- one that closed a report they are a party to or one since deleted, one whose own row is gone, and the role
          -- revoked by such a ban.
          and not (a.actor_id is distinct from v_actor and (
            (a.action like 'moderation.%' and (
              p_entity_id = v_actor
              or exists (
                select 1 from public.moderation_actions as m
                left join public.moderation_actions as o on o.id = m.lifts_action_id
                cross join lateral unnest(coalesce(o.report_ids, m.report_ids)) as c (id)
                where m.target_user_id = p_entity_id and m.moderator_id = a.actor_id and m.starts_at = a.at
                  and 'moderation.' || m.action::text = a.action
                  and (not exists (select 1 from public.reports as k where k.id = c.id)
                    or exists (select 1 from public.reports as r where r.id = c.id
                      and private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id))))
              or not exists (select 1 from public.moderation_actions as m
                             where m.target_user_id = p_entity_id and m.moderator_id = a.actor_id
                               and m.starts_at = a.at and 'moderation.' || m.action::text = a.action)))
            or (a.action = 'role.revoke' and (exists (
                select 1 from public.moderation_actions as m
                where m.action = 'ban' and m.target_user_id = p_entity_id and m.moderator_id = a.actor_id
                  and m.starts_at = a.at
                  and (p_entity_id = v_actor or exists (
                    select 1 from unnest(m.report_ids) as c (id)
                    where not exists (select 1 from public.reports as k where k.id = c.id)
                      or exists (select 1 from public.reports as r where r.id = c.id
                        and private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id)))))
              -- The ban's row is gone, its audit row is not.
              or (exists (select 1 from private.audit_log as b
                          where b.action = 'moderation.ban' and b.entity = 'user' and b.entity_id = a.entity_id
                            and b.actor_id = a.actor_id and b.at = a.at)
                and not exists (select 1 from public.moderation_actions as m
                                where m.action = 'ban' and m.target_user_id = p_entity_id
                                  and m.moderator_id = a.actor_id and m.starts_at = a.at))))))
        order by a.id desc
        limit 20) as x
    ), '[]'::jsonb);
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
          and (a.actor_id is not distinct from v_actor or (not exists (select 1 from public.reports as o
            where o.id = any (m.report_ids)
              and private.is_report_party(v_actor, o.reporter_id, o.target_user_id, o.trip_id))
            -- A report it closed is deleted: nobody can tell any more who was a party to it.
            and not exists (select 1 from unnest(m.report_ids) as x (id)
              where not exists (select 1 from public.reports as k where k.id = x.id))))
        union all
        select a.id, a.at, a.action, a.actor_id, a.reason, a.diff
        from public.moderation_actions as m
        join private.audit_log as a on a.entity = 'user' and a.entity_id = m.target_user_id::text
          and a.action = 'moderation.lift' and a.diff ->> 'lifts_action_id' = m.id::text
        where v_report.id = any (m.report_ids) and m.action in ('warn', 'suspend', 'ban')
          -- 06 R-11, as admin_list_audit: a decision that also closed a report the reader is a party to is not named to
          -- them here either (its actor and reason are withheld on the member's page too). Their own stays.
          and (a.actor_id is not distinct from v_actor or (not exists (select 1 from public.reports as o
            where o.id = any (m.report_ids)
              and private.is_report_party(v_actor, o.reporter_id, o.target_user_id, o.trip_id))
            -- A report it closed is deleted: nobody can tell any more who was a party to it.
            and not exists (select 1 from unnest(m.report_ids) as x (id)
              where not exists (select 1 from public.reports as k where k.id = x.id))))
      ) as u
      order by u.id desc
      limit 20) as x
  ), '[]'::jsonb);
end;
$function$;
revoke all on function public.admin_entity_audit(text, uuid) from public, anon, service_role;
grant execute on function public.admin_entity_audit(text, uuid) to authenticated;
comment on function public.admin_entity_audit(text, uuid) is
  'The Audit trail of one report, contest or member (06 §8.2, §10): moderator or admin with MFA; the 20 newest audit rows, as {action, actor, at, diff, reason}, newest first, without page visits; a party to the report or contest gets not_found; role changes are an admin''s; decisions the reader may not learn are left out; not audited.';
