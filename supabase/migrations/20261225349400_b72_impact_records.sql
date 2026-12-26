-- B72 part 1 (design 04 §8.1; 02 §6.1.2, §6.4.5, §6.11.7; 03 TR-8): the Impact USJ figures, frozen once per completed
-- seat when its trip completes. The totals and get_impact_summary follow in part 2. As built, until the prices are
-- wired into bookings: money_saved_minor is null (never a made-up zero), the peak factor is 1 (trips.peak_applied comes
-- with B70) and the default 8.0 L/100 km applies; a member's own car (B57) is read before features.vehicles goes on.
--
-- replaces: private.apply_insertion_quote 20261225332000
-- replaces: private.export_data 20261225348300
-- replaces: private.job_complete_trips 20261216008000

create type public.commute_counterfactual as enum
  ('drive_alone', 'dropped_off', 'bus_taxi_service', 'walk_other', 'not_answered');
alter table public.profile_private
  add column commute_counterfactual public.commute_counterfactual not null default 'not_answered';

alter table public.bookings add column direct_distance_m integer
  constraint bookings_direct_distance_chk check (direct_distance_m >= 0);

create table public.impact_records (
  booking_id uuid primary key references public.bookings (id) on delete restrict,
  trip_id uuid not null references public.trips (id) on delete restrict,
  campus_id uuid not null references public.campuses (id) on delete restrict,
  occurred_on date not null,
  on_board_m integer not null check (on_board_m >= 0),
  direct_m integer not null check (direct_m >= 0),
  detour_share_m integer not null check (detour_share_m >= 0),
  s_p numeric(3,2) not null check (s_p in (0, 0.5, 1)),
  l_cf_per_100km numeric(7,4),
  k numeric(5,3) not null,
  litres_avoided_ml integer not null check (litres_avoided_ml >= 0),
  co2_avoided_g integer not null check (co2_avoided_g >= 0),
  money_saved_minor bigint check (money_saved_minor >= 0),
  method_version text not null,
  created_at timestamptz not null default now()
);
create index impact_records_campus_idx on public.impact_records (campus_id, occurred_on);
create index impact_records_trip_idx on public.impact_records (trip_id);
alter table public.impact_records enable row level security;
-- The passenger's own figure only; totals are definer functions.
create policy impact_records_select on public.impact_records for select to authenticated using (
  exists (select 1 from public.bookings as b
    where b.id = impact_records.booking_id and b.passenger_id = (select auth.uid())));
revoke all on public.impact_records from anon, authenticated;
grant select on public.impact_records to authenticated;

-- 04 §8.1, §8.3: litres avoided = s_p × direct km × L_cf / 100 × k − the passenger's share of the detour; CO₂ is
-- 2.348 kg per litre of petrol (EPA, research 11 §4). Both floor at zero.
create function private.impact_figures(
  p_direct_m integer, p_s numeric, p_l_cf numeric, p_k numeric, p_detour_share_m integer, p_driver_l numeric
) returns table (litres_avoided_ml integer, co2_avoided_g integer)
language sql immutable set search_path = ''
as $$
  select pg_catalog.round(x.litres * 1000)::integer, pg_catalog.floor(x.litres * 2348)::integer
  from (select greatest(0, p_s * (p_direct_m / 1000.0) * p_l_cf / 100 * p_k
    - (p_detour_share_m / 1000.0) * p_driver_l / 100 * p_k) as litres) as x;
$$;
revoke all on function private.impact_figures(integer, numeric, numeric, numeric, integer, numeric)
  from public, anon, authenticated, service_role;

