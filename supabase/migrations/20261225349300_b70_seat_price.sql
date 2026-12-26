-- B70 part 1, extra X3's price of one seat (design 04 §7.1 to §7.4; 03 §2; 08 §11 PR-1, PR-2, PR-6): the formula and
-- the rush-hour rule. private.seat_price(trip, passengers), which reads a trip and its car and hands its figures to
-- private.seat_price_for, comes with B70's trip columns. Nothing calls either function yet and features.pricing
-- stays off.

-- 02 §4: the driver's choice for a trip. The columns that hold it come with the trip's part.
create type public.price_mode as enum ('auto', 'lowered', 'free');

-- 04 §7.1 and §7.4: the price of one seat, in whole US cents, when p_passengers seats are paid, with the rows it was
-- computed from. The car's figure is one of the two consumptions (vehicle_models: a battery car has kWh, every other
-- one litres), read by the caller from the car's row and never from a client. 0 is free: the switch is off, the driver
-- chose it (no car is looked at), or an input is missing (breakdown.unavailable says which). Products come before the one division of each
-- line and div() cuts the exact quotient, so no rounding ever goes up.
create function private.seat_price_for(
  p_base_distance_m integer, p_l_per_100km numeric, p_kwh_per_100km numeric, p_pending_review boolean, p_peak boolean,
  p_price_mode public.price_mode, p_price_cap_minor bigint, p_passengers integer, p_at timestamptz default now())
