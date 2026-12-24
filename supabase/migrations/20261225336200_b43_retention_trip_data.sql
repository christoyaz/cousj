-- B43 part 7d (design 02 §10.1; 08 §20.4, §20.7; T-RET-01): three more steps of private.job_privacy_retention.
-- Trip end is 02 §10.1's coalesce(completed_at, arrived_at, cancelled_at, window_end_at). Periods are counted in
-- hours, so nothing depends on the session time zone. series_bookings (B37) has its own step, job_retention_standing_seats,
-- which this job also runs. admin_list_audit (06 §9.11) hides a safety cancel from an admin who asked to ride or held a
-- weekly seat by reading those rows, so a request or an ended series of a safety-cancelled trip waits until the 12-month
-- job has taken the trip's driver off (the list then hides it from every admin but the one who cancelled).

create function private.job_retention_locations(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_due uuid[];
  v_rows integer := 0;
  v_n integer;
begin
  -- Trips that are over. One still 'arrived' (an open case keeps it from completing) loses its points like any other.
  select coalesce(array_agg(t.id), '{}') into v_due from public.trips as t
  where t.status in ('arrived', 'completed', 'cancelled', 'lapsed')
    and coalesce(t.completed_at, t.arrived_at, t.cancelled_at, t.window_end_at) <= p_now - interval '720 hours';
  update public.trip_stops as s set point = null where s.trip_id = any (v_due) and s.point is not null;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  update public.ride_requests as q set pickup_point = null
  where q.trip_id = any (v_due) and q.pickup_point is not null;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  update public.trips as t
  set route_line = null, home_pin = null
  where t.id = any (v_due) and (t.route_line is not null or t.home_pin is not null);
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  delete from private.route_quotes as q where q.created_at <= p_now - interval '24 hours';
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  delete from private.route_cache as c where not c.pinned and c.last_used_at <= p_now - interval '720 hours';
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  -- A pending invite must keep its passenger request (ride_requests CHECK); it expires before the next run.
  delete from public.passenger_requests as p
  where p.needed_at <= p_now - interval '168 hours'
    and not exists (select 1 from public.ride_requests as q
      where q.passenger_request_id = p.id and q.status = 'pending');
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  delete from public.trip_series as s where s.status = 'ended' and s.ended_at <= p_now - interval '720 hours'
    and not exists (select 1 from public.trips as t join private.audit_log as a
      on a.action = 'trip.security_cancel' and a.entity_id = t.id::text
      where t.series_id = s.id and t.driver_id is not null);
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  return v_rows;
end;
$$;
revoke all on function private.job_retention_locations(timestamptz) from public, anon, authenticated, service_role;

-- A declined request keeps a new one between the two away (request.decline_cooldown_days), and is deleted after 30
-- days, so the cool-down cannot be longer (a stored value is kept or lowered; the version is not moved).
update public.app_settings
set value_schema = value_schema || '{"maximum":30}'::jsonb,
    value = to_jsonb(least((value #>> '{}')::integer, 30))
where key = 'request.decline_cooldown_days';

create function private.job_retention_requests(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_n integer;
begin
  -- updated_at is no use here: the other steps touch these rows.
  delete from public.ride_requests as q
  where q.status in ('declined', 'withdrawn', 'expired', 'cancelled')
    and coalesce(q.decided_at, q.expires_at) <= p_now - interval '720 hours'
    and not exists (select 1 from public.trips as t join private.audit_log as a
      on a.action = 'trip.security_cancel' and a.entity_id = t.id::text
      where t.id = q.trip_id and t.driver_id is not null);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function private.job_retention_requests(timestamptz) from public, anon, authenticated, service_role;

create function private.job_retention_trip_events(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_due uuid[];
  v_rows integer := 0;
  v_n integer;
begin
  select coalesce(array_agg(t.id), '{}') into v_due from public.trips as t
  where coalesce(t.completed_at, t.arrived_at, t.cancelled_at, t.window_end_at) <= p_now - interval '720 hours'
    and t.status not in ('boarding', 'in_progress')
    and not exists (select 1 from public.disputes as d where d.trip_id = t.id and d.status = 'open')
    and not exists (select 1 from public.reports as r
      where r.status in ('open', 'in_review', 'escalated')
        and (r.trip_id = t.id
          or r.booking_id in (select b.id from public.bookings as b where b.trip_id = t.id)));
  delete from public.live_sessions as l where l.trip_id = any (v_due);
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  -- arrival_events is append-only except for the retention job (private.forbid_update_delete).
  perform set_config('cousj.retention_job', 'on', true);
  delete from public.arrival_events as a where a.trip_id = any (v_due);
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  perform set_config('cousj.retention_job', '', true);
  return v_rows;
end;
$$;
revoke all on function private.job_retention_trip_events(timestamptz) from public, anon, authenticated, service_role;

-- From 20261225333000's text; only the new blocks are added.
-- replaces: private.job_privacy_retention 20261225333000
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
    v_step := private.job_retention_consents(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_consents: ' || sqlstate);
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
    v_step := private.job_retention_standing_seats(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_standing_seats: ' || sqlstate);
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
