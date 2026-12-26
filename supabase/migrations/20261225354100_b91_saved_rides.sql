-- B91 (X7; review-log X7-2; 05 M69; 08 §23 X7): saved rides. A member keeps up to 5 (campus, direction, pin,
-- weekdays, a time window) and is told when a new trip serves one. Only the member's own rows are ever readable;
-- save_search, list_saved_searches and delete_saved_search are the only way in. features.saved_searches is off and
-- not editable until the X7 gate (B97): saving, listing and matching refuse or do nothing until then; deleting
-- one's own always works.

create table public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles (id) on delete cascade,
  campus_id uuid not null references public.campuses (id),
  direction public.trip_direction not null,
  pin extensions.geography(point, 4326) not null,
  point_label text not null check (char_length(point_label) between 1 and 80),
  -- Monday = 1, Tuesday = 2, Wednesday = 4 ... Sunday = 64.
  weekdays smallint not null check (weekdays between 1 and 127),
  window_start time not null,
  window_end time not null,
  created_at timestamptz not null default now(),
  last_match_at timestamptz,
  constraint saved_searches_window check (window_end > window_start)
);
create index saved_searches_member on public.saved_searches (member_id);
create index saved_searches_campus on public.saved_searches (campus_id, direction);
alter table public.saved_searches enable row level security;
revoke all on table public.saved_searches from public, anon, authenticated, service_role;
grant select on table public.saved_searches to authenticated;
create policy saved_searches_select_own on public.saved_searches for select to authenticated
  using (member_id = (select auth.uid()));
comment on table public.saved_searches is
  'B91, review-log X7-2: a member''s saved rides; read by their owner only, written by the three RPCs only.';

-- 08 §20.11, as for the home point (20261224210000): a saved ride holds a place, so it goes when the deletion is
-- asked, and none is added while one is scheduled.
create trigger saved_searches_refuse_scheduled_deletion before insert on public.saved_searches
  for each row execute function private.refuse_scheduled_deletion('member_id');

create function private.drop_saved_searches() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.saved_searches as s where s.member_id = new.user_id;
  return null;
end;
$$;
revoke all on function private.drop_saved_searches() from public, anon, authenticated, service_role;
create trigger profile_private_drop_saved_searches after update of deletion_requested_at on public.profile_private
  for each row when (new.deletion_requested_at is not null)
  execute function private.drop_saved_searches();

create function private.saved_search_json(p public.saved_searches) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', p.id, 'campus_id', p.campus_id, 'direction', p.direction,
    'pin', jsonb_build_object('lat', extensions.st_y(p.pin::extensions.geometry),
      'lng', extensions.st_x(p.pin::extensions.geometry)),
    'point_label', p.point_label, 'weekdays', p.weekdays,
    'window_start', to_char(p.window_start, 'HH24:MI'), 'window_end', to_char(p.window_end, 'HH24:MI'),
    'created_at', p.created_at)
$$;
revoke all on function private.saved_search_json(public.saved_searches)
  from public, anon, authenticated, service_role;

create function public.save_search(
  p_campus_id uuid,
  p_direction text,
  p_pin_lat double precision,
  p_pin_lng double precision,
  p_point_label text,
  p_weekdays integer,
  p_window_start time,
  p_window_end time
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_max constant integer := 5;
  v_campus public.campuses;
  v_direction public.trip_direction;
  v_pin extensions.geography;
  v_label text;
  v_start time;
  v_end time;
  v_row public.saved_searches;
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('saved_searches') then
    perform private.invalid_input('saved_search', 'not_available');
  end if;
  select * into v_campus from public.campuses as c where c.id = p_campus_id and c.active;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'campus_id')::text, hint = 'errors.not_found';
  end if;
  if p_direction is null or p_direction not in ('to_campus', 'from_campus') then
    perform private.invalid_input('direction', 'one_of');
  end if;
  v_direction := p_direction::public.trip_direction;
  if p_pin_lat is null or p_pin_lng is null or not (p_pin_lat between -90 and 90)
    or not (p_pin_lng between -180 and 180) then
    perform private.invalid_input('pin', 'lat_lng');
  end if;
  v_pin := extensions.st_setsrid(extensions.st_makepoint(round(p_pin_lng::numeric, 5)::double precision,
    round(p_pin_lat::numeric, 5)::double precision), 4326)::extensions.geography;
  perform private.check_pin_area(v_pin, v_campus.location);
  v_label := private.clean_text(p_point_label);
  if v_label is null then
    perform private.invalid_input('point_label', 'required');
  end if;
  if char_length(v_label) > 80 then
    perform private.invalid_input('point_label', 'length');
  end if;
  if p_weekdays is null or p_weekdays not between 1 and 127 then
    perform private.invalid_input('weekdays', 'weekdays');
  end if;
  v_start := date_trunc('minute', p_window_start::interval)::time;
  v_end := date_trunc('minute', p_window_end::interval)::time;
  if v_start is null or v_end is null or v_end <= v_start then
    perform private.invalid_input('window', 'order');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_uid));
  -- The same ride again answers the one already saved (a retry adds nothing).
  select * into v_row from public.saved_searches as s
  where s.member_id = v_uid and s.campus_id = v_campus.id and s.direction = v_direction
    and s.pin::extensions.geometry operator(extensions.=) v_pin::extensions.geometry
    and s.weekdays = p_weekdays and s.window_start = v_start and s.window_end = v_end;
  if not found then
    if (select count(*) from public.saved_searches as s where s.member_id = v_uid) >= v_max then
      raise exception using errcode = 'PT409', message = 'limit_reached',
        detail = json_build_object('max', v_max)::text, hint = 'errors.limit_reached';
    end if;
    insert into public.saved_searches (member_id, campus_id, direction, pin, point_label, weekdays, window_start,
      window_end)
    values (v_uid, v_campus.id, v_direction, v_pin, v_label, p_weekdays, v_start, v_end)
    returning * into v_row;
  end if;
  return private.saved_search_json(v_row);
