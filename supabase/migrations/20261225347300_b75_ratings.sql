-- B75 part 1, ratings (X4; 02 §6.9.1, 03 §3.14 and §4.8, 08 §13.5): the table, the two aggregate columns,
-- submit_rating and list_pending_ratings, all behind features.ratings (off). The window is the booking's completed_at
-- plus ratings.window; a rating stays hidden until the other side has rated. Across a block, either way, the ride is
-- not there (decisions log). rating.requested and the window job are part 2.
-- replaces: private.export_data 20261225346900
-- replaces: private.job_pseudonymise_history 20261225333000
create type public.rating_tag as enum ('punctual', 'safe_driving', 'friendly', 'clean_car');

create table public.ratings (
  id uuid primary key default gen_random_uuid(),
  -- Null once the ride is over 12 months old, with the rater (08 §20.7; private.job_pseudonymise_history).
  booking_id uuid references public.bookings (id) on delete restrict,
  trip_id uuid references public.trips (id) on delete restrict,
  rater_id uuid references public.profiles (id) on delete set null,
  ratee_id uuid references public.profiles (id) on delete set null,
  ratee_role public.trip_role not null,
  stars smallint not null constraint ratings_stars_chk check (stars between 1 and 5),
  tags public.rating_tag[] not null default '{}',
  window_closes_at timestamptz not null,
  revealed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint ratings_pair_chk check (rater_id <> ratee_id),
  -- safe_driving and clean_car describe a driver (02 §6.9.1).
  constraint ratings_tags_chk check (ratee_role = 'driver' or tags <@ array['punctual', 'friendly']::public.rating_tag[]),
  constraint ratings_booking_rater_key unique (booking_id, rater_id)
);
create index ratings_revealed_ratee_idx on public.ratings (ratee_id) where revealed_at is not null;
create index ratings_open_window_idx on public.ratings (window_closes_at) where revealed_at is null;
create index ratings_rater_idx on public.ratings (rater_id);
create index ratings_trip_idx on public.ratings (trip_id);

alter table public.ratings enable row level security;
revoke all on public.ratings from anon, authenticated, service_role;
grant select on public.ratings to authenticated;
create policy ratings_select on public.ratings for select to authenticated using (
  rater_id = (select auth.uid()) or (ratee_id = (select auth.uid()) and revealed_at is not null));

-- Over revealed ratings only, kept by submit_rating; shown to others from ratings.min_for_average (part B76).
alter table public.profile_private
  add column rating_avg numeric(3, 2),
  add column rating_count integer not null default 0 constraint profile_private_rating_count_chk check (rating_count >= 0);

create function private.refresh_rating(p_uid uuid) returns void
language sql volatile set search_path = ''
as $$
  update public.profile_private as pp set rating_count = a.n, rating_avg = a.avg
  from (select count(*)::integer as n, round(avg(r.stars), 2) as avg from public.ratings as r
    where r.ratee_id = p_uid and r.revealed_at is not null) as a
  where pp.user_id = p_uid;
$$;
revoke all on function private.refresh_rating(uuid) from public, anon, authenticated, service_role;

