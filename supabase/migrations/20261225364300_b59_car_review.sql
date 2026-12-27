-- B59, C13 (x3-pricing-impact §4.3, 02 §6.11.2, 06 §9.13 with S0-139): a car saved as a category default waits for a
-- moderator, who approves it, lowers its category or rejects it; a new plate or year on an accepted one waits again,
-- and a rejected one stays rejected until its model changes. The
-- price functions read review_status from their own migration. The member's export carries the three review fields.
-- Forward-only.
-- replaces: private.export_data 20261225362600

create type public.vehicle_review_status as enum ('not_required', 'pending', 'approved', 'downgraded', 'rejected');
alter table public.vehicles
  add column review_status public.vehicle_review_status not null default 'not_required',
  add column review_reasons text[] not null default '{}',
  add column reviewed_by uuid references public.profiles (id) on delete set null,
  add column reviewed_at timestamptz;
create index vehicles_review_idx on public.vehicles (review_status) where review_status = 'pending';
create index vehicles_reviewed_by_idx on public.vehicles (reviewed_by);

create function private.vehicle_review_on_model() returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- upsert_vehicle writes the model on every save; the admin's own decision moves reviewed_at.
  if tg_op = 'UPDATE' then
    if new.reviewed_at is distinct from old.reviewed_at then
      return new;
    end if;
    -- Another model is judged afresh. A new plate or year reopens only an accepted car: it never lifts a rejection.
    if new.vehicle_model_id is not distinct from old.vehicle_model_id and (old.review_status not in ('approved', 'downgraded')
        or (new.plate, new.model_year) is not distinct from (old.plate, old.model_year)) then
      return new;
    end if;
  elsif new.reviewed_at is not null then
    return new;
  end if;
  if exists (select 1 from public.vehicle_models as m where m.id = new.vehicle_model_id and m.is_category_default) then
    new.review_status := 'pending';
    new.review_reasons := array['category_fallback'];
  else
    new.review_status := 'not_required';
    new.review_reasons := '{}';
  end if;
  new.reviewed_by := null;
  new.reviewed_at := null;
  return new;
end;
$$;
revoke all on function private.vehicle_review_on_model() from public, anon, authenticated, service_role;
comment on function private.vehicle_review_on_model() is
  'A category default model sets the car''s review to pending; another model clears it; the admin''s own decision is left alone (x3 §4.3).';
create trigger vehicles_review before insert or update of vehicle_model_id, plate, model_year on public.vehicles
  for each row execute function private.vehicle_review_on_model();

-- The cars saved before this migration.
update public.vehicles as v set review_status = 'pending', review_reasons = array['category_fallback']
  from public.vehicle_models as m
  where m.id = v.vehicle_model_id and m.is_category_default and v.archived_at is null;

do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue() || '{
      "vehicle_review.decide": {"fields": ["decision", "category"], "reason": true}
    }'::jsonb)::text));
end;
$migration$;