end;
$$;
revoke all on function public.save_search(uuid, text, double precision, double precision, text, integer, time, time)
  from public, anon, service_role;
grant execute on function public.save_search(uuid, text, double precision, double precision, text, integer, time, time)
  to authenticated;
comment on function public.save_search(uuid, text, double precision, double precision, text, integer, time, time) is
  'B91, review-log X7-2: keeps one of at most 5 saved rides of the caller; the same ride again answers the saved one.';

create function public.list_saved_searches() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('saved_searches') then
    perform private.invalid_input('saved_search', 'not_available');
  end if;
  return coalesce((
    select jsonb_agg(private.saved_search_json(s) order by s.created_at, s.id)
    from public.saved_searches as s where s.member_id = v_uid), '[]');
end;
$$;
revoke all on function public.list_saved_searches() from public, anon, service_role;
grant execute on function public.list_saved_searches() to authenticated;
comment on function public.list_saved_searches() is 'B91: the caller''s own saved rides, oldest first.';

create function public.delete_saved_search(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
begin
  perform private.assert_active_member(v_uid);
  delete from public.saved_searches as s where s.id = p_id and s.member_id = v_uid;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'id')::text, hint = 'errors.not_found';
  end if;
  return jsonb_build_object('id', p_id);
end;
$$;
revoke all on function public.delete_saved_search(uuid) from public, anon, service_role;
grant execute on function public.delete_saved_search(uuid) to authenticated;
comment on function public.delete_saved_search(uuid) is 'B91: removes one of the caller''s own saved rides.';

