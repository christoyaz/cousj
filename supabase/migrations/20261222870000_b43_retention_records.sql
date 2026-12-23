-- B43 part 7e (design 02 §10.1; 08 §20.7; T-RET-01): three more steps of private.job_privacy_retention. Day periods
-- are counted in hours; months are Beirut calendar months before p_now. Nothing an open report or contest still needs
-- is deleted.

create function private.job_retention_notifications(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_rows integer := 0;
  v_n integer;
begin
  delete from private.notification_outbox as o
  where o.status in ('sent', 'dead', 'cancelled') and coalesce(o.sent_at, o.created_at) <= p_now - interval '168 hours';
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  delete from public.notifications as n where n.created_at <= p_now - interval '2160 hours';
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  delete from public.push_tokens as k where k.last_seen_at <= p_now - interval '2160 hours';
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  return v_rows;
end;
$$;
revoke all on function private.job_retention_notifications(timestamptz) from public, anon, authenticated, service_role;

create function private.job_retention_moderation(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cutoff timestamptz := ((p_now at time zone 'Asia/Beirut') - interval '12 months') at time zone 'Asia/Beirut';
  v_due uuid[];
  v_rows integer := 0;
  v_n integer;
begin
  -- A closed report waits while its trip has an open contest, and while its held chat still exists: the chat step
  -- dates a held thread from its reports' closed_at, so with none left it would keep the thread for good.
  delete from public.reports as r
  where r.status in ('actioned', 'dismissed') and r.closed_at <= v_cutoff
    and not exists (select 1 from public.conversations as c where c.id = r.conversation_id and c.legal_hold)
    and not exists (select 1 from public.disputes as d
      where d.status = 'open'
        and (d.trip_id = r.trip_id or d.booking_id = r.booking_id
          or d.trip_id = (select b.trip_id from public.bookings as b where b.id = r.booking_id)));
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  -- A sanction ends at the earlier of its own end and its lift; a ban ends only by a lift; a warning, a removal and
  -- a security cancel end when made. The lift's row goes with the sanction it lifts.
  select coalesce(array_agg(a.id), '{}') into v_due from public.moderation_actions as a
  left join public.moderation_actions as l on l.lifts_action_id = a.id
  where a.action <> 'lift'
    and least(
      case a.action when 'suspend' then a.ends_at when 'ban' then null else a.created_at end,
      l.created_at) <= v_cutoff
    -- A sanction a report still open names (a reopened one) is part of that case.
    and not exists (select 1 from public.reports as r
      where r.status in ('open', 'in_review', 'escalated') and r.id = any (a.report_ids));
  -- moderation_actions is append-only except for the retention job (private.forbid_update_delete).
  perform set_config('cousj.retention_job', 'on', true);
  delete from public.moderation_actions as a where a.id = any (v_due) or a.lifts_action_id = any (v_due);
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  perform set_config('cousj.retention_job', '', true);
  return v_rows;
end;
$$;
revoke all on function private.job_retention_moderation(timestamptz) from public, anon, authenticated, service_role;

create function private.job_retention_reliability(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cutoff timestamptz := ((p_now at time zone 'Asia/Beirut') - interval '12 months') at time zone 'Asia/Beirut';
  v_rows integer := 0;
  v_n integer;
begin
  -- A withdrawn contest has no resolved_at; its last change dates it. A contest waits while a report on its trip is open.
  delete from public.disputes as d
  where d.status <> 'open' and coalesce(d.resolved_at, d.updated_at) <= v_cutoff
    -- The trip's other open contest lists this one.
    and not exists (select 1 from public.disputes as o where o.trip_id = d.trip_id and o.status = 'open')
    and not exists (select 1 from public.reports as r
      where r.status in ('open', 'in_review', 'escalated')
        and (r.trip_id = d.trip_id
          or r.booking_id in (select b.id from public.bookings as b where b.trip_id = d.trip_id)));
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  -- A mark a contest row still names stays with it (disputes.reliability_event_id is ON DELETE RESTRICT), and an open
  -- contest needs every mark of its trip: a conflicting no-show names only one of its two.
  delete from public.reliability_events as e
  where e.created_at <= v_cutoff
    and not exists (select 1 from public.disputes as d
      where d.reliability_event_id = e.id or (d.status = 'open' and d.trip_id = e.trip_id))
    and not exists (select 1 from public.reports as r
      where r.status in ('open', 'in_review', 'escalated')
        and (r.trip_id = e.trip_id
          or r.booking_id in (select b.id from public.bookings as b where b.trip_id = e.trip_id)));
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  return v_rows;
end;
$$;
revoke all on function private.job_retention_reliability(timestamptz) from public, anon, authenticated, service_role;

create or replace function private.job_privacy_retention(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_rows integer := 0;
  v_step integer;
  v_error text;
begin
  insert into private.job_runs (job, started_at) values ('privacy-retention', pg_catalog.clock_timestamp())
  returning id into v_run;
  begin
    v_step := private.job_retention_exports(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_exports: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_chat(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_chat: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_requests(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_requests: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_locations(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_locations: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_trip_events(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_trip_events: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_notifications(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_notifications: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_moderation(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_moderation: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_reliability(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_reliability: ' || sqlstate);
  end;
  begin
    v_step := private.job_pseudonymise_history(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_history: ' || sqlstate);
  end;
  begin
    v_step := private.job_purge_counters(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'purge_counters: ' || sqlstate);
  end;
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_rows, error = v_error
  where r.id = v_run;
  return v_rows;
end;
$$;
revoke all on function private.job_privacy_retention(timestamptz) from public, anon, authenticated, service_role;

-- 06 R-11 after the 12 months: the staff page tells who was a party to a decision's reports by reading them, so once a
-- report is deleted nobody can be told apart and the actor and reason are withheld from every caller. Recreated from
-- the current definition; only those two conditions change.
CREATE OR REPLACE FUNCTION public.admin_get_user(p_user_id uuid)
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
            'actor', case when p.id = v_actor or exists (select 1 from unnest(s.eff_ids) as x (id)
                                          where not exists (select 1 from public.reports as k where k.id = x.id))
                        or exists (select 1 from public.reports as r where r.id = any (s.eff_ids)
                                          and private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id))
                      then null else (select jsonb_build_object('user_id', a.id, 'display_name', a.first_name || ' ' || a.last_name)
                                      from public.profiles as a where a.id = s.moderator_id) end,
            'reason', case when p.id = v_actor or exists (select 1 from unnest(s.eff_ids) as x (id)
                                          where not exists (select 1 from public.reports as k where k.id = x.id))
                        or exists (select 1 from public.reports as r where r.id = any (s.eff_ids)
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
                     where e.user_id = p.id and e.kind = 'late_cancel' and e.status = 'confirmed' and e.created_at >= v_since),
        'late_arrivals', (select count(*) from public.reliability_events as e
                     where e.user_id = p.id and e.kind = 'late_arrival' and e.status = 'confirmed' and e.created_at >= v_since)),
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
  'Staff member detail (06 §9.5): moderator or admin with MFA; the e-mail key for an admin only; verified and the staff-only verified_on; the id of the sanction that stands now (active_action_id); the 20 newest report links each way and the confirmed no-show, late-cancellation and late-arrival counts of the reliability window; the 50 newest moderation rows (reason and actor withheld on the caller''s own page and when the decision closed a report the caller is a party to, or a report since deleted); no badge, no location; audited as user.view.';
