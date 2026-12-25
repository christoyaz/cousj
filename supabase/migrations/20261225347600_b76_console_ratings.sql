-- B76 console part (06 §9.5, X4): admin_get_user's Ratings block. The function body is main's newest with that
-- one key added.
-- replaces: public.admin_get_user 20261225301000

-- Null while features.ratings is off; the average from ratings.min_for_average, the tags from revealed ratings only.
create function private.rating_block(p_uid uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select case when private.feature('ratings') then (
    select jsonb_build_object(
      'average', case when pp.rating_count >= (private.setting('ratings.min_for_average') #>> '{}')::integer
        then pp.rating_avg end,
      'count', pp.rating_count,
      'tags', coalesce((
        select jsonb_object_agg(s.tag, s.n)
        from (select t.tag, count(*) as n from public.ratings as r cross join unnest(r.tags) as t(tag)
              where r.ratee_id = p_uid and r.revealed_at is not null group by t.tag) as s), '{}'::jsonb))
    from public.profile_private as pp
    where pp.user_id = p_uid) end;
$$;
revoke all on function private.rating_block(uuid) from public, anon, authenticated, service_role;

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
            'actor', case when p.id = v_actor or (s.moderator_id is distinct from v_actor
                          and exists (select 1 from unnest(s.eff_ids) as x (id)
                                          where not exists (select 1 from public.reports as k where k.id = x.id)))
                        or exists (select 1 from public.reports as r where r.id = any (s.eff_ids)
                                          and private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id))
                      then null else (select jsonb_build_object('user_id', a.id, 'display_name', a.first_name || ' ' || a.last_name)
                                      from public.profiles as a where a.id = s.moderator_id) end,
            'reason', case when p.id = v_actor or (s.moderator_id is distinct from v_actor
                          and exists (select 1 from unnest(s.eff_ids) as x (id)
                                          where not exists (select 1 from public.reports as k where k.id = x.id)))
                        or exists (select 1 from public.reports as r where r.id = any (s.eff_ids)
                                          and private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id))
                      then null else s.reason end,
            'reason_code', case when p.id = v_actor or (s.moderator_id is distinct from v_actor
                          and exists (select 1 from unnest(s.eff_ids) as x (id)
                                          where not exists (select 1 from public.reports as k where k.id = x.id)))
                        or exists (select 1 from public.reports as r where r.id = any (s.eff_ids)
                                          and private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id))
                      then null else s.reason_code end)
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
                     where e.user_id = p.id and e.kind = 'late_cancel' and e.status = 'confirmed' and e.created_at >= v_since),
        'late_arrivals', (select count(*) from public.reliability_events as e
                     where e.user_id = p.id and e.kind = 'late_arrival' and e.status = 'confirmed' and e.created_at >= v_since)),
      'ratings', private.rating_block(p.id),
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
  'Staff member detail (06 §9.5): moderator or admin with MFA; the e-mail key for an admin only; verified and the staff-only verified_on; the id of the sanction that stands now (active_action_id); the 20 newest report links each way and the confirmed no-show, late-cancellation and late-arrival counts of the reliability window; the 50 newest moderation rows (reason and actor withheld on the caller''s own page and when the decision closed a report the caller is a party to); no badge, no location; audited as user.view.';
