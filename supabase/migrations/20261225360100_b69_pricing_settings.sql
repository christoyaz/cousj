-- B69 part 2, extra X3's price rules (design 02 §6.11.6, DM-12; 04 §7.1, §7.7.4) and the bucket of the fetched price
-- pages (01 §11). A change of rule is a new version, written by a later part's RPC. No RPC and no reader here, and
-- features.pricing stays off, so nothing uses these rows yet.

-- 02 §6.11.6: [{"days": [1..7, 1 = Monday], "start": "HH:MM", "end": "HH:MM"}], Beirut time, the end not included; at
-- most 6 windows, each start before its end, no overlap in one day (06 §9.12). The shape of eta.tod_profile's bands,
-- without their factor. A wrong shape is false, never an error. HH:MM texts sort as their times do, and a cast to time
-- would not be immutable.
create function private.peak_windows_ok(p jsonb) returns boolean
language plpgsql immutable parallel safe set search_path = ''
as $$
declare
  v_window jsonb;
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) > 6 then
    return false;
  end if;
  for v_window in select w from jsonb_array_elements(p) as w loop
    if jsonb_typeof(v_window) <> 'object' then
      return false;
    end if;
    if v_window - array['days', 'start', 'end'] <> '{}'::jsonb
      or jsonb_typeof(v_window -> 'days') is distinct from 'array'
      or jsonb_typeof(v_window -> 'start') is distinct from 'string'
      or jsonb_typeof(v_window -> 'end') is distinct from 'string' then
      return false;
    end if;
    if v_window -> 'days' = '[]'::jsonb or not v_window -> 'days' <@ '[1, 2, 3, 4, 5, 6, 7]'::jsonb
      or v_window ->> 'start' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or v_window ->> 'end' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or (v_window ->> 'start') collate "C" >= (v_window ->> 'end') then
      return false;
    end if;
  end loop;
  -- One row per window and day: a day written twice in one window overlaps itself.
  return not exists (
    with d as (
      select row_number() over () as n, x.day, (w ->> 'start') collate "C" as t0, (w ->> 'end') collate "C" as t1
      from jsonb_array_elements(p) as w, jsonb_array_elements(w -> 'days') as x (day)
    )
    select 1 from d as a join d as b on a.n < b.n and a.day = b.day and a.t0 < b.t1 and b.t0 < a.t1);
end;
$$;
revoke all on function private.peak_windows_ok(jsonb) from public, anon, authenticated, service_role;

create table public.pricing_settings (
  version integer generated always as identity primary key,
  effective_from timestamptz not null default now(),
  driver_weight numeric(3,2) not null default 0.50
    constraint pricing_settings_driver_weight_chk check (driver_weight between 0 and 1),
  min_seat_minor bigint not null default 100
    constraint pricing_settings_min_seat_minor_chk check (min_seat_minor >= 0),
  rounding_step_minor bigint not null default 5
    constraint pricing_settings_rounding_step_minor_chk check (rounding_step_minor in (1, 5, 10)),
  peak_factor numeric(5,3) not null default 1.140
    constraint pricing_settings_peak_factor_chk check (peak_factor between 1 and 2),
  peak_windows jsonb not null default '[{"days": [1, 2, 3, 4, 5], "start": "06:30", "end": "09:30"},
    {"days": [1, 2, 3, 4, 5], "start": "15:30", "end": "19:00"}]'
    constraint pricing_settings_peak_windows_chk check (private.peak_windows_ok(peak_windows)),
  -- Null is everywhere. Else an area that can hold a pin, inside a box around Lebanon: this also refuses lat and lng
  -- written the wrong way round.
  peak_region extensions.geography(polygon, 4326) constraint pricing_settings_peak_region_chk check (
    not extensions.st_isempty(peak_region::extensions.geometry)
    and extensions.st_isvalid(peak_region::extensions.geometry)
    and extensions.st_coveredby(peak_region::extensions.geometry,
      extensions.st_makeenvelope(34.9, 32.9, 36.8, 34.8, 4326))),
  rw_factor_epa numeric(5,3) not null default 1.000
    constraint pricing_settings_rw_factor_epa_chk check (rw_factor_epa between 1 and 3),
  rw_factor_wltp numeric(5,3) not null default 1.200
    constraint pricing_settings_rw_factor_wltp_chk check (rw_factor_wltp between 1 and 3),
  rw_factor_nedc numeric(5,3) not null default 1.400
    constraint pricing_settings_rw_factor_nedc_chk check (rw_factor_nedc between 1 and 3),
  -- 02 gives the next columns no bound: zero or NaN would undo the price, its ceiling or an impact figure. NaN sorts
  -- above every number, so the upper bound (the column's own size) refuses it.
  review_default_l_per_100km numeric(7,4) not null default 7.7000 constraint pricing_settings_review_default_chk
    check (review_default_l_per_100km > 0 and review_default_l_per_100km < 1000),
  full_cost_usd_per_km numeric(6,4) not null
    constraint pricing_settings_full_cost_chk check (full_cost_usd_per_km > 0 and full_cost_usd_per_km < 100),
  full_cost_source text not null
    constraint pricing_settings_full_cost_source_chk check (private.is_clean_text(full_cost_source, 500)),
  fuel_grade_default public.fuel_grade not null default 'ron95',
  electricity_tier_default public.electricity_tier not null default 'urban_below_700m',
  frozen_fuel_price_id bigint references public.fuel_prices (id),
  counterfactual_l_per_100km numeric(7,4) not null default 8.0000 constraint pricing_settings_counterfactual_chk
    check (counterfactual_l_per_100km > 0 and counterfactual_l_per_100km < 1000),
  co2_kg_per_l_petrol numeric(5,3) not null default 2.348
    constraint pricing_settings_co2_petrol_chk check (co2_kg_per_l_petrol > 0 and co2_kg_per_l_petrol < 100),
  co2_kg_per_l_diesel numeric(5,3) not null default 2.689
    constraint pricing_settings_co2_diesel_chk check (co2_kg_per_l_diesel > 0 and co2_kg_per_l_diesel < 100),
  created_by uuid references public.profiles (id) on delete set null,
  reason text not null constraint pricing_settings_reason_chk check (private.is_clean_text(reason, 500)),
  created_at timestamptz not null default now()
);