create function public.admin_list_vehicle_reviews() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
begin
  perform private.assert_vehicles_on();
  return coalesce((
    select jsonb_agg(jsonb_build_object('vehicle_id', x.id, 'vehicle_model_id', x.vehicle_model_id,
        'owner', jsonb_build_object('user_id', x.owner_id, 'display_name', x.first_name || ' ' || x.last_name),
        'make', x.make, 'model', x.model, 'variant', x.variant, 'category', x.category, 'year', x.model_year,
        'l_per_100km', x.l_per_100km, 'kwh_per_100km', x.kwh_per_100km, 'reasons', to_jsonb(x.review_reasons),
        'created_at', x.created_at)
      order by x.created_at, x.id)
    from (
      select v.id, v.vehicle_model_id, v.owner_id, v.model_year, v.review_reasons, v.created_at,
        p.first_name, p.last_name, m.make, m.model, m.variant, m.category, m.l_per_100km, m.kwh_per_100km
      from public.vehicles as v
      join public.vehicle_models as m on m.id = v.vehicle_model_id
      join public.profiles as p on p.id = v.owner_id
      where v.review_status = 'pending' and v.archived_at is null and v.owner_id <> v_actor
      order by v.created_at, v.id limit 100) as x), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_vehicle_reviews() from public, anon, service_role;
grant execute on function public.admin_list_vehicle_reviews() to authenticated;
comment on function public.admin_list_vehicle_reviews() is
  'The cars waiting for review, oldest first, at most 100, the caller''s own left out; no plate (06 §9.13): moderator or admin with MFA.';

-- p_vehicle_model_id and p_model_year are what the moderator was looking at: a car changed since is not decided unseen.
create function public.admin_decide_vehicle_review(p_vehicle_id uuid, p_vehicle_model_id bigint, p_model_year integer,
  p_decision text, p_reason text, p_category text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_reason constant text := private.require_reason(p_reason);
  v_now constant timestamptz := now();
  v_owner uuid;
  v_vehicle public.vehicles;
  v_old public.vehicle_models;
  v_model bigint;
  v_litres numeric;
  v_status public.vehicle_review_status;
begin
  perform private.assert_vehicles_on();
  if p_vehicle_id is null then
    perform private.invalid_input('vehicle_id', 'required');
  end if;
  if p_vehicle_model_id is null then
    perform private.invalid_input('vehicle_model_id', 'required');
  end if;
  if p_model_year is null then
    perform private.invalid_input('model_year', 'required');
  end if;
  if p_decision is null or p_decision not in ('approve', 'downgrade', 'reject') then
    perform private.invalid_input('decision', 'one_of');
  end if;
  if (p_decision = 'downgrade') <> (p_category is not null) then
    perform private.invalid_input('category', case when p_category is null then 'required' else 'not_allowed' end);
  end if;
  select v.owner_id into v_owner from public.vehicles as v where v.id = p_vehicle_id and v.archived_at is null;
  if v_owner is null then
    perform private.not_found('vehicle_id');
  end if;
  if v_owner = v_actor then
    raise exception using errcode = 'PT403', message = 'self_action_forbidden', hint = 'errors.self_action_forbidden';
  end if;
  -- The lock the owner's saves and deletes of cars and their account deletion take (03 §1.8 level 4), then the car:
  -- a save already running cannot write the old model back over the decision. No row of the member before it, which
  -- a deletion locks after it.
  perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_owner));
  select v.* into v_vehicle from public.vehicles as v
    where v.id = p_vehicle_id and v.archived_at is null for no key update;
  if v_vehicle.id is null then
    perform private.not_found('vehicle_id');
  end if;
  if v_vehicle.review_status <> 'pending' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_vehicle.review_status, 'allowed', array['pending'])::text,
      hint = 'errors.invalid_state';
  end if;
  if v_vehicle.vehicle_model_id <> p_vehicle_model_id or v_vehicle.model_year <> p_model_year then
    raise exception using errcode = 'PT409', message = 'version_conflict', hint = 'errors.version_conflict';
  end if;
  v_model := v_vehicle.vehicle_model_id;
  v_status := case p_decision when 'approve' then 'approved' when 'reject' then 'rejected' else 'downgraded' end;
  if p_decision = 'downgrade' then
    select m.* into v_old from public.vehicle_models as m where m.id = v_vehicle.vehicle_model_id;
    select m.id, m.l_per_100km into v_model, v_litres from public.vehicle_models as m
      where m.is_category_default and m.active and m.category::text = p_category;
    -- Lower only: a decision here never raises what a passenger can be asked.
    if v_litres is null or v_old.l_per_100km is null or v_litres >= v_old.l_per_100km then
      perform private.invalid_input('category', 'lower_only');
    end if;
  end if;
  update public.vehicles as v
    set vehicle_model_id = v_model, review_status = v_status, reviewed_by = v_actor, reviewed_at = v_now
    where v.id = p_vehicle_id;
  -- The message before the audit row, which locks the hash chain last (03 §1.8).
  perform private.sanction_notify('vehicle.review_decided', v_owner, jsonb_build_object('vehicle_id', p_vehicle_id),
    'vehicle.review_decided:' || p_vehicle_id::text || ':' || extract(epoch from v_now)::text);
  perform private.audit(v_actor, 'vehicle_review.decide', 'vehicle', p_vehicle_id::text,
    jsonb_strip_nulls(jsonb_build_object('decision', p_decision, 'category', p_category)), v_reason);
  return jsonb_build_object('vehicle_id', p_vehicle_id, 'review_status', v_status);
end;
$$;
revoke all on function public.admin_decide_vehicle_review(uuid, bigint, integer, text, text, text) from public, anon, service_role;
grant execute on function public.admin_decide_vehicle_review(uuid, bigint, integer, text, text, text) to authenticated;
comment on function public.admin_decide_vehicle_review(uuid, bigint, integer, text, text, text) is
  'Decides a pending car review (06 §9.13): approve, downgrade to a smaller category default, or reject; a reason; moderator or admin with MFA, never their own car; the driver told; audited vehicle_review.decide.';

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
          case when pp.rating_count >= (private.setting('ratings.min_for_average') #>> '{}')::integer
            then pp.rating_avg end)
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

