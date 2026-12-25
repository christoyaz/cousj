-- B43 part 7c (design 02 §10.1; 08 §20.7; T-RET-01): 12 months after a trip ends, its member ids come off the trip,
-- its bookings and its requests, and its stops and change history are deleted. The rows stay for the figures.
-- Trip end is 02 §10.1's coalesce(completed_at, arrived_at, cancelled_at, window_end_at), twelve Beirut calendar
-- months before p_now. A trip is left whole while it, a seat or a request on it is not finished, or while any report
-- or contest row, open or closed, names it or a seat: the guards that keep staff off their own cases (06 R-11) read
-- the trip's ids, so they stay until the moderation retention deletes the case. series_id goes too: its series names
-- the driver. The count returned is of trips; old series exceptions deleted with them are not counted.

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
      and (t.driver_id is not null or t.series_id is not null
        or exists (select 1 from public.trip_stops as s where s.trip_id = t.id)
        or exists (select 1 from public.bookings as b
                   where b.trip_id = t.id and (b.passenger_id is not null or b.driver_id is not null))
        or exists (select 1 from public.ride_requests as q
                   where q.trip_id = t.id and (q.passenger_id is not null or q.driver_id is not null)))
      and not exists (select 1 from public.bookings as b
        where b.trip_id = t.id and b.status not in ('completed', 'no_show', 'driver_no_show',
          'cancelled_by_passenger', 'cancelled_by_driver', 'cancelled_by_system'))
      and not exists (select 1 from public.ride_requests as q where q.trip_id = t.id and q.status = 'pending')
      and not exists (select 1 from public.disputes as d where d.trip_id = t.id)
      and not exists (select 1 from public.reports as r
        where r.trip_id = t.id or r.booking_id in (select b.id from public.bookings as b where b.trip_id = t.id))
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
  update public.trips as t set driver_id = null, series_id = null where t.id = any (v_due);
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

-- A trip with no driver (pseudonymised here, or a deleted account's) made v_driver null, which skipped the
-- "is this caller linked to the trip" check. As 20261222090000 but for that one line.
create or replace function public.get_trip_wrap_up(p_trip_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.trips;
  v_found boolean;
  v_driver boolean;
  v_own public.bookings;
  v_mark public.reliability_events;
begin
  perform private.assert_active_member(v_uid);
  select * into v from public.trips as t where t.id = p_trip_id;
  v_found := found;
  v_driver := v_found and v.driver_id is not distinct from v_uid;
  if v_found and not v_driver then
    -- bookings_live_key allows one confirmed or boarded seat per trip; the newest seat wins, as get_trip's does.
    select * into v_own from public.bookings as b
    where b.trip_id = p_trip_id and b.passenger_id = v_uid
      and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
    order by b.confirmed_at desc, b.id limit 1;
  end if;
  if not v_found or (not v_driver and (v_own.id is null or private.is_blocked_between(v_uid, v.driver_id))) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  if v.status not in ('in_progress', 'arrived', 'completed') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status, 'allowed', array['in_progress', 'arrived', 'completed'])::text,
      hint = 'errors.invalid_state';
  end if;
  select * into v_mark from public.reliability_events as r
  where r.trip_id = v.id and r.kind = 'late_arrival' and r.status <> 'voided';
  return jsonb_build_object(
    'trip_id', v.id,
    'trip_status', v.status,
    'arrived_at', v.arrived_at,
    'bookings', coalesce((
      select jsonb_agg(y.j order by y.seq nulls last, y.confirmed_at, y.id)
      from (
        select b.id, b.confirmed_at, s.seq,
          jsonb_build_object('booking_id', b.id, 'status', b.status,
            'arrival', case when b.completed_at is not null then jsonb_build_object('at', b.completed_at,
              'source', b.arrival_source) end,
            'late', case when b.late_by_s is not null then jsonb_build_object(
              'minutes', pg_catalog.ceil(b.late_by_s / 60.0)::integer, 'mark', v_mark.id is not null,
              'contest_until', v_mark.contest_until, 'mark_status', v_mark.status) end,
            'no_show', (select jsonb_build_object('by', m.role, 'at', m.created_at, 'contest_until', m.contest_until,
                'status', m.status)
              from public.reliability_events as m
              where m.booking_id = b.id and m.kind = 'no_show' order by m.id desc limit 1))
          || case when v_driver then jsonb_build_object('rider', private.person(v_uid, b.passenger_id))
                  else '{}'::jsonb end as j
        from public.bookings as b
        left join public.trip_stops as s on s.id = b.pickup_stop_id
        where b.trip_id = v.id
          and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
          and ((v_driver and private.person(v_uid, b.passenger_id) is not null) or b.id = v_own.id)
      ) as y), '[]'));
end;
$$;
revoke all on function public.get_trip_wrap_up(uuid) from public, anon, service_role;
grant execute on function public.get_trip_wrap_up(uuid) to authenticated;
comment on function public.get_trip_wrap_up(uuid) is
  'The trip day''s end for its driver or a seated passenger: arrivals, late and no-show marks (03 §3.10).';
