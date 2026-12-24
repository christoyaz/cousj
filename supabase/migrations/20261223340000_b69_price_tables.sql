-- B69 part 1, extra X3's price tables (design 02 §4, §6.11.3 to §6.11.5, §6.14, §9; 04 §7.7; 08 §6): the official fuel
-- prices, the electricity tariff and the exchange rate the seat price is computed from. Members read approved and
-- superseded rows; every write is a later part's RPC. No RPC, no price and no pricing_settings here, and
-- features.pricing stays off, so nothing reads these tables yet.

-- fuel_grade also comes with X1's car tables (B57), which may land first: the same three values either way.
do $$
begin
  create type public.fuel_grade as enum ('ron95', 'ron98', 'diesel');
exception when duplicate_object then
  null;
end;
$$;
create type public.price_status as enum ('pending', 'approved', 'rejected', 'superseded');
create type public.price_source as enum ('ipt', 'ministry', 'news', 'admin');
create type public.electricity_tier as enum ('urban_below_700m', 'rural_above_700m');

-- 02 §6.11.3: LBP per 20 L, as the Ministry sets it and IPT republishes it.
create table public.fuel_prices (
  id bigint generated always as identity primary key,
  grade public.fuel_grade not null,
  price_lbp_per_20l bigint not null
    constraint fuel_prices_price_chk check (price_lbp_per_20l between 500000 and 10000000),
  price_lbp_per_l bigint not null generated always as (price_lbp_per_20l / 20) stored,
  effective_on date not null,
  decision_no text constraint fuel_prices_decision_no_chk check (private.is_clean_text(decision_no, 40)),
  source public.price_source not null,
  source_url text not null constraint fuel_prices_source_url_chk check (source_url ~ '^https://[^[:space:]]+$'),
  raw_sha256 text not null constraint fuel_prices_raw_sha256_chk check (raw_sha256 ~ '^[0-9a-f]{64}$'),
  cross_checks jsonb not null default '[]'
    constraint fuel_prices_cross_checks_chk check (jsonb_typeof(cross_checks) = 'array'),
  notes text[] not null default '{}',
  status public.price_status not null default 'pending',
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  reason text constraint fuel_prices_reason_chk check (private.is_clean_text(reason, 500)),
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint fuel_prices_source_key unique (grade, effective_on, source),
  -- A refusal and a manual entry say why.
  constraint fuel_prices_reason_given_chk check (
    reason is not null or (status <> 'rejected' and source <> 'admin')),
  -- 04 §7.4 prices with rows whose decided_at has passed: an approved row without one would never apply.
  constraint fuel_prices_decided_chk check ((status = 'pending') = (decided_at is null))
);
create unique index fuel_prices_approved_key on public.fuel_prices (grade, effective_on) where status = 'approved';
create index fuel_prices_status_idx on public.fuel_prices (grade, status, effective_on desc);

-- 02 §6.11.4: the monthly private-generator tariff, an admin's entry.
create table public.electricity_prices (
  id bigint generated always as identity primary key,
  tier public.electricity_tier not null,
  period_month date not null
    constraint electricity_prices_period_month_chk check (extract(day from period_month) = 1),
  price_lbp_per_kwh bigint not null
    constraint electricity_prices_price_chk check (price_lbp_per_kwh between 1000 and 500000),
  source_url text not null
    constraint electricity_prices_source_url_chk check (source_url ~ '^https://[^[:space:]]+$'),
  status public.price_status not null default 'approved',
  decided_by uuid references public.profiles (id) on delete set null,
  reason text not null constraint electricity_prices_reason_chk check (private.is_clean_text(reason, 500)),
  created_at timestamptz not null default now()
);
create unique index electricity_prices_approved_key on public.electricity_prices (tier, period_month)
  where status = 'approved';

-- 02 §6.11.5: LBP per US$, BDL's official rate.
create table public.fx_rates (
  id bigint generated always as identity primary key,
  rate_lbp_per_usd numeric(12,2) not null
    constraint fx_rates_rate_chk check (rate_lbp_per_usd between 1000 and 1000000),
  effective_on date not null,
  source_url text not null constraint fx_rates_source_url_chk check (source_url ~ '^https://[^[:space:]]+$'),
  status public.price_status not null default 'pending',
  decided_by uuid references public.profiles (id) on delete set null,
  reason text constraint fx_rates_reason_chk check (private.is_clean_text(reason, 500)),
  created_at timestamptz not null default now()
);
create unique index fx_rates_approved_key on public.fx_rates (effective_on) where status = 'approved';

