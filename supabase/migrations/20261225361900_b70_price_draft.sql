-- B70, for C12's cost-share preview (x3-pricing-impact §2.1): the one price formula takes its rules as an argument,
-- and the legal ceiling is its own helper, so the preview runs the members' calculation on unsaved values. With no
-- rules given it is 20261225351200's formula: the saved version, and 0 while features.pricing is off.

-- The most one trip may collect, its full cost by the rules' coefficient (04 §7.3). Only an admin is ever shown it.
create function private.full_cost_ceiling_minor(p_base_distance_m integer, p_rules public.pricing_settings)
returns bigint
language sql immutable set search_path = ''
as $$
  select div(p_base_distance_m * p_rules.full_cost_usd_per_km, 10)::bigint
$$;
revoke all on function private.full_cost_ceiling_minor(integer, public.pricing_settings)
  from public, anon, authenticated, service_role;

drop function private.seat_price_for(integer, numeric, numeric, boolean, boolean, public.price_mode, bigint, integer,
  timestamptz, integer, bigint, bigint, bigint);
-- replaces: private.seat_price_for 20261225351200
create function private.seat_price_for(
  p_base_distance_m integer, p_l_per_100km numeric, p_kwh_per_100km numeric, p_pending_review boolean, p_peak boolean,
  p_price_mode public.price_mode, p_price_cap_minor bigint, p_passengers integer, p_at timestamptz default now(),
  p_settings_version integer default null, p_fuel_price_id bigint default null,
  p_electricity_price_id bigint default null, p_fx_rate_id bigint default null,
  p_rules public.pricing_settings default null)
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
  -- A booking's rows (x3 §3.2): a named row is read by its id, a superseded one included. A row the booking does not
  -- name (the car's energy changed) is the one that was in force at p_at, which is then when the seat was confirmed.
  v_past constant boolean := p_settings_version is not null;
  -- Rules given by the caller, saved or not: the console's preview (x3 §2.1). No member path gives any.
  v_given constant boolean := not (p_rules is null);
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
  if not v_given and not private.feature('pricing') then
    return next;
    return;
  end if;

  if v_given and (num_nulls(p_rules.driver_weight, p_rules.min_seat_minor, p_rules.rounding_step_minor,
      p_rules.peak_factor, p_rules.review_default_l_per_100km, p_rules.full_cost_usd_per_km,
      p_rules.fuel_grade_default, p_rules.electricity_tier_default) > 0 or p_rules.rounding_step_minor < 1) then
    perform private.invalid_input('rules', 'required');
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
  if v_given then
    v_rules := p_rules;
  else
    select * into v_rules from public.pricing_settings as s
    where case when v_past then s.version = p_settings_version else s.effective_from <= p_at end
    order by s.version desc limit 1;
  end if;
  select * into v_fx from public.fx_rates as x
  where case when p_fx_rate_id is not null then x.id = p_fx_rate_id and x.status in ('approved', 'superseded')
    else (x.status = 'approved' or (v_past and x.status = 'superseded')) and x.effective_on <= v_day
      and x.created_at <= p_at end
  order by x.effective_on desc, x.created_at desc limit 1;
  if v_electric then
    select * into v_power from public.electricity_prices as e
    where case when p_electricity_price_id is not null
      then e.id = p_electricity_price_id and e.status in ('approved', 'superseded')
      else (e.status = 'approved' or (v_past and e.status = 'superseded'))
        and e.tier = v_rules.electricity_tier_default and e.period_month <= v_day and e.created_at <= p_at end
    order by e.period_month desc, e.created_at desc limit 1;
  else
    -- A freeze keeps its row after a newer table supersedes it (04 §7.4, 08 PR-3), and reads no other.
    select * into v_fuel from public.fuel_prices as f
    where case when p_fuel_price_id is not null then f.id = p_fuel_price_id and f.status in ('approved', 'superseded')
      else (f.status = 'approved' or (f.status = 'superseded' and (v_past or f.id = v_rules.frozen_fuel_price_id)))
        and f.grade = v_rules.fuel_grade_default and f.effective_on <= v_day and f.decided_at <= p_at
        and f.id = coalesce(v_rules.frozen_fuel_price_id, f.id) end
    order by f.effective_on desc, f.decided_at desc limit 1;
  end if;
  pricing_settings_version := case when not v_given then v_rules.version end;
  v_missing := case
    when not v_given and v_rules.version is null then 'no_pricing_settings'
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
  v_ceiling := private.full_cost_ceiling_minor(p_base_distance_m, v_rules);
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
revoke all on function private.seat_price_for(integer, numeric, numeric, boolean, boolean, public.price_mode, bigint, integer,
  timestamptz, integer, bigint, bigint, bigint, public.pricing_settings) from public, anon, authenticated, service_role;
