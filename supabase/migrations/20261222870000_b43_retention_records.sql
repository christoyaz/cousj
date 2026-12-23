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