-- 02 §6.11.3 "Mutation guard" and §9: only the decision's columns change, along these three edges; no row is ever
-- removed (no retention job purges them, 02 §10). The edges are here and not in private.check_transition, which each
-- step copies whole: the three tables share one trigger and one list. The generated price per litre is not yet
-- computed in a BEFORE trigger, so it is left out; the price it comes from is compared.
create function private.price_status_only() returns trigger
language plpgsql set search_path = ''
as $$
declare
  c_free constant text[] := array['status', 'decided_by', 'decided_at', 'reason', 'price_lbp_per_l'];
begin
  if tg_op <> 'UPDATE' or (to_jsonb(new) - c_free) is distinct from (to_jsonb(old) - c_free) then
    raise exception using
      errcode = 'PT403',
      message = 'forbidden',
      detail = json_build_object('table', tg_table_schema || '.' || tg_table_name, 'operation', lower(tg_op))::text,
      hint = 'errors.forbidden';
  end if;
  if new.status <> old.status and (old.status, new.status) not in (
    ('pending', 'approved'), ('pending', 'rejected'), ('approved', 'superseded')) then
    raise exception using
      errcode = 'PT409',
      message = 'invalid_state',
      detail = json_build_object('table', tg_table_name, 'state', old.status, 'to', new.status)::text,
      hint = 'errors.invalid_state';
  end if;
  return new;
end;
$$;
revoke all on function private.price_status_only() from public, anon, authenticated, service_role;

create trigger fuel_prices_status_only before update or delete on public.fuel_prices
  for each row execute function private.price_status_only();
create trigger fuel_prices_no_truncate before truncate on public.fuel_prices
  for each statement execute function private.price_status_only();
create trigger electricity_prices_status_only before update or delete on public.electricity_prices
  for each row execute function private.price_status_only();
create trigger electricity_prices_no_truncate before truncate on public.electricity_prices
  for each statement execute function private.price_status_only();
create trigger fx_rates_status_only before update or delete on public.fx_rates
  for each row execute function private.price_status_only();
create trigger fx_rates_no_truncate before truncate on public.fx_rates
  for each statement execute function private.price_status_only();

-- 02 §6.11.3 and §6.14, verbatim: a waiting or refused row reaches nobody; who decided and why is never granted.
alter table public.fuel_prices enable row level security;
alter table public.electricity_prices enable row level security;
alter table public.fx_rates enable row level security;
create policy fuel_prices_select on public.fuel_prices for select to authenticated
  using (status in ('approved', 'superseded'));
create policy electricity_prices_select on public.electricity_prices for select to authenticated
  using (status in ('approved', 'superseded'));
create policy fx_rates_select on public.fx_rates for select to authenticated
  using (status in ('approved', 'superseded'));
revoke all on public.fuel_prices, public.electricity_prices, public.fx_rates
  from public, anon, authenticated, service_role;
grant select (id, grade, price_lbp_per_20l, price_lbp_per_l, effective_on, decision_no, source, source_url, raw_sha256,
  cross_checks, notes, status, decided_at, fetched_at, created_at) on public.fuel_prices to authenticated;
grant select (id, tier, period_month, price_lbp_per_kwh, source_url, status, created_at)
  on public.electricity_prices to authenticated;
grant select (id, rate_lbp_per_usd, effective_on, source_url, status, created_at) on public.fx_rates to authenticated;

-- The reference rows (04 §7.7.2, §7.7.3), which every environment needs. The fuel table of 25 Sep 2026 (04 §7.7.1 step
-- 10) is not here: raw_sha256 is the hash of the page that was read, and no copy of that page is kept.
insert into public.electricity_prices (tier, period_month, price_lbp_per_kwh, source_url, reason) values
  ('urban_below_700m', '2026-08-01', 48241, 'https://www.annahar.com/lebanon/342933/',
   'Official private-generator tariff of August 2026, published 31 Aug 2026 (Annahar).'),
  ('rural_above_700m', '2026-08-01', 53065, 'https://www.annahar.com/lebanon/342933/',
   'Official private-generator tariff of August 2026, published 31 Aug 2026 (Annahar).');
insert into public.fx_rates (rate_lbp_per_usd, effective_on, source_url, status, reason) values
  (89500, '2024-03-28',
   'https://www.bdl.gov.lb/CB%20Com/Statistics%20And%20Research/Daily/BDL_DailyExchangeRates.xls', 'approved',
   'BDL official rate, unchanged since 28 Mar 2024 (BDL daily file read 25 Sep 2026).');
