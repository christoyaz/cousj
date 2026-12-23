-- B29 (design 02 job_runs, 03 §3.2): job_runs.error is capped at 1000 characters. The job joined one
-- "<series>: <SQLSTATE>" entry per failing series uncut, so about 20 of them broke the check, and the whole run
-- (the good series' dates too) rolled back. Only the final update changes: the first 20 entries whole (898
-- characters at most; a uuid cut in half could also read as a phone number to no_personal_data), then a count.
create or replace function private.job_materialise_series(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_made integer := 0;
  v_errors text[] := '{}';
  v_series public.trip_series;
begin
  insert into private.job_runs (job, started_at) values ('materialise-series', pg_catalog.clock_timestamp())
  returning id into v_run;

  -- SE-4: ends_on has passed (03 §3.2); the standing bookings end with B37.
  update public.trip_series as s set status = 'ended', paused_until = null, ended_at = p_now
  where s.status in ('active', 'paused') and s.ends_on < (p_now at time zone s.tz)::date;

  for v_series in
    select * from public.trip_series as s
    where s.status = 'active'
       or (s.status = 'paused' and s.paused_until is not null and s.paused_until <= (p_now at time zone s.tz)::date)
    -- Review round 1 (Opus): the drivers' advisory locks are taken in ascending driver id (03 §1.8), as
    -- accept_ride_request takes its two, so the job and an accept never wait on each other in a cycle.
    order by s.driver_id, s.id
    for update skip locked
  loop
    begin
      if v_series.status = 'paused' then
        update public.trip_series as s set status = 'active', paused_until = null where s.id = v_series.id; -- SE-3
      end if;
      v_made := v_made + cardinality(private.materialise_series(v_series.id, p_now));
    exception when others then
      v_errors := v_errors || (v_series.id::text || ': ' || sqlstate);
    end;
  end loop;

  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_made,
    error = nullif(array_to_string(v_errors[1:20], '; '), '')
      || case when cardinality(v_errors) > 20 then '; +' || (cardinality(v_errors) - 20) || ' more' else '' end
  where r.id = v_run;
  return v_made;
end;
$$;
revoke all on function private.job_materialise_series(timestamptz) from public, anon, authenticated, service_role;
