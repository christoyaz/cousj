-- B29 (design 02 job_runs): job_runs.error is capped at 1000 characters. Three jobs joined one entry per failing
-- row uncut (materialise-series per series, auto-close per trip, moderation-expiry per member), so a few dozen
-- failures broke the check and the whole run, the good rows too, rolled back. In each, the final update
-- changes: the first 20 entries whole (898 characters at most; a uuid cut in half could also read as a phone
-- number to no_personal_data), then a count. The other jobs write a fixed set of sub-steps.
-- job_materialise_series also takes its series FOR NO KEY UPDATE, as materialise_series does (issue #785).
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
    for no key update skip locked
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

create or replace function private.job_auto_close(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_after constant interval := pg_catalog.make_interval(mins => (private.setting('trip.auto_close_after') #>> '{}')::integer);
  v_run bigint;
  v_trip uuid;
  v_id uuid;
  v_passenger uuid;
  v_closed uuid[];
  v_verify uuid[] := '{}'::uuid[];
  v_rows integer := 0;
  v_errors text[] := '{}'::text[];
begin
  insert into private.job_runs (job, started_at) values ('auto-close', pg_catalog.clock_timestamp())
  returning id into v_run;
  for v_trip in
    select t.id from public.trips as t
    where t.status = 'in_progress' and t.planned_arrival_at + v_after <= p_now
    order by t.planned_arrival_at, t.id
    for update skip locked
  loop
    begin
      v_closed := '{}'::uuid[];
      for v_id, v_passenger in
        select b.id, b.passenger_id from public.bookings as b
        where b.trip_id = v_trip and b.status in ('confirmed', 'boarded')
        order by b.id for update
      loop
        insert into public.arrival_events (trip_id, booking_id, kind, source, received_at)
        values (v_trip, v_id, 'auto_closed', 'cron', p_now);
        perform private.complete_booking(v_id, 'cron', p_now);
        v_closed := v_closed || v_passenger;
      end loop;
      insert into public.arrival_events (trip_id, booking_id, kind, source, received_at)
      values (v_trip, null, 'auto_closed', 'cron', p_now);
      if private.arrive_trip(v_trip, 'cron', p_now) = 'arrived' then
        v_rows := v_rows + 1;
      end if;
      perform private.broadcast('trip:' || v_trip::text, 'trip.updated', (select jsonb_build_object('trip_id', t.id,
        'edit_seq', t.edit_seq, 'route_version', t.route_version) from public.trips as t where t.id = v_trip));
      v_verify := v_verify || v_closed; -- only once this trip's block has succeeded
    exception when others then
      v_errors := v_errors || (v_trip::text || ': ' || sqlstate);
      raise warning 'job_auto_close: trip % skipped (%)', v_trip, sqlstate;
    end;
  end loop;
  perform private.mark_verified_all(v_verify, p_now);
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_rows,
    error = nullif(array_to_string(v_errors[1:20], '; '), '')
      || case when cardinality(v_errors) > 20 then '; +' || (cardinality(v_errors) - 20) || ' more' else '' end
  where r.id = v_run;
  return v_rows;
end;
$$;
revoke all on function private.job_auto_close(timestamptz) from public, anon, authenticated, service_role;

create or replace function private.job_moderation_expiry(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_rows integer := 0;
  v_errors text[] := '{}'::text[];
  v_uid uuid;
  v_until timestamptz;
  v_current timestamptz;
  v_status public.account_status;
  v_series integer;
  v_locked integer;
begin
  insert into private.job_runs (job, started_at) values ('moderation-expiry', pg_catalog.clock_timestamp())
  returning id into v_run;
  for v_uid, v_until in
    select pp.user_id, pp.suspended_until from public.profile_private as pp
    where pp.account_status = 'suspended' and pp.suspended_until <= p_now order by pp.user_id
  loop
    begin
      -- 03 §1.8's order, as the apply takes it: the member's profile row, their series, then their user lock. A row an apply
      -- or lift holds is skipped (no row comes back, so the status below is null), as is a user lock that is held, since a
      -- wait there, holding earlier members' locks, could close a cycle with the apply (40P01); the next run takes them.
      select pp.account_status, pp.suspended_until into v_status, v_current from public.profile_private as pp
      where pp.user_id = v_uid for update skip locked;
      -- Re-read under the row lock (03 §1.5): a lift or a new suspension that committed since the scan has changed the row,
      -- and it has told the member itself.
      continue when v_status is distinct from 'suspended' or v_current is distinct from v_until;
      -- The series rows too are skipped when held (materialise_series' end step updates them without taking the profile row
      -- first, so a wait here could close a cycle with it): fewer rows locked than there are means one is held.
      select count(*) into v_series from public.trip_series as s where s.driver_id = v_uid and s.status in ('active', 'paused');
      select count(*) into v_locked from (select 1 from public.trip_series as s
        where s.driver_id = v_uid and s.status in ('active', 'paused') order by s.id for update skip locked) as l;
      continue when v_locked < v_series;
      if not pg_catalog.pg_try_advisory_xact_lock(private.lock_key('user', v_uid)) then
        continue;
      end if;
      perform private.recompute_account_status(v_uid, p_now);
      -- Re-checked under the lock (03 §1.5): a suspension applied meanwhile keeps the account suspended and says nothing.
      if exists (select 1 from public.profile_private as pp where pp.user_id = v_uid and pp.account_status = 'active') then
        -- 03 §6: the series it paused (until the Beirut day after its end, or an earlier date of the member's own) resume
        -- now, as an early lift resumes them; one paused beyond that day is the member's own pause and stays.
        update public.trip_series as s set status = 'active', paused_until = null
        where s.driver_id = v_uid and s.status = 'paused' and s.paused_until <= ((v_until at time zone 'Asia/Beirut')::date + 1);
        perform private.emit('moderation.lifted', v_uid, jsonb_build_object('expired', true),
          'moderation.expired:' || v_uid::text || ':' || floor(extract(epoch from v_until))::bigint::text);
        v_rows := v_rows + 1;
      end if;
    exception when others then
      v_errors := v_errors || ('expire: ' || sqlstate);
    end;
  end loop;
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_rows,
    error = nullif(array_to_string(v_errors[1:20], '; '), '')
      || case when cardinality(v_errors) > 20 then '; +' || (cardinality(v_errors) - 20) || ' more' else '' end
  where r.id = v_run;
  return v_rows;
end;
$$;
revoke all on function private.job_moderation_expiry(timestamptz) from public, anon, authenticated, service_role;
