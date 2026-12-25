-- B75 part 2 (X4; 03 §3.14, §3.20): rating.requested. Each side of a completed seat is asked once, from
-- ratings.prompt_after_arrival after completion until the window closes, while features.ratings is on. A member who
-- has rated, is not active or is across a block from the other side is not asked. No job closes windows: submit_rating
-- and list_pending_ratings read the window themselves, and a one-sided rating just stays hidden (decisions log).
create function private.job_ratings_prompt(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_rows integer := 0;
  v_errors text[] := '{}'::text[];
  v_after interval;
  v_window interval;
  v record;
begin
  insert into private.job_runs (job, started_at) values ('ratings-prompt', pg_catalog.clock_timestamp())
  returning id into v_run;
  if private.feature('ratings') then
    v_after := make_interval(mins => (private.setting('ratings.prompt_after_arrival') #>> '{}')::integer);
    v_window := make_interval(days => (private.setting('ratings.window') #>> '{}')::integer);
    for v in
      select b.id as booking_id, b.trip_id, s.user_id,
        'rating.requested:' || b.id::text || ':' || s.user_id::text as dedupe_key
      from public.bookings as b
      cross join lateral (values (b.driver_id, b.passenger_id), (b.passenger_id, b.driver_id)) as s(user_id, other_id)
      join public.profile_private as pp on pp.user_id = s.user_id and pp.account_status = 'active'
        and pp.deletion_requested_at is null -- such a member can no longer rate
      where s.other_id is not null -- 03 §3.18: a deleted account's id is taken off its bookings
        and b.completed_at <= p_now - v_after and b.completed_at >= p_now - v_window
        and (b.status = 'completed' or b.status = 'disputed' and b.status_before_dispute = 'completed')
        and private.person(s.user_id, s.other_id) is not null -- nobody they cannot be shown (02 §12.1)
        and not exists (select 1 from public.ratings as r where r.booking_id = b.id and r.rater_id = s.user_id)
        and not exists (select 1 from public.notifications as n
          where n.dedupe_key = 'rating.requested:' || b.id::text || ':' || s.user_id::text)
      order by b.completed_at, b.id, s.user_id
    loop
      begin
        perform private.emit('rating.requested', v.user_id,
          jsonb_build_object('booking_id', v.booking_id, 'trip_id', v.trip_id), v.dedupe_key, p_now);
        v_rows := v_rows + 1;
      exception when others then
        v_errors := v_errors || ('prompt: ' || sqlstate);
      end;
    end loop;
  end if;
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_rows,
    error = nullif(array_to_string(v_errors, '; '), '')
  where r.id = v_run;
  return v_rows;
end;
$$;

revoke all on function private.job_ratings_prompt(timestamptz) from public, anon, authenticated, service_role;

-- 03 §6: in UTC, as the other jobs.
select cron.schedule('ratings-prompt', '3-59/5 * * * *', 'select private.job_ratings_prompt(now())');