-- One row per completed seat of the trip that has real distances; again, it writes nothing.
create function private.freeze_impact(p_trip_id uuid, p_now timestamptz) returns void
language sql volatile set search_path = ''
as $$
  with trip as (
    select t.id, t.campus_id, t.direction, (t.departure_at at time zone 'Asia/Beirut')::date as occurred_on,
      greatest(0, t.route_distance_m - t.base_distance_m) as detour_m, t.route_status = 'stale' as stale
    from public.trips as t
    -- 'stale': a stop was removed or added and the route recompute has not applied (B36). The last real route (it has
    -- a dataset version; an estimate has none, 04 §3.7) still describes the drive after a removal, so one rider's cancel
    -- or absence does not take the others' figures away. It never ran by an added stop (a weekly renewal), which has no
    -- leg: then nothing is written for the trip.
    where t.id = p_trip_id
      and (t.route_status = 'ready' or t.route_status = 'stale' and t.osrm_dataset_version is not null)
      and t.route_distance_m is not null and t.base_distance_m is not null
      and not (t.route_status = 'stale' and exists (select 1 from public.trip_stops as n
        where n.trip_id = t.id and n.status <> 'removed' and n.seq > 0 and n.leg_distance_m is null))
  ), seats as (
    -- A weekly seat's later dates are booked without a quote (B37): the same pin and campus, so the distance of the
    -- seat's first booking.
    select b.id, coalesce(b.direct_distance_m, (select f.direct_distance_m from public.bookings as f
        where f.series_booking_id = b.series_booking_id and f.direct_distance_m is not null
        order by f.created_at, f.id limit 1)) as direct_m, s.seq,
      case coalesce(p.commute_counterfactual, 'not_answered')
        when 'drive_alone' then 1.0 when 'dropped_off' then 1.0 when 'not_answered' then 0.5 else 0.0 end as s_p,
      pg_catalog.count(*) over () as riders
    from public.bookings as b
    left join public.trip_stops as s on s.id = b.pickup_stop_id
    left join public.profile_private as p on p.user_id = b.passenger_id
    where b.trip_id = p_trip_id and b.status = 'completed'
  ), legs as (
    -- Km on board: the legs after the passenger's pickup (to campus), or up to their drop-off (from campus).
    -- While the route is stale, a stop removed since it was written is still part of it, and only such a stop still
    -- has a leg (trips_drop_removed_legs below).
    select x.id, x.direct_m, x.s_p, x.riders, t.id as trip_id, t.campus_id, t.occurred_on, t.detour_m,
      (select case when pg_catalog.count(*) = pg_catalog.count(l.leg_distance_m)
          then pg_catalog.sum(l.leg_distance_m)::integer end
        from public.trip_stops as l
        where l.trip_id = t.id and (l.status <> 'removed' or t.stale and l.leg_distance_m is not null) and l.seq > 0
          and case when t.direction = 'to_campus' then l.seq > x.seq else l.seq <= x.seq end) as on_board_m
    from seats as x cross join trip as t
  )
  insert into public.impact_records (booking_id, trip_id, campus_id, occurred_on, on_board_m, direct_m, detour_share_m,
    s_p, l_cf_per_100km, k, litres_avoided_ml, co2_avoided_g, method_version, created_at)
  select l.id, l.trip_id, l.campus_id, l.occurred_on, l.on_board_m, l.direct_m, d.share_m, l.s_p, 8.0, 1.0,
    f.litres_avoided_ml, f.co2_avoided_g, 'v1', p_now
  from legs as l
  cross join lateral (select pg_catalog.round(l.detour_m::numeric / l.riders)::integer as share_m) as d
  cross join lateral private.impact_figures(l.direct_m, l.s_p, 8.0, 1.0, d.share_m, 8.0) as f
  where l.direct_m is not null and l.on_board_m is not null
  on conflict (booking_id) do nothing;
$$;
revoke all on function private.freeze_impact(uuid, timestamptz) from public, anon, authenticated, service_role;

-- A route written after a stop was removed no longer runs by that stop: drop its legs, so that a later cancel does
-- not count them again in the km on board.
create function private.drop_removed_legs() returns trigger
language plpgsql set search_path = ''
as $$
begin
  update public.trip_stops as s set leg_distance_m = null, leg_duration_s = null
  where s.trip_id = new.id and s.status = 'removed';
  return null;
end;
$$;
revoke all on function private.drop_removed_legs() from public, anon, authenticated, service_role;
create trigger trips_drop_removed_legs after update of route_status on public.trips
  for each row when (old.route_status = 'stale' and new.route_status <> 'stale')
  execute function private.drop_removed_legs();

create or replace function private.apply_insertion_quote(
  p_trip_id uuid,
  p_quote_id uuid,
  p_booking_id uuid,
  p_now timestamptz
) returns integer
language plpgsql volatile set search_path = ''
as $$
declare
  v_trip public.trips;
  v_quote private.route_quotes;
  v_booking public.bookings;
  v_request public.ride_requests;
  v_threshold integer;
  v_moved uuid[];
  v_arrival timestamptz;
  v_stop jsonb;
  v_new jsonb;
  v_eta timestamptz;
  v_stop_id uuid;
  v record;
