-- B69, extra X3: an admin prices a sample trip with cost-share rules not yet published (design 06 §9.12,
-- x3-pricing-impact §2.1), by the members' own formula (private.seat_price_for). The publish's checks move into two
-- helpers, so the preview refuses exactly what a publish would. Forward-only.

-- The form's fields, closed, within 06 §9.12's bounds. It raises, and returns nothing.
create function private.check_pricing_draft(p_body jsonb) returns void
language plpgsql immutable set search_path = ''
as $$
declare
  -- The form's fields; every other column carries over from the version in force.
  v_keys constant text[] := array['driver_weight', 'min_seat_minor', 'rounding_step_minor', 'peak_factor',
    'peak_windows', 'rw_factor_epa', 'rw_factor_wltp', 'rw_factor_nedc', 'full_cost_usd_per_km',
    'full_cost_source', 'frozen_fuel_price_id'];
  v_field record;
  v_number numeric;
begin
  if p_body is null or pg_catalog.jsonb_typeof(p_body) <> 'object' then
    perform private.invalid_input('body', 'format');
  end if;
  if not p_body ?& v_keys or p_body - v_keys <> '{}'::jsonb then
    perform private.invalid_input('body', 'keys');
  end if;
  -- name, lowest, highest, step: 06 §9.12's bounds, each step no finer than the column holds.
  for v_field in
    select * from (values ('driver_weight', 0, 1, 0.05), ('min_seat_minor', 50, 500, 1),
      ('rounding_step_minor', 1, 10, 1), ('peak_factor', 1, 1.5, 0.001), ('rw_factor_epa', 1, 2, 0.001),
      ('rw_factor_wltp', 1, 2, 0.001), ('rw_factor_nedc', 1, 2, 0.001),
      ('full_cost_usd_per_km', 0.05, 2, 0.0001)) as b (name, low, high, step)
  loop
    if pg_catalog.jsonb_typeof(p_body -> v_field.name) <> 'number' then
      perform private.invalid_input(v_field.name, 'format');
    end if;
    v_number := (p_body ->> v_field.name)::numeric;
    if v_number not between v_field.low and v_field.high or v_number % v_field.step <> 0 then
      perform private.invalid_input(v_field.name, 'range');
    end if;
  end loop;
  if (p_body ->> 'rounding_step_minor')::numeric not in (1, 5, 10) then
    perform private.invalid_input('rounding_step_minor', 'range');
  end if;
  if not private.peak_windows_ok(p_body -> 'peak_windows') then
    perform private.invalid_input('peak_windows', 'format');
  end if;
  if pg_catalog.jsonb_typeof(p_body -> 'full_cost_source') <> 'string'
    or not private.is_clean_text(p_body ->> 'full_cost_source', 500)
    or pg_catalog.btrim(p_body ->> 'full_cost_source', E' \n' || U&'\00A0') = '' then
    perform private.invalid_input('full_cost_source', 'format');
  end if;
  if pg_catalog.jsonb_typeof(p_body -> 'frozen_fuel_price_id') not in ('number', 'null') then
    perform private.invalid_input('frozen_fuel_price_id', 'format');
  end if;
end;
$$;
revoke all on function private.check_pricing_draft(jsonb) from public, anon, authenticated, service_role;

-- The version in force with a checked draft laid over it: every other column carries over.
create function private.pricing_draft_row(p_body jsonb, v_old public.pricing_settings)
returns public.pricing_settings
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_new public.pricing_settings;
begin
  -- 06 §9.12: an approved row of the grade in use, or the one already frozen, which every newer table supersedes.
  if p_body ->> 'frozen_fuel_price_id' is not null and not exists (
    select 1 from public.fuel_prices as f
    where f.id::numeric = (p_body ->> 'frozen_fuel_price_id')::numeric and f.grade = v_old.fuel_grade_default
      and (f.status = 'approved' or (f.status = 'superseded' and f.id = v_old.frozen_fuel_price_id))) then
    perform private.invalid_input('frozen_fuel_price_id', 'not_approved');
  end if;
  -- 100.0 is a whole number to the checks above, and no text a bigint column reads.
  v_new := pg_catalog.jsonb_populate_record(v_old, p_body || (
    select pg_catalog.jsonb_object_agg(k.key, pg_catalog.trim_scale((p_body ->> k.key)::numeric))
    from pg_catalog.unnest(array['min_seat_minor', 'rounding_step_minor', 'frozen_fuel_price_id']) as k (key)));
  return v_new;
