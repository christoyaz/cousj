-- B41 part 3 (06 §9.5, the member page's Sanctions and Reports blocks): admin_get_user adds two things and changes nothing else
-- (the body is the current one, 20261220180000, with these keys added):
--   * reports.received_recent / reports.filed_recent: the 20 newest reports the member is the target / the reporter of, each
--     {id, category, status, created_at} (no note, no evidence, no people), so the page can link them to /reports/:id. A report the
--     caller is a party to (private.is_report_party) is left out, as it already is of the counts and of admin_list_reports.
--   * sanctions: the 50 newest moderation_actions rows against the member, each {id, action, suspend_days, starts_at, ends_at,
--     created_at, lifts_action_id, lifted, actor, reason}; actor is a {user_id, display_name} chip (null when that profile is gone);
--     reason and actor are staff-visible (06 §9.5, 02 §6.7.3) but are both null on the caller's own page (a member never reads the
--     internal reason or the moderator, 02 §6.7.3, and a staff member is a member too) and when the decision closed a report the
--     caller is a party to (a lift row, which carries no report_ids of its own, takes the ones of the row it lifts). No
--     user_message, no report_ids, no content_ref, no trip_id. The member's own RLS (the target reads their own rows, without the
--     reason) is untouched. The call stays audited as user.view, with no new fields.

-- `lifted` and the lift rows read moderation_actions by lifts_action_id; without an index each of the 50 rows scans the table
-- (215 ms at 62,000 rows in the Round 2 probe, 0.24 ms with the index).
create index if not exists moderation_actions_lifts_action_id_idx on public.moderation_actions (lifts_action_id)
  where lifts_action_id is not null;