begin
  select * into v_quote from private.route_quotes as q where q.id = p_quote_id;
  -- The quote can go between the caller's check and this read: the check's own refusal, and nothing is saved.
  if not found then
    perform private.invalid_input('p_route_quote_id', 'quote_unknown');
  end if;
  select * into v_booking from public.bookings as b where b.id = p_booking_id;
  select * into v_request from public.ride_requests as r where r.id = v_booking.ride_request_id;
  v_threshold := (private.setting('route.shift_notify_threshold_s') #>> '{}')::integer;
  v_arrival := (v_quote.stops -> (jsonb_array_length(v_quote.stops) - 1) ->> 'eta_at')::timestamptz;

  update public.trips as t set route_line = v_quote.route_line, route_distance_m = v_quote.distance_m,
    route_duration_s = v_quote.duration_s, planned_arrival_at = v_arrival,
    window_end_at = coalesce(t.latest_arrival_at, v_arrival, t.departure_at + interval '2 hours') + interval '30 minutes',
    route_status = (case when v_quote.estimated or v_quote.provider = 'fallback' then 'estimated' else 'ready' end)::public.route_status,
    osrm_dataset_version = v_quote.osrm_dataset_version,
    seats_booked = t.seats_booked + 1, route_version = t.route_version + 1
  where t.id = p_trip_id
  returning * into v_trip;

  -- DL-3: the existing pickups the quote moves later by more than the threshold (its shifts, 04 §3.3.3 step 5).
  v_moved := array(select (h ->> 'stop_id')::uuid from jsonb_array_elements(v_quote.shifts) as h
    where (h ->> 'shift_s')::integer > v_threshold);
  for v in
    select b.id, b.passenger_id from public.bookings as b join public.trip_stops as s on s.booking_id = b.id
    where s.trip_id = p_trip_id and s.kind = 'pickup' and s.id = any (v_moved) and b.status in ('confirmed', 'boarded')
    order by b.id
    for update of b
  loop
    update public.bookings as b set free_cancel_until = v_trip.departure_at where b.id = v.id;
    if v.passenger_id is not null then
      perform private.emit('trip.route_changed', v.passenger_id,
        jsonb_build_object('trip_id', v_trip.id, 'booking_id', v.id, 'campus_id', v_trip.campus_id,
          'direction', v_trip.direction),
        'trip.route_changed:' || v.id::text || ':' || v_trip.route_version::text, p_now);
    end if;
  end loop;

  for v_stop in
    select s.x from jsonb_array_elements(v_quote.stops) with ordinality as s (x, o)
    where s.x ->> 'stop_id' is not null
    order by s.o desc
  loop
    v_eta := (v_stop ->> 'eta_at')::timestamptz;
    update public.trip_stops as ts set seq = (v_stop ->> 'seq')::smallint, planned_eta_at = v_eta,
      leg_distance_m = (v_stop ->> 'leg_distance_m')::integer, leg_duration_s = (v_stop ->> 'leg_duration_s')::integer,
      promised_at = case when ts.kind = 'pickup' and ts.id = any (v_moved) then greatest(ts.promised_at, v_eta)
        else ts.promised_at end
    where ts.id = (v_stop ->> 'stop_id')::uuid and ts.trip_id = p_trip_id;
  end loop;

  select s.x into v_new from jsonb_array_elements(v_quote.stops) as s (x) where s.x ->> 'stop_id' is null;
  v_eta := (v_new ->> 'eta_at')::timestamptz;
  insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at,
    leg_distance_m, leg_duration_s)
  values (p_trip_id, (v_new ->> 'seq')::smallint, (v_new ->> 'kind')::public.stop_kind, v_booking.passenger_id,
    v_booking.id, v_request.pickup_point, v_request.pickup_label, v_eta,
    case when v_new ->> 'kind' = 'pickup' then v_eta end,
    (v_new ->> 'leg_distance_m')::integer, (v_new ->> 'leg_duration_s')::integer)
  returning id into v_stop_id;
  -- 04 §3.3.4, §8.1: the passenger's own pin ↔ campus, kept for Impact USJ; never an estimate (04 §3.7).
  update public.bookings as b set pickup_stop_id = v_stop_id,
    direct_distance_m = case when not v_quote.estimated and v_quote.provider <> 'fallback' then v_quote.direct_distance_m end
  where b.id = p_booking_id;
  return v_trip.route_version;
end;
$$;

create or replace function private.job_complete_trips(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_window constant interval := pg_catalog.make_interval(mins => (private.setting('contest.window') #>> '{}')::integer);
  v_trip uuid;
  v_driver uuid;
  v_verify uuid[] := '{}'::uuid[];
  v_rows integer := 0;
begin
  for v_trip in
    select t.id from public.trips as t
    where t.status = 'arrived' and t.arrived_at + v_window <= p_now
    order by t.arrived_at, t.id
    for update skip locked
  loop
    begin
      continue when exists (select 1 from public.bookings as b
          where b.trip_id = v_trip and b.status in ('confirmed', 'boarded', 'disputed'))
        or exists (select 1 from public.disputes as d where d.trip_id = v_trip and d.status = 'open')
        or exists (select 1 from public.reliability_events as r
          where r.trip_id = v_trip and r.status in ('pending', 'disputed'));
      update public.trips as t set status = 'completed', completed_at = p_now
      where t.id = v_trip
      returning t.driver_id into v_driver;
      if v_driver is not null and exists (select 1 from public.bookings as b
          where b.trip_id = v_trip and b.status = 'completed') then
        v_verify := v_verify || v_driver;
      end if;
      v_rows := v_rows + 1;
      -- 04 §8.1: the figures are frozen here. A fault in them never holds a trip back.
      begin
        perform private.freeze_impact(v_trip, p_now);
      exception when others then
        raise warning 'job_complete_trips: impact of trip % not frozen (%)', v_trip, sqlstate;
      end;
    exception when others then
      raise warning 'job_complete_trips: trip % skipped (%)', v_trip, sqlstate;
    end;
  end loop;
  perform private.mark_verified_all(v_verify, p_now);
  return v_rows;
end;
$$;
revoke all on function private.job_complete_trips(timestamptz) from public, anon, authenticated, service_role;

-- 08 §20.10: the export holds the new answer and figures (the latest definition, 20261222630000, plus those two).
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
      where a.actor_kind in ('moderator', 'admin'))
  )
$$;