end;
$$;
revoke all on function private.pricing_draft_row(jsonb, public.pricing_settings)
  from public, anon, authenticated, service_role;

-- replaces: public.admin_publish_pricing_settings 20261225360900
create or replace function public.admin_publish_pricing_settings(p_body jsonb, p_expected_version integer, p_reason text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_reason constant text := private.require_reason(p_reason);
  v_old public.pricing_settings;
  v_new public.pricing_settings;
  v_diff jsonb;
begin
  perform private.check_pricing_draft(p_body);
  -- Two publishes from one version would both pass the check below.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('public.pricing_settings'));
  select * into v_old from public.pricing_settings as s order by s.version desc limit 1;
  if v_old.version is distinct from p_expected_version then
    raise exception using errcode = 'PT409', message = 'version_conflict',
      detail = json_build_object('version', v_old.version)::text, hint = 'errors.version_conflict';
  end if;
  v_new := private.pricing_draft_row(p_body, v_old);
  insert into public.pricing_settings (driver_weight, min_seat_minor, rounding_step_minor, peak_factor, peak_windows,
    peak_region, rw_factor_epa, rw_factor_wltp, rw_factor_nedc, review_default_l_per_100km, full_cost_usd_per_km,
    full_cost_source, fuel_grade_default, electricity_tier_default, frozen_fuel_price_id,
    counterfactual_l_per_100km, co2_kg_per_l_petrol, co2_kg_per_l_diesel, created_by, reason)
  values (v_new.driver_weight, v_new.min_seat_minor, v_new.rounding_step_minor, v_new.peak_factor, v_new.peak_windows,
    v_new.peak_region, v_new.rw_factor_epa, v_new.rw_factor_wltp, v_new.rw_factor_nedc,
    v_new.review_default_l_per_100km, v_new.full_cost_usd_per_km, v_new.full_cost_source, v_new.fuel_grade_default,
    v_new.electricity_tier_default, v_new.frozen_fuel_price_id, v_new.counterfactual_l_per_100km,
    v_new.co2_kg_per_l_petrol, v_new.co2_kg_per_l_diesel, v_actor, v_reason)
  returning * into v_new;
  -- Which fields changed. The values are in the two rows, which are never rewritten; the trail refuses a number with
  -- three decimals as a coordinate (08 §13.4), as the factors and the full cost have.
  select coalesce(pg_catalog.jsonb_object_agg(k.key, true)
    filter (where pg_catalog.to_jsonb(v_old) -> k.key is distinct from pg_catalog.to_jsonb(v_new) -> k.key), '{}')
  into v_diff from pg_catalog.jsonb_object_keys(p_body) as k (key);
  perform private.audit(v_actor, 'pricing.update', 'pricing_settings', v_new.version::text, v_diff, v_reason);
  return pg_catalog.jsonb_build_object('version', v_new.version);
end;
$$;
revoke all on function public.admin_publish_pricing_settings(jsonb, integer, text) from public, anon, service_role;
grant execute on function public.admin_publish_pricing_settings(jsonb, integer, text) to authenticated;
comment on function public.admin_publish_pricing_settings(jsonb, integer, text) is
  'B69, 06 §9.12: an admin publishes a new version of the cost-share rules; admin with MFA, a reason, audited pricing.update.';

do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue()
      || '{"pricing.preview": {"fields": [], "reason": false}}'::jsonb)::text));
end;
$migration$;

