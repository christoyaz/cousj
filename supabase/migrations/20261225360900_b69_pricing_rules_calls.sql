-- B69, extra X3: an admin reads the cost-share rules and publishes a new version of them (design 06 §9.12, 02
-- §6.11.6; x3-pricing-impact §2.1). The table stays append-only with no client write. Forward-only.

do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue() || '{
      "pricing.update": {"fields": ["driver_weight", "min_seat_minor", "rounding_step_minor", "peak_factor",
        "peak_windows", "rw_factor_epa", "rw_factor_wltp", "rw_factor_nedc", "full_cost_usd_per_km",
        "full_cost_source", "frozen_fuel_price_id"], "reason": true}
    }'::jsonb)::text));
end;
$migration$;

create function public.admin_get_pricing_settings() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
begin
  return (
    with v as (
      select s.version, s.effective_from, s.driver_weight, s.min_seat_minor, s.rounding_step_minor, s.peak_factor,
        s.peak_windows, s.rw_factor_epa, s.rw_factor_wltp, s.rw_factor_nedc, s.full_cost_usd_per_km,
        s.full_cost_source, s.frozen_fuel_price_id, p.first_name || ' ' || p.last_name as created_by_name,
        s.reason, s.created_at
      from public.pricing_settings as s left join public.profiles as p on p.id = s.created_by
      order by s.version desc limit 200
    )
    select pg_catalog.jsonb_build_object(
      'current', (select pg_catalog.to_jsonb(v) from v order by v.version desc limit 1),
      'history', (select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v) order by v.version desc) from v)));
end;
$$;
revoke all on function public.admin_get_pricing_settings() from public, anon, service_role;
grant execute on function public.admin_get_pricing_settings() to authenticated;
comment on function public.admin_get_pricing_settings() is
  'B69, 06 §9.12: the cost-share rules in force and their versions; admin with MFA.';

create function public.admin_publish_pricing_settings(p_body jsonb, p_expected_version integer, p_reason text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_reason constant text := private.require_reason(p_reason);
  -- The form's fields; every other column carries over from the version in force.
  v_keys constant text[] := array['driver_weight', 'min_seat_minor', 'rounding_step_minor', 'peak_factor',
    'peak_windows', 'rw_factor_epa', 'rw_factor_wltp', 'rw_factor_nedc', 'full_cost_usd_per_km',
    'full_cost_source', 'frozen_fuel_price_id'];
  v_old public.pricing_settings;
  v_new public.pricing_settings;
  v_field record;
  v_number numeric;
  v_diff jsonb;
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
  -- Two publishes from one version would both pass the check below.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('public.pricing_settings'));
  select * into v_old from public.pricing_settings as s order by s.version desc limit 1;
  if v_old.version is distinct from p_expected_version then
    raise exception using errcode = 'PT409', message = 'version_conflict',
      detail = json_build_object('version', v_old.version)::text, hint = 'errors.version_conflict';
  end if;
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
  into v_diff from pg_catalog.unnest(v_keys) as k (key);
  perform private.audit(v_actor, 'pricing.update', 'pricing_settings', v_new.version::text, v_diff, v_reason);
  return pg_catalog.jsonb_build_object('version', v_new.version);
end;
$$;
revoke all on function public.admin_publish_pricing_settings(jsonb, integer, text) from public, anon, service_role;
grant execute on function public.admin_publish_pricing_settings(jsonb, integer, text) to authenticated;
comment on function public.admin_publish_pricing_settings(jsonb, integer, text) is
  'B69, 06 §9.12: an admin publishes a new version of the cost-share rules; admin with MFA, a reason, audited pricing.update.';
