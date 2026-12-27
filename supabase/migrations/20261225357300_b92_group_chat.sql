-- B92 part 1 (docs/design/review-log.md X7-3; 02 §6.5; 03 §3.15; 08 §23 X7): the trip's group chat, database only.
-- A trip_group conversation sits beside each booking's 1:1 thread. Its roster is public.conversation_members, kept by
-- one trigger on bookings (no booking function is re-created). It names no person on the conversation row, so every
-- function that finds a thread by driver_id, passenger_id or booking_id passes it by. send_message, the reads and the
-- broadcasts stay 1:1 until part 2. With features.group_chat off no group is ever created, so nothing is written.

alter table public.conversations
  add column kind text not null default 'direct' constraint conversations_kind_chk check (kind in ('direct', 'trip_group')),
  add column topic_key uuid,
  alter column booking_id drop not null;
alter table public.conversations add constraint conversations_shape_chk check (case kind
  when 'direct' then booking_id is not null and topic_key is null
  else booking_id is null and passenger_id is null and driver_id is null
    and driver_read_at is null and passenger_read_at is null and topic_key is not null end);
create unique index conversations_trip_group_key on public.conversations (trip_id) where kind = 'trip_group';
create unique index conversations_topic_key on public.conversations (topic_key);
grant select (kind, topic_key) on public.conversations to authenticated;

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  member_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  read_at timestamptz,
  primary key (conversation_id, member_id)
);
create index conversation_members_member_id_left_at_idx on public.conversation_members (member_id, left_at);
alter table public.conversation_members enable row level security;
revoke all on public.conversation_members from public, anon, authenticated, service_role;
grant select on public.conversation_members to authenticated;