create function public.admin_preview_seat_share(p_body jsonb, p_sample jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_keys constant text[] := array['km', 'energy', 'per_100km', 'weekday', 'time', 'passengers'];
  v_rules public.pricing_settings;
  v_field record;
  v_number numeric;
  v_electric boolean;
  v_passengers integer;
  v_distance_m integer;
  v_peak boolean;
  v_q record;
  v_rounded bigint;
begin
  perform private.rl_hit('admin_preview_seat_share', v_actor::text,
    (private.setting('limits.price_previews_per_10min') #>> '{}')::integer, interval '10 minutes');
  perform private.check_pricing_draft(p_body);
  if p_sample is null or pg_catalog.jsonb_typeof(p_sample) <> 'object' then
    perform private.invalid_input('sample', 'format');
  end if;
  if not p_sample ?& v_keys or p_sample - v_keys <> '{}'::jsonb then
    perform private.invalid_input('sample', 'keys');
  end if;
  for v_field in
    select * from (values ('km', 0.1, 500, 0.1), ('per_100km', 0.0001, 999.9999, 0.0001), ('weekday', 1, 7, 1),
      ('passengers', 1, 4, 1)) as b (name, low, high, step)
  loop
    if pg_catalog.jsonb_typeof(p_sample -> v_field.name) <> 'number' then
      perform private.invalid_input(v_field.name, 'format');
    end if;
    v_number := (p_sample ->> v_field.name)::numeric;
    if v_number not between v_field.low and v_field.high or v_number % v_field.step <> 0 then
      perform private.invalid_input(v_field.name, 'range');
    end if;
  end loop;
  if pg_catalog.jsonb_typeof(p_sample -> 'energy') <> 'string' or p_sample ->> 'energy' not in ('fuel', 'ev') then
    perform private.invalid_input('energy', 'format');
  end if;
  if pg_catalog.jsonb_typeof(p_sample -> 'time') <> 'string'
    or p_sample ->> 'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    perform private.invalid_input('time', 'format');
  end if;
  v_electric := p_sample ->> 'energy' = 'ev';
  v_passengers := pg_catalog.trim_scale((p_sample ->> 'passengers')::numeric);
  v_distance_m := (p_sample ->> 'km')::numeric * 1000;
  select * into v_rules from public.pricing_settings as s order by s.version desc limit 1;
  v_rules := private.pricing_draft_row(p_body, v_rules);
  -- The answer holds the legal ceiling, so each preview is on the trail: who and when, never a figure.
  perform private.audit(v_actor, 'pricing.preview', 'pricing_settings', v_rules.version::text);
  -- The sample has no date and no drive time: a window holds the departure from its start up to its end. Holidays
  -- and the rush-hour region are the published trip's to decide (04 §7.1).
  v_peak := exists (select 1 from pg_catalog.jsonb_array_elements(v_rules.peak_windows) as w
    where w -> 'days' @> pg_catalog.to_jsonb(pg_catalog.trim_scale((p_sample ->> 'weekday')::numeric))
      and (p_sample ->> 'time') collate "C" >= (w ->> 'start') and (p_sample ->> 'time') collate "C" < (w ->> 'end'));
  select q.* into v_q from private.seat_price_for(v_distance_m,
    case when not v_electric then (p_sample ->> 'per_100km')::numeric end,
    case when v_electric then (p_sample ->> 'per_100km')::numeric end,
    false, v_peak, 'auto', null, v_passengers, pg_catalog.now(), p_rules => v_rules) as q;
  if v_q.breakdown ? 'unavailable' then
    return pg_catalog.jsonb_build_object('breakdown', v_q.breakdown);
  end if;
  -- The formula's two steps before the ceiling (04 §7.1), from the share it gave.
  v_rounded := (v_q.breakdown ->> 'raw_minor')::bigint / v_rules.rounding_step_minor * v_rules.rounding_step_minor;
  return pg_catalog.jsonb_build_object(
    'rounded_minor', v_rounded,
    'floored_minor', greatest(v_rounded, v_rules.min_seat_minor),
    'per_seat_minor', v_q.amount_minor,
    'per_seat_lbp', private.lbp_of(v_q.amount_minor, v_q.fx_rate_id),
    'currency', v_q.currency,
    'peak_applied', not v_electric and v_peak,
    'divisor', v_passengers + v_rules.driver_weight,
    'trip_total_minor', v_q.amount_minor * v_passengers,
    -- Only an admin is shown the legal ceiling (x3 §2.1).
    'ceiling_minor', private.full_cost_ceiling_minor(v_distance_m, v_rules),
    'breakdown', v_q.breakdown);
end;
$$;
revoke all on function public.admin_preview_seat_share(jsonb, jsonb) from public, anon, service_role;
grant execute on function public.admin_preview_seat_share(jsonb, jsonb) to authenticated;
comment on function public.admin_preview_seat_share(jsonb, jsonb) is
  'B69, 06 §9.12: the cost share of a sample trip under unpublished rules; admin with MFA, saves no rule, audited pricing.preview.';
