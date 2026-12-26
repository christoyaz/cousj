-- B70 part 2, extra X3 (docs/design/x3-pricing-impact.md §3.3, 03 §3.6 step 4): a weekly seat locked higher than the
-- week before is free to cancel until the departure, and its passenger is told with booking.renewed_price_up. Done by
-- triggers, so the renewal's text stays. A renewal now prices at its own p_now (the booking's confirmed_at).

-- What this passenger's standing seat was locked at the week before this trip, or null on the first week.
create function private.previous_week_lock(p_series_booking_id uuid, p_trip_id uuid) returns bigint
language sql stable security definer set search_path = ''
as $$
  select b.price_locked_minor
  from public.trips as this
  join public.trips as t on t.departure_at < this.departure_at
  join public.bookings as b on b.trip_id = t.id and b.series_booking_id = p_series_booking_id
  where this.id = p_trip_id and b.price_locked_minor is not null
  order by t.departure_at desc
  limit 1
$$;
revoke all on function private.previous_week_lock(uuid, uuid) from public, anon, authenticated, service_role;

-- 20261225350300's text, pricing at the booking's confirmed_at, with the free cancel on a dearer week.
-- replaces: private.bookings_price_lock 20261225350300
create or replace function private.bookings_price_lock() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_quote record;
begin
  select * into v_quote
  from private.seat_price(new.trip_id, 1 + (select count(*)::integer from public.bookings as b
    where b.trip_id = new.trip_id and b.status in ('confirmed', 'boarded')), coalesce(new.confirmed_at, now()));
  new.price_locked_minor := v_quote.amount_minor;
  if new.ride_request_id is not null then
    new.price_locked_minor := least(v_quote.amount_minor, coalesce(
      (select r.price_seen_minor from public.ride_requests as r where r.id = new.ride_request_id), 0));
  end if;
  new.pricing_settings_version := v_quote.pricing_settings_version;
  new.fuel_price_id := v_quote.fuel_price_id;
  new.electricity_price_id := v_quote.electricity_price_id;
  new.fx_rate_id := v_quote.fx_rate_id;
  if new.series_booking_id is not null
      and new.price_locked_minor > private.previous_week_lock(new.series_booking_id, new.trip_id) then
    select t.departure_at into new.free_cancel_until from public.trips as t where t.id = new.trip_id;
  end if;
  return new;
end;
$$;
revoke all on function private.bookings_price_lock() from public, anon, authenticated, service_role;

create function private.bookings_tell_dearer_week() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_t public.trips;
  v_claims text;
begin
  if new.price_locked_minor > private.previous_week_lock(new.series_booking_id, new.trip_id) then
    select * into v_t from public.trips as t where t.id = new.trip_id;
    -- The notice is the system's, as booking.renewed's is: an admin's save of the calendar can be the caller.
    v_claims := current_setting('request.jwt.claims', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    perform private.emit('booking.renewed_price_up', new.passenger_id,
      jsonb_build_object('trip_id', new.trip_id, 'booking_id', new.id, 'campus_id', v_t.campus_id,
        'direction', v_t.direction),
      'booking.renewed_price_up:' || new.id::text, new.confirmed_at);
    perform pg_catalog.set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  end if;
  return null;
end;
$$;
revoke all on function private.bookings_tell_dearer_week() from public, anon, authenticated, service_role;
create trigger bookings_tell_dearer_week after insert on public.bookings
  for each row when (new.series_booking_id is not null) execute function private.bookings_tell_dearer_week();

-- 03 §3.20 as amended (B70): booking.renewed_price_up. Copied whole from 20261225351700 with the one event added.
-- replaces: private.push_catalogue 20261225351700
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
    ('saved_search.match', 'push.trip_update', 'normal'),
    ('staff.report_new', 'push.staff', 'normal'), ('staff.report_escalated', 'push.staff', 'normal'),
    ('staff.contest_new', 'push.staff', 'normal'), ('staff.admin_granted', 'push.staff', 'normal'),
    ('staff.fuel_price_pending', 'push.staff', 'normal'), ('staff.fuel_price_failed', 'push.staff', 'normal'),
    ('staff.release_blocked', 'push.staff', 'normal'),
    ('staff.settlement_failed', 'push.staff', 'normal'),
    ('staff.wallet_invariants_red', 'push.staff', 'normal'), ('staff.core_invariants_red', 'push.staff', 'normal')
  ) as c (event, key, priority) on c.event = e.event
$$;

-- 03 §3.20: it is muted by "Trip changes", as booking.renewal_skipped is. 20261225352100's text with the one type added.
-- replaces: private.push_muted 20261225352100
create or replace function private.push_muted(p_uid uuid, p_event text, p_ctx jsonb) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.feature('notification_preferences') and coalesce((
    select not case
      when p_event in ('request.created', 'invite.created', 'invite.accepted', 'invite.declined', 'invite.expired')
        then p.requests
      when p_event in ('request.accepted', 'request.declined', 'request.expired', 'request.cancelled',
          'trip.edited', 'trip.route_changed', 'trip.cancelled', 'trip.started', 'booking.cancelled_by_passenger',
          'booking.removed_by_driver', 'booking.cancelled_by_system', 'booking.renewal_skipped',
          'booking.renewed_price_up', 'series_booking.ended', 'driver.at_pickup',
          'arrival.recorded', 'contest.resolved')
        or (p_event = 'late_arrival.marked' and p_ctx ->> 'side' = 'passenger')
        then p.trip_changes
      when p_event in ('reminder.t60', 'reminder.t15', 'rating.requested') then p.reminders
      when p_event = 'message.new' then p.messages
      when p_event = 'saved_search.match' then p.saved_rides
      else true
    end
    from public.notification_preferences as p
    where p.member_id = p_uid), false)
$$;
revoke all on function private.push_muted(uuid, text, jsonb) from public, anon, authenticated, service_role;
