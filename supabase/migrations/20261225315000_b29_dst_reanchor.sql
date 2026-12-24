-- B29 (design 03 §1.5, §3.8, §6, DL-6; 09 RU-DST): the nightly dst-reanchor job. Lebanon has changed its clock-change
-- dates at short notice; when the zone's rules change, an occurrence already made keeps its old instant and so leaves
-- at the wrong wall time. The job puts it back.

-- The wall time each series occurrence was made at, or last given by an edit. The job reads this, not the series'
-- template: a driver's own time for one date, and an occurrence made before a series edit, keep their own time.
-- Server only, and gone with its trip.
create table private.series_trip_times (
  trip_id uuid primary key references public.trips (id) on delete cascade,
  local_departure timestamp not null,
  local_latest_arrival timestamp
);
comment on table private.series_trip_times is
  'B29, 03 §1.5: the Beirut wall time of each series occurrence, what dst-reanchor keeps it at.';
alter table private.series_trip_times enable row level security;
revoke all on table private.series_trip_times from public, anon, authenticated, service_role;

-- A new occurrence is anchored at the wall time its instants read as now.
create function private.anchor_series_trip() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into private.series_trip_times (trip_id, local_departure, local_latest_arrival)
  values (new.id, new.departure_at at time zone 'Asia/Beirut', new.latest_arrival_at at time zone 'Asia/Beirut');
  return null;
end;
$$;
revoke all on function private.anchor_series_trip() from public, anon, authenticated, service_role;
create trigger trips_anchor_insert after insert on public.trips
  for each row when (new.series_id is not null) execute function private.anchor_series_trip();

-- An edit that changes a time re-anchors both, as the driver saw them when confirming: one side kept at the old wall
-- time could put the latest arrival before the arrival, or the departure after it. An update that rewrites the times
-- unchanged (as update_trip_core does) must not adopt instants the rules have since moved: the trigger's WHEN.
create function private.reanchor_series_trip() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update private.series_trip_times as a
  set local_departure = new.departure_at at time zone 'Asia/Beirut',
    local_latest_arrival = new.latest_arrival_at at time zone 'Asia/Beirut'
  where a.trip_id = new.id;
  return null;
end;
$$;
revoke all on function private.reanchor_series_trip() from public, anon, authenticated, service_role;
create trigger trips_anchor_update after update of departure_at, latest_arrival_at on public.trips
  for each row when (new.series_id is not null and (new.departure_at is distinct from old.departure_at
    or new.latest_arrival_at is distinct from old.latest_arrival_at))
  execute function private.reanchor_series_trip();

-- The occurrences made before this migration, anchored by the rules in force when it runs.
insert into private.series_trip_times (trip_id, local_departure, local_latest_arrival)
select t.id, t.departure_at at time zone 'Asia/Beirut', t.latest_arrival_at at time zone 'Asia/Beirut'
from public.trips as t where t.series_id is not null;

