-- B70 part 2c, extra X3 (docs/design/x3-pricing-impact.md §3.3): what each seat cost is set when the trip stops,
-- by triggers, so that no arrival, interruption or dispute function is re-created. Nothing here moves money: the
-- wallet (X6) reads price_final_minor if it is built.

alter table public.trips
  add column final_paid_seats smallint constraint trips_final_paid_seats_chk check (final_paid_seats >= 0),
  add column settle_l_per_100km numeric(7,4),
  add column settle_kwh_per_100km numeric(7,4),
  add column settle_pending_review boolean;
alter table public.bookings
  add column price_final_minor bigint constraint bookings_price_final_chk check (price_final_minor >= 0),
  add column price_counted boolean not null default false;

-- One seat of a trip when p_passengers seats are paid. With a booking of that trip, the rows are the booking's.
-- replaces: private.seat_price 20261225351200
create or replace function private.seat_price(p_trip_id uuid, p_passengers integer, p_at timestamptz default now(),
  p_booking_id uuid default null)
returns table (amount_minor bigint, currency char(3), fuel_price_id bigint, electricity_price_id bigint,
  fx_rate_id bigint, pricing_settings_version integer, breakdown jsonb)
language sql stable security definer set search_path = ''
as $$
  select q.*
  from public.trips as t
  left join public.vehicles as v on v.id = t.vehicle_id
  left join public.vehicle_models as m on m.id = v.vehicle_model_id
  left join public.bookings as b on b.id = p_booking_id and b.trip_id = t.id
  -- A trip that has stopped reads the car figures kept at that moment, never the car (x3 §3.3).
  cross join lateral private.seat_price_for(t.base_distance_m,
    case when t.final_paid_seats is null then m.l_per_100km else t.settle_l_per_100km end,
    case when t.final_paid_seats is null then m.kwh_per_100km else t.settle_kwh_per_100km end,
    case when t.final_paid_seats is null then m.is_category_default else t.settle_pending_review end,
    t.peak_applied, t.price_mode, t.price_cap_minor, p_passengers, coalesce(b.confirmed_at, p_at),
    b.pricing_settings_version, b.fuel_price_id, b.electricity_price_id, b.fx_rate_id) as q
  where t.id = p_trip_id and (p_booking_id is null or b.id is not null)
$$;
revoke all on function private.seat_price(uuid, integer, timestamptz, uuid) from public, anon, authenticated, service_role;