returns table (amount_minor bigint, currency char(3), fuel_price_id bigint, electricity_price_id bigint,
  fx_rate_id bigint, pricing_settings_version integer, breakdown jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_day constant date := (p_at at time zone 'Asia/Beirut')::date;
  v_electric constant boolean := p_kwh_per_100km is not null;
  v_rules public.pricing_settings;
  v_fuel public.fuel_prices;
  v_power public.electricity_prices;
  v_fx public.fx_rates;
  v_use numeric := coalesce(p_kwh_per_100km, p_l_per_100km);
  v_peak numeric := 1;
  v_missing text;
  v_energy numeric;
  v_shares numeric;
  v_step bigint;
  v_seat bigint;
  v_ceiling bigint;
  v_minimum boolean;
begin
  amount_minor := 0;
  currency := 'USD';
  breakdown := '{}';
  if not private.feature('pricing') then
    return next;
    return;
  end if;

  if p_at is null then
    perform private.invalid_input('at', 'required');
  end if;
  if p_passengers is null or p_passengers < 1 then
    perform private.invalid_input('passengers', 'min');
  end if;
  if p_base_distance_m < 0 then
    perform private.invalid_input('base_distance_m', 'min');
  end if;
  if p_price_mode is null or (p_price_mode = 'lowered') <> (p_price_cap_minor is not null) or p_price_cap_minor < 0 then
    perform private.invalid_input('price_cap_minor', 'price_mode');
  end if;

  breakdown := jsonb_build_object('driver_mode', p_price_mode, 'passengers', p_passengers);
  if p_price_mode = 'free' then
    return next;
    return;
  end if;
  -- NaN sorts above every number, so the upper bound (the column's own size) refuses it.
  if num_nonnulls(p_l_per_100km, p_kwh_per_100km) > 1 or v_use <= 0 or v_use >= 1000 then
    perform private.invalid_input('consumption', 'one_figure');
  end if;
  if v_use is null then
    breakdown := breakdown || jsonb_build_object('unavailable', 'no_vehicle');
    return next;
    return;
  end if;

  -- The rows in force at p_at. Only 'approved' counts, and for a frozen fuel price also 'superseded': a refused or
  -- waiting row never prices a trip. The last approved table stays in force however old it is (04 §7.7.1 step 8: a badge in the console, no expiry).
  select * into v_rules from public.pricing_settings as s
  where s.effective_from <= p_at order by s.version desc limit 1;
  select * into v_fx from public.fx_rates as x
  where x.status = 'approved' and x.effective_on <= v_day and x.created_at <= p_at
  order by x.effective_on desc limit 1;
  if v_electric then
    select * into v_power from public.electricity_prices as e
    where e.status = 'approved' and e.tier = v_rules.electricity_tier_default and e.period_month <= v_day
      and e.created_at <= p_at
    order by e.period_month desc limit 1;
  else
    -- A freeze keeps its row after a newer table supersedes it (04 §7.4, 08 PR-3), and reads no other.
    select * into v_fuel from public.fuel_prices as f
    where (f.status = 'approved' or (f.status = 'superseded' and f.id = v_rules.frozen_fuel_price_id)) and f.grade = v_rules.fuel_grade_default and f.effective_on <= v_day
      and f.decided_at <= p_at and f.id = coalesce(v_rules.frozen_fuel_price_id, f.id)
    order by f.effective_on desc limit 1;
  end if;
  pricing_settings_version := v_rules.version;
  v_missing := case
    when v_rules.version is null then 'no_pricing_settings'
    when p_base_distance_m is null then 'no_distance'
    when v_electric and v_power.id is null then 'no_electricity_price'
    when not v_electric and v_fuel.id is null then 'no_fuel_price'
    when v_fx.id is null then 'no_fx_rate'
  end;
  if v_missing is not null then
    breakdown := breakdown || jsonb_build_object('unavailable', v_missing);
    return next;
    return;
  end if;

  -- The energy of the trip, in whole LBP: metres and "per 100 km" make 100,000; a fuel price is for 20 litres.
  if v_electric then
    v_energy := div(p_base_distance_m * v_use * v_power.price_lbp_per_kwh, 100000);
  else
    -- An unknown review state is capped like a waiting one.
    if coalesce(p_pending_review, true) then
      v_use := least(v_use, v_rules.review_default_l_per_100km);
    end if;
    if p_peak then
      v_peak := v_rules.peak_factor;
    end if;
    v_energy := div(p_base_distance_m * v_use * v_peak * v_fuel.price_lbp_per_20l, 2000000);
  end if;

  v_shares := v_fx.rate_lbp_per_usd * (p_passengers + v_rules.driver_weight);
  v_step := v_rules.rounding_step_minor;
  v_seat := div(v_energy * 100, v_shares * v_step) * v_step;
  v_minimum := v_seat < v_rules.min_seat_minor;
  v_seat := greatest(v_seat, v_rules.min_seat_minor);
  -- The whole trip never collects more than its full cost; this wins over the minimum (08 PR-6).
  v_ceiling := div(p_base_distance_m * v_rules.full_cost_usd_per_km, 10);
  if p_passengers * v_seat > v_ceiling then
    v_seat := v_ceiling / (p_passengers * v_step) * v_step;
    v_minimum := false;
  end if;

  amount_minor := least(v_seat, p_price_cap_minor);
  fuel_price_id := v_fuel.id;
  electricity_price_id := v_power.id;
  fx_rate_id := v_fx.id;
  -- What members may read (04 §7.4). The ceiling is hidden, so nothing here names it.
  breakdown := breakdown || jsonb_build_object(
    'distance_m', p_base_distance_m, 'energy_per_100km', v_use, 'peak_factor', v_peak,
    'fx_lbp_per_usd', v_fx.rate_lbp_per_usd, 'energy_cost_lbp', v_energy, 'driver_weight', v_rules.driver_weight,
    'raw_minor', div(v_energy * 100, v_shares), 'minimum_applied', v_minimum)
    || case when v_electric then jsonb_build_object('energy_unit', 'kwh',
      'price_lbp_per_kwh', v_power.price_lbp_per_kwh, 'effective_on', v_power.period_month)
    else jsonb_build_object('energy_unit', 'l', 'fuel_grade', v_fuel.grade,
      'price_lbp_per_20l', v_fuel.price_lbp_per_20l, 'effective_on', v_fuel.effective_on,
      'decision_no', v_fuel.decision_no) end;
  return next;
end;
$$;

-- 04 §7.1 peak_applied, frozen on a trip when it is published or its time or pin is edited: the drive without
-- passengers touches a rush-hour window on a day that is no holiday for its campus, and the home-side pin is in the
-- region (null is everywhere). The drive ends as every estimate does (04 §3.4); a window holds its start, not its end.
create function private.peak_applies(
  p_home_pin extensions.geography, p_campus_id uuid, p_departure_at timestamptz, p_base_duration_s integer,
  p_at timestamptz default now())
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_rules public.pricing_settings;
  v_from constant timestamp := p_departure_at at time zone 'Asia/Beirut';
  v_to timestamp;
begin
  if num_nulls(p_home_pin, p_campus_id, p_departure_at, p_base_duration_s, p_at) > 0 then
    perform private.invalid_input('trip', 'required');
  end if;
  if p_base_duration_s < 0 then
    perform private.invalid_input('base_duration_s', 'min');
  end if;
  select * into v_rules from public.pricing_settings as s
  where s.effective_from <= p_at order by s.version desc limit 1;
  if not found or not coalesce(extensions.st_covers(v_rules.peak_region, p_home_pin), true) then
    return false;
  end if;
  v_to := private.eta_leg_end(p_departure_at, p_base_duration_s) at time zone 'Asia/Beirut';
  return exists (
    select 1
    from generate_series(v_from::date::timestamp, v_to::date::timestamp, interval '1 day') as d (day),
      jsonb_array_elements(v_rules.peak_windows) as w
    where w -> 'days' @> to_jsonb(extract(isodow from d.day)::integer)
      and v_from < d.day + (w ->> 'end')::interval and v_to >= d.day + (w ->> 'start')::interval
      and not private.is_holiday(d.day::date, p_campus_id));
end;
$$;

revoke all on function private.seat_price_for(integer, numeric, numeric, boolean, boolean, public.price_mode, bigint,
  integer, timestamptz) from public, anon, authenticated, service_role;
revoke all on function private.peak_applies(extensions.geography, uuid, timestamptz, integer, timestamptz)
  from public, anon, authenticated, service_role;
