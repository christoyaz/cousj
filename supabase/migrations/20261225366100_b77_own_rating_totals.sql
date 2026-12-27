-- B77 (X4; the student, 27 Dec 2026): a member reads only their own totals, never single ratings. No client role reads
-- public.ratings any more (rows go in through submit_rating; totals come from get_my_rating_summary and the card
-- reads). A member's own average and tags, in the summary and in the export, are the grouped ones others see
-- (public_rating_avg, moved by three or more ratings at once): a live total read twice would give one rating by
-- difference. The count stays live.
drop policy ratings_select on public.ratings;
revoke select on public.ratings from authenticated;

alter table public.profile_private add column public_rating_tags jsonb not null default '{}'::jsonb;

-- Ratings already grouped before this migration: the tags of the first public_rating_count.
update public.profile_private as pp set public_rating_tags = coalesce((
  select jsonb_object_agg(s.tag, s.n)
  from (select t.tag, count(*) as n
        from (select r.tags from public.ratings as r
              where r.ratee_id = pp.user_id and r.revealed_at is not null
              order by r.revealed_at, r.id limit pp.public_rating_count) as g
        cross join unnest(g.tags) as t(tag)
        group by t.tag) as s), '{}'::jsonb)
where pp.public_rating_count > 0;

-- replaces: private.refresh_rating 20261225348800
create or replace function private.refresh_rating(p_uid uuid) returns void
language sql volatile set search_path = ''
as $$
  update public.profile_private as pp set rating_count = a.n, rating_avg = a.avg,
    public_rating_count = case when a.n >= pp.public_rating_count + 3 then a.n else pp.public_rating_count end,
    public_rating_avg = case when a.n >= pp.public_rating_count + 3 then a.avg else pp.public_rating_avg end,
    public_rating_tags = case when a.n >= pp.public_rating_count + 3 then coalesce((
        select jsonb_object_agg(s.tag, s.n)
        from (select t.tag, count(*) as n from public.ratings as g cross join unnest(g.tags) as t(tag)
              where g.ratee_id = p_uid and g.revealed_at is not null group by t.tag) as s), '{}'::jsonb)
      else pp.public_rating_tags end
  from (select count(*)::integer as n, round(avg(r.stars), 2) as avg from public.ratings as r
    where r.ratee_id = p_uid and r.revealed_at is not null) as a
  where pp.user_id = p_uid;
$$;

-- replaces: public.get_my_rating_summary 20261225347800
create or replace function public.get_my_rating_summary() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_min integer;
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('ratings') then
    return null;
  end if;
  v_min := (private.setting('ratings.min_for_average') #>> '{}')::integer;
  return (
    select jsonb_build_object(
      'average', case when pp.public_rating_count >= v_min then pp.public_rating_avg end,
      'count', pp.rating_count,
      'min_for_average', v_min,
      -- The tags of the ratings that average covers, kept with it by private.refresh_rating.
      'tags', case when pp.public_rating_count >= v_min then pp.public_rating_tags else '{}'::jsonb end,
      'reliability', private.reliability_counts(v_uid, now()))
    from public.profile_private as pp
    where pp.user_id = v_uid);
end;
$$;
revoke all on function public.get_my_rating_summary() from public, anon, authenticated, service_role;
grant execute on function public.get_my_rating_summary() to authenticated;
comment on function public.get_my_rating_summary() is
  '05 M49: the caller''s rating count, grouped average and tag counts, and reliability counts (features.ratings).';

-- replaces: private.export_data 20261225365900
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
        -- Below ratings.min_for_average an average says one person's stars, so it is left out (08 §13.5).
        select jsonb_build_object('count', pp.rating_count, 'average',
          case when pp.public_rating_count >= (private.setting('ratings.min_for_average') #>> '{}')::integer
            then pp.public_rating_avg end)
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
          'updated_at', v.updated_at, 'review_status', v.review_status, 'review_reasons', to_jsonb(v.review_reasons),
          'reviewed_at', v.reviewed_at)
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
          'price_mode', t.price_mode,
          'price_cap_minor', t.price_cap_minor,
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
          'price_mode', s.price_mode,
          'price_cap_minor', s.price_cap_minor,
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
          'price_seen_minor', r.price_seen_minor,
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
          'price_locked_minor', b.price_locked_minor,
          'price_final_minor', b.price_final_minor,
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
