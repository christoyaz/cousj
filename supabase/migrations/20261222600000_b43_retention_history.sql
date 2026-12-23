-- B43 part 7c (design 02 §10.1; 08 §20.7; T-RET-01): 12 months after a trip ends, its member ids come off the trip,
-- its bookings and its requests, and its stops and change history are deleted. The rows stay for the figures.
-- Trip end is 02 §10.1's coalesce(completed_at, arrived_at, cancelled_at, window_end_at), twelve Beirut calendar
-- months before p_now. A trip is left whole while it or a seat on it is not finished, or while an open contest or an
-- open report names it or a seat on it: the people in it must stay known until staff decide.

create function private.job_pseudonymise_history(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cutoff timestamptz := ((p_now at time zone 'Asia/Beirut') - interval '12 months') at time zone 'Asia/Beirut';
  v_due uuid[];
begin
  select coalesce(array_agg(d.id), '{}') into v_due from (
    select t.id from public.trips as t
    where t.status in ('completed', 'cancelled', 'lapsed')
      and coalesce(t.completed_at, t.arrived_at, t.cancelled_at, t.window_end_at) <= v_cutoff
      -- something is left to take off, so a second run finds nothing
      and (t.driver_id is not null
        or exists (select 1 from public.trip_stops as s where s.trip_id = t.id)
        or exists (select 1 from public.bookings as b
                   where b.trip_id = t.id and (b.passenger_id is not null or b.driver_id is not null))
        or exists (select 1 from public.ride_requests as q
                   where q.trip_id = t.id and (q.passenger_id is not null or q.driver_id is not null)))
      and not exists (select 1 from public.bookings as b
        where b.trip_id = t.id and b.status not in ('completed', 'no_show', 'driver_no_show',
          'cancelled_by_passenger', 'cancelled_by_driver', 'cancelled_by_system'))
      and not exists (select 1 from public.ride_requests as q where q.trip_id = t.id and q.status = 'pending')
      and not exists (select 1 from public.disputes as d where d.trip_id = t.id and d.status = 'open')
      and not exists (select 1 from public.reports as r
        where r.status in ('open', 'in_review', 'escalated')
          and (r.trip_id = t.id
            or r.booking_id in (select b.id from public.bookings as b where b.trip_id = t.id)))
    order by t.id
    for update of t skip locked
  ) as d;

  update public.ride_requests as q set passenger_id = null, driver_id = null where q.trip_id = any (v_due);
  update public.bookings as b set passenger_id = null, driver_id = null where b.trip_id = any (v_due);
  delete from public.trip_stops as s where s.trip_id = any (v_due);
  -- trip_changes is append-only except for the retention job (private.forbid_update_delete).
  perform set_config('cousj.retention_job', 'on', true);
  delete from public.trip_changes as c where c.trip_id = any (v_due);
  perform set_config('cousj.retention_job', '', true);
  update public.trips as t set driver_id = null where t.id = any (v_due);
  delete from public.trip_series_exceptions as e
  where e.local_date <= (v_cutoff at time zone 'Asia/Beirut')::date;
  return cardinality(v_due);
end;
$$;
revoke all on function private.job_pseudonymise_history(timestamptz) from public, anon, authenticated, service_role;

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