-- x3 §3.3: one alert to each active admin that a seat could not be priced; one per seat and admin. It never raises:
-- the caller is inside an arrival, an interruption or a decision that must go through.
create function private.alert_settlement(p_booking_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid;
  v_claims text;
begin
  -- private.emit skips the acting member, and the admin who decides a dispute is one: the alert is the system's, as
  -- contest.resolved is. A failure rolls the setting back with the block.
  v_claims := current_setting('request.jwt.claims', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  for v_admin in
    select distinct r.user_id from public.user_roles as r
    where r.role = 'admin' and private.is_active_member(r.user_id)
    order by r.user_id
  loop
    perform private.emit('staff.settlement_failed', v_admin, jsonb_build_object('booking_id', p_booking_id),
      'staff.settlement_failed:' || p_booking_id::text || ':' || v_admin::text);
  end loop;
  perform pg_catalog.set_config('request.jwt.claims', coalesce(v_claims, ''), true);
exception when others then
  raise warning 'settlement alert for booking %: %', p_booking_id, sqlstate;
end;
$$;
revoke all on function private.alert_settlement(uuid) from public, anon, authenticated, service_role;

-- Sets the trip's divisor: the seats that are completed, no-show or disputed now, so that a disputed seat resolved
-- later does not pay on top of the others (x3 §3.3, golden G1 and G5). The car's figures are kept the first time,
-- whatever the divisor. A divisor already above zero never moves.
create function private.freeze_trip_price(p_trip_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.trips;
begin
  select * into v from public.trips as t where t.id = p_trip_id for no key update;
  if not found or v.final_paid_seats > 0 then
    return;
  end if;
  if v.final_paid_seats is null then
    update public.trips as t set (settle_l_per_100km, settle_kwh_per_100km, settle_pending_review) = (
      select m.l_per_100km, m.kwh_per_100km, m.is_category_default
      from (select 1) as one
      left join public.vehicles as c on c.id = t.vehicle_id
      left join public.vehicle_models as m on m.id = c.vehicle_model_id)
    where t.id = p_trip_id;
  end if;
  update public.bookings as b set price_counted = true
  where b.trip_id = p_trip_id and b.status in ('completed', 'no_show', 'disputed');
  update public.trips as t set final_paid_seats = (select count(*) from public.bookings as b
    where b.trip_id = p_trip_id and b.price_counted)
  where t.id = p_trip_id;
end;
$$;
revoke all on function private.freeze_trip_price(uuid) from public, anon, authenticated, service_role;

-- One seat's final price: never above its lock, and never more than what the trip's cost has left (x3 §3.3: the bound
-- holds for counted seats too, one cleared and contested again after another took its room).
create function private.settle_seat(p_booking_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_seat public.bookings;
  v_trip public.trips;
  v_divisor integer;
  v_price bigint;
  v_breakdown jsonb;
  v_bound bigint;
  v_taken bigint;
  v_step bigint;
begin
  select * into v_seat from public.bookings as b where b.id = p_booking_id;
  select * into v_trip from public.trips as t where t.id = v_seat.trip_id;
  v_divisor := greatest(v_trip.final_paid_seats, 1);
  select q.amount_minor, q.breakdown into v_price, v_breakdown
  from private.seat_price(v_seat.trip_id, v_divisor, now(), v_seat.id) as q;
  v_price := least(coalesce(v_seat.price_locked_minor, 0), v_price);
  if v_price > 0 then
    select s.rounding_step_minor,
      greatest(least(div(v_trip.base_distance_m * s.full_cost_usd_per_km, 10),
        div((v_breakdown ->> 'energy_cost_lbp')::numeric * 100, (v_breakdown ->> 'fx_lbp_per_usd')::numeric)),
        v_divisor * (select q.amount_minor from private.seat_price(v_seat.trip_id, v_divisor, now(), v_seat.id) as q))
    into v_step, v_bound
    from public.pricing_settings as s where s.version = v_seat.pricing_settings_version;
    select coalesce(sum(case
      when b.price_final_minor is not null then b.price_final_minor
      when b.price_counted and b.status in ('disputed', 'completed', 'no_show') then least(coalesce(b.price_locked_minor, 0),
        (select q.amount_minor from private.seat_price(b.trip_id, v_divisor, now(), b.id) as q))
      end), 0)
    into v_taken
    from public.bookings as b where b.trip_id = v_seat.trip_id and b.id <> v_seat.id;
    v_price := greatest(least(v_price, div(v_bound - v_taken, v_step) * v_step), 0);
  end if;
  update public.bookings as b set price_final_minor = v_price where b.id = v_seat.id;
end;
$$;
revoke all on function private.settle_seat(uuid) from public, anon, authenticated, service_role;

-- When a trip stops: the divisor once, then every seat whose outcome is known. A fault is warned and alerted, seat
-- by seat, and never stops the arrival or the interruption; no money moves before X6, so nothing retries it.
create function private.settle_trip_prices(p_trip_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_seat uuid;
begin
  begin
    perform private.freeze_trip_price(p_trip_id);
  exception when others then
    raise warning 'settlement of trip %: %', p_trip_id, sqlstate;
    for v_seat in select b.id from public.bookings as b
      where b.trip_id = p_trip_id and b.status in ('completed', 'no_show') order by b.id loop
      perform private.alert_settlement(v_seat);
    end loop;
    return;
  end;
  for v_seat in select b.id from public.bookings as b
    where b.trip_id = p_trip_id and b.status in ('completed', 'no_show') and b.price_final_minor is null
    order by b.id
  loop
    begin
      perform private.settle_seat(v_seat);
    exception when others then
      raise warning 'settlement of booking %: %', v_seat, sqlstate;
      perform private.alert_settlement(v_seat);
    end;
  end loop;
end;
$$;
revoke all on function private.settle_trip_prices(uuid) from public, anon, authenticated, service_role;

create function private.trips_settle_prices() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.settle_trip_prices(new.id);
  return null;
end;
$$;
revoke all on function private.trips_settle_prices() from public, anon, authenticated, service_role;
-- private.arrive_trip writes 'arrived' only once no seat is confirmed or boarded.
create trigger trips_settle_at_arrival after update of status on public.trips
  for each row when (new.status = 'arrived' and old.status is distinct from new.status)
  execute function private.trips_settle_prices();
-- interrupt_trip writes 'cancelled' first and ends or disputes the seats after it: at commit they are as left.
create constraint trigger trips_settle_at_cancel after update of status on public.trips
  deferrable initially deferred
  for each row when (new.status = 'cancelled' and old.status is distinct from new.status)
  execute function private.trips_settle_prices();

-- A dispute decided on a trip that has stopped. One that has not arrived yet waits: arrival counts the seat.
create function private.bookings_settle_resolved() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.trips as t
      where t.id = new.trip_id and t.status in ('arrived', 'completed', 'cancelled')) then
    return null;
  end if;
  if new.status in ('driver_no_show', 'cancelled_by_system') then
    begin
      update public.bookings as b set price_final_minor = null
      where b.id = new.id and b.price_final_minor is not null;
    exception when others then
      raise warning 'settlement of booking %: %', new.id, sqlstate;
      perform private.alert_settlement(new.id);
    end;
  elsif new.status in ('completed', 'no_show') then
    begin
      -- No divisor yet, or none that counted a seat: it is set now, this seat included.
      perform private.freeze_trip_price(new.trip_id);
      if exists (select 1 from public.bookings as b where b.id = new.id and b.price_final_minor is null) then
        perform private.settle_seat(new.id);
      end if;
    exception when others then
      raise warning 'settlement of booking %: %', new.id, sqlstate;
      perform private.alert_settlement(new.id);
    end;
  end if;
  return null;
end;
$$;
revoke all on function private.bookings_settle_resolved() from public, anon, authenticated, service_role;
create trigger bookings_settle_resolved after update of status on public.bookings
  for each row when (old.status = 'disputed' and new.status is distinct from old.status)
  execute function private.bookings_settle_resolved();

-- 03 §3.20 as amended (B70): staff.settlement_failed. Copied whole from 20261225348900 with the one event added.
-- replaces: private.push_catalogue 20261225348900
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
    ('booking.renewed', '', 'normal'),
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
