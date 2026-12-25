-- B36 part 5c follow-up (PC manager's review of #1095): the retry job only knows that a wake was queued, never what the
-- function answered (pg_net's answer does not reach job_runs), so a function that always refuses (403, 500) would look
-- healthy. The sign is a STALE route (a removed stop) that is still a candidate after an hour of wakes: a wake normally
-- clears a stale route, even with OSRM down (the straight-line estimate replaces it, 04 §3.7). So the run says what it
-- woke for in `rows`: 1 = a wake for estimated routes or an old dataset only (these wait for OSRM, so they can stay
-- candidates for as long as OSRM is missing, as on a host with no routing engine), 2 = a wake with a stale route among
-- the candidates that has been stale for over an hour and has no recompute quote stored in the last hour (such a quote
-- shows the function answered, so a trip whose estimate keeps being dropped by the apply is not a refusing function).
-- A stop removed just now is a 1, so six different trips in six runs raise nothing. When this run is a 2 and each of the earlier runs of the last hour (at least five) was a 2, the run
-- records `backlog` (the wake is still sent), which ops-health counts as a failed run.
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
  v_candidates jsonb;
  v_stale boolean;
begin
  insert into private.job_runs (job, started_at) values ('route-retry', pg_catalog.clock_timestamp())
  returning id into v_run;
  begin
    v_candidates := private.recompute_candidates(p_now, 20);
    if jsonb_array_length(v_candidates) > 0 then
      if private.call_function('trip-quote') is null then
        v_error := 'wake: not_configured';
      else
        select exists (select 1 from public.trips as t
          where t.id in (select c::uuid from jsonb_array_elements_text(v_candidates) as c) and t.route_status = 'stale'
            -- Stuck for over an hour, not a stop removed just now (six different trips in six runs raise nothing).
            and t.updated_at <= p_now - interval '1 hour'
            -- A recompute quote stored for this route in the last hour proves the function answered; the apply that
            -- drops it (an estimate over a promise or an overlap) is the trip's own matter, not a refusing function.
            and not exists (select 1 from private.route_quotes as q
              where q.trip_id = t.id and q.mode = 'recompute' and q.route_version = t.route_version
                and q.created_at > p_now - interval '1 hour'))
        into v_stale;
        if v_stale then
          -- The finished runs of the 65 minutes before p_now (one every ten, so six when the job ran every time).
          select count(*), count(*) filter (where r.rows = 2) into v_runs, v_woken
          from private.job_runs as r
          where r.job = 'route-retry' and r.id <> v_run and r.finished_at is not null
            and r.started_at > p_now - interval '65 minutes' and r.started_at <= p_now;
          if v_runs >= 5 and v_woken = v_runs then
            v_error := 'backlog';
          end if;
        end if;
        -- Last, so a fault above leaves rows at 0: the wake queued in this block is rolled back with it.
        v_rows := case when v_stale then 2 else 1 end;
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
  'B36 part 5c, 04 §3.3.4: returns 0 (nothing to wake for), 1 (a wake queued for estimated or old-dataset routes) or 2 (a wake queued with a stale route among them); wakes trip-quote''s recompute sweep when a future trip''s route is stale, estimated or on an old OSRM dataset; a wake that cannot be queued is `wake: not_configured` in job_runs, and a wake for a stale route that stays for over an hour, with no recompute quote stored in it, in every run of the last hour is `backlog`.';
