-- B70 part 2a, extra X3 (docs/design/x3-pricing-impact.md §3.1 to §3.3): the columns that keep a seat's price,
-- private.seat_price(trip, passengers) and the triggers that write them, so that no request, invite or acceptance
-- function is re-created. features.pricing stays off: every figure kept then is 0.

alter table public.trips
  add column price_mode public.price_mode not null default 'auto',
  add column price_cap_minor bigint constraint trips_price_cap_chk check (price_cap_minor >= 0),
  add column peak_applied boolean;
alter table public.trips add constraint trips_price_mode_chk check ((price_mode = 'lowered') = (price_cap_minor is not null));
alter table public.ride_requests
  add column price_seen_minor bigint constraint ride_requests_price_seen_chk check (price_seen_minor >= 0);
alter table public.bookings
  add column price_locked_minor bigint constraint bookings_price_locked_chk check (price_locked_minor >= 0),
  add column pricing_settings_version integer references public.pricing_settings (version) on delete restrict,
  add column fuel_price_id bigint references public.fuel_prices (id) on delete restrict,
  add column electricity_price_id bigint references public.electricity_prices (id) on delete restrict,
  add column fx_rate_id bigint references public.fx_rates (id) on delete restrict;
create index bookings_pricing_settings_idx on public.bookings (pricing_settings_version);
create index bookings_fuel_price_idx on public.bookings (fuel_price_id);
create index bookings_electricity_price_idx on public.bookings (electricity_price_id);
create index bookings_fx_rate_idx on public.bookings (fx_rate_id);

-- One seat of a trip when p_passengers seats are paid: the trip's distance, rush hour and driver's choice, and its
-- car's consumption as the database holds it. A category's default model is priced as a car waiting for its review,
-- until B71 gives a car its own review state. No row for an unknown trip.
create function private.seat_price(p_trip_id uuid, p_passengers integer, p_at timestamptz default now())
returns table (amount_minor bigint, currency char(3), fuel_price_id bigint, electricity_price_id bigint,
  fx_rate_id bigint, pricing_settings_version integer, breakdown jsonb)
language sql stable security definer set search_path = ''
as $$
  select q.*
  from public.trips as t
  left join public.vehicles as v on v.id = t.vehicle_id
  left join public.vehicle_models as m on m.id = v.vehicle_model_id
  cross join lateral private.seat_price_for(t.base_distance_m, m.l_per_100km, m.kwh_per_100km, m.is_category_default,
    t.peak_applied, t.price_mode, t.price_cap_minor, p_passengers, p_at) as q
  where t.id = p_trip_id
$$;
revoke all on function private.seat_price(uuid, integer, timestamptz) from public, anon, authenticated, service_role;

-- 04 §7.1: frozen when the trip is published or made from its series, and again when its time, pin or drive changes.
create function private.trips_peak_applied() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- update_trip lists the time and the pin in every edit: only a changed value freezes again.
  if tg_op = 'UPDATE' then
    if new.departure_at = old.departure_at and new.base_duration_s is not distinct from old.base_duration_s
        and extensions.st_asbinary(new.home_pin) is not distinct from extensions.st_asbinary(old.home_pin) then
      return new;
    end if;
  end if;
  if num_nulls(new.home_pin, new.campus_id, new.departure_at, new.base_duration_s) = 0 then
    new.peak_applied := private.peak_applies(new.home_pin, new.campus_id, new.departure_at, new.base_duration_s);
  end if;
  return new;
end;
$$;
revoke all on function private.trips_peak_applied() from public, anon, authenticated, service_role;
create trigger trips_peak_applied before insert or update of home_pin, departure_at, base_duration_s on public.trips
  for each row execute function private.trips_peak_applied();

-- The price a passenger is shown when a request or an invite on a trip is made: the roster with them in it.
create function private.ride_requests_price_seen() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.trip_id is not null then
    select q.amount_minor into new.price_seen_minor
    from private.seat_price(new.trip_id, 1 + (select count(*)::integer from public.bookings as b
      where b.trip_id = new.trip_id and b.status in ('confirmed', 'boarded'))) as q;
  end if;
  return new;
end;
$$;
revoke all on function private.ride_requests_price_seen() from public, anon, authenticated, service_role;
create trigger ride_requests_price_seen before insert on public.ride_requests
  for each row execute function private.ride_requests_price_seen();

-- The lock at acceptance: today's price for the roster, never more than the passenger was shown. A request with no
-- figure (from before the column) was shown none, so its seat is free: least() would skip the null and price it. A
-- booking with no request (a weekly renewal) takes today's price.
create function private.bookings_price_lock() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_quote record;
begin
  select * into v_quote
  from private.seat_price(new.trip_id, 1 + (select count(*)::integer from public.bookings as b
    where b.trip_id = new.trip_id and b.status in ('confirmed', 'boarded')));
  new.price_locked_minor := v_quote.amount_minor;
  if new.ride_request_id is not null then
    new.price_locked_minor := least(v_quote.amount_minor, coalesce(
      (select r.price_seen_minor from public.ride_requests as r where r.id = new.ride_request_id), 0));
  end if;
  new.pricing_settings_version := v_quote.pricing_settings_version;
  new.fuel_price_id := v_quote.fuel_price_id;
  new.electricity_price_id := v_quote.electricity_price_id;
  new.fx_rate_id := v_quote.fx_rate_id;
  return new;
end;
$$;
revoke all on function private.bookings_price_lock() from public, anon, authenticated, service_role;
create trigger bookings_price_lock before insert on public.bookings
  for each row execute function private.bookings_price_lock();
