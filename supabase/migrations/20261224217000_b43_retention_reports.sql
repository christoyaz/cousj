-- B43 part 7e (design 02 §10.1; 06 R-11; 08 §20.7; T-RET-01): closed reports with their evidence go 12 months after
-- closing, sanctions 12 months after they end. Months are Beirut calendar months before p_now. Nothing an open report,
-- an open contest or a held chat still needs is deleted. Forward-only.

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

comment on function private.job_retention_moderation(timestamptz) is
  'Nightly privacy-retention step (02 §10.1): reports closed 12 Beirut calendar months ago or more, with their evidence, and sanctions ended that long ago with their lifts; keeps what an open report, open contest or held chat needs. Returns the rows deleted.';

-- From 20261224216000's text; only the retention_moderation block is new.
CREATE OR REPLACE FUNCTION private.job_privacy_retention(p_now timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    v_step := private.job_retention_consents(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_consents: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_moderation(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_moderation: ' || sqlstate);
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
$function$;
revoke all on function private.job_privacy_retention(timestamp with time zone) from public, anon, authenticated, service_role;

-- Reports go 12 months after closing, so the involved-party window over them cannot be longer (a stored value is kept
-- or lowered; the version is not moved).
update public.app_settings
set value_schema = value_schema || '{"maximum":365}'::jsonb,
    value = to_jsonb(least((value #>> '{}')::integer, 365))
where key = 'moderation.involved_report_days';

-- 06 R-11: the staff pages tell who was a party to a decision's reports by reading them, so once a report is deleted
-- nobody can be told apart. Each function below is main's newest text with that condition added; nothing else changes.
-- Grants and comments stay.

-- The member page shows each sanction's actor and reason: withheld when a report of the decision is gone, except
-- from whoever made it.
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
  'Staff member detail (06 §9.5): moderator or admin with MFA; the e-mail key for an admin only; verified and the staff-only verified_on; the id of the sanction that stands now (active_action_id); the 20 newest report links each way and the confirmed no-show, late-cancellation and late-arrival counts of the reliability window; the 50 newest moderation rows (reason and actor withheld on the caller''s own page and when the decision closed a report the caller is a party to); no badge, no location; audited as user.view.';

-- The audit page reads live reports and decisions: rows naming a deleted report are left out, and a decision whose
-- report or own row is gone is withheld, also for the role a ban took.
CREATE OR REPLACE FUNCTION public.admin_list_audit(p_filter jsonb DEFAULT '{}'::jsonb, p_cursor jsonb DEFAULT NULL::jsonb, p_limit integer DEFAULT 25)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_filter constant jsonb := coalesce(p_filter, '{}'::jsonb);
  v_limit constant integer := least(greatest(coalesce(p_limit, 25), 1), 50);
  v_today constant date := (now() at time zone 'Asia/Beirut')::date;
  v_key text;
  v_value text;
  v_from date;
  v_to date;
  v_by uuid;
  v_cur_at timestamptz;
  v_cur_id bigint;
  v_rows jsonb;
  v_next jsonb;
begin
  if jsonb_typeof(v_filter) <> 'object' then
    perform private.invalid_input('filter', 'object');
  end if;
  for v_key, v_value in select f.key, f.value from jsonb_each_text(v_filter) as f loop
    if v_key not in ('from', 'to', 'actor_id', 'action', 'entity', 'entity_id') then
      perform private.invalid_input('filter', 'key');
    end if;
    if v_value is null or v_value !~ (case v_key
        when 'from' then '^\d{4}-\d{2}-\d{2}$'
        when 'to' then '^\d{4}-\d{2}-\d{2}$'
        when 'actor_id' then '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        when 'action' then '^[a-z_.]{1,64}$'
        when 'entity' then '^[a-z_]{1,40}$'
        else '^[A-Za-z0-9_.-]{1,64}$' end) then
      perform private.invalid_input('filter', 'value');
    end if;
  end loop;
  begin
    v_to := coalesce((v_filter ->> 'to')::date, v_today);
    v_from := coalesce((v_filter ->> 'from')::date, v_to - 6);
  exception when datetime_field_overflow or invalid_datetime_format then
    perform private.invalid_input('filter', 'value');
  end;
  if v_from > v_to then
    perform private.invalid_input('filter', 'range');
  end if;
  if v_to - v_from > 365 then
    perform private.invalid_input('filter', 'max_range');
  end if;
  v_by := (v_filter ->> 'actor_id')::uuid;
  if p_cursor is not null and jsonb_typeof(p_cursor) <> 'null' then
    begin
      v_cur_at := (p_cursor ->> 'at')::timestamptz;
      v_cur_id := (p_cursor ->> 'id')::bigint;
    exception when others then
      v_cur_at := null;
    end;
    if v_cur_at is null or v_cur_id is null then
      perform private.invalid_input('cursor', 'shape');
    end if;
  end if;

  with mine as (
    select r.id::text as id from public.reports as r
    where private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id)
  ),
  my_disputes as (
    select d.id::text as id from public.disputes as d
    where private.is_dispute_party(v_actor, d.opened_by, d.against_user_id, d.trip_id)
  ),
  -- Bookings a block cancelled for the reader: the actor of that row is the blocker. A booking pseudonymised after 12
  -- months names nobody, so it can't be ruled out and is hidden from every admin.
  my_cancellations as (
    select c.entity_id as id from private.audit_log as c
    join public.bookings as b on b.id::text = c.entity_id
      and (v_actor in (b.passenger_id, b.driver_id) or (b.passenger_id is null and b.driver_id is null))
    where c.action = 'block.system_cancel' and c.actor_id is distinct from v_actor
  ),
  -- Decisions whose actor and reason the reader may not learn, as admin_get_user withholds them.
  closed as (
    select m.action::text as action, m.target_user_id, m.moderator_id, m.starts_at, m.id
    from public.moderation_actions as m
    left join public.moderation_actions as o on o.id = m.lifts_action_id
    where exists (select 1 from mine where mine.id = any (coalesce(o.report_ids, m.report_ids)::text[]))
      -- A report deleted after its 12 months: nobody can tell any more who was a party to it.
      or exists (select 1 from unnest(coalesce(o.report_ids, m.report_ids)) as x (id)
                 where not exists (select 1 from public.reports as k where k.id = x.id))
  ),
  page as (
    select a.id, a.at, a.actor_id, a.action, a.entity, a.entity_id, a.reason, a.diff, w.withheld
    from private.audit_log as a
    cross join lateral (
      select a.actor_id is distinct from v_actor and a.entity = 'user' and (
        (a.action like 'moderation.%' and (
          a.entity_id = v_actor::text
          or exists (select 1 from closed as c
                     where c.target_user_id::text = a.entity_id and c.moderator_id = a.actor_id
                       and c.starts_at = a.at and 'moderation.' || c.action = a.action)
          -- The decision's own row is gone, so what it closed is unknown.
          or not exists (select 1 from public.moderation_actions as m
                         where m.target_user_id::text = a.entity_id and m.moderator_id = a.actor_id
                           and m.starts_at = a.at and 'moderation.' || m.action = a.action)))
        -- A ban of a staff member also writes role.revoke, with the same actor, time and reason.
        or (a.action = 'role.revoke' and (exists (
          select 1 from public.moderation_actions as m
          where m.action = 'ban' and m.target_user_id::text = a.entity_id and m.moderator_id = a.actor_id
            and m.starts_at = a.at
            and (a.entity_id = v_actor::text or exists (select 1 from mine where mine.id = any (m.report_ids::text[]))
              or exists (select 1 from unnest(m.report_ids) as x (id)
                         where not exists (select 1 from public.reports as k where k.id = x.id))))
          -- The ban's row is gone, its audit row is not.
          or (exists (select 1 from private.audit_log as b
                      where b.action = 'moderation.ban' and b.entity_id = a.entity_id and b.actor_id = a.actor_id
                        and b.at = a.at)
            and not exists (select 1 from public.moderation_actions as m
                            where m.action = 'ban' and m.target_user_id::text = a.entity_id
                              and m.moderator_id = a.actor_id and m.starts_at = a.at))))
      ) as withheld
    ) as w
    where a.at >= v_from::timestamp at time zone 'Asia/Beirut'
      and a.at < (v_to + 1)::timestamp at time zone 'Asia/Beirut'
      and (v_by is null or (a.actor_id = v_by and not w.withheld))
      and (not v_filter ? 'action' or starts_with(a.action, v_filter ->> 'action'))
      and (not v_filter ? 'entity' or a.entity = v_filter ->> 'entity')
      and (not v_filter ? 'entity_id' or a.entity_id = v_filter ->> 'entity_id')
      and (v_cur_id is null or (a.at, a.id) < (v_cur_at, v_cur_id))
      and not (a.entity = 'report' and a.entity_id in (select mine.id from mine))
      and not coalesce(a.diff ->> 'report_id' in (select mine.id from mine), false)
      and not (a.entity = 'dispute' and a.entity_id in (select my_disputes.id from my_disputes))
      -- Rows of a deleted report, for the same reason.
      and not (a.entity = 'report' and not exists (select 1 from public.reports as k where k.id::text = a.entity_id))
      and not (a.diff ? 'report_id'
        and not exists (select 1 from public.reports as k where k.id::text = a.diff ->> 'report_id'))
      -- Another admin's search by id, whatever kind it named: listed only while the id is something that exists. A
      -- deleted report or contest, and a contest nobody opened, leave nothing else to tell them by.
      and not coalesce(a.action = 'audit.view' and a.actor_id is distinct from v_actor
        and a.diff #>> '{filter,entity_id}' is not null
        and not exists (select 1 from public.reports as k where k.id::text = a.diff #>> '{filter,entity_id}')
        and not exists (select 1 from public.disputes as k where k.id::text = a.diff #>> '{filter,entity_id}')
        and not (
          exists (select 1 from public.profiles as k where k.id::text = a.diff #>> '{filter,entity_id}')
          or exists (select 1 from public.trips as k where k.id::text = a.diff #>> '{filter,entity_id}')
          or exists (select 1 from public.bookings as k where k.id::text = a.diff #>> '{filter,entity_id}')
          or exists (select 1 from private.audit_log as k where k.entity not in ('report', 'dispute', 'audit_log')
            and k.entity_id = a.diff #>> '{filter,entity_id}')), false)
      -- Another admin's read that asked for one of them names it too.
      -- Never the reader's own reads: a missing one would itself tell them there is something to hide.
      and not coalesce(a.action = 'audit.view' and a.actor_id is distinct from v_actor and a.diff #>> '{filter,entity_id}' in (
        select mine.id from mine union all select my_disputes.id from my_disputes
        union all select my_cancellations.id from my_cancellations), false)
      and not (a.action = 'block.system_cancel' and a.entity_id in (select my_cancellations.id from my_cancellations))
    order by a.at desc, a.id desc
    limit v_limit + 1
  ),
  numbered as (
    select row_number() over (order by p.at desc, p.id desc) as n, p.* from page as p
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id,
      'at', x.at,
      'actor', case when x.actor_id is not null and not x.withheld then (
        select jsonb_build_object('user_id', p.id, 'display_name', p.first_name || ' ' || p.last_name)
        from (select 1) as one left join public.profiles as p on p.id = x.actor_id) end,
      'action', x.action,
      'entity', x.entity,
      'entity_id', x.entity_id,
      'reason', case when not x.withheld then x.reason end,
      'diff', case when not x.withheld then x.diff end,
      'withheld', x.withheld) order by x.n) filter (where x.n <= v_limit), '[]'::jsonb),
    case when count(*) > v_limit then
      (array_agg(jsonb_build_object('at', x.at, 'id', x.id) order by x.n) filter (where x.n = v_limit))[1]
    end
  into v_rows, v_next
  from numbered as x;

  -- After the read, so a page never lists its own visit.
  perform private.audit(v_actor, 'audit.view', 'audit_log', v_actor::text, jsonb_build_object('filter',
    jsonb_strip_nulls(jsonb_build_object(
      'from', v_from, 'to', v_to, 'actor_id', v_by, 'action', v_filter ->> 'action', 'entity', v_filter ->> 'entity',
      'entity_id', case when v_filter ->> 'entity_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                        then v_filter ->> 'entity_id' end))));
  return jsonb_build_object('rows', v_rows, 'next_cursor', v_next);
end;
$function$;
revoke all on function public.admin_list_audit(jsonb, jsonb, integer) from public, anon, service_role;
grant execute on function public.admin_list_audit(jsonb, jsonb, integer) to authenticated;
comment on function public.admin_list_audit(jsonb, jsonb, integer) is
  'The audit log (06 §9.11): an admin with MFA; newest first, keyset on (at, id), at most 50 rows, filtered by Beirut date range (default 7 days, at most 366), actor, action prefix, entity and id; rows about a report, contest, block or decision the reader is a party to are left out or withheld; audited as audit.view.';

-- One report's audit rows name the decisions that closed it, which may have closed a report since deleted.
CREATE OR REPLACE FUNCTION public.admin_entity_audit(p_entity text, p_entity_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  'The Audit trail of one report (06 §8.2, §10): moderator or admin with MFA; the 20 newest audit rows of the report and of the decisions that closed it, as {action, actor, at, diff, reason}, newest first, without report.view; a party to the report gets not_found; only the entity report for now (invalid_input otherwise); a decision that also closed a report the reader is a party to is left out; not audited.';

-- The report page shows the resolution reason, which the decision shared with every report it closed.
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
  return jsonb_build_object(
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
            order by x.created_at limit 20) as o), '[]'::jsonb));
end;
$function$;
revoke all on function public.admin_get_report(uuid) from public, anon, service_role;
grant execute on function public.admin_get_report(uuid) to authenticated;
comment on function public.admin_get_report(uuid) is
  'One report with its frozen evidence snapshot and the target''s history (06 §9.3): moderator or admin with MFA; every call is audited report.view; a party to the report gets not_found; the reason of a decision that also closed a report the reader is a party to is null.';