create function public.submit_rating(p_booking_id uuid, p_stars smallint, p_tags text[], p_client_request_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_prior jsonb;
  v public.bookings;
  v_tags constant text[] := coalesce(p_tags, '{}');
  v_role public.trip_role; -- the rated person's
  v_other uuid;
  v_closes timestamptz;
  v_revealed boolean := false;
  v_user uuid;
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('ratings') then
    perform private.invalid_input('booking_id', 'not_available');
  end if;
  if p_stars is null or p_stars not between 1 and 5 then
    perform private.invalid_input('stars', 'between_1_and_5');
  end if;
  if coalesce(array_ndims(v_tags), 1) > 1 or cardinality(v_tags) > 4
    or exists (select 1 from unnest(v_tags) as t
      where t is null or t <> all (array['punctual', 'safe_driving', 'friendly', 'clean_car']))
    or cardinality(v_tags) <> (select count(distinct t) from unnest(v_tags) as t) then
    perform private.invalid_input('tags', 'allowed');
  end if;
  v_prior := private.idem_begin(v_uid, 'submit_rating', p_client_request_id,
    jsonb_build_object('booking_id', p_booking_id, 'stars', p_stars, 'tags', v_tags));
  if v_prior is not null then
    return v_prior;
  end if;

  select * into v from public.bookings as b where b.id = p_booking_id;
  if v.id is null or v_uid is distinct from v.passenger_id and v_uid is distinct from v.driver_id then
    perform private.not_found('booking_id');
  end if;
  -- 03 §1.8: the trip before the booking. The booking's lock puts the two sides in turn, so the second one sees the
  -- first one's rating; the trip's KEY SHARE is the one the new row's foreign key takes.
  perform 1 from public.trips as t where t.id = v.trip_id for key share;
  select * into v from public.bookings as b where b.id = p_booking_id for no key update;
  if v_uid = v.driver_id then
    v_role := 'passenger';
    v_other := v.passenger_id;
  else
    v_role := 'driver';
    v_other := v.driver_id;
  end if;
  if v_other is not null and private.is_blocked_between(v_uid, v_other) then
    perform private.not_found('booking_id');
  end if;
  if v_other is null or v.completed_at is null
    or not (v.status = 'completed' or v.status = 'disputed' and v.status_before_dispute = 'completed') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status)::text, hint = 'errors.invalid_state';
  end if;
  v_closes := v.completed_at + make_interval(days => (private.setting('ratings.window') #>> '{}')::integer);
  if v_now > v_closes then
    raise exception using errcode = 'PT409', message = 'too_late',
      detail = json_build_object('closed_at', v_closes)::text, hint = 'errors.too_late';
  end if;
  if v_role = 'passenger' and v_tags && array['safe_driving', 'clean_car'] then
    perform private.invalid_input('tags', 'allowed');
  end if;
  if exists (select 1 from public.ratings as r where r.booking_id = v.id and r.rater_id = v_uid) then
    raise exception using errcode = 'PT409', message = 'duplicate_request', hint = 'errors.duplicate_request';
  end if;

  insert into public.ratings (booking_id, trip_id, rater_id, ratee_id, ratee_role, stars, tags, window_closes_at)
  values (v.id, v.trip_id, v_uid, v_other, v_role, p_stars, v_tags::public.rating_tag[], v_closes);

  if exists (select 1 from public.ratings as r where r.booking_id = v.id and r.rater_id = v_other) then
    v_revealed := true;
    update public.ratings as r set revealed_at = v_now where r.booking_id = v.id and r.revealed_at is null;
    -- Both profiles are locked in id order: two reveals between the same two members cannot deadlock.
    perform 1 from public.profile_private as pp where pp.user_id in (v_uid, v_other)
    order by pp.user_id for no key update;
    foreach v_user in array array[v_uid, v_other] loop
      perform private.refresh_rating(v_user);
      perform private.emit('rating.revealed', v_user, jsonb_build_object('booking_id', v.id, 'trip_id', v.trip_id),
        'rating.revealed:' || v.id::text || ':' || v_user::text);
    end loop;
  end if;
  return private.idem_finish(v_uid, p_client_request_id,
    jsonb_build_object('revealed', v_revealed, 'offer_report', p_stars <= 2));
end;
$$;
revoke all on function public.submit_rating(uuid, smallint, text[], uuid) from public, anon, authenticated, service_role;
grant execute on function public.submit_rating(uuid, smallint, text[], uuid) to authenticated;
comment on function public.submit_rating(uuid, smallint, text[], uuid) is
  '03 §4.8: rate the other side of a completed seat once; hidden until both have rated (features.ratings).';

-- 05 M48 and M11: the caller's completed rides still open to rate, the soonest to close first.
create function public.list_pending_ratings() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_window interval;
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('ratings') then
    return '[]'::jsonb;
  end if;
  v_window := make_interval(days => (private.setting('ratings.window') #>> '{}')::integer);
  return coalesce((
    select jsonb_agg(jsonb_build_object('booking_id', b.id, 'trip_id', t.id,
      'ratee_role', case when b.driver_id = v_uid then 'passenger' else 'driver' end,
      'other', jsonb_build_object('user_id', o.id, 'first_name', o.first_name, 'last_name', o.last_name,
        'verified', private.is_verified(o.id)),
      'direction', t.direction, 'campus_code', c.code, 'departure_at', t.departure_at,
      'completed_at', b.completed_at, 'window_closes_at', b.completed_at + v_window)
      order by b.completed_at, b.id)
    from public.bookings as b
    join public.trips as t on t.id = b.trip_id
    join public.campuses as c on c.id = t.campus_id
    join public.profiles as o on o.id = case when b.driver_id = v_uid then b.passenger_id else b.driver_id end
    where (b.driver_id = v_uid or b.passenger_id = v_uid)
      and b.completed_at is not null and b.completed_at + v_window >= now()
      and (b.status = 'completed' or b.status = 'disputed' and b.status_before_dispute = 'completed')
      and private.person(v_uid, o.id) is not null -- 02 §12.1: nobody blocked, banned, suspended or being deleted
      and not exists (select 1 from public.ratings as r where r.booking_id = b.id and r.rater_id = v_uid)
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.list_pending_ratings() from public, anon, authenticated, service_role;
grant execute on function public.list_pending_ratings() to authenticated;
comment on function public.list_pending_ratings() is
  '05 M48: the caller''s completed seats still open to rate (features.ratings).';

-- PT-PRIV-01: the export gains the member's ratings. The function is main's (630000) with that one section added.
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
    -- Trips as the driver, with their stops of the driver and the campus; the passengers' stops stay out.
    'trips', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'trip_id', t.id,
          'series_id', t.series_id,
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
      where a.actor_kind in ('moderator', 'admin'))
  )
$$;

-- 08 §20.7: the 12-month job (600000's body, with the ratings added).
create or replace function private.job_pseudonymise_history(p_now timestamptz default now()) returns integer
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
        or exists (select 1 from public.ratings as g where g.trip_id = t.id)
        or exists (select 1 from public.bookings as b
                   where b.trip_id = t.id
                     and (b.passenger_id is not null or b.driver_id is not null or b.series_booking_id is not null))
        -- B37: a standing seat made from a request of this trip still names the passenger through it
        or exists (select 1 from public.series_bookings as sb join public.ride_requests as q on q.id = sb.created_from_request_id
                   where q.trip_id = t.id)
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
  -- B37: the seat a weekly request made names the passenger, and the booking names the request: the link goes too (level 6
  -- of 03 §1.8: the seats, then the bookings below). A seat another transaction holds is left; the guard above brings the
  -- trip back the next night.
  update public.series_bookings as sb set created_from_request_id = null
  where sb.id in (
    select x.id from public.series_bookings as x
    where x.created_from_request_id in (select q.id from public.ride_requests as q where q.trip_id = any (v_due))
    order by x.id for update skip locked);
  -- B37: a booking that renewed a standing seat names it, and the seat names the passenger: the link goes with the ids.
  update public.bookings as b set passenger_id = null, driver_id = null, series_booking_id = null
  where b.trip_id = any (v_due);
  delete from public.trip_stops as s where s.trip_id = any (v_due);
  -- trip_changes is append-only except for the retention job (private.forbid_update_delete).
  perform set_config('cousj.retention_job', 'on', true);
  delete from public.trip_changes as c where c.trip_id = any (v_due);
  perform set_config('cousj.retention_job', '', true);
  update public.trips as t set driver_id = null, series_id = null where t.id = any (v_due);
  -- B75: a rating loses its ride, its rater and its times (they are the ride's, and the two sides of a seat share
  -- them), so it no longer says who rode with whom; the ratee keeps the stars, and a revealed one stays revealed.
  update public.ratings as g set booking_id = null, trip_id = null, rater_id = null, created_at = 'epoch',
    window_closes_at = 'epoch', revealed_at = case when g.revealed_at is not null then 'epoch'::timestamptz end
  where g.trip_id = any (v_due);
  delete from public.trip_series_exceptions as e
  where e.local_date <= (v_cutoff at time zone 'Asia/Beirut')::date;
  return cardinality(v_due);
end;
$$;
revoke all on function private.job_pseudonymise_history(timestamptz) from public, anon, authenticated, service_role;