create or replace function public.admin_get_user(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_months integer;
  v_since timestamptz;
  v_dto jsonb;
begin
  if p_user_id is null then
    raise exception using
      errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'user_id', 'rule', 'required')::text, hint = 'errors.invalid_input';
  end if;
  v_months := (private.setting('reliability.window') #>> '{}')::integer;
  v_since := private.months_before(now(), v_months);

  select jsonb_build_object(
      'user_id', p.id,
      'display_name', p.first_name || ' ' || p.last_name,
      'faculty', f.name,
      'account_status', pp.account_status,
      'suspended_until', pp.suspended_until,
      'active_action_id', (select m.id from public.moderation_actions as m
                           where m.target_user_id = p.id and (m.action = 'ban' or (m.action = 'suspend' and m.ends_at > now()))
                             and not exists (select 1 from public.moderation_actions as l where l.lifts_action_id = m.id)
                           order by (m.action = 'ban') desc, m.ends_at desc nulls last, m.starts_at desc, m.id limit 1),
      'member_since', to_char(p.created_at at time zone 'Asia/Beirut', 'YYYY-MM-DD'),
      'last_sign_in', (select to_char(l.last_sso_at at time zone 'Asia/Beirut', 'YYYY-MM-DD')
                       from private.identity_links as l where l.user_id = p.id),
      'verified', p.verified_at is not null,
      'verified_on', to_char(p.verified_at at time zone 'Asia/Beirut', 'YYYY-MM-DD'),
      'attestations', jsonb_build_object(
        'age_18_plus', (select to_char(a.attested_at at time zone 'Asia/Beirut', 'YYYY-MM-DD')
                        from public.attestations as a
                        where a.user_id = p.id and a.kind = 'age_18_plus' and a.withdrawn_at is null),
        'driving', (select to_char(a.attested_at at time zone 'Asia/Beirut', 'YYYY-MM-DD')
                    from public.attestations as a
                    where a.user_id = p.id and a.kind = 'driver_licence_insurance' and a.withdrawn_at is null),
        'charter', (select jsonb_build_object('version', c.text_version,
                      'on', to_char(c.created_at at time zone 'Asia/Beirut', 'YYYY-MM-DD'))
                    from public.consents as c
                    where c.user_id = p.id and c.purpose = 'charter' and c.action = 'grant'
                    order by c.created_at desc, c.id desc limit 1)),
      'reports', jsonb_build_object(
        'received', (select count(*) from public.reports as r where r.target_user_id = p.id
                      and not private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id)),
        'filed', (select count(*) from public.reports as r where r.reporter_id = p.id
                    and not private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id)),
        'received_recent', coalesce((
          select jsonb_agg(jsonb_build_object('id', x.id, 'category', x.category, 'status', x.status, 'created_at', x.created_at)
            order by x.created_at desc, x.id)
          from (select r.* from public.reports as r where r.target_user_id = p.id
                  and not private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id)
                order by r.created_at desc, r.id limit 20) as x), '[]'::jsonb),
        'filed_recent', coalesce((
          select jsonb_agg(jsonb_build_object('id', x.id, 'category', x.category, 'status', x.status, 'created_at', x.created_at)
            order by x.created_at desc, x.id)
          from (select r.* from public.reports as r where r.reporter_id = p.id
                  and not private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id)
                order by r.created_at desc, r.id limit 20) as x), '[]'::jsonb)),
      'sanctions', coalesce((
        select jsonb_agg(jsonb_build_object(
            'id', s.id, 'action', s.action, 'suspend_days', s.suspend_days, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
            'created_at', s.created_at, 'lifts_action_id', s.lifts_action_id,
            'lifted', exists (select 1 from public.moderation_actions as l where l.lifts_action_id = s.id),
            'actor', case when p.id = v_actor or exists (select 1 from public.reports as r where r.id = any (s.eff_ids)
                                          and private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id))
                      then null else (select jsonb_build_object('user_id', a.id, 'display_name', a.first_name || ' ' || a.last_name)
                                      from public.profiles as a where a.id = s.moderator_id) end,
            'reason', case when p.id = v_actor or exists (select 1 from public.reports as r where r.id = any (s.eff_ids)
                                          and private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id))
                      then null else s.reason end)
          order by s.created_at desc, s.id)
        from (select m.*, case when m.action = 'lift'
                              then coalesce((select o.report_ids from public.moderation_actions as o where o.id = m.lifts_action_id), '{}')
                              else m.report_ids end as eff_ids
              from public.moderation_actions as m where m.target_user_id = p.id
              order by m.created_at desc, m.id limit 50) as s), '[]'::jsonb),
      'reliability', jsonb_build_object(
        'window_months', v_months,
        'no_shows', (select count(*) from public.reliability_events as e
                     where e.user_id = p.id and e.kind = 'no_show' and e.status = 'confirmed' and e.created_at >= v_since),
        'late_cancellations', (select count(*) from public.reliability_events as e
                     where e.user_id = p.id and e.kind = 'late_cancel' and e.status = 'confirmed' and e.created_at >= v_since)),
      'blocks', jsonb_build_object(
        'system_cancellations', (select count(*) from private.audit_log as a
                                 where a.action = 'block.system_cancel' and a.actor_id = p.id)),
      'staff_roles', coalesce((select jsonb_agg(r.role order by r.role) from public.user_roles as r where r.user_id = p.id), '[]'::jsonb)
    ) || case when private.has_role(v_actor, 'admin')
      then jsonb_build_object('email', (select l.email from private.identity_links as l where l.user_id = p.id))
      else '{}'::jsonb end
  into v_dto
  from public.profiles as p
  join public.profile_private as pp on pp.user_id = p.id
  left join public.faculties as f on f.code = p.faculty_code
  where p.id = p_user_id;
  if v_dto is null then
    raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
  end if;
  perform private.audit(v_actor, 'user.view', 'user', p_user_id::text);
  return v_dto;
end;
$function$;

revoke all on function public.admin_get_user(uuid) from public, anon, service_role;
grant execute on function public.admin_get_user(uuid) to authenticated;
comment on function public.admin_get_user(uuid) is
  'Staff member detail (06 §9.5): moderator or admin with MFA; the e-mail key for an admin only; verified and the staff-only verified_on; the id of the sanction that stands now (active_action_id); the 20 newest report links each way and the 50 newest moderation rows (reason and actor withheld on the caller''s own page and when the decision closed a report the caller is a party to); no badge, no location; audited as user.view.';
