-- B36 part 5c follow-up (PC manager's review of #1095): the retry job only knows that a wake was queued, never what the
-- function answered (pg_net's answer does not reach job_runs), so a function that always refuses (403, 500) would look
-- healthy. A trip that needs a recompute and is still in the candidates after an hour of wakes is the sign: when every
-- route-retry run of the last hour sent a wake (and this one does too), the run records `backlog` (the wake is still
-- sent), which ops-health counts as a failed run. It also fires while OSRM is down for an hour or a dataset refresh
-- covers more than the sweep's 20 trips a wake can clear: both are worth a look too.
-- replaces: private.job_route_retry 20261225347200
create or replace function private.job_route_retry(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_rows integer := 0;
  v_error text;
  v_runs integer;
  v_woken integer;
begin
  insert into private.job_runs (job, started_at) values ('route-retry', pg_catalog.clock_timestamp())
  returning id into v_run;
  begin
    if jsonb_array_length(private.recompute_candidates(p_now, 1)) > 0 then
      if private.call_function('trip-quote') is null then
        v_error := 'wake: not_configured';
      else
        v_rows := 1;
        -- The runs of the last 65 minutes before this one (one every ten, so six when the job ran every time).
        select count(*), count(*) filter (where r.rows = 1) into v_runs, v_woken
        from private.job_runs as r
        where r.job = 'route-retry' and r.id <> v_run and r.finished_at is not null
          and r.started_at > p_now - interval '65 minutes' and r.started_at <= p_now;
        if v_runs >= 5 and v_woken = v_runs then
          v_error := 'backlog';
        end if;
      end if;
    end if;
  exception when others then
    v_error := 'wake: ' || sqlstate;
  end;
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_rows, error = v_error
  where r.id = v_run;
  return v_rows;
end;
$$;
revoke all on function private.job_route_retry(timestamptz) from public, anon, authenticated, service_role;
comment on function private.job_route_retry(timestamptz) is
  'B36 part 5c, 04 §3.3.4: wakes trip-quote''s recompute sweep when a future trip''s route is stale, estimated or on an old OSRM dataset; a wake that cannot be queued is `wake: not_configured` in job_runs, and a wake in every run of the last hour is `backlog`.';
