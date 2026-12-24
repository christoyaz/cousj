-- B20 (design 06 §3.2, §8.2, §10): admin_entity_audit also reads the trail of one contest ('dispute') and of one member
-- ('user'), for their console pages. Who sees what follows admin_get_dispute and admin_list_audit. The report branch
-- is 20261224217000's, unchanged. Nothing is audited and the catalogue is not touched. Forward-only.
-- replaces: public.admin_entity_audit 20261224217000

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
               or (a.action in ('role.grant', 'role.revoke', 'role.bootstrap', 'account.deletion_requested')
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
