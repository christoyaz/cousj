-- B37 part 3a (design 03 §3.6 SB-2, SB-3, SB-4): the standing weekly seats follow their series.
--  * private.end_standing_seat: the one place a seat ends (reason, ended_at, the other side told or not).
--  * trip_series.status trigger: paused pauses the series' active standing seats (SB-2); active again resumes the paused
--    ones whose passenger and driver are active members with no block between them (SB-3); ended ends the live ones with
--    the reason series_ended and tells the passenger (SB-4). A trigger, because every path moves a series' status: the
--    driver's pause, resume and end, a suspension that pauses the driver's series, the end-date job, deletion. The
--    caller holds the series row (FOR NO KEY UPDATE) before the status moves, so these writers are serialised.
-- A block is NOT handled here, and public.block_user is not touched: ending the pair's seats inside block_user needs seat
-- locks beside its user locks and deadlocked with the materialiser and with a pause (review round 1). The block already hides
-- the seat from both members (the series_bookings policy and rls_series_member), and the renewal (part 3b) skips the
-- seat of a blocked pair, silently, and the seat stays (hidden by its policy) until the block is lifted.
-- Not here: suspension and ban of a member (their own threads' functions; part 3 follows them once those land), the
-- renewal, the fill, retention, the export, end_series_booking, get_series_booking and the weekly scope of cancel.

create function private.end_standing_seat(p_id uuid, p_reason text, p_now timestamptz, p_tell boolean) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_sb public.series_bookings;
begin
  update public.series_bookings as sb set status = 'ended', ended_at = p_now, ended_reason = p_reason
  where sb.id = p_id and sb.status in ('active', 'paused')
  returning * into v_sb;
  if not found then
    return;
  end if;
  if p_tell and v_sb.passenger_id is not null then
    perform private.emit('series_booking.ended', v_sb.passenger_id,
      jsonb_build_object('series_booking_id', v_sb.id, 'series_id', v_sb.series_id, 'campus_id', s.campus_id,
        'direction', s.direction), 'series_booking.ended:' || v_sb.id::text)
    from public.trip_series as s where s.id = v_sb.series_id;
  end if;
end;
$$;
revoke all on function private.end_standing_seat(uuid, text, timestamptz, boolean) from public, anon, authenticated, service_role;
comment on function private.end_standing_seat(uuid, text, timestamptz, boolean) is
  'B37, 03 SB-4: ends one live standing seat (no-op when ended); p_tell tells the passenger series_booking.ended.';

create function private.trip_series_standing_seats() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- The series row is held by the caller (FOR NO KEY UPDATE, §1.8 level 1), which serialises every writer of this series'
  -- seats (pause, resume, end, accept, a weekly cancel, the job, the deletion of its driver). The seats are locked in one
  -- ascending pass before any is written. No user lock is taken here: callers take theirs in their own order (the pair's
  -- locks in a block, the driver's in the materialiser), and a lock taken late here deadlocked with them (review round 1).
  perform 1 from public.series_bookings as sb
  where sb.series_id = new.id and sb.status in ('active', 'paused') order by sb.id for update of sb;
  if new.status = 'paused' then
    update public.series_bookings as sb set status = 'paused' where sb.series_id = new.id and sb.status = 'active';
  elsif new.status = 'active' and old.status = 'paused' then
    -- Only seats whose two members are active and not blocked come back (a suspended driver's series resumes, its seats wait).
    update public.series_bookings as sb set status = 'active'
    where sb.series_id = new.id and sb.status = 'paused' and sb.passenger_id is not null
      and private.is_active_member(sb.passenger_id) and private.is_active_member(sb.driver_id)
      and not private.is_blocked_between(sb.driver_id, sb.passenger_id);
  elsif new.status = 'ended' then
    for v_id in
      select sb.id from public.series_bookings as sb where sb.series_id = new.id and sb.status in ('active', 'paused')
      order by sb.id
    loop
      perform private.end_standing_seat(v_id, 'series_ended', coalesce(new.ended_at, now()), true);
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function private.trip_series_standing_seats() from public, anon, authenticated, service_role;
create trigger trip_series_standing_seats after update of status on public.trip_series
  for each row when (old.status is distinct from new.status) execute function private.trip_series_standing_seats();

-- 03 §1.8 level 1, review round 2: the end-date step of the hourly job updated every due series in one statement, in scan order, so
-- two due series of a driver could be locked in the opposite order to a deletion that locks a member's series ascending
-- (the new trigger locks each series' seats after it). Each due series is now locked, ascending, one at a time (a series held
-- by someone else is left for the next hour, as the run's own loop below already does with `skip locked`), and ended on its own,
-- which fires the trigger once per series. The rest of the function is main's text (20261217040000).
create or replace function private.job_materialise_series(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_made integer := 0;
  v_errors text[] := '{}';
  v_series public.trip_series;
  v_due uuid;
begin
  insert into private.job_runs (job, started_at) values ('materialise-series', pg_catalog.clock_timestamp())
  returning id into v_run;

  -- SE-4: ends_on has passed (03 §3.2); the standing bookings end with it (the trigger on trip_series.status, B37).
  for v_due in
    select s.id from public.trip_series as s
    where s.status in ('active', 'paused') and s.ends_on < (p_now at time zone s.tz)::date
    order by s.id for no key update skip locked
  loop
    update public.trip_series as s set status = 'ended', paused_until = null, ended_at = p_now where s.id = v_due;
  end loop;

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
    error = nullif(array_to_string(v_errors, '; '), '')
  where r.id = v_run;
  return v_made;
end;
$$;
revoke all on function private.job_materialise_series(timestamptz) from public, anon, authenticated, service_role;
comment on function private.job_materialise_series(timestamptz) is
  '03 §3.2, §6: the hourly job. SE-4 first: each due series is locked ascending and ended on its own (B37, so the standing seats follow); then each active series, and each paused one whose paused_until has come, runs materialise_series in its own block.';