-- Append-only (02 DM-12), with one opening private.forbid_update_delete does not have: created_by may become null and
-- nothing else with it, which is what `on delete set null` does when the author's account is deleted. No job purges
-- this table (02 §10), so cousj.retention_job opens nothing here.
create function private.pricing_settings_append_only() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.created_by is not null and new.created_by is null
      and (to_jsonb(new) - 'created_by') = (to_jsonb(old) - 'created_by') then
      return new;
    end if;
  end if;
  raise exception using
    errcode = 'PT403',
    message = 'forbidden',
    detail = json_build_object('table', tg_table_schema || '.' || tg_table_name, 'operation', lower(tg_op))::text,
    hint = 'errors.forbidden';
end;
$$;
revoke all on function private.pricing_settings_append_only() from public, anon, authenticated, service_role;
create trigger pricing_settings_append_only before update or delete on public.pricing_settings
  for each row execute function private.pricing_settings_append_only();
create trigger pricing_settings_no_truncate before truncate on public.pricing_settings
  for each statement execute function private.pricing_settings_append_only();

-- 02 §6.11.6 and §6.14: every version, without the hidden cap (APP-CONCEPT §2 "Legal ceiling"), the admin who wrote it
-- and the reason they typed (both kept for the console).
alter table public.pricing_settings enable row level security;
create policy pricing_settings_select on public.pricing_settings for select to authenticated using (true);
revoke all on public.pricing_settings from public, anon, authenticated, service_role;
grant select (version, effective_from, driver_weight, min_seat_minor, rounding_step_minor, peak_factor, peak_windows,
  peak_region, rw_factor_epa, rw_factor_wltp, rw_factor_nedc, review_default_l_per_100km, fuel_grade_default,
  electricity_tier_default, frozen_fuel_price_id, counterfactual_l_per_100km, co2_kg_per_l_petrol, co2_kg_per_l_diesel,
  created_at) on public.pricing_settings to authenticated;

-- Version 1: the defaults above (04 §7.7.4), the region of 04 §7.1 (lng 35.44 to 35.75, lat 33.75 to 34.07) and the
-- full cost of 04 §7.3. The reason does not mention the cap.
insert into public.pricing_settings (peak_region, full_cost_usd_per_km, full_cost_source, reason) values
  (extensions.st_geogfromtext('POLYGON((35.44 33.75, 35.75 33.75, 35.75 34.07, 35.44 34.07, 35.44 33.75))'), 0.4616,
   'BOFiP BOI-BAREME-000001, 3 CV, 5,001–20,000 km band at 12,000 km a year = 0.4048 €/km × ECB 1.1403 (25 Sep 2026)',
   'The first version: the design''s starting values.');

-- 01 §11: the price pages as they were fetched, {source}/{yyyy-mm-dd}/{sha256}. No policy on storage.objects (02 §7.3):
-- the service role writes, and an admin reads through a signed URL.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fuel-snapshots', 'fuel-snapshots', false, 2097152, array['text/html', 'application/vnd.ms-excel'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
