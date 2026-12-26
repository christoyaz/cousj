-- B39 (design 08 §9.4; 06 §9.3): a report the system filed itself has no reporter and is marked in its evidence.
-- The two report reads now say so (`automatic`), so the console never shows it as filed by a deleted member.
-- Only that key is new in each function; the grants and comments are restated as they were.
-- replaces: public.admin_list_reports 20261217225000
-- replaces: public.admin_get_report 20261225328000

create or replace function public.admin_list_reports(
  p_filter jsonb default '{}'::jsonb,
  p_cursor text default null,
  p_limit integer default 25
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_filter constant jsonb := coalesce(p_filter, '{}'::jsonb);
  v_default_status constant public.report_status[] := array['open', 'in_review', 'escalated']::public.report_status[];
  v_statuses public.report_status[] := v_default_status;
  v_escalated text := 'any';
  v_category public.report_category;
  v_source public.report_source;
  v_assigned text := 'any';
  v_limit integer;
  v_key text;
  v_item jsonb;
  v_cursor jsonb;
  v_c_rank integer;
  v_c_at timestamptz;
  v_c_id uuid;
  v_rows jsonb;
  v_last jsonb;
  v_next text;
begin
  -- The filter.
  if jsonb_typeof(v_filter) <> 'object' then
    perform private.invalid_input('filter', 'object');
  end if;
  for v_key in select jsonb_object_keys(v_filter) loop
    if not (v_key = any (array['status', 'escalated', 'category', 'source', 'assigned'])) then
      perform private.invalid_input('filter', 'key');
    end if;
  end loop;
  if v_filter ? 'status' then
    if jsonb_typeof(v_filter -> 'status') <> 'array' or jsonb_array_length(v_filter -> 'status') = 0 then
      perform private.invalid_input('status', 'array');
    end if;
    v_statuses := '{}';
    for v_item in select e from jsonb_array_elements(v_filter -> 'status') as t (e) loop
      if jsonb_typeof(v_item) <> 'string' or not ((v_item #>> '{}') = any (enum_range(null::public.report_status)::text[])) then
        perform private.invalid_input('status', 'enum');
      end if;
      v_statuses := v_statuses || (v_item #>> '{}')::public.report_status;
    end loop;
  end if;
  if v_filter ? 'escalated' then
    if jsonb_typeof(v_filter -> 'escalated') <> 'string' or not ((v_filter ->> 'escalated') = any (array['yes', 'no', 'any'])) then
      perform private.invalid_input('escalated', 'enum');
    end if;
    v_escalated := v_filter ->> 'escalated';
  end if;
  if v_filter ? 'category' then
    if jsonb_typeof(v_filter -> 'category') <> 'string'
       or not ((v_filter ->> 'category') = any (enum_range(null::public.report_category)::text[])) then
      perform private.invalid_input('category', 'enum');
    end if;
    v_category := (v_filter ->> 'category')::public.report_category;
  end if;
  if v_filter ? 'source' then
    if jsonb_typeof(v_filter -> 'source') <> 'string'
       or not ((v_filter ->> 'source') = any (enum_range(null::public.report_source)::text[])) then
      perform private.invalid_input('source', 'enum');
    end if;
    v_source := (v_filter ->> 'source')::public.report_source;
  end if;
  if v_filter ? 'assigned' then
    if jsonb_typeof(v_filter -> 'assigned') <> 'string' or not ((v_filter ->> 'assigned') = any (array['me', 'unassigned', 'any'])) then
      perform private.invalid_input('assigned', 'enum');
    end if;
    v_assigned := v_filter ->> 'assigned';
  end if;

  -- The limit.
  v_limit := coalesce(p_limit, 25);
  if v_limit < 1 then
    perform private.invalid_input('limit', 'range');
  end if;
  v_limit := least(v_limit, 100);

  -- The cursor: base64 of {"e", "c", "i"}. Anything else is refused.
  if p_cursor is not null then
    begin
      v_cursor := convert_from(decode(p_cursor, 'base64'), 'UTF8')::jsonb;
      v_c_rank := (v_cursor ->> 'e')::integer;
      v_c_at := (v_cursor ->> 'c')::timestamptz;
      v_c_id := (v_cursor ->> 'i')::uuid;
    exception when others then
      v_c_rank := null;
    end;
    if v_c_rank is null or v_c_rank not in (0, 1) or v_c_at is null or v_c_id is null then
      perform private.invalid_input('cursor', 'format');
    end if;
  end if;

  -- One more row than the limit says whether another page exists.
  select coalesce(jsonb_agg(x.dto order by x.rank, x.created_at, x.id), '[]'::jsonb) into v_rows
  from (
    select r.id, r.created_at, case when r.status = 'escalated' then 0 else 1 end as rank,
      jsonb_build_object(
        'id', r.id, 'target_kind', r.target_kind, 'category', r.category, 'source', r.source, 'status', r.status,
        'escalated', r.status = 'escalated', 'created_at', r.created_at,
        'automatic', coalesce(r.reporter_id is null and r.evidence -> 'automatic' = 'true'::jsonb, false),
        'target', case when t.id is not null then jsonb_build_object('user_id', t.id, 'display_name', t.first_name || ' ' || t.last_name) end,
        'reporter', case when rp.id is not null then jsonb_build_object('user_id', rp.id, 'display_name', rp.first_name || ' ' || rp.last_name) end,
        'assigned_to', case when a.id is not null then jsonb_build_object('user_id', a.id, 'display_name', a.first_name || ' ' || a.last_name) end,
        'open_on_target', (select count(*) from public.reports as o
                           where o.target_user_id = r.target_user_id and o.status in ('open', 'in_review', 'escalated')
                             and not private.is_report_party(v_actor, o.reporter_id, o.target_user_id, o.trip_id)),
        '_rank', case when r.status = 'escalated' then 0 else 1 end) as dto
    from public.reports as r
    left join public.profiles as t on t.id = r.target_user_id
    left join public.profiles as rp on rp.id = r.reporter_id
    left join public.profiles as a on a.id = r.assigned_to
    where r.status = any (v_statuses)
      and not private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id)
      and (v_escalated = 'any' or (v_escalated = 'yes') = (r.status = 'escalated'))
      and (v_category is null or r.category = v_category)
      and (v_source is null or r.source = v_source)
      and (v_assigned = 'any' or (v_assigned = 'me' and r.assigned_to = v_actor) or (v_assigned = 'unassigned' and r.assigned_to is null))
      and (p_cursor is null or (case when r.status = 'escalated' then 0 else 1 end, r.created_at, r.id) > (v_c_rank, v_c_at, v_c_id))
    order by case when r.status = 'escalated' then 0 else 1 end, r.created_at, r.id
    limit v_limit + 1
  ) as x;

  if jsonb_array_length(v_rows) > v_limit then
    v_last := v_rows -> (v_limit - 1);
    v_next := translate(encode(convert_to(jsonb_build_object('e', v_last -> '_rank', 'c', v_last -> 'created_at',
      'i', v_last -> 'id')::text, 'UTF8'), 'base64'), E'\n', '');
  end if;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(e - '_rank' order by o) from jsonb_array_elements(v_rows) with ordinality as t (e, o)
                      where o <= v_limit), '[]'::jsonb),
    'next_cursor', v_next);
end;
$$;
revoke all on function public.admin_list_reports(jsonb, text, integer) from public, anon, service_role;
grant execute on function public.admin_list_reports(jsonb, text, integer) to authenticated;
comment on function public.admin_list_reports(jsonb, text, integer) is
  'The report queue (06 §9.3): moderator or admin with MFA; filtered, escalated first then oldest first, keyset cursor, limit capped at 100; labels and chips only, never the note, the evidence or an e-mail.';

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
    'automatic', coalesce(v_report.reporter_id is null and v_report.evidence -> 'automatic' = 'true'::jsonb, false),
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