-- A current row of the roster, for an account that may still read chat (as private.conversation_member), until the
-- purge date. Blocks are per pair inside a group (X7-3), so none closes the group itself.
create function private.conversation_group_member(p_viewer uuid, p_conv uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(p_viewer is not null and not exists (
    select 1 from public.profile_private as pp
    where pp.user_id = p_viewer and pp.account_status in ('banned', 'deleting')) and exists (
    select 1 from public.conversations as c
    join public.conversation_members as m on m.conversation_id = c.id
    where c.id = p_conv and c.kind = 'trip_group' and c.purge_after > now()
      and m.member_id = p_viewer and m.left_at is null), false)
$$;
revoke all on function private.conversation_group_member(uuid, uuid) from public, anon, authenticated, service_role;

-- replaces: private.rls_conversation_member 20261216016000
-- The policy helper now answers for both kinds. private.conversation_member stays the 1:1 rule that send_message,
-- list_conversations, list_messages and mark_conversation_read use, so they answer not_found for a group.
create or replace function private.rls_conversation_member(p_conv uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.conversation_member((select auth.uid()), p_conv)
    or private.conversation_group_member((select auth.uid()), p_conv)
$$;
revoke all on function private.rls_conversation_member(uuid) from public, anon, service_role;
grant execute on function private.rls_conversation_member(uuid) to authenticated;

-- replaces: private.rls_conversation_topic 20261216017000
-- A 1:1 thread's topic is its id; a group's is its topic_key, which rotates when somebody leaves.
create or replace function private.rls_conversation_topic(p_topic text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.conversation_member((select auth.uid()), private.topic_uuid(p_topic))
    or exists (
      select 1 from public.conversations as c
      where c.topic_key = private.topic_uuid(p_topic)
        and private.conversation_group_member((select auth.uid()), c.id))
$$;
revoke all on function private.rls_conversation_topic(text) from public, anon, service_role;
grant execute on function private.rls_conversation_topic(text) to authenticated;

-- The roster as a member reads it: current rows only, without a member either side of a block.
create function private.rls_conversation_roster(p_conv uuid, p_member uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.conversation_group_member((select auth.uid()), p_conv)
    and not private.is_blocked_between((select auth.uid()), p_member)
$$;
revoke all on function private.rls_conversation_roster(uuid, uuid) from public, anon, service_role;
grant execute on function private.rls_conversation_roster(uuid, uuid) to authenticated;
create policy conversation_members_select on public.conversation_members for select to authenticated using (
  left_at is null and private.rls_conversation_roster(conversation_id, member_id));

-- Group messages need the per-pair block filter and the joined_at bound (part 2): until then none is readable.
drop policy messages_select on public.messages;
create policy messages_select on public.messages for select to authenticated using (
  hidden_at is null and private.rls_conversation_member(conversation_id)
  and exists (select 1 from public.conversations as c where c.id = conversation_id and c.kind = 'direct'));

-- Makes the roster what the trip's bookings say: the driver, and every passenger whose seat is confirmed, boarded or
-- completed (a contested seat counts as it stood before the contest). The group's row lock orders two changes of one
-- trip, and the second reads what the first committed.
create function private.sync_trip_group(p_trip uuid, p_may_open boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_conv uuid;
  v_members uuid[];
begin
  if p_may_open and (private.setting('features.group_chat') #>> '{}')::boolean then
    insert into public.conversations (trip_id, kind, topic_key, read_only_at, purge_after)
    select t.id, 'trip_group', gen_random_uuid(), least(d.read_only, d.purge), d.purge
    from public.trips as t
    cross join lateral (select
      t.window_end_at + make_interval(hours => (private.setting('chat.read_only_after_trip') #>> '{}')::int) as read_only,
      t.window_end_at + make_interval(days => (private.setting('chat.purge_after_trip') #>> '{}')::int) as purge) as d
    where t.id = p_trip
    on conflict (trip_id) where kind = 'trip_group' do nothing;
  end if;
  select c.id into v_conv from public.conversations as c
  where c.trip_id = p_trip and c.kind = 'trip_group' for update;
  if v_conv is null then
    return;
  end if;

  select coalesce(array_agg(x.id), '{}') into v_members from (
    select t.driver_id as id from public.trips as t where t.id = p_trip and t.driver_id is not null
    union
    select b.passenger_id from public.bookings as b
    where b.trip_id = p_trip and b.passenger_id is not null
      and case when b.status = 'disputed' then b.status_before_dispute else b.status end
        in ('confirmed', 'boarded', 'completed')) as x;

  update public.conversation_members as m set left_at = now()
  where m.conversation_id = v_conv and m.left_at is null and m.member_id <> all (v_members);
  if found then
    update public.conversations as c set topic_key = gen_random_uuid() where c.id = v_conv;
  end if;
  insert into public.conversation_members as m (conversation_id, member_id)
  select v_conv, u.id from unnest(v_members) as u (id)
  on conflict (conversation_id, member_id) do update set joined_at = now(), left_at = null, read_at = null
  where m.left_at is not null;
end;
$$;
revoke all on function private.sync_trip_group(uuid, boolean) from public, anon, authenticated, service_role;

-- Every path that ends or starts a seat writes bookings. Only a booking turning confirmed may open the group; an
-- existing group is kept true even with the flag off again, so nobody who left stays on it.
create function private.bookings_sync_group() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.sync_trip_group(old.trip_id, false);
  elsif tg_op = 'INSERT' then
    perform private.sync_trip_group(new.trip_id, new.status = 'confirmed');
  elsif old.status is distinct from new.status or old.passenger_id is distinct from new.passenger_id then
    perform private.sync_trip_group(new.trip_id, new.status = 'confirmed' and old.status is distinct from new.status);
  end if;
  return null;
end;
$$;
revoke all on function private.bookings_sync_group() from public, anon, authenticated, service_role;
create trigger bookings_sync_group after insert or update of status, passenger_id or delete on public.bookings
  for each row execute function private.bookings_sync_group();

-- A deleted profile takes its roster rows with it (the cascade), which is a loss too: rotate the topic.
create function private.rotate_group_topic() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.left_at is null then
    update public.conversations as c set topic_key = gen_random_uuid()
    where c.id = old.conversation_id and c.kind = 'trip_group';
  end if;
  return null;
end;
$$;
revoke all on function private.rotate_group_topic() from public, anon, authenticated, service_role;
create trigger conversation_members_rotate after delete on public.conversation_members
  for each row execute function private.rotate_group_topic();

-- 08 §20.10: the export gains the member's group rows (PT-PRIV-01). The rest is 20261225354100's, unchanged.
-- replaces: private.export_data 20261225354100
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
    -- B92: the member's place in each trip group and what they wrote there; co-riders are not named. A group past its
    -- purge date is gone, as a 1:1 thread is.
    'group_chats', (
      select coalesce(jsonb_agg(jsonb_build_object('conversation_id', g.id, 'trip_id', g.trip_id,
          'joined_at', x.joined_at, 'left_at', x.left_at, 'read_at', x.read_at,
          'messages', (
            select coalesce(jsonb_agg(jsonb_build_object('kind', m.kind, 'body', m.body,
                'quick_reply_code', m.quick_reply_code, 'at', m.created_at) order by m.created_at, m.id), '[]')
            from public.messages as m where m.conversation_id = g.id and m.sender_id = p_uid))
        order by x.joined_at, g.id), '[]')
      from public.conversation_members as x
      join public.conversations as g on g.id = x.conversation_id
      where x.member_id = p_uid and g.purge_after > now()),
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