-- 03 §6 dst-reanchor (nightly), and by hand after a Postgres upgrade (03 §1.5): each scheduled occurrence whose wall
-- time is still to come and no longer matches its instants moves back to it, as a system edit (03 §3.8 steps 1 to
-- 4): the next edit_seq and route version, the stops and pickup promises moved by the same amount, the seats free to
-- cancel until the departure, the pending requests' expiry computed again, one trip_changes row, and trip.edited to
-- each passenger and requester (one push a member for the whole run, DL-17). Each occurrence runs in its own block:
-- one the driver's other trips refuse (trips_no_overlap) is tried again after the others have moved, then left; a
-- move onto a seat of the driver's own is made. The run's job_runs row names each such trip with the SQLSTATE,
-- 'locked' or 'seat_overlap', nothing else. Returns the occurrences moved.
create function private.job_dst_reanchor(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_moved integer := 0;
  v_errors text[] := '{}';
  v_due uuid[];
  v_ids uuid[];
  v_driver uuid;
  v_left uuid[];
  v_left_errors text[];
  v_before integer;
  v_done uuid[] := '{}';
  v_edits jsonb := '[]';
  v_edit jsonb;
  v_id uuid;
  v_trip public.trips;
  v_anchor private.series_trip_times;
  v_dep timestamptz;
  v_latest timestamptz;
  v_shift interval;
  v_planned timestamptz;
  v_window_end timestamptz;
  v_seq integer;
  v_fields jsonb;
  v_shifted jsonb;
  v_changed text;
  v_told uuid[];
  v_uid uuid;
  v_ctx jsonb;
  v_request record;
begin
  insert into private.job_runs (job, started_at) values ('dst-reanchor', pg_catalog.clock_timestamp())
  returning id into v_run;

  select coalesce(array_agg(t.id), '{}') into v_due
  from public.trips as t join private.series_trip_times as a on a.trip_id = t.id
  where t.series_id is not null and t.status = 'scheduled' and (a.local_departure at time zone 'Asia/Beirut') > p_now
    and ((a.local_departure at time zone 'Asia/Beirut') is distinct from t.departure_at
      or (a.local_latest_arrival at time zone 'Asia/Beirut') is distinct from t.latest_arrival_at);

  -- 03 §1.8: every trip first (level 3, ascending id, a job skips a locked one), then their drivers (level 4,
  -- ascending); all are held to the end of the run.
  select coalesce(array_agg(x.id order by x.departure_at, x.id), '{}') into v_ids
  from (select t.id, t.departure_at from public.trips as t where t.id = any (v_due) and t.status = 'scheduled'
    order by t.id for update skip locked) as x;
  select coalesce(array_agg(d.id::text || ': locked'), '{}') into v_errors
  from unnest(v_due) as d (id) where not d.id = any (v_ids);
  for v_driver in select distinct t.driver_id from public.trips as t where t.id = any (v_ids) order by 1 loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_driver));
  end loop;

  -- A driver's occurrences all move the same way, so one can sit where the next still is: pass again over what was
  -- refused for as long as a pass moves something.
  loop
    v_left := '{}';
    v_left_errors := '{}';
    v_before := v_moved;
    foreach v_id in array v_ids loop
      begin
        select * into strict v_trip from public.trips as t where t.id = v_id;
        select * into strict v_anchor from private.series_trip_times as a where a.trip_id = v_id;
        v_dep := v_anchor.local_departure at time zone 'Asia/Beirut';
        v_latest := v_anchor.local_latest_arrival at time zone 'Asia/Beirut';
        continue when v_dep <= p_now
          or (v_dep = v_trip.departure_at and v_latest is not distinct from v_trip.latest_arrival_at);
        v_shift := v_dep - v_trip.departure_at;
        v_planned := v_trip.planned_arrival_at + v_shift;
        v_window_end := coalesce(v_latest, v_planned, v_dep + interval '2 hours') + interval '30 minutes';

        v_fields := '{}';
        if v_dep <> v_trip.departure_at then
          v_fields := v_fields || jsonb_build_object('departure_at', jsonb_build_array(v_trip.departure_at, v_dep));
        end if;
        if v_latest is distinct from v_trip.latest_arrival_at then
          v_fields := v_fields
            || jsonb_build_object('latest_arrival_at', jsonb_build_array(v_trip.latest_arrival_at, v_latest));
        end if;
        select string_agg(k, ',' order by k) into v_changed from jsonb_object_keys(v_fields) as k;
        v_seq := v_trip.edit_seq + 1;

        -- A quote made before the move names the old instants, so the route version moves too (03 §3.7).
        update public.trips as t
        set departure_at = v_dep, latest_arrival_at = v_latest, planned_arrival_at = v_planned,
          window_end_at = v_window_end, edit_seq = v_seq, route_version = t.route_version + 1, updated_at = p_now
        where t.id = v_id
        returning * into v_trip;

        v_told := '{}';
        for v_request in
          select r.id, r.passenger_id, r.created_at from public.ride_requests as r
          where r.trip_id = v_id and r.status = 'pending' and r.expires_at > p_now
          order by r.id for update
        loop
          update public.ride_requests as r set expires_at = least(
              v_dep - make_interval(mins => (private.setting('request.expiry_before_departure') #>> '{}')::integer),
              v_request.created_at + make_interval(hours => (private.setting('request.ttl') #>> '{}')::integer))
          where r.id = v_request.id;
          if exists (select 1 from public.ride_requests as r where r.id = v_request.id and r.expires_at <= p_now) then
            perform private.expire_request(v_request.id, p_now);
            continue;
          end if;
          if v_request.passenger_id is not null then
            v_told := v_told || v_request.passenger_id;
          end if;
        end loop;
        perform 1 from public.bookings as b where b.trip_id = v_id and b.status in ('confirmed', 'boarded')
        order by b.id for update;
        for v_uid in
          update public.bookings as b set free_cancel_until = v_dep, updated_at = p_now
          where b.trip_id = v_id and b.status in ('confirmed', 'boarded')
          returning b.passenger_id
        loop
          if v_uid is not null and not v_uid = any (v_told) then
            v_told := v_told || v_uid;
          end if;
        end loop;

        -- The pickups (drop-offs) the move takes past route.shift_notify_threshold_s, by booking (DL-3).
        select coalesce(jsonb_agg(jsonb_build_object('booking_id', s.booking_id,
            'shift_s', extract(epoch from v_shift)::integer) order by s.seq), '[]')
          into v_shifted
        from public.trip_stops as s
        join public.bookings as b on b.id = s.booking_id and b.status in ('confirmed', 'boarded')
        where s.trip_id = v_id and s.kind in ('pickup', 'dropoff') and s.planned_eta_at is not null
          and abs(extract(epoch from v_shift)) > (private.setting('route.shift_notify_threshold_s') #>> '{}')::integer;
        update public.trip_stops as s
        set planned_eta_at = s.planned_eta_at + v_shift, promised_at = s.promised_at + v_shift
        where s.trip_id = v_id and s.status <> 'removed';

        insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields, shifted_stops, created_at)
        values (v_id, v_seq, null, 'system', v_fields, v_shifted, pg_catalog.clock_timestamp());

        v_ctx := jsonb_build_object('trip_id', v_id, 'campus_id', v_trip.campus_id, 'direction', v_trip.direction,
          'edit_seq', v_seq, 'changed', v_changed);
        foreach v_uid in array v_told loop
          perform private.emit('trip.edited', v_uid, v_ctx, 'trip.edited:' || v_id::text || ':' || v_seq::text || ':'
            || v_uid::text, p_push_key => 'dst-reanchor:' || v_run::text || ':' || v_uid::text);
        end loop;
        perform private.broadcast('trip:' || v_id::text, 'trip.updated',
          jsonb_build_object('trip_id', v_id, 'edit_seq', v_seq, 'route_version', v_trip.route_version));
        v_moved := v_moved + 1;
        v_done := v_done || v_id;
        v_edits := v_edits || jsonb_build_object('id', v_id, 'edit_seq', v_seq, 'changed', v_changed);
      exception
        when exclusion_violation then
          v_left := v_left || v_id;
          v_left_errors := v_left_errors || (v_id::text || ': ' || sqlstate);
        when others then
          v_errors := v_errors || (v_id::text || ': ' || sqlstate);
      end;
    end loop;
    exit when cardinality(v_left) = 0 or v_moved = v_before;
      v_ids := v_left;
  end loop;
  v_errors := v_errors || v_left_errors;

  -- The wall time is the promise, so a move is made even onto a seat the driver holds; the run names it. Read once
  -- every move is made, or a trip still to move would look like an overlap.
  select v_errors || coalesce(array_agg(t.id::text || ': seat_overlap' order by t.id), '{}') into v_errors
  from public.trips as t
  where t.id = any (v_done) and private.user_has_overlap(t.driver_id, t.departure_at, t.window_end_at, t.id);
  -- The audit rows last (03 §3.8 step 1): the chain's one lock lasts to the end of the transaction, so taking it
  -- while trips are still to be worked could cross a member's call that holds a request and waits to audit.
  for v_edit in select e.x from jsonb_array_elements(v_edits) as e (x) loop
    perform private.audit(null, 'trip.edit', 'trip', v_edit ->> 'id',
      jsonb_build_object('edit_seq', (v_edit ->> 'edit_seq')::integer, 'changed', v_edit ->> 'changed'));
  end loop;

  -- Only the whole entries that fit the column's 1000 characters: a long list must not undo the run, and half a
  -- trip id reads to private.no_personal_data as a phone number.
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_moved,
    error = (select string_agg(x.entry, '; ' order by x.n)
      from (select u.entry, u.n, sum(length(u.entry) + 2) over (order by u.n) as used
        from unnest(v_errors) with ordinality as u (entry, n)) as x
      where x.used <= 1000)
  where r.id = v_run;
  return v_moved;
end;
$$;
revoke all on function private.job_dst_reanchor(timestamptz) from public, anon, authenticated, service_role;

-- 03 §6: nightly at 01:45, UTC.
select cron.schedule('dst-reanchor', '45 1 * * *', 'select private.job_dst_reanchor(now())');
