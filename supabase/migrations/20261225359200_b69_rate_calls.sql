-- B69, extra X3: an admin types the electricity price of a month and the exchange rate of a day, and reads their
-- history (design 04 §7.7.2 and §7.7.3, 06 §9.12; x3-pricing-impact §2.1). No table has a client write. Forward-only.

do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue() || '{
      "electricity_price.set": {"fields": ["period_month", "tier", "price_lbp_per_kwh"], "reason": true},
      "fx_rate.set": {"fields": ["effective_on", "rate_lbp_per_usd"], "reason": true}
    }'::jsonb)::text));
end;
$migration$;

-- The address members read: https, printable ASCII, a bare host, no user name (as admin_enter_fuel_price's).
create function private.require_source_url(p_url text) returns void
language plpgsql immutable set search_path = ''
as $$
begin
  if p_url is null or p_url !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?([/?#][!-~]*)?$'
    or pg_catalog.char_length(p_url) > 500 then
    perform private.invalid_input('source_url', 'format');
  end if;
end;
$$;
revoke all on function private.require_source_url(text) from public, anon, authenticated, service_role;

create function public.admin_set_electricity_price(
  p_period_month date, p_tier public.electricity_tier, p_price_lbp_per_kwh bigint, p_source_url text, p_reason text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_reason constant text := private.require_reason(p_reason);
  v_id bigint;
begin
  -- A first day of a month, from 2020 to the month Beirut is in.
  if p_period_month is null or extract(day from p_period_month) <> 1 or p_period_month < date '2020-01-01'
    or p_period_month > (pg_catalog.now() at time zone 'Asia/Beirut')::date then
    perform private.invalid_input('period_month', 'range');
  end if;
  if p_tier is null then
    perform private.invalid_input('tier', 'required');
  end if;
  if p_price_lbp_per_kwh is null or p_price_lbp_per_kwh not between 1000 and 500000 then
    perform private.invalid_input('price_lbp_per_kwh', 'range');
  end if;
  perform private.require_source_url(p_source_url);
  -- Two entries of one month would both find nothing to supersede.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('public.electricity_prices'));
  update public.electricity_prices as e set status = 'superseded'
  where e.tier = p_tier and e.period_month = p_period_month and e.status = 'approved';
  insert into public.electricity_prices (tier, period_month, price_lbp_per_kwh, source_url, status, decided_by, reason)
  values (p_tier, p_period_month, p_price_lbp_per_kwh, p_source_url, 'approved', v_actor, v_reason)
  returning id into v_id;
  perform private.audit(v_actor, 'electricity_price.set', 'electricity_prices', v_id::text,
    pg_catalog.jsonb_build_object('period_month', p_period_month, 'tier', p_tier,
      'price_lbp_per_kwh', p_price_lbp_per_kwh), v_reason);
  return pg_catalog.jsonb_build_object('id', v_id);
end;
$$;
revoke all on function public.admin_set_electricity_price(date, public.electricity_tier, bigint, text, text)
  from public, anon, service_role;
grant execute on function public.admin_set_electricity_price(date, public.electricity_tier, bigint, text, text)
  to authenticated;
comment on function public.admin_set_electricity_price(date, public.electricity_tier, bigint, text, text) is
  'B69, 06 §9.12: an admin enters a month''s electricity price; admin with MFA, a reason, audited electricity_price.set.';

create function public.admin_list_electricity_prices() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
begin
  -- Two tiers, a month each: 200 rows are years of them.
  return pg_catalog.jsonb_build_object('rows', (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r) order by r.period_month desc, r.tier, r.id desc),
      '[]'::jsonb)
    from (
      select e.id, e.tier, e.period_month, e.price_lbp_per_kwh, e.source_url, e.status,
        p.first_name || ' ' || p.last_name as decided_by_name, e.reason, e.created_at
      from public.electricity_prices as e left join public.profiles as p on p.id = e.decided_by
      order by e.period_month desc, e.tier, e.id desc limit 200
    ) as r));
end;
$$;
revoke all on function public.admin_list_electricity_prices() from public, anon, service_role;
grant execute on function public.admin_list_electricity_prices() to authenticated;
comment on function public.admin_list_electricity_prices() is
  'B69, 06 §9.12: the electricity prices, newest month first; admin with MFA.';

create function public.admin_set_fx_rate(p_rate numeric, p_effective_on date, p_source_url text, p_reason text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_reason constant text := private.require_reason(p_reason);
  v_id bigint;
begin
  -- NaN is above every number, so the range refuses it.
  if p_rate is null or p_rate not between 1000 and 1000000 or pg_catalog.round(p_rate, 2) <> p_rate then
    perform private.invalid_input('rate', 'range');
  end if;
  if p_effective_on is null or p_effective_on < date '2020-01-01'
    or p_effective_on > (pg_catalog.now() at time zone 'Asia/Beirut')::date then
    perform private.invalid_input('effective_on', 'range');
  end if;
  perform private.require_source_url(p_source_url);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('public.fx_rates'));
  update public.fx_rates as f set status = 'superseded'
  where f.effective_on = p_effective_on and f.status = 'approved';
  insert into public.fx_rates (rate_lbp_per_usd, effective_on, source_url, status, decided_by, reason)
  values (p_rate, p_effective_on, p_source_url, 'approved', v_actor, v_reason)
  returning id into v_id;
  perform private.audit(v_actor, 'fx_rate.set', 'fx_rates', v_id::text,
    pg_catalog.jsonb_build_object('effective_on', p_effective_on, 'rate_lbp_per_usd', p_rate), v_reason);
  return pg_catalog.jsonb_build_object('id', v_id);
end;
$$;
revoke all on function public.admin_set_fx_rate(numeric, date, text, text) from public, anon, service_role;
grant execute on function public.admin_set_fx_rate(numeric, date, text, text) to authenticated;
comment on function public.admin_set_fx_rate(numeric, date, text, text) is
  'B69, 06 §9.12: an admin enters a day''s exchange rate; admin with MFA, a reason, audited fx_rate.set.';

create function public.admin_list_fx_rates() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
begin
  return pg_catalog.jsonb_build_object('rows', (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r) order by r.effective_on desc, r.id desc), '[]'::jsonb)
    from (
      select f.id, f.rate_lbp_per_usd, f.effective_on, f.source_url, f.status,
        p.first_name || ' ' || p.last_name as decided_by_name, f.reason, f.created_at
      from public.fx_rates as f left join public.profiles as p on p.id = f.decided_by
      order by f.effective_on desc, f.id desc limit 200
    ) as r));
end;
$$;
revoke all on function public.admin_list_fx_rates() from public, anon, service_role;
grant execute on function public.admin_list_fx_rates() to authenticated;
comment on function public.admin_list_fx_rates() is
  'B69, 06 §9.12: the exchange rates, newest day first; admin with MFA.';