-- Review-log X7-2: a trip made since the ride was saved (and in the last day) that search_trips itself would show
-- the member at its own time is told once, at most one a day per saved ride. The search runs as the member, so every
-- rule of 03 §4.4 is the one search applies; its block is then undone by an error, so none of the member's searches
-- are spent, and a member who has used their searches up is still told (their counters are cleared inside that
-- block only). p_now drives the dedupe day and how new a trip is; search_trips reads now(), as it does for members.
-- A refusal search would give the member (a PT4xx) is no match; anything else is noted in the run by its SQLSTATE,
-- and one saved ride's failure never stops the others.
create function private.job_saved_search_match(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_rows integer := 0;
  v_error text;
  v_state text;
  v_hit boolean;
  s record;
  t record;
begin
  if not private.feature('saved_searches') then
    return 0;
  end if;
  insert into private.job_runs (job, started_at) values ('saved-search-match', pg_catalog.clock_timestamp())
  returning id into v_run;
  for s in
    select r.id, r.member_id, r.campus_id, r.direction, r.weekdays, r.window_start, r.window_end, r.created_at,
      extensions.st_y(r.pin::extensions.geometry) as lat, extensions.st_x(r.pin::extensions.geometry) as lng, r.pin,
      c.location as campus_location
    from public.saved_searches as r
    join public.campuses as c on c.id = r.campus_id and c.active
    where private.is_active_member(r.member_id)
      and (r.last_match_at is null
        or (r.last_match_at at time zone 'Asia/Beirut')::date < (p_now at time zone 'Asia/Beirut')::date)
    order by r.id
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
  end loop;
  update private.job_runs set finished_at = pg_catalog.clock_timestamp(), rows = v_rows, error = v_error
  where id = v_run;
  return v_rows;
end;
$$;
revoke all on function private.job_saved_search_match(timestamptz) from public, anon, authenticated, service_role;
select cron.schedule('saved-search-match', '4-59/5 * * * *', 'select private.job_saved_search_match(now())');

-- The push names no trip of the member's: they have none here, and the day and time would put their commute on the
-- lock screen. So a saved ride has a generic text of its own (review-log X7-2).
-- replaces: private.push_catalogue 20261225352900
create or replace function private.push_catalogue(p_event text) returns jsonb
language sql immutable parallel safe set search_path = ''
as $$
  select case when c.key is null then null
    else jsonb_build_object('push', c.key is not null and c.key <> '', 'generic_key', nullif(c.key, ''),
      'priority', c.priority) end
  from (select p_event as event) as e
  left join (values
    ('request.created', 'push.request', 'high'),
    ('request.accepted', 'push.trip_update', 'high'), ('request.declined', 'push.trip_update', 'high'),
    ('request.expired', 'push.trip_update', 'high'), ('request.cancelled', 'push.trip_update', 'high'),
    ('request.withdrawn', '', 'normal'), ('request.auto_withdrawn', '', 'normal'),
    ('request.needs_funds', 'push.action_needed', 'high'),
    ('invite.created', 'push.invite', 'high'),
    ('invite.accepted', 'push.trip_update', 'normal'), ('invite.declined', 'push.trip_update', 'normal'),
    ('invite.expired', 'push.trip_update', 'normal'),
    ('trip.edited', 'push.trip_update', 'high'), ('trip.route_changed', 'push.trip_update', 'high'),
    ('trip.cancelled', 'push.trip_update', 'high'), ('trip.started', 'push.trip_update', 'high'),
    ('trip.materialised', '', 'normal'), ('series.holiday_skipped', '', 'normal'),
    ('series.conflict_skipped', '', 'normal'),
    ('trip.holiday_prompt', 'push.action_needed', 'normal'),
    ('booking.cancelled_by_passenger', 'push.trip_update', 'high'),
    ('booking.removed_by_driver', 'push.trip_update', 'high'),
    ('booking.cancelled_by_system', 'push.trip_update', 'high'),
    ('booking.renewed', '', 'normal'), ('booking.renewed_price_up', 'push.trip_update', 'high'),
    ('booking.renewal_needs_funds', 'push.action_needed', 'high'),
    ('booking.renewal_skipped', 'push.trip_update', 'normal'), ('series_booking.week_skipped', '', 'normal'),
    ('series_booking.ended', 'push.trip_update', 'normal'),
    ('reminder.t60', 'push.reminder_60', 'high'), ('reminder.t15', 'push.reminder_15', 'high'),
    ('driver.at_pickup', 'push.trip_update', 'high'),
    ('noshow.marked', 'push.action_needed', 'high'), ('driver_no_show.reported', 'push.action_needed', 'high'),
    ('late_arrival.marked', 'push.action_needed', 'high'),
    ('arrival.recorded', 'push.trip_update', 'normal'),
    ('contest.opened', 'push.action_needed', 'high'), ('contest.resolved', 'push.trip_update', 'high'),
    ('message.new', 'push.message', 'normal'),
    ('rating.requested', 'push.rating', 'low'), ('rating.revealed', '', 'normal'),
    ('wallet.topup_completed', 'push.wallet', 'normal'), ('wallet.topup_failed', 'push.wallet', 'normal'),
    ('wallet.released', 'push.wallet', 'normal'), ('wallet.refunded', '', 'normal'),
    ('wallet.release_blocked', 'push.wallet', 'normal'), ('wallet.withdrawal_completed', 'push.wallet', 'normal'),
    ('wallet.withdrawal_failed', 'push.wallet', 'normal'), ('wallet.disabled', 'push.wallet', 'normal'),
    ('moderation.warned', 'push.account', 'high'), ('moderation.suspended', 'push.account', 'high'),
    ('moderation.banned', 'push.account', 'high'), ('moderation.lifted', 'push.account', 'high'),
    ('report.received', '', 'normal'), ('report.closed', '', 'normal'),
    ('export.ready', 'push.account', 'normal'), ('content.removed', 'push.account', 'normal'),
    ('trip.security_cancelled', 'push.trip_update', 'high'),
    ('live.started', '', 'normal'),
    ('vehicle.review_decided', 'push.account', 'normal'),
    ('wallet.hold_created', '', 'normal'),
    ('saved_search.match', 'push.saved_search', 'normal'),
    ('staff.report_new', 'push.staff', 'normal'), ('staff.report_escalated', 'push.staff', 'normal'),
    ('staff.contest_new', 'push.staff', 'normal'), ('staff.admin_granted', 'push.staff', 'normal'),
    ('staff.fuel_price_pending', 'push.staff', 'normal'), ('staff.fuel_price_failed', 'push.staff', 'normal'),
    ('staff.release_blocked', 'push.staff', 'normal'),
    ('staff.settlement_failed', 'push.staff', 'normal'),
    ('staff.wallet_invariants_red', 'push.staff', 'normal'), ('staff.core_invariants_red', 'push.staff', 'normal')
  ) as c (event, key, priority) on c.event = e.event
$$;

-- The inbox row's trip line (review-log X7-2): a saved ride's notice is a trip notice too.
-- replaces: private.trip_notice_ctx 20261225332100
create or replace function private.trip_notice_ctx(p_event_type text, p_ctx jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  c_iso constant text := 'YYYY-MM-DD"T"HH24:MI:SS"Z"';
  v_trip public.trips;
  v_add jsonb;
  v_moved jsonb;
begin
  if p_event_type !~ '^(trip|request|invite|booking|series|series_booking|reminder|late_arrival|arrival|saved_search)\.'
    or coalesce(p_ctx ->> 'trip_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return p_ctx;
  end if;
  select * into v_trip from public.trips as t where t.id = (p_ctx ->> 'trip_id')::uuid;
  if not found then
    return p_ctx;
  end if;
  v_add := jsonb_build_object('campus_id', v_trip.campus_id, 'direction', v_trip.direction,
    'departure_at', to_char(v_trip.departure_at at time zone 'UTC', c_iso));
  if p_event_type in ('trip.edited', 'trip.route_changed', 'trip.cancelled') then
    v_add := v_add || jsonb_strip_nulls(jsonb_build_object('driver_name',
      (select p.first_name || ' ' || p.last_name from public.profiles as p where p.id = v_trip.driver_id)));
  end if;
  if p_event_type = 'trip.edited' then
    select c.fields -> 'departure_at' into v_moved from public.trip_changes as c
    where c.trip_id = v_trip.id and c.edit_seq = (p_ctx ->> 'edit_seq')::integer;
    if v_moved is not null then
      v_add := v_add || jsonb_build_object(
        'old_departure_at', to_char((v_moved ->> 0)::timestamptz at time zone 'UTC', c_iso),
        'new_departure_at', to_char((v_moved ->> 1)::timestamptz at time zone 'UTC', c_iso));
    end if;
  end if;
  return v_add || p_ctx;
end;
$$;

-- replaces: private.export_data 20261225352100
-- The data export (the text above, unchanged) with one more section.
create or replace function private.export_data(p_uid uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'format', 'cousj-export/1',
    'generated_at', now(),
    -- 02 §6.1.1, §6.1.2: the profile and the private part. The e-mail is the one the identity provider gave at
    -- the latest sign-in (02 §6.1.3); the Verified mark's date is the member's own (OQ-ST-24).
    'account', (
      select jsonb_build_object(
        'first_name', p.first_name,
        'last_name', p.last_name,
        'email', (select l.email from private.identity_links as l where l.user_id = p.id
          order by l.last_sso_at desc nulls last limit 1),
        'faculty_code', p.faculty_code,
        'home_campus_code', (select c.code from public.campuses as c where c.id = p.home_campus_id),
        'verified_at', p.verified_at,
        'account_status', pp.account_status,
        'suspended_until', pp.suspended_until,
        'status_changed_at', pp.status_changed_at,
        'onboarded_at', pp.onboarded_at,
        'locale', pp.locale,
        'accept_invites', pp.accept_invites,
        'commute_counterfactual', pp.commute_counterfactual,
        'deletion_requested_at', pp.deletion_requested_at,
        'created_at', pp.created_at,
        'updated_at', pp.updated_at)
      from public.profiles as p join public.profile_private as pp on pp.user_id = p.id
      where p.id = p_uid),
    -- 02 S0-124b: the member's own home point, or null.
    'home_point', (select jsonb_build_object('lat', extensions.st_y(h.location::extensions.geometry),
        'lng', extensions.st_x(h.location::extensions.geometry))
      from private.home_points as h where h.user_id = p_uid),
    -- Staff roles the member holds (user_roles.role, granted_at); who granted them and why stay with the admins.
    'staff_roles', (
      select coalesce(jsonb_agg(jsonb_build_object('role', r.role, 'granted_at', r.granted_at)
        order by r.granted_at, r.role), '[]')
      from public.user_roles as r where r.user_id = p_uid),
    'attestations', (
      select coalesce(jsonb_agg(jsonb_build_object('kind', a.kind, 'text_version', a.text_version,
          'attested_at', a.attested_at, 'valid_until', a.valid_until, 'withdrawn_at', a.withdrawn_at)
        order by a.attested_at, a.id), '[]')
      from public.attestations as a where a.user_id = p_uid),
    'consents', (
      select coalesce(jsonb_agg(jsonb_build_object('purpose', c.purpose, 'action', c.action,
          'text_version', c.text_version, 'source', c.source, 'at', c.created_at)
        order by c.created_at, c.id), '[]')
      from public.consents as c where c.user_id = p_uid),
    -- B93: the member's notification switches, null while none was ever saved (all on).
    'notification_preferences', (
      select jsonb_build_object('requests', n.requests, 'trip_changes', n.trip_changes, 'reminders', n.reminders,
        'messages', n.messages, 'saved_rides', n.saved_rides, 'updated_at', n.updated_at)
      from public.notification_preferences as n where n.member_id = p_uid),
    -- X4 (08 §20.10): what the member gave, and of what others gave only the total they may see.
    'ratings', jsonb_build_object(
      'given', (
        select coalesce(jsonb_agg(jsonb_build_object('booking_id', x.booking_id, 'trip_id', x.trip_id,
            'rated_role', x.ratee_role, 'stars', x.stars, 'tags', x.tags, 'at', x.created_at,
            'revealed_at', x.revealed_at) order by x.created_at, x.id), '[]')
        from public.ratings as x where x.rater_id = p_uid),
      'received', (
        select jsonb_build_object('count', pp.rating_count, 'average', pp.rating_avg)
        from public.profile_private as pp where pp.user_id = p_uid)),
    -- Who the member blocked is not listed: it would name another member. The count and the dates are the
    -- member's own.
    'blocks', (
      select coalesce(jsonb_agg(jsonb_build_object('at', b.created_at) order by b.created_at), '[]')
      from public.blocks as b where b.blocker_id = p_uid),
    -- Extra X1: the member's cars, archived ones included, with the plate (it is their own; X1-2).
    'vehicles', (
      select coalesce(jsonb_agg(jsonb_build_object('vehicle_id', v.id, 'make', m.make, 'model', m.model,
          'model_year', v.model_year, 'colour', v.colour, 'plate', v.plate, 'seats_max', v.seats_max,
          'is_default', v.is_default, 'archived_at', v.archived_at, 'created_at', v.created_at,
          'updated_at', v.updated_at)
        order by v.created_at, v.id), '[]')
      from public.vehicles as v join public.vehicle_models as m on m.id = v.vehicle_model_id
      where v.owner_id = p_uid),
    -- Trips as the driver, with their stops of the driver and the campus; the passengers' stops stay out.
    'trips', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'trip_id', t.id,
          'series_id', t.series_id,
          'vehicle_id', t.vehicle_id,
          'occurrence_date', t.occurrence_date,
          'campus_code', c.code,
          'direction', t.direction,
          'start_label', t.home_label,
          'start_point', jsonb_build_array(
            extensions.st_x(t.home_pin::extensions.geometry), extensions.st_y(t.home_pin::extensions.geometry)),
          'departure_at', t.departure_at,
          'latest_arrival_at', t.latest_arrival_at,
          'planned_arrival_at', t.planned_arrival_at,
          'seats_total', t.seats_total,
          'seats_booked', t.seats_booked,
          'status', t.status,
          'route_distance_m', t.route_distance_m,
          'route_duration_s', t.route_duration_s,
          'notes', t.notes,
          'boarding_at', t.boarding_at,
          'started_at', t.started_at,
          'driver_started_at', t.driver_started_at,
          'arrived_at', t.arrived_at,
          'completed_at', t.completed_at,
          'arrival_source', t.arrival_source,
          'late_status', t.late_status,
          'late_by_s', t.late_by_s,
          'cancelled_at', t.cancelled_at,
          'cancel_reason_code', t.cancel_reason_code,
          'cancel_reason_text', t.cancel_reason_text,
          'late_cancel', t.late_cancel,
          'created_at', t.created_at,
          'updated_at', t.updated_at,
          'stops', (
            select coalesce(jsonb_agg(jsonb_build_object('seq', s.seq, 'kind', s.kind, 'label', s.label,
                'point', case when s.point is not null then jsonb_build_array(
                  extensions.st_x(s.point::extensions.geometry), extensions.st_y(s.point::extensions.geometry)) end,
                'planned_eta_at', s.planned_eta_at, 'status', s.status) order by s.seq), '[]')
            from public.trip_stops as s
            where s.trip_id = t.id and (s.kind in ('origin', 'destination') or s.owner_id = p_uid)),
          'changes', (
            select coalesce(jsonb_agg(jsonb_build_object('edit_seq', ch.edit_seq, 'fields', ch.fields,
                'at', ch.created_at) order by ch.edit_seq), '[]')
            from public.trip_changes as ch where ch.trip_id = t.id))
        order by t.departure_at, t.id), '[]')
      from public.trips as t join public.campuses as c on c.id = t.campus_id
      where t.driver_id = p_uid),
    'trip_series', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'series_id', s.id,
          'vehicle_id', s.vehicle_id,
          'campus_code', c.code,
          'direction', s.direction,
          'start_label', s.home_label,
          'start_point', jsonb_build_array(
            extensions.st_x(s.home_pin::extensions.geometry), extensions.st_y(s.home_pin::extensions.geometry)),
          'weekdays', s.weekdays,
          'local_departure_time', s.local_departure_time,
          'local_latest_arrival_time', s.local_latest_arrival_time,
          'tz', s.tz,
          'seats_total', s.seats_total,
          'notes', s.notes,
          'starts_on', s.starts_on,
          'ends_on', s.ends_on,
          'skip_holidays', s.skip_holidays,
          'status', s.status,
          'paused_until', s.paused_until,
          'ended_at', s.ended_at,
          'created_at', s.created_at,
          'updated_at', s.updated_at,
          'exceptions', (
            select coalesce(jsonb_agg(jsonb_build_object('local_date', x.local_date, 'kind', x.kind)
              order by x.local_date, x.id), '[]')
            from public.trip_series_exceptions as x where x.series_id = s.id))
        order by s.created_at, s.id), '[]')
      from public.trip_series as s join public.campuses as c on c.id = s.campus_id
      where s.driver_id = p_uid),
    -- The sharing sessions of the member's trips: when, under which notice, how they ended. Never a position.
    'live_sessions', (
      select coalesce(jsonb_agg(jsonb_build_object('trip_id', l.trip_id, 'consent_version', l.consent_version,
          'started_at', l.started_at, 'expires_at', l.expires_at, 'ended_at', l.ended_at,
          'end_reason', l.end_reason) order by l.started_at, l.id), '[]')
      from public.live_sessions as l where l.driver_id = p_uid),
    -- Requests and invites as the passenger, each with its trip's campus, direction and time; the driver is not named.
    'requests', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'request_id', r.id,
          'kind', r.kind,
          'scope', r.scope,
          'weekly_weekday', r.weekly_weekday, -- B37 (round 2)
          'trip', jsonb_build_object('trip_id', t.id, 'campus_code', c.code, 'direction', t.direction,
            'departure_at', t.departure_at),
          'pickup_label', r.pickup_label,
          'pickup_point', case when r.pickup_point is not null then jsonb_build_array(
            extensions.st_x(r.pickup_point::extensions.geometry), extensions.st_y(r.pickup_point::extensions.geometry)) end,
          'note', r.note,
          'status', r.status,
          'closed_reason', r.closed_reason,
          'expires_at', r.expires_at,
          'decided_at', r.decided_at,
          'booking_id', r.booking_id,
          'passenger_request_id', r.passenger_request_id,
          'created_at', r.created_at,
          'updated_at', r.updated_at)
        order by r.created_at, r.id), '[]')
      from public.ride_requests as r
      join public.trips as t on t.id = r.trip_id
      join public.campuses as c on c.id = t.campus_id
      where r.passenger_id = p_uid),
    -- The member's own "I need a ride" pins.
    'pins', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'pin_id', q.id,
          'campus_code', c.code,
          'direction', q.direction,
          'pin_label', q.pin_label,
          'pin_point', jsonb_build_array(
            extensions.st_x(q.pin::extensions.geometry), extensions.st_y(q.pin::extensions.geometry)),
          'time_kind', q.time_kind,
          'local_date', q.local_date,
          'local_time', q.local_time,
          'needed_at', q.needed_at,
          'note', q.note,
          'status', q.status,
          'matched_booking_id', q.matched_booking_id,
          'expires_at', q.expires_at,
          'created_at', q.created_at,
          'updated_at', q.updated_at)
        order by q.created_at, q.id), '[]')
      from public.passenger_requests as q join public.campuses as c on c.id = q.campus_id
      where q.passenger_id = p_uid),
    -- Bookings as the passenger. The driver is not named, and the driver's reason for a cancellation stays out.
    'bookings', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'booking_id', b.id,
          'status', b.status,
          'trip', jsonb_build_object('trip_id', t.id, 'campus_code', c.code, 'direction', t.direction,
            'departure_at', t.departure_at),
          'ride_request_id', b.ride_request_id,
          'pickup_label', b.pickup_label,
          'pickup_offset_s', b.pickup_offset_s,
          'window_start_at', b.window_start_at,
          'window_end_at', b.window_end_at,
          'confirmed_at', b.confirmed_at,
          'free_cancel_until', b.free_cancel_until,
          'at_pickup_at', b.at_pickup_at,
          'boarded_at', b.boarded_at,
          'completed_at', b.completed_at,
          'arrival_source', b.arrival_source,
          'late_by_s', b.late_by_s,
          'absent_marked_at', b.absent_marked_at,
          'driver_no_show_reported_at', b.driver_no_show_reported_at,
          'cancelled_at', b.cancelled_at,
          'cancel_reason_code', b.cancel_reason_code,
          'cancel_reason_text', case when b.status = 'cancelled_by_passenger' then b.cancel_reason_text end,
          'late_cancel', b.late_cancel,
          'created_at', b.created_at,
          'updated_at', b.updated_at)
        order by b.created_at, b.id), '[]')
      from public.bookings as b
      join public.trips as t on t.id = b.trip_id
      join public.campuses as c on c.id = t.campus_id
      where b.passenger_id = p_uid),
    'standing_seats', (
      select coalesce(jsonb_agg(
          jsonb_build_object(
            'standing_seat_id', s.id,
            'series_id', s.series_id,
            'as', case when s.passenger_id = p_uid then 'passenger' else 'driver' end,
            'campus_code', c.code,
            'direction', ts.direction,
            'weekday', s.weekday,
            'status', s.status,
            'ended_reason', s.ended_reason,
            'created_at', s.created_at,
            'updated_at', s.updated_at,
            'ended_at', s.ended_at)
          || case when s.passenger_id = p_uid then jsonb_build_object(
            'pickup_label', s.pickup_label,
            'pickup_offset_s', s.pickup_offset_s,
            'pickup_point', case when s.pickup_point is not null then jsonb_build_array(
              extensions.st_x(s.pickup_point::extensions.geometry), extensions.st_y(s.pickup_point::extensions.geometry)) end)
            else '{}'::jsonb end
          order by s.created_at, s.id), '[]')
      from public.series_bookings as s
      join public.trip_series as ts on ts.id = s.series_id
      join public.campuses as c on c.id = ts.campus_id
      where s.passenger_id = p_uid
        or (s.driver_id = p_uid and (s.passenger_id is null
          or not coalesce(private.is_blocked_between(s.driver_id, s.passenger_id), false)))),
    -- 04 §8.1: the member's own frozen Impact USJ figures, one per completed seat as the passenger.
    'impact', (
      select coalesce(jsonb_agg(jsonb_build_object('booking_id', i.booking_id, 'trip_id', i.trip_id,
          'occurred_on', i.occurred_on, 'on_board_m', i.on_board_m, 'direct_m', i.direct_m,
          'detour_share_m', i.detour_share_m, 's_p', i.s_p, 'l_cf_per_100km', i.l_cf_per_100km, 'k', i.k,
          'litres_avoided_ml', i.litres_avoided_ml, 'co2_avoided_g', i.co2_avoided_g,
          'money_saved_minor', i.money_saved_minor, 'method_version', i.method_version, 'created_at', i.created_at)
        order by i.occurred_on, i.booking_id), '[]')
      from public.impact_records as i join public.bookings as b on b.id = i.booking_id
      where b.passenger_id = p_uid),
    -- The member's own arrival taps and detections, as the driver or as a passenger.
    'arrival_events', (
      select coalesce(jsonb_agg(jsonb_build_object('trip_id', e.trip_id, 'booking_id', e.booking_id,
          'kind', e.kind, 'source', e.source, 'client_ts', e.client_ts, 'received_at', e.received_at,
          'effective_ts', e.effective_ts, 'late_by_s', e.late_by_s, 'flags', e.flags, 'evidence', e.evidence)
        order by e.received_at, e.id), '[]')
      from public.arrival_events as e where e.actor_id = p_uid),
    -- Both sides' messages of the member's own conversations (08 §20.10); the other member is not named. As in the
    -- app, a conversation past its purge date is gone (a held one would show that a report exists), and a message the
    -- other member sent and a moderator hid stays out. The close and read-only dates are not shown: a block sets
    -- them, and they would say who blocked whom.
    'conversations', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'conversation_id', v.id,
          'trip_id', v.trip_id,
          'booking_id', v.booking_id,
          'as', case when v.driver_id = p_uid then 'driver' else 'passenger' end,
          'opened_at', v.opened_at,
          'messages', (
            select coalesce(jsonb_agg(jsonb_build_object('mine', coalesce(m.sender_id = p_uid, false), 'kind', m.kind,
                'body', m.body, 'quick_reply_code', m.quick_reply_code, 'hidden_at', m.hidden_at,
                'at', m.created_at) order by m.created_at, m.id), '[]')
            from public.messages as m
            where m.conversation_id = v.id and (m.sender_id = p_uid or m.hidden_at is null)))
        order by v.opened_at, v.id), '[]')
      from public.conversations as v
      where p_uid in (v.driver_id, v.passenger_id) and v.purge_after > now()),
    -- The last 90 days of the inbox, with the context cut to the member's own ids, instants and codes.
    'notifications', (
      select coalesce(jsonb_agg(jsonb_build_object('type', n.type, 'ctx', private.export_notification_ctx(n.ctx), 'read_at', n.read_at,
          'at', n.created_at) order by n.created_at, n.id), '[]')
      from public.notifications as n
      where n.user_id = p_uid and n.created_at > now() - interval '90 days'),
    -- The member's marks (no-shows, late cancellations, late arrivals), without who resolved them.
    'reliability_events', (
      select coalesce(jsonb_agg(jsonb_build_object('role', r.role, 'kind', r.kind, 'trip_id', r.trip_id,
          'booking_id', r.booking_id, 'lead_s', r.lead_s, 'minutes_late', r.minutes_late,
          'reason_text', r.reason_text, 'status', r.status, 'contest_until', r.contest_until,
          'resolved_at', r.resolved_at, 'at', r.created_at) order by r.created_at, r.id), '[]')
      from public.reliability_events as r where r.user_id = p_uid),
    -- Contests the member is a party to. The opener's note is the opener's: the other side, and a contest the system
    -- opened, do not get it.
    'disputes', (
      select coalesce(jsonb_agg(jsonb_build_object('dispute_id', d.id, 'subject', d.subject,
          'trip_id', d.trip_id, 'booking_id', d.booking_id,
          'as', case when d.opened_by = p_uid then 'opener' when d.against_user_id = p_uid then 'against'
            else 'party' end,
          'reason_code', d.reason_code,
          'note', case when d.opened_by = p_uid then d.note end,
          'status', d.status, 'decision', d.decision, 'decision_detail', d.decision_detail,
          'window_ends_at', d.window_ends_at, 'resolved_at', d.resolved_at, 'opened_at', d.opened_at)
        order by d.opened_at, d.id), '[]')
      from private.export_disputes(p_uid) as d),
    -- Reports the member filed, with their status only (08 §20.10): never the note, the evidence or the staff.
    'reports_filed', (
      select coalesce(jsonb_agg(jsonb_build_object('report_id', r.id, 'target_kind', r.target_kind,
          'category', r.category, 'status', r.status, 'at', r.created_at, 'closed_at', r.closed_at)
        order by r.created_at, r.id), '[]')
      from public.reports as r where r.reporter_id = p_uid),
    -- Actions taken against the member: what 02 §6.7.3 grants the target (the reason category included, S0-82),
    -- without the moderator's reason, their name or the report ids.
    'moderation_actions', (
      select coalesce(jsonb_agg(jsonb_build_object('action', a.action, 'reason_code', a.reason_code, 'suspend_days', a.suspend_days,
          'starts_at', a.starts_at, 'ends_at', a.ends_at, 'content_kind', a.content_kind,
          'user_message', a.user_message, 'at', a.created_at) order by a.created_at, a.id), '[]')
      from public.moderation_actions as a where a.target_user_id = p_uid),
    -- "Who accessed my data" (Law 81 Art. 99; 08 §20.10): each staff read of the member's page, a staff search
    -- that listed the member, each staff read of the search flag list that named the member, and each staff read of a
    -- contest the member is in or of a report the member filed,
    -- with the time, the staff role (moderator or admin) and the stated reason; never the staff member's name or
    -- id. A new read code in the audit catalogue is added here, on purpose.
    'staff_access', (
      select coalesce(jsonb_agg(jsonb_build_object('at', a.at, 'role', a.actor_kind, 'action', a.action,
          'reason', a.reason) order by a.at, a.id), '[]')
      from (
        select x.* from private.audit_log as x
        where x.entity = 'user' and x.entity_id = p_uid::text and x.action = 'user.view'
        union all
        select x.* from private.audit_log as x
        where x.entity = 'search' and x.action = 'user.search' and x.diff -> 'result_ids' ? p_uid::text
        union all
        select x.* from private.audit_log as x
        where x.entity = 'search_flag' and x.action = 'search_flag.view' and x.diff -> 'result_ids' ? p_uid::text
        union all
        select x.* from private.audit_log as x
        where x.entity = 'dispute' and x.action = 'dispute.view'
          and x.entity_id in (select d.id::text from private.export_disputes(p_uid) as d)
        union all
        select x.* from private.audit_log as x
        where x.entity = 'report' and x.action in ('report.view', 'report.conversation_view')
          and x.entity_id in (select r.id::text from public.reports as r where r.reporter_id = p_uid)
      ) as a
      where a.actor_kind in ('moderator', 'admin')),
    -- X7, B91 (08 §20.7): the member's saved rides, the pin with them.
    'saved_searches', (
      select coalesce(jsonb_agg(jsonb_build_object('campus', c.code, 'direction', s.direction,
          'pin', jsonb_build_object('lat', extensions.st_y(s.pin::extensions.geometry),
            'lng', extensions.st_x(s.pin::extensions.geometry)),
          'point_label', s.point_label, 'weekdays', s.weekdays, 'window_start', s.window_start,
          'window_end', s.window_end, 'created_at', s.created_at, 'last_match_at', s.last_match_at)
        order by s.created_at, s.id), '[]')
      from public.saved_searches as s join public.campuses as c on c.id = s.campus_id
      where s.member_id = p_uid)
  )
$$;
revoke all on function private.export_data(uuid) from public, anon, authenticated, service_role;
