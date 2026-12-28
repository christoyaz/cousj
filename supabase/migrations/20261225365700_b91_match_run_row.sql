-- Issue 1353 (01 §14.5): with features.saved_searches off the job returned before it recorded its run, so ops-health
-- called it stale for as long as the extra was off and answered 503. The rest of the function is unchanged.
-- replaces: private.job_saved_search_match 20261225365100
create or replace function private.job_saved_search_match(
  p_now timestamptz default now(), p_max_searches integer default 1000
) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_rows integer := 0;
  v_error text;
  v_state text;
  v_hit boolean;
  v_searches integer := 0;
  s record;
  t record;
begin
  if not private.feature('saved_searches') then
    -- A run row all the same: ops-health calls a job stale until it has one.
    insert into private.job_runs (job, started_at, finished_at, rows)
    values ('saved-search-match', pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp(), 0);
    return 0;
  end if;
  insert into private.job_runs (job, started_at) values ('saved-search-match', pg_catalog.clock_timestamp())
  returning id into v_run;
  <<rides>>
  for s in
    select r.id, r.member_id, r.campus_id, r.direction, r.weekdays, r.window_start, r.window_end, r.created_at,
      extensions.st_y(r.pin::extensions.geometry) as lat, extensions.st_x(r.pin::extensions.geometry) as lng, r.pin,
      c.location as campus_location
    from public.saved_searches as r
    join public.campuses as c on c.id = r.campus_id and c.active
    where private.is_active_member(r.member_id)
      and (r.last_match_at is null
        or (r.last_match_at at time zone 'Asia/Beirut')::date < (p_now at time zone 'Asia/Beirut')::date)
    -- A new order each run, so a run that stops at its budget does not leave the same rides waiting.
    order by pg_catalog.md5(r.id::text || p_now::text)
  loop
    for t in
      select n.id, n.wall
      from (
        select x.id, (case when x.direction = 'to_campus' then x.latest_arrival_at else x.departure_at end)
            at time zone 'Asia/Beirut' as wall, x.departure_at
        from public.trips as x
        where x.status = 'scheduled' and x.campus_id = s.campus_id and x.direction = s.direction
          and x.created_at >= greatest(s.created_at, p_now - interval '24 hours')
          and x.departure_at > p_now and x.departure_at <= private.publish_horizon_end(p_now)
          and x.seats_booked < x.seats_total and x.driver_id <> s.member_id
          -- What search would leave out anyway goes before the limit, so it cannot crowd a good trip out.
          and x.departure_at
            > p_now + make_interval(mins => (private.setting('request.expiry_before_departure') #>> '{}')::integer)
          and not (x.driver_id = any (private.block_set(s.member_id)))
          and private.is_active_member(x.driver_id)
          and not exists (select 1 from public.ride_requests as q
            where q.trip_id = x.id and q.passenger_id = s.member_id
              and (q.status = 'accepted' or (q.status = 'pending' and q.expires_at > p_now)))
          -- As search: a stale stored line decides nothing, so the straight line is looked along (20261223400000).
          -- Which end it starts at does not change the distance.
          and extensions.st_dwithin(
            case when x.route_status = 'stale' then extensions.st_makeline(x.home_pin::extensions.geometry,
              s.campus_location::extensions.geometry)::extensions.geography else x.route_line end,
            s.pin, (private.setting('match.corridor_radius_m') #>> '{}')::integer)
      ) as n
      where n.wall at time zone 'Asia/Beirut' <= private.publish_horizon_end(p_now)
        and (s.weekdays & (1 << (extract(isodow from n.wall)::integer - 1))) <> 0
        and n.wall::time between s.window_start and s.window_end
        and not exists (select 1 from public.notifications as o
          where o.dedupe_key = 'saved_search.match:' || s.id::text || ':' || n.id::text)
      order by n.departure_at, n.id
      limit 20
    loop
      exit rides when v_searches >= p_max_searches;
      v_searches := v_searches + 1;
      v_hit := null;
      v_state := null;
      begin
        perform set_config('request.jwt.claim.sub', '', true);
        perform set_config('request.jwt.claims',
          jsonb_build_object('sub', s.member_id, 'role', 'authenticated')::text, true);
        delete from private.rate_limit_counters as l
        where l.subject = s.member_id::text and l.action like 'search_trips@%';
        v_hit := public.search_trips(s.direction::text, s.campus_id, s.lat, s.lng, t.wall::date,
          date_trunc('minute', t.wall)::time) @> jsonb_build_array(jsonb_build_object('trip_id', t.id));
        -- Undoes the counters and the claims; v_hit keeps its value.
        perform private.invalid_input('saved_search', 'undo');
      exception when others then
        get stacked diagnostics v_state = returned_sqlstate;
      end;
      if v_hit is null and v_state not like 'PT4%' then
        v_error := 'search: ' || v_state;
      elsif v_hit then
        begin
          perform private.emit('saved_search.match', s.member_id,
            jsonb_build_object('trip_id', t.id, 'saved_search_id', s.id),
            'saved_search.match:' || s.id::text || ':' || t.id::text, p_now);
          update public.saved_searches set last_match_at = p_now where id = s.id;
          v_rows := v_rows + 1;
        exception when others then
          get stacked diagnostics v_state = returned_sqlstate;
          v_error := 'tell: ' || v_state;
        end;
        exit;
      end if;
    end loop;
  end loop rides;
  update private.job_runs set finished_at = pg_catalog.clock_timestamp(), rows = v_rows, error = v_error
  where id = v_run;
  return v_rows;
end;
$$;
revoke all on function private.job_saved_search_match(timestamptz, integer) from public, anon, authenticated, service_role;
comment on function private.job_saved_search_match(timestamptz, integer) is
  'B91: tells saved-ride members of new matching trips; records a run, an empty one too (ops-health).';
